import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app';
import { emptyDatabase, type Database } from '../src/models';
import { OpenAIImagesProvider } from '../src/openai-provider';
import { MAX_PHOTO_PREVIEW_BYTES } from '../src/photo-preview';
import type { Repository } from '../src/repository';
import { storeAsset, type StorageProvider } from '../src/storage';

class MemoryRepository implements Repository {
  state = emptyDatabase();
  writes = 0;
  async read<T>(operation: (state: Database) => T): Promise<T> {
    return structuredClone(operation(this.state));
  }
  async transact<T>(operation: (state: Database) => T | Promise<T>): Promise<T> {
    const draft = structuredClone(this.state);
    const result = await operation(draft);
    this.state = draft;
    this.writes++;
    return structuredClone(result);
  }
  async close() {}
}

class MemoryStorage implements StorageProvider {
  files = new Map<string, Buffer>();
  writes = 0;
  reads = 0;
  async put(key: string, data: Buffer): Promise<void> {
    this.files.set(key, Buffer.from(data));
    this.writes++;
  }
  async get(key: string): Promise<Buffer> {
    this.reads++;
    const data = this.files.get(key);
    if (!data) throw new Error('Missing asset');
    return Buffer.from(data);
  }
}

let runtime: Awaited<ReturnType<typeof createApp>>;
let repo: MemoryRepository;
let storage: MemoryStorage;
let owner: { accessToken: string; user: { id: string } };
let other: { accessToken: string; user: { id: string } };
let providerFetch: ReturnType<typeof vi.fn<typeof fetch>>;

beforeEach(async () => {
  repo = new MemoryRepository();
  storage = new MemoryStorage();
  providerFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('Provider must never be called'));
  runtime = await createApp({
    repository: repo,
    storage,
    provider: new OpenAIImagesProvider({ apiKey: 'isolated-preview-test-key', fetcher: providerFetch }),
    secret: new TextEncoder().encode('isolated-preview-test-jwt-secret-32-chars'),
    startWorker: false,
    logger: false,
  });
  owner = await runtime.auth.register({ email: 'owner@preview.test', password: 'Testpassword123' });
  other = await runtime.auth.register({ email: 'other@preview.test', password: 'Testpassword123' });
});
afterEach(async () => {
  await runtime.close();
});

async function save(bytes: Buffer, mimeType: string) {
  return repo.transact((state) => storeAsset(storage, state, owner.user.id, bytes, mimeType));
}
function preview(path: string, token = owner.accessToken) {
  return request(runtime.app.getHttpServer()).get(`${path}/preview`).auth(token, { type: 'bearer' });
}
function snapshot() {
  return {
    state: structuredClone(repo.state),
    files: [...storage.files].map(([key, bytes]) => [key, Buffer.from(bytes)]),
    repositoryWrites: repo.writes,
    storageWrites: storage.writes,
  };
}

describe('private photo review preview', () => {
  it('requires JWT ownership before reading an asset and treats missing assets as not found', async () => {
    const png = await sharp({ create: { width: 16, height: 24, channels: 3, background: '#456789' } })
      .png()
      .toBuffer();
    const path = await save(png, 'image/png');
    const before = snapshot();
    await request(runtime.app.getHttpServer()).get(`${path}/preview`).expect(401);
    await preview(path, other.accessToken).expect(404);
    await preview(`/assets/${randomUUID()}`).expect(404);
    expect(storage.reads).toBe(0);
    expect(snapshot()).toEqual(before);
    expect(providerFetch).not.toHaveBeenCalled();
  });

  it('returns an upright JPEG inside 1280px, strips metadata and never persists or charges for previews', async () => {
    const source = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#56789a' } })
      .withExif({ IFD0: { Artist: 'private-preview-metadata' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const sourceMetadata = await sharp(source).metadata();
    expect(sourceMetadata.orientation).toBe(6);
    expect(sourceMetadata.exif).toBeDefined();
    expect(sourceMetadata.icc).toBeDefined();
    const path = await save(source, 'image/jpeg');
    const before = snapshot();

    for (let i = 0; i < 2; i++) {
      const response = await preview(path).expect(200);
      expect(response.headers['content-type']).toMatch(/^image\/jpeg/);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(Buffer.isBuffer(response.body)).toBe(true);
      expect(response.body.length).toBeLessThanOrEqual(MAX_PHOTO_PREVIEW_BYTES);
      const meta = await sharp(response.body as Buffer).metadata();
      expect(meta).toMatchObject({ format: 'jpeg', width: 640, height: 1280 });
      for (const field of ['exif', 'icc', 'iptc', 'xmp', 'orientation'] as const)
        expect(meta[field]).toBeUndefined();
      expect((response.body as Buffer).includes(Buffer.from('private-preview-metadata'))).toBe(false);
    }
    expect(snapshot()).toEqual(before);
    expect(providerFetch).not.toHaveBeenCalled();
  });

  it.each(['png', 'jpeg', 'webp'] as const)(
    'accepts owned %s photos without enlarging them',
    async (format) => {
      const source = await sharp({ create: { width: 96, height: 144, channels: 4, background: '#446688' } })
        .toFormat(format)
        .toBuffer();
      const path = await save(source, `image/${format}`);
      const response = await preview(path).expect(200);
      expect(await sharp(response.body as Buffer).metadata()).toMatchObject({
        format: 'jpeg',
        width: 96,
        height: 144,
      });
      expect(providerFetch).not.toHaveBeenCalled();
    },
  );

  it('rejects SVG, mislabeled formats and malformed raster bytes without changing state', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="200"><rect width="100" height="200"/></svg>',
    );
    const png = await sharp({ create: { width: 16, height: 24, channels: 3, background: '#123456' } })
      .png()
      .toBuffer();
    for (const [bytes, mime] of [
      [svg, 'image/svg+xml'],
      [svg, 'image/png'],
      [png, 'image/jpeg'],
      [Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(32)]), 'image/png'],
    ] as const) {
      const path = await save(bytes, mime);
      const before = snapshot();
      await preview(path).expect(400);
      expect(snapshot()).toEqual(before);
    }
    expect(providerFetch).not.toHaveBeenCalled();
  });

  it('rejects rasters over 25 megapixels before output decoding', async () => {
    const source = await sharp({ create: { width: 5001, height: 5000, channels: 3, background: '#123456' } })
      .png()
      .toBuffer();
    const path = await save(source, 'image/png');
    const before = snapshot();
    await preview(path).expect(400);
    expect(snapshot()).toEqual(before);
    expect(providerFetch).not.toHaveBeenCalled();
  });

  it('rejects animated raster input even if its first frame is a small photo', async () => {
    const frames = Buffer.concat([Buffer.alloc(16 * 16 * 3, 40), Buffer.alloc(16 * 16 * 3, 210)]);
    const source = await sharp(frames, {
      raw: { width: 16, height: 32, channels: 3, pageHeight: 16 },
    })
      .webp({ loop: 0, delay: [100, 100] })
      .toBuffer();
    expect((await sharp(source).metadata()).pages).toBe(2);
    const path = await save(source, 'image/webp');
    const before = snapshot();
    await preview(path).expect(400);
    expect(snapshot()).toEqual(before);
    expect(providerFetch).not.toHaveBeenCalled();
  });
});

describe('personal-photo trial account', () => {
  it('refuses demo seeding in external-processing mode before any mutation, asset write or provider call', async () => {
    const before = snapshot();
    const response = await request(runtime.app.getHttpServer())
      .post('/demo/seed')
      .auth(owner.accessToken, { type: 'bearer' })
      .expect(409);
    expect(response.body.message).toContain('örnek koleksiyon eklenemez');
    expect(snapshot()).toEqual(before);
    expect(repo.state.avatars).toEqual([]);
    expect(repo.state.items).toEqual([]);
    expect(repo.state.assets).toEqual([]);
    expect(repo.state.jobs).toEqual([]);
    expect(providerFetch).not.toHaveBeenCalled();
  });
});
