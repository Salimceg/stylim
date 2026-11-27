import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { S3Client } from '@aws-sdk/client-s3';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type IncomingMessage, type Server } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { S3StorageProvider, storeAsset } from '../src/storage';
import { FileRepository } from '../src/repository';
import { DomainService } from '../src/domain';

/**
 * Real AWS SDK requests over a loopback HTTP server, with a small SigV4 verifier.
 * This is a wire-contract fixture, not a live AWS/MinIO or IAM-policy integration test.
 * Credentials below exist only in the in-process fixture and cannot access an account.
 */
const credentials = {
  accessKeyId: 'STYLIM_WIRE_TEST_ACCESS_KEY',
  secretAccessKey: 'local-wire-test-secret-never-real',
};
const bucket = 'stylim-private-wire-fixture';
const region = 'eu-central-1';
const sha256 = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const hmac = (key: string | Buffer, value: string) => createHmac('sha256', key).update(value).digest();
const encode = (value: string) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );

function validSignature(request: IncomingMessage, bytes: Buffer): boolean {
  const match = request.headers.authorization?.match(
    /^AWS4-HMAC-SHA256 Credential=([^/]+)\/([^,]+), SignedHeaders=([^,]+), Signature=([a-f0-9]{64})$/,
  );
  if (!match || match[1] !== credentials.accessKeyId) return false;
  const [, , scope, signedHeaders, signature] = match;
  const [day, requestRegion, service, terminal] = scope.split('/');
  if (requestRegion !== region || service !== 's3' || terminal !== 'aws4_request') return false;
  const timestamp = request.headers['x-amz-date'];
  const payloadHash = request.headers['x-amz-content-sha256'];
  if (typeof timestamp !== 'string' || timestamp.slice(0, 8) !== day || payloadHash !== sha256(bytes))
    return false;
  const url = new URL(request.url!, 'http://fixture.invalid');
  const query = [...url.searchParams.entries()]
    .map(([key, value]) => [encode(key), encode(value)])
    .sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
  const canonicalHeaders = signedHeaders
    .split(';')
    .map((name) => {
      const header = request.headers[name];
      const value = Array.isArray(header) ? header.join(',') : (header ?? '');
      return `${name}:${value.trim().replace(/\s+/g, ' ')}\n`;
    })
    .join('');
  const canonical = [request.method, url.pathname, query, canonicalHeaders, signedHeaders, payloadHash].join(
    '\n',
  );
  const stringToSign = ['AWS4-HMAC-SHA256', timestamp, scope, sha256(canonical)].join('\n');
  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${credentials.secretAccessKey}`, day), region), 's3'),
    'aws4_request',
  );
  const expected = hmac(signingKey, stringToSign);
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
interface WireRequest {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  bytes: Buffer;
  signatureValid: boolean;
}
type DownloadMode = 'declared-oversized' | 'chunked-oversized' | 'hanging';
let server: Server;
let endpoint: string;
let requests: WireRequest[];
let objects: Map<string, { bytes: Buffer; mimeType: string }>;
let modes: Map<string, DownloadMode>;
let startedDownloads: Set<string>;
let clients: S3StorageProvider[];
let directory: string | undefined;
let fixtureErrors: Error[];
function storage(options: { limit?: number; timeout?: number } = {}) {
  const client = new S3Client({ region, endpoint, credentials, forcePathStyle: true, maxAttempts: 1 });
  const provider = new S3StorageProvider(bucket, {
    client,
    maxObjectBytes: options.limit ?? 1024,
    requestTimeoutMs: options.timeout ?? 2000,
  });
  clients.push(provider);
  return provider;
}
beforeEach(async () => {
  requests = [];
  objects = new Map();
  modes = new Map();
  startedDownloads = new Set();
  clients = [];
  fixtureErrors = [];
  server = createServer((request, response) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of request as AsyncIterable<Uint8Array>) chunks.push(Buffer.from(chunk));
      const bytes = Buffer.concat(chunks);
      const path = new URL(request.url!, 'http://fixture.invalid').pathname;
      const signatureValid = validSignature(request, bytes);
      requests.push({ method: request.method!, path, headers: request.headers, bytes, signatureValid });
      if (!signatureValid) {
        response.writeHead(403, { 'Content-Type': 'application/xml' });
        response.end(
          '<Error><Code>SignatureDoesNotMatch</Code><Message>Fixture signature mismatch</Message></Error>',
        );
        return;
      }
      if (request.method === 'PUT') {
        objects.set(path, { bytes, mimeType: request.headers['content-type'] ?? '' });
        response.writeHead(200, { ETag: `"${createHash('md5').update(bytes).digest('hex')}"` });
        response.end();
        return;
      }
      if (request.method === 'DELETE') {
        objects.delete(path);
        response.writeHead(204).end();
        return;
      }
      const mode = modes.get(path);
      if (mode) {
        startedDownloads.add(path);
        response.writeHead(200, {
          'Content-Type': 'image/png',
          ...(mode === 'declared-oversized' ? { 'Content-Length': '2048' } : {}),
        });
        response.flushHeaders();
        if (mode === 'declared-oversized' || mode === 'hanging') {
          // Intentionally leave the response open. The provider must destroy it, not wait for EOF.
          response.write(Buffer.from([137, 80, 78, 71]));
        } else {
          response.write(Buffer.alloc(700, 1));
          setImmediate(() => {
            if (!response.destroyed) response.end(Buffer.alloc(700, 2));
          });
        }
        return;
      }
      const object = objects.get(path);
      if (request.method !== 'GET' || !object) {
        response.writeHead(404, { 'Content-Type': 'application/xml' });
        response.end(
          '<Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>',
        );
        return;
      }
      response.writeHead(200, { 'Content-Type': object.mimeType, 'Content-Length': object.bytes.length });
      response.end(object.bytes);
    })().catch((error: unknown) => {
      fixtureErrors.push(error instanceof Error ? error : new Error(String(error)));
      response.destroy();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Fixture failed to open a TCP port');
  endpoint = `http://127.0.0.1:${address.port}`;
});
afterEach(async () => {
  for (const client of clients) client.close();
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  if (directory) {
    await rm(directory, { recursive: true, force: true });
    directory = undefined;
  }
  expect(fixtureErrors).toEqual([]);
});
it('removes only the exact private object using a signed, idempotent S3 DELETE', async () => {
  const provider = storage();
  const removed = randomUUID();
  const kept = randomUUID();
  await provider.put(removed, Buffer.from('first'), 'image/png');
  await provider.put(kept, Buffer.from('second'), 'image/png');
  await provider.remove(removed);
  await provider.remove(removed);
  expect(objects.has(`/${bucket}/${removed}`)).toBe(false);
  expect(await provider.get(kept)).toEqual(Buffer.from('second'));
  const deletes = requests.filter((request) => request.method === 'DELETE');
  expect(deletes).toHaveLength(2);
  expect(deletes.every((request) => request.signatureValid && request.path === `/${bucket}/${removed}`)).toBe(
    true,
  );
  const before = requests.length;
  await expect(provider.remove('../outside')).rejects.toThrow('Invalid storage key');
  expect(requests).toHaveLength(before);
});

describe('S3StorageProvider loopback wire contract (no cloud account)', () => {
  it.each(['image/png', 'image/svg+xml'])(
    'signs PUT/GET and preserves exact bytes and %s content type without public ACL',
    async (mimeType) => {
      const provider = storage();
      const key = randomUUID();
      const bytes = Buffer.from([0, 137, 80, 78, 71, 255, 12, 0, 127]);
      await provider.put(key, bytes, mimeType);
      expect(await provider.get(key)).toEqual(bytes);
      expect(objects.get(`/${bucket}/${key}`)).toEqual({ bytes, mimeType });
      expect(requests.map((request) => request.method)).toEqual(['PUT', 'GET']);
      for (const request of requests) {
        expect(request.path).toBe(`/${bucket}/${key}`);
        expect(request.signatureValid).toBe(true);
        expect(request.headers.authorization).toContain('AWS4-HMAC-SHA256');
        expect(request.headers['x-amz-acl']).toBeUndefined();
      }
      expect(requests[0].headers['content-type']).toBe(mimeType);
      expect(requests[0].bytes).toEqual(bytes);
    },
  );

  it('rejects unsigned object access in the fixture', async () => {
    const provider = storage();
    const key = randomUUID();
    await provider.put(key, Buffer.from('private photo bytes'), 'image/png');
    const unauthenticated = await fetch(`${endpoint}/${bucket}/${key}`);
    expect(unauthenticated.status).toBe(403);
    expect(requests.at(-1)?.signatureValid).toBe(false);
    await unauthenticated.body?.cancel();
  });

  it('rejects invalid keys, unsupported MIME, empty and excessive PUTs before making requests', async () => {
    const provider = storage({ limit: 16 });
    await expect(provider.put('../escape', Buffer.from('x'), 'image/png')).rejects.toThrow('storage key');
    await expect(provider.get('../escape')).rejects.toThrow('storage key');
    await expect(provider.put(randomUUID(), Buffer.from('x'), 'text/html')).rejects.toThrow('content type');
    await expect(provider.put(randomUUID(), Buffer.alloc(0), 'image/png')).rejects.toThrow('size limit');
    await expect(provider.put(randomUUID(), Buffer.alloc(17), 'image/png')).rejects.toThrow('size limit');
    expect(requests).toHaveLength(0);
  });

  it('rejects declared excessive downloads immediately without waiting for the body to finish', async () => {
    const key = randomUUID();
    modes.set(`/${bucket}/${key}`, 'declared-oversized');
    await expect(storage().get(key)).rejects.toThrow('size limit');
    expect(startedDownloads.has(`/${bucket}/${key}`)).toBe(true);
    expect(requests).toHaveLength(1);
  });

  it('counts chunked body bytes and rejects streams without a Content-Length that exceed the limit', async () => {
    const key = randomUUID();
    modes.set(`/${bucket}/${key}`, 'chunked-oversized');
    await expect(storage().get(key)).rejects.toThrow('size limit');
    expect(requests).toHaveLength(1);
  });

  it('times out a hanging response after headers and the first body chunk have arrived', async () => {
    const provider = storage({ timeout: 1000 });
    // Resolve SDK credentials/endpoints and warm the socket before timing the hanging body.
    // The full unit suite also runs image processing, so this budget allows ordinary scheduling delay.
    await provider.put(randomUUID(), Buffer.from('connection warmup'), 'image/png');
    const key = randomUUID();
    const path = `/${bucket}/${key}`;
    modes.set(path, 'hanging');
    const started = performance.now();
    await expect(provider.get(key)).rejects.toThrow(/timed out|aborted/i);
    expect(startedDownloads.has(path)).toBe(true);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(requests.filter((request) => request.path === path)).toHaveLength(1);
  });

  it('propagates a missing key as an S3 NoSuchKey response', async () => {
    await expect(storage().get(randomUUID())).rejects.toMatchObject({
      name: 'NoSuchKey',
      $metadata: { httpStatusCode: 404 },
    });
    expect(requests).toHaveLength(1);
  });

  it('checks app ownership before fetching a private asset from S3', async () => {
    directory = await mkdtemp(join(tmpdir(), 'stylim-s3-ownership-'));
    const repository = new FileRepository(join(directory, 'db.json'));
    const provider = storage();
    const domain = new DomainService(repository, provider);
    const bytes = Buffer.from('private bytes only available through the owner route');
    const uri = await repository.transact((state) =>
      storeAsset(provider, state, 'owner', bytes, 'image/png'),
    );
    const id = uri.split('/').at(-1)!;
    expect(uri).toMatch(/^\/assets\/[a-f0-9-]{36}$/);
    const before = requests.length;
    await expect(domain.asset('other-user', id)).rejects.toThrow('Resource not found');
    expect(requests).toHaveLength(before);
    expect((await domain.asset('owner', id)).bytes).toEqual(bytes);
    expect(requests.at(-1)?.signatureValid).toBe(true);
    await repository.close();
  });
});
