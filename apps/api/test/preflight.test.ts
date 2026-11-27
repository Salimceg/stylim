import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import {
  formatReport,
  inspectConfiguration,
  inspectRunningServer,
  readMobileEnvironment,
} from '../src/preflight';

const valid = { AI_PROVIDER: 'openai', OPENAI_API_KEY: 'synthetic-server-secret' };
const beforeShutdown = new Date('2026-10-04T00:00:00Z');
const inspect = (env: NodeJS.ProcessEnv, mobile: NodeJS.ProcessEnv = {}) =>
  inspectConfiguration(env, mobile, beforeShutdown);
const errors = (env: NodeJS.ProcessEnv, mobile: NodeJS.ProcessEnv = {}) =>
  inspect(env, mobile)
    .filter((check) => check.status === 'error')
    .map((check) => check.id);
const json = (value: unknown, origin = 'http://127.0.0.1:8081') =>
  new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': origin },
  });
const capabilities = (external = true) => ({
  aiProvider: external ? 'openai' : 'mock',
  requiresPhoto: external,
  externalProcessing: external,
  experimental: external,
  canonicalSize: { width: 1024, height: 1536 },
  ...(external ? { imagePreparation: { model: 'gpt-image-2.5-sunburst', quality: 'medium' } } : {}),
});
const temporary: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

describe('personal-photo configuration checks', () => {
  it('reports optional analysis and rejects an invalid setting without exposing its value', () => {
    expect(
      inspect({ ...valid, OPENAI_GARMENT_METADATA: 'on' }).find((check) => check.id === 'garment-metadata'),
    ).toMatchObject({ status: 'note', message: expect.stringContaining('ek sağlayıcı') });
    const result = inspect({ ...valid, OPENAI_GARMENT_METADATA: 'private-value' });
    expect(result.find((check) => check.id === 'garment-metadata')?.status).toBe('error');
    expect(JSON.stringify(result)).not.toContain('private-value');
  });
  it('rejects the default mock mode as a personal-photo trial, without calling any service', () => {
    expect(errors({})).toEqual(['provider']);
  });
  it('accepts local settings while explicitly leaving key/account/quality unverified', () => {
    const checks = inspect(Object.freeze(valid));
    expect(checks.some((check) => check.status === 'error')).toBe(false);
    const report = formatReport({ checks, offline: false });
    expect(report).toContain('Yerel hazırlık kontrolleri geçti');
    expect(report).toContain('kalitesi doğrulanmış değildir');
    expect(report).not.toContain('önizleme aşamasında');
    expect(report).not.toContain('kapanış tarihi');
    expect(report).not.toContain(valid.OPENAI_API_KEY);
    expect(formatReport({ checks, offline: true })).toContain('çalışan sunucu kontrol edilmedi');
  });
  it.each([
    ['AI_PROVIDER', 'invalid', 'provider'],
    ['OPENAI_API_KEY', '  ', 'api-key'],
    ['OPENAI_IMAGE_MODEL', 'unknown-image-model', 'model'],
    ['OPENAI_IMAGE_MODEL', '', 'model'],
    ['OPENAI_IMAGE_MODEL', '  ', 'model'],
    ['OPENAI_IMAGE_QUALITY', 'auto', 'quality'],
    ['DATABASE_DRIVER', 'typo', 'DATABASE_DRIVER'],
    ['QUEUE_DRIVER', '', 'QUEUE_DRIVER'],
    ['STORAGE_DRIVER', 'typo', 'STORAGE_DRIVER'],
    ['PORT', '0', 'port'],
    ['PORT', '65536', 'port'],
    ['PORT', '42.5', 'port'],
    ['PORT', 'abc', 'port'],
    ['JWT_SECRET', 'short', 'jwt'],
  ])('flags invalid %s without echoing its value', (key, value, id) => {
    expect(errors({ ...valid, [key]: value })).toContain(id);
  });
  it.each([undefined, 'gpt-image-2.5-sunburst', 'gpt-image-2.5-flare'])(
    'keeps 2.5 models ready beyond both announced shutdowns (%s)',
    (model) => {
      const checks = inspectConfiguration(
        { ...valid, ...(model ? { OPENAI_IMAGE_MODEL: model } : {}) },
        {},
        new Date('2027-02-10T00:00:00Z'),
      );
      expect(checks.some((check) => check.status === 'error')).toBe(false);
      expect(checks.some((check) => check.id === 'model-lifecycle')).toBe(false);
      expect(checks.some((check) => check.id === 'model-transparency')).toBe(false);
    },
  );
  it('notes gpt-image-2 preview transparency and blocks it at 10 Feb 2027', () => {
    const model2 = { ...valid, OPENAI_IMAGE_MODEL: 'gpt-image-2' };
    const before = inspectConfiguration(model2, {}, new Date('2027-02-09T23:59:59.999Z'));
    expect(before.some((check) => check.status === 'error')).toBe(false);
    expect(before).toContainEqual(
      expect.objectContaining({
        id: 'model-lifecycle',
        status: 'note',
        message: expect.stringContaining('10 Şubat 2027'),
      }),
    );
    expect(before).toContainEqual(expect.objectContaining({ id: 'model-transparency', status: 'note' }));
    expect(inspectConfiguration(model2, {}, new Date('2027-02-10T00:00:00Z'))).toContainEqual(
      expect.objectContaining({ id: 'model-lifecycle', status: 'error' }),
    );
  });
  it('warns for explicit legacy selection before shutdown and blocks it at the announced boundary', () => {
    const legacy = { ...valid, OPENAI_IMAGE_MODEL: 'gpt-image-1.5' };
    const before = inspectConfiguration(legacy, {}, new Date('2026-11-30T23:59:59.999Z'));
    expect(before.some((check) => check.status === 'error')).toBe(false);
    expect(before).toContainEqual(expect.objectContaining({ id: 'model-lifecycle', status: 'note' }));
    expect(before.some((check) => check.id === 'model-transparency')).toBe(false);
    expect(inspectConfiguration(legacy, {}, new Date('2026-12-01T00:00:00Z'))).toContainEqual(
      expect.objectContaining({ id: 'model-lifecycle', status: 'error' }),
    );
  });
  it('does not echo invalid model or quality values', () => {
    const canary = 'synthetic-model-or-quality-secret';
    const checks = inspect({ ...valid, OPENAI_IMAGE_MODEL: canary, OPENAI_IMAGE_QUALITY: canary });
    expect(checks.filter((check) => check.status === 'error').map((check) => check.id)).toEqual([
      'quality',
      'model',
    ]);
    expect(formatReport({ checks, offline: true })).not.toContain(canary);
  });
  it('validates optional infrastructure addresses without connecting or revealing credentials', () => {
    const env = {
      ...valid,
      DATABASE_DRIVER: 'prisma',
      DATABASE_URL: 'postgresql://secret:password@localhost/test',
      QUEUE_DRIVER: 'bullmq',
      REDIS_URL: 'redis://:redis-secret@localhost',
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'private-bucket',
    };
    expect(errors(env)).toEqual([]);
    const report = formatReport({ checks: inspect(env), offline: true });
    for (const secret of [env.DATABASE_URL, 'password', 'redis-secret', 'private-bucket'])
      expect(report).not.toContain(secret);
    expect(errors({ ...env, DATABASE_URL: 'https://example.test', REDIS_URL: 'bad', S3_BUCKET: '' })).toEqual(
      ['DATABASE_URL', 'REDIS_URL', 's3-bucket'],
    );
  });
  it('requires a production JWT secret and rejects absent API key', () => {
    expect(errors({ AI_PROVIDER: 'openai', NODE_ENV: 'production' })).toEqual(['api-key', 'jwt']);
  });
  it.each([
    'redis://localhost/not-an-index',
    'redis://localhost/-1',
    'redis://localhost/1.5',
    'redis://user:%ZZ@localhost/0',
  ])('rejects invalid Redis connection details %s', (REDIS_URL) => {
    expect(errors({ ...valid, QUEUE_DRIVER: 'bullmq', REDIS_URL })).toContain('REDIS_URL');
  });
  it('handles whitespace in valid CORS entries but rejects missing or malformed origins', () => {
    expect(errors({ ...valid, CORS_ORIGINS: ' http://localhost:8081, http://127.0.0.1:8081, ' })).toEqual([]);
    for (const CORS_ORIGINS of [
      '',
      '*',
      'http://localhost:8081',
      'http://localhost:8081/path,http://127.0.0.1:8081',
    ])
      expect(errors({ ...valid, CORS_ORIGINS })).toContain('cors');
  });
  it('detects a different API port and accepts an explicitly matching loopback address', () => {
    expect(errors({ ...valid, PORT: '4011' })).toEqual(['mobile-port']);
    expect(errors({ ...valid, PORT: '4011' }, { EXPO_PUBLIC_API_URL: 'http://127.0.0.1:4011/' })).toEqual([]);
  });
  it.each([
    'http://user:secret@localhost:4000',
    'file:///secret',
    'http://localhost:4000/?key=secret',
    'http://localhost:4000/api',
  ])('does not expose or probe invalid mobile URL %s', (EXPO_PUBLIC_API_URL) => {
    const checks = inspect(valid, { EXPO_PUBLIC_API_URL });
    expect(checks).toContainEqual(expect.objectContaining({ id: 'mobile-url', status: 'error' }));
    expect(formatReport({ checks, offline: false })).not.toContain('secret');
  });
  it('does not certify a LAN or remote target from a loopback check', () => {
    expect(errors(valid, { EXPO_PUBLIC_API_URL: 'http://192.168.1.2:4000' })).toEqual(['mobile-local']);
    expect(errors(valid, { EXPO_PUBLIC_API_URL: 'https://example.test:4000' })).toEqual(['mobile-local']);
  });
  it('redacts arbitrary values even when secrets are accidentally pasted in non-secret fields', () => {
    const secret = 'unique-secret-canary-DO-NOT-PRINT';
    const env = Object.fromEntries(
      [
        'AI_PROVIDER',
        'PORT',
        'JWT_SECRET',
        'CORS_ORIGINS',
        'DATABASE_DRIVER',
        'QUEUE_DRIVER',
        'STORAGE_DRIVER',
        'OPENAI_API_KEY',
      ].map((key) => [key, secret]),
    );
    const report = formatReport({ checks: inspect(env, { EXPO_PUBLIC_API_URL: secret }), offline: false });
    expect(report).not.toContain(secret);
  });
});

describe('read-only Expo development environment', () => {
  it('uses development-local precedence and interpolation without modifying process.env', () => {
    const path = mkdtempSync(join(tmpdir(), 'stylim-preflight-mobile-'));
    temporary.push(path);
    writeFileSync(join(path, '.env'), 'EXPO_PUBLIC_API_URL=http://localhost:4000\n');
    writeFileSync(join(path, '.env.local'), 'EXPO_PUBLIC_API_URL=http://localhost:4001\n');
    writeFileSync(join(path, '.env.development'), 'EXPO_PUBLIC_API_URL=http://localhost:4002\n');
    writeFileSync(
      join(path, '.env.development.local'),
      'EXPO_PUBLIC_API_URL=http://localhost:${FIXTURE_PORT}\n',
    );
    const before = { ...process.env };
    expect(readMobileEnvironment({ FIXTURE_PORT: '4011' }, path).EXPO_PUBLIC_API_URL).toBe(
      'http://localhost:4011',
    );
    expect(
      readMobileEnvironment({ EXPO_PUBLIC_API_URL: 'http://localhost:4022' }, path).EXPO_PUBLIC_API_URL,
    ).toBe('http://localhost:4022');
    expect(process.env).toEqual(before);
  });
  it('respects Expo’s dotenv disable switch', () => {
    const path = mkdtempSync(join(tmpdir(), 'stylim-preflight-disabled-'));
    temporary.push(path);
    writeFileSync(join(path, '.env'), 'EXPO_PUBLIC_API_URL=http://localhost:4999\n');
    vi.stubEnv('EXPO_NO_DOTENV', '1');
    expect(readMobileEnvironment({}, path).EXPO_PUBLIC_API_URL).toBeUndefined();
  });
  it('matches Expo start’s NODE_ENV before interpolating development values', () => {
    const path = mkdtempSync(join(tmpdir(), 'stylim-preflight-node-env-'));
    temporary.push(path);
    writeFileSync(join(path, '.env'), 'EXPO_PUBLIC_API_URL=${NODE_ENV:-http://localhost:4000}\n');
    expect(readMobileEnvironment({}, path).EXPO_PUBLIC_API_URL).toBe('development');
    expect(readMobileEnvironment({ NODE_ENV: 'production' }, path).EXPO_PUBLIC_API_URL).toBe('development');
  });
});

describe('bounded local server checks', () => {
  it('only sends two anonymous loopback GETs and never follows a redirect', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        String(url).endsWith('/health')
          ? json({ status: 'ok', provider: 'openai' }, 'http://localhost:8081')
          : json(capabilities()),
      );
    const result = await inspectRunningServer({ ...valid, PORT: '4011' }, fetcher);
    expect(result.every((check) => check.status === 'ok')).toBe(true);
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      'http://127.0.0.1:4011/health',
      'http://127.0.0.1:4011/capabilities',
    ]);
    for (const [, options] of fetcher.mock.calls) {
      expect(options).toMatchObject({ method: 'GET', redirect: 'error', cache: 'no-store' });
      expect(Object.keys(options?.headers ?? {})).toEqual(['Origin']);
      expect(options?.body).toBeUndefined();
    }
  });
  it('recognizes stale mock runtime while local config selects OpenAI', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        String(url).endsWith('/health')
          ? json({ status: 'ok', provider: 'mock' }, 'http://localhost:8081')
          : json(capabilities(false)),
      );
    expect((await inspectRunningServer(valid, fetcher)).every((check) => check.status === 'error')).toBe(
      true,
    );
    expect((await inspectRunningServer({}, fetcher)).every((check) => check.status === 'ok')).toBe(true);
  });
  it('recognizes explicitly selected legacy model and quality metadata', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        String(url).endsWith('/health')
          ? json({ status: 'ok', provider: 'openai' }, 'http://localhost:8081')
          : json({ ...capabilities(), imagePreparation: { model: 'gpt-image-1.5', quality: 'high' } }),
      );
    const checks = await inspectRunningServer(
      { ...valid, OPENAI_IMAGE_MODEL: 'gpt-image-1.5', OPENAI_IMAGE_QUALITY: 'high' },
      fetcher,
    );
    expect(checks.every((check) => check.status === 'ok')).toBe(true);
  });
  it.each([
    undefined,
    { model: 'gpt-image-1.5', quality: 'medium' },
    { model: 'gpt-image-2.5-sunburst', quality: 'low' },
    { model: 'gpt-image-2.5-sunburst' },
    { model: 'gpt-image-2', quality: 'medium' },
    { quality: 'medium' },
    { model: 'synthetic-runtime-secret', quality: 'synthetic-runtime-secret' },
  ])(
    'rejects stale or incomplete runtime preparation metadata %# without echoing values',
    async (imagePreparation) => {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockImplementation(async (url) =>
          String(url).endsWith('/health')
            ? json({ status: 'ok', provider: 'openai' }, 'http://localhost:8081')
            : json({ ...capabilities(), imagePreparation }),
        );
      const checks = await inspectRunningServer(valid, fetcher);
      expect(checks.find((check) => check.id === 'runtime/capabilities')?.status).toBe('error');
      expect(formatReport({ checks, offline: false })).not.toContain('synthetic-runtime-secret');
    },
  );
  it('refuses invalid ports without any request', async () => {
    const fetcher = vi.fn<typeof fetch>();
    expect((await inspectRunningServer({ PORT: 'http://example.test' }, fetcher))[0].status).toBe('error');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('detects a running server that still denies web CORS', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        json(
          String(url).endsWith('/health') ? { status: 'ok', provider: 'openai' } : capabilities(),
          'http://other.test',
        ),
      );
    const checks = await inspectRunningServer(valid, fetcher);
    expect(checks.every((check) => check.status === 'error' && check.message.includes('CORS'))).toBe(true);
  });
  it('checks an actual loopback HTTP fixture with no state-changing request', async () => {
    const calls: string[] = [];
    const server = createServer((request, response) => {
      calls.push(`${request.method} ${request.url}`);
      expect(request.headers.authorization).toBeUndefined();
      response.setHeader('Content-Type', 'application/json');
      response.setHeader('Access-Control-Allow-Origin', request.headers.origin ?? '');
      response.end(
        JSON.stringify(request.url === '/health' ? { status: 'ok', provider: 'openai' } : capabilities()),
      );
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    try {
      const address = server.address();
      if (!address || typeof address === 'string') throw new Error('Missing fixture address');
      const checks = await inspectRunningServer({ ...valid, PORT: String(address.port) });
      expect(checks.every((check) => check.status === 'ok')).toBe(true);
      expect(calls.sort()).toEqual(['GET /capabilities', 'GET /health']);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    }
  });
  it.each([
    null,
    [],
    { ...capabilities(), requiresPhoto: false },
    { ...capabilities(), externalProcessing: false },
    { ...capabilities(), canonicalSize: { width: 1, height: 1 } },
  ])('rejects invalid capability contracts %#', async (body) => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => json(body));
    expect(
      (await inspectRunningServer(valid, fetcher)).find((check) => check.id === 'runtime/capabilities')
        ?.status,
    ).toBe('error');
  });
  it.each(['bad-json', 'html', 'oversized', 'forged-length', 'redirect', 'error'])(
    'rejects %s without printing the body',
    async (mode) => {
      const canary = 'secret-response-body';
      const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_, init) => {
        if (mode === 'error') throw new Error(canary);
        if (mode === 'redirect')
          return new Response(null, { status: 302, headers: { location: 'https://example.test' } });
        return new Response(
          mode === 'bad-json' ? canary : JSON.stringify({ canary, padding: 'x'.repeat(9000) }),
          {
            headers: {
              'content-type': mode === 'html' ? 'text/html' : 'application/json',
              'access-control-allow-origin': new Headers(init?.headers).get('Origin') ?? '',
              ...(mode === 'oversized'
                ? { 'content-length': '9999' }
                : mode === 'forged-length'
                  ? { 'content-length': '1' }
                  : {}),
            },
          },
        );
      });
      const checks = await inspectRunningServer(valid, fetcher);
      expect(checks.every((check) => check.status === 'error')).toBe(true);
      expect(formatReport({ checks, offline: false })).not.toContain(canary);
    },
  );
  it('times out a stalled body and aborts the transport', async () => {
    const signals: AbortSignal[] = [];
    const openedReaders: ReturnType<typeof vi.spyOn>[] = [];
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (_, init) => {
      signals.push(init!.signal!);
      const stream = new ReadableStream<Uint8Array>();
      openedReaders.push(vi.spyOn(stream, 'getReader'));
      return new Response(stream, {
        headers: {
          'content-type': 'application/json',
          'access-control-allow-origin': new Headers(init?.headers).get('Origin') ?? '',
        },
      });
    });
    const checks = await inspectRunningServer(valid, fetcher, 25);
    expect(checks.every((check) => check.status === 'error')).toBe(true);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    expect(openedReaders).toHaveLength(2);
    for (const reader of openedReaders) expect(reader).toHaveBeenCalledOnce();
  });
});
