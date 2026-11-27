import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { createApp } from '../src/app';
import { FileRepository } from '../src/repository';
import { LocalStorageProvider } from '../src/storage';
import { MockAIProvider } from '../src/providers';
import type { Item } from '../src/models';
import { ApiClient, type TokenPair } from '../../mobile/src/services/api';
import { createAppStore } from '../../mobile/src/state/core';
import { clearPreparedAssets, readPreparedSvg } from '../../mobile/src/services/assets';
class CountingProvider extends MockAIProvider {
  count = 0;
  fail = false;
  override async processGarment(item: Item) {
    this.count++;
    if (this.fail) throw new Error('Temporary provider failure');
    return super.processGarment(item);
  }
}
let runtime: Awaited<ReturnType<typeof createApp>>;
let dir: string;
let provider: CountingProvider;
const secret = new TextEncoder().encode('isolated-test-secret-never-use-in-production');
async function register(email = 'a@example.test') {
  const res = await request(runtime.app.getHttpServer())
    .post('/auth/register')
    .send({ email, password: 'Examplepass123', name: 'Test' })
    .expect(201);
  return res.body as { accessToken: string; refreshToken: string; user: { id: string } };
}
function get(path: string, token: string) {
  return request(runtime.app.getHttpServer()).get(path).auth(token, { type: 'bearer' });
}
function post(path: string, token: string, body?: object) {
  return request(runtime.app.getHttpServer()).post(path).auth(token, { type: 'bearer' }).send(body);
}
beforeEach(async () => {
  process.env.MOCK_PROCESSING_MS = '0';
  dir = await mkdtemp(join(tmpdir(), 'stylim-test-'));
  provider = new CountingProvider();
  runtime = await createApp({
    repository: new FileRepository(join(dir, 'db.json')),
    storage: new LocalStorageProvider(join(dir, 'assets')),
    secret,
    provider,
    startWorker: false,
    logger: false,
  });
});
afterEach(async () => {
  await runtime.close();
  await rm(dir, { recursive: true, force: true });
});
describe('HTTP request body boundaries', () => {
  it.each(['/avatar', '/wishlist', '/wardrobe/bulk'])(
    'authenticates %s before parsing photo bytes',
    async (path) => {
      const response = await request(runtime.app.getHttpServer())
        .post(path)
        .set('Content-Type', 'application/json')
        .send('{PRIVATE_PHOTO_CANARY')
        .expect(401);
      expect(JSON.stringify(response.body)).not.toContain('PRIVATE_PHOTO_CANARY');
      expect(provider.count).toBe(0);
    },
  );
  it('rejects an invalid photo-upload session before parsing its body', async () => {
    const response = await request(runtime.app.getHttpServer())
      .post('/AVATAR/')
      .auth('invalid-fixture-token', { type: 'bearer' })
      .set('Content-Type', 'application/json')
      .send('{PRIVATE_PHOTO_CANARY')
      .expect(401);
    expect(JSON.stringify(response.body)).not.toMatch(/PRIVATE_PHOTO_CANARY|invalid-fixture-token/);
  });
  it('caps ordinary JSON requests and keeps a sanitized readable CORS response', async () => {
    const response = await request(runtime.app.getHttpServer())
      .post('/auth/login')
      .set('Origin', 'http://localhost:8081')
      .send({ password: `PRIVATE_BODY_CANARY${'x'.repeat(70 * 1024)}` })
      .expect(413);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:8081');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.body.message).toContain('fazla büyük');
    expect(JSON.stringify(response.body)).not.toContain('PRIVATE_BODY_CANARY');
  });
  it.each(['/AVATAR/', '/wishlist/', '/wardrobe/bulk/'])(
    'keeps the larger authenticated %s photo allowance',
    async (path) => {
      const user = await register();
      // This body passes the parser's small-request threshold but fails the domain schema.
      await post(path, user.accessToken, { padding: 'x'.repeat(70 * 1024) }).expect(400);
      const state = (await get('/state', user.accessToken)).body;
      expect(state.credits).toBe(100);
      expect(state.jobs).toEqual([]);
      expect(state.avatar).toBeNull();
    },
  );
  it('does not give a single-photo request the bulk 260 MiB allowance', async () => {
    const user = await register();
    const response = await post('/avatar', user.accessToken, { padding: 'x'.repeat(9 * 1024 * 1024) }).expect(
      413,
    );
    expect(response.body.message).toContain('fazla büyük');
    expect((await get('/state', user.accessToken)).body.credits).toBe(100);
  });
  it('does not echo malformed JSON bytes in parser errors', async () => {
    const response = await request(runtime.app.getHttpServer())
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"PRIVATE_BODY_CANARY": invalid}')
      .expect(400);
    expect(response.body.message).toContain('okunamadı');
    expect(JSON.stringify(response.body)).not.toContain('PRIVATE_BODY_CANARY');
  });
});
describe('authentication and private ownership', () => {
  it.each(['new', 'failed'] as const)(
    'checks avatar credits before writing a %s source photo',
    async (kind) => {
      const user = await register();
      const photo = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#336699' } })
        .png()
        .toBuffer();
      if (kind === 'failed') {
        const created = await runtime.domain.avatar(user.user.id, { useMock: true });
        await runtime.repo.transact((state) => {
          state.avatars.find((avatar) => avatar.id === created.avatar.id)!.processingStatus = 'FAILED';
          state.jobs.find((job) => job.id === created.job!.id)!.status = 'FAILED';
        });
      }
      await runtime.repo.transact((state) => {
        state.users.find((value) => value.id === user.user.id)!.credits = 4;
      });
      const before = await runtime.domain.state(user.user.id);
      const put = vi.spyOn(runtime.storage, 'put');
      try {
        await post('/avatar', user.accessToken, {
          image: { base64: photo.toString('base64'), mimeType: 'image/png' },
        }).expect(409);
        expect(put).not.toHaveBeenCalled();
        expect(await runtime.domain.state(user.user.id)).toEqual(before);
      } finally {
        put.mockRestore();
      }
    },
  );
  it('reserves credits for the whole bulk request before storing any source photo', async () => {
    const user = await register();
    await runtime.domain.seed(user.user.id);
    await runtime.repo.transact((state) => {
      state.users.find((value) => value.id === user.user.id)!.credits = 1;
    });
    const photos = await Promise.all(
      ['#336699', '#993366'].map((background) =>
        sharp({ create: { width: 32, height: 32, channels: 3, background } })
          .png()
          .toBuffer(),
      ),
    );
    const before = await runtime.domain.state(user.user.id);
    const put = vi.spyOn(runtime.storage, 'put');
    try {
      await post('/wardrobe/bulk', user.accessToken, {
        items: photos.map((photo) => ({
          category: 'TOP',
          image: { base64: photo.toString('base64'), mimeType: 'image/png' },
        })),
      }).expect(409);
      expect(put).not.toHaveBeenCalled();
      expect(await runtime.domain.state(user.user.id)).toEqual(before);
    } finally {
      put.mockRestore();
    }
  });
  it('reserves only one credit and one source photo for duplicate entries within the same batch', async () => {
    const user = await register();
    await runtime.domain.seed(user.user.id);
    await runtime.repo.transact((state) => {
      state.users.find((value) => value.id === user.user.id)!.credits = 1;
    });
    const photo = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#336699' } })
      .png()
      .toBuffer();
    const input = { category: 'TOP', image: { base64: photo.toString('base64'), mimeType: 'image/png' } };
    const put = vi.spyOn(runtime.storage, 'put');
    try {
      const result = await post('/wardrobe/bulk', user.accessToken, { items: [input, input] }).expect(201);
      expect(result.body.items[0].id).toBe(result.body.items[1].id);
      expect(put).toHaveBeenCalledTimes(1);
      const after = await runtime.domain.state(user.user.id);
      expect(after.credits).toBe(0);
      expect(after.jobs).toHaveLength(1);
    } finally {
      put.mockRestore();
    }
  });
  it('stores and updates owned avatar/item reviews while keeping credits, assets and jobs unchanged', async () => {
    const owner = await register();
    const other = await register('review-other@example.test');
    await post('/demo/seed', owner.accessToken).expect(201);
    const before = (await get('/state', owner.accessToken)).body;
    for (const [kind, target] of [
      ['avatar', before.avatar],
      ['item', before.items[0]],
    ] as const) {
      const path = `/preparation-reviews/${kind}/${target.id}`;
      await request(runtime.app.getHttpServer()).patch(path).send({ verdict: 'accepted' }).expect(401);
      await request(runtime.app.getHttpServer())
        .patch(path)
        .auth(other.accessToken, { type: 'bearer' })
        .send({ verdict: 'accepted' })
        .expect(404);
      await request(runtime.app.getHttpServer())
        .patch(path)
        .auth(owner.accessToken, { type: 'bearer' })
        .send({ verdict: 'needs_work', note: '  Kenar taşması  ' })
        .expect(200);
      await request(runtime.app.getHttpServer())
        .patch(path)
        .auth(owner.accessToken, { type: 'bearer' })
        .send({ verdict: 'accepted', note: 'Kontrol edildi.' })
        .expect(200);
    }
    const after = (await get('/state', owner.accessToken)).body;
    expect(after.avatar.qualityReview).toMatchObject({ verdict: 'accepted', note: 'Kontrol edildi.' });
    expect(after.items[0].qualityReview).toMatchObject({ verdict: 'accepted', note: 'Kontrol edildi.' });
    expect(after.avatar.assetUrl).toBe(before.avatar.assetUrl);
    expect(after.items[0].processedAsset).toBe(before.items[0].processedAsset);
    expect(after.credits).toBe(before.credits);
    expect(after.jobs).toEqual(before.jobs);
    expect(provider.count).toBe(0);
  });
  it('rejects unready/deleted targets, invalid kinds and spoofed review timestamps', async () => {
    const owner = await register();
    await post('/demo/seed', owner.accessToken).expect(201);
    const batch = (
      await post('/wardrobe/bulk', owner.accessToken, { items: [{ useMock: true, category: 'TOP' }] })
    ).body;
    const path = `/preparation-reviews/item/${batch.items[0].id}`;
    const patch = (url: string, body: object) =>
      request(runtime.app.getHttpServer()).patch(url).auth(owner.accessToken, { type: 'bearer' }).send(body);
    await patch(path, { verdict: 'accepted' }).expect(409);
    await patch(path, { verdict: 'accepted', reviewedAt: 'forged' }).expect(400);
    await patch(path, { verdict: 'accepted', note: 'x'.repeat(601) }).expect(400);
    await patch(path.replace('/item/', '/invalid/'), { verdict: 'accepted' }).expect(400);
    await runtime.domain.deleteItem(owner.user.id, batch.items[0].id);
    await patch(path, { verdict: 'accepted' }).expect(404);
  });
  it('registers, hashes passwords, logs in, validates input and rejects duplicates', async () => {
    const session = await register();
    expect(session).not.toHaveProperty('passwordHash');
    expect(session.user).not.toHaveProperty('passwordHash');
    await request(runtime.app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'a@example.test', password: 'Examplepass123' })
      .expect(201);
    await request(runtime.app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'a@example.test', password: 'wrong-pass' })
      .expect(401);
    await request(runtime.app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'a@example.test', password: 'Examplepass123' })
      .expect(409);
    await request(runtime.app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'invalid', password: 'x' })
      .expect(400);
    await request(runtime.app.getHttpServer()).get('/state').expect(401);
    const stored = await runtime.repo.read((s) => s.users[0]);
    expect(stored.passwordHash).not.toBe('Examplepass123');
  });
  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const a = await register();
    const b = await request(runtime.app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: a.refreshToken })
      .expect(201);
    await request(runtime.app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: a.refreshToken })
      .expect(401);
    await request(runtime.app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: b.body.refreshToken })
      .expect(401);
  });
  it('prevents cross-account asset access, mutations and outfit references', async () => {
    const a = await register(),
      b = await register('b@example.test');
    await post('/demo/seed', a.accessToken).expect(201);
    const state = (await get('/state', a.accessToken)).body;
    const item = state.items[0] as Item;
    await get(item.processedAsset, a.accessToken).expect(200);
    await get(item.processedAsset, b.accessToken).expect(404);
    await request(runtime.app.getHttpServer())
      .patch(`/wardrobe/${item.id}`)
      .auth(b.accessToken, { type: 'bearer' })
      .send({ name: 'intrusion' })
      .expect(404);
    await post('/outfits', b.accessToken, { name: 'bad', topId: item.id }).expect(404);
    expect((await get('/state', b.accessToken)).body.items).toHaveLength(0);
  });
});
describe('preparation pipeline and asset reuse', () => {
  it('creates one avatar job, persists across restart, and charges once', async () => {
    const a = await register();
    const one = (await post('/avatar', a.accessToken, { useMock: true })).body;
    const two = (await post('/avatar', a.accessToken, { useMock: true })).body;
    expect(two.job.id).toBe(one.job.id);
    await runtime.jobs.process(one.job.id);
    expect((await get('/state', a.accessToken)).body.avatar.processingStatus).toBe('READY');
    expect((await get('/state', a.accessToken)).body.credits).toBe(95);
    await runtime.close();
    runtime = await createApp({
      repository: new FileRepository(join(dir, 'db.json')),
      storage: new LocalStorageProvider(join(dir, 'assets')),
      secret,
      startWorker: false,
      logger: false,
    });
    expect((await get('/state', a.accessToken)).body.avatar.processingStatus).toBe('READY');
  });
  it('supports 30 uploads, validates photos and deduplicates repeated content', async () => {
    const a = await register();
    await post('/demo/seed', a.accessToken);
    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#668855' } })
      .png()
      .toBuffer();
    const image = { base64: png.toString('base64'), mimeType: 'image/png' };
    const batch = (
      await post('/wardrobe/bulk', a.accessToken, {
        items: Array.from({ length: 30 }, () => ({ image, category: 'TOP' })),
      }).expect(201)
    ).body;
    expect(new Set(batch.items.map((i: Item) => i.id)).size).toBe(1);
    const state = (await get('/state', a.accessToken)).body;
    expect(state.credits).toBe(99);
    await runtime.jobs.process(batch.jobs[0].id);
    await runtime.jobs.process(batch.jobs[0].id);
    expect(provider.count).toBe(1);
    await post('/wardrobe/bulk', a.accessToken, {
      items: Array.from({ length: 31 }, () => ({ useMock: true })),
    }).expect(400);
    await post('/wardrobe/bulk', a.accessToken, {
      items: [
        { image, category: 'BOTTOM' },
        { image, category: 'SHOES' },
        { image: { base64: Buffer.from('<script>test</script>').toString('base64'), mimeType: 'image/png' } },
      ],
    }).expect(400);
    // Even a late invalid photo leaves no partially imported items or debited credits.
    const afterInvalid = (await get('/state', a.accessToken)).body;
    expect(afterInvalid.items).toHaveLength(state.items.length);
    expect(afterInvalid.jobs).toHaveLength(state.jobs.length);
    expect(afterInvalid.credits).toBe(99);
  });
  it('refunds failed jobs and retries without duplicated READY processing', async () => {
    const a = await register();
    await post('/demo/seed', a.accessToken);
    provider.fail = true;
    const { jobs } = (
      await post('/wardrobe/bulk', a.accessToken, { items: [{ useMock: true, category: 'TOP' }] })
    ).body;
    await runtime.jobs.process(jobs[0].id);
    expect((await get('/state', a.accessToken)).body.credits).toBe(100);
    provider.fail = false;
    await post(`/jobs/${jobs[0].id}/retry`, a.accessToken).expect(201);
    await runtime.jobs.process(jobs[0].id);
    await post(`/jobs/${jobs[0].id}/retry`, a.accessToken);
    await runtime.jobs.process(jobs[0].id);
    const state = (await get('/state', a.accessToken)).body;
    expect(state.credits).toBe(99);
    expect(state.jobs[0].status).toBe('READY');
    expect(provider.count).toBe(2);
  });
  it('moves a processed wishlist item without regeneration or duplicate debit', async () => {
    const a = await register();
    await post('/demo/seed', a.accessToken);
    const item = (
      await post('/wishlist', a.accessToken, { useMock: true, name: 'Wishlist', category: 'TOP' })
    ).body;
    const job = (await post(`/wishlist/${item.id}/try-on`, a.accessToken)).body.job;
    await runtime.jobs.process(job.id);
    const ready = (await post(`/wishlist/${item.id}/try-on`, a.accessToken)).body.item;
    await post(`/wishlist/${item.id}/move-to-wardrobe`, a.accessToken);
    await post(`/wishlist/${item.id}/move-to-wardrobe`, a.accessToken);
    const state = (await get('/state', a.accessToken)).body;
    expect(state.wishlist).toHaveLength(0);
    expect(state.items.find((i: Item) => i.id === item.id).processedAsset).toBe(ready.processedAsset);
    expect(provider.count).toBe(1);
    expect(state.credits).toBe(99);
  });
});
describe('outfit-dependent features', () => {
  it('saves layers, plans/lookbooks, unique packing, wear metrics and zero AI recommendations', async () => {
    const a = await register();
    await post('/demo/seed', a.accessToken);
    const items = (await get('/state', a.accessToken)).body.items as Item[];
    const selection = {
      topId: items.find((i) => i.category === 'TOP')!.id,
      bottomId: items.find((i) => i.category === 'BOTTOM')!.id,
      shoesId: items.find((i) => i.category === 'SHOES')!.id,
      glassesId: null,
    };
    const outfit = (await post('/outfits', a.accessToken, { ...selection, name: 'Test outfit' })).body;
    expect(outfit).toMatchObject(selection);
    await post('/lookbooks', a.accessToken, { name: 'Work', outfitIds: [outfit.id] }).expect(201);
    await post('/planner', a.accessToken, {
      outfitId: outfit.id,
      date: '2026-10-01',
      title: 'Dinner',
    }).expect(201);
    const trip = (
      await post('/trips', a.accessToken, {
        name: 'Istanbul',
        destination: 'Istanbul',
        startDate: '2026-10-01',
        endDate: '2026-10-03',
        outfits: [
          { date: '2026-10-01', outfitId: outfit.id },
          { date: '2026-10-02', outfitId: outfit.id },
        ],
      })
    ).body;
    expect(trip.packingItems).toHaveLength(3);
    await post('/wear-logs', a.accessToken, { outfitId: outfit.id }).expect(201);
    await post('/wear-logs', a.accessToken, { outfitId: outfit.id }).expect(201);
    expect((await get('/analytics', a.accessToken)).body.wearCount).toBe(1);
    await post('/recommendations', a.accessToken, { strategy: 'weather', temperature: 8 }).expect(201);
    expect(provider.count).toBe(0);
    expect((await get('/state', a.accessToken)).body.credits).toBe(100);
    await request(runtime.app.getHttpServer())
      .delete(`/wardrobe/${selection.topId}`)
      .auth(a.accessToken, { type: 'bearer' })
      .expect(200);
    const final = (await get('/state', a.accessToken)).body;
    expect(final.outfits[0].topId).toBeNull();
    expect(final.trips[0].packingItems).toHaveLength(2);
  });
});

describe('mobile client with real HTTP API', () => {
  it('authenticates, caches private vectors, saves a selection and swipes offline after cache eviction', async () => {
    await runtime.app.listen(0, '127.0.0.1');
    let tokens: TokenPair | null = null;
    const client = new ApiClient(await runtime.app.getUrl(), {
      read: async () => tokens,
      write: async (value) => {
        tokens = value;
      },
    });
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
      removeItem: (key: string) => {
        values.delete(key);
      },
    };
    const store = createAppStore(storage, client);
    await store.getState().register('mobile@example.test', 'Examplepass123', 'Mobile Test');
    expect(store.getState().error).toBeNull();
    await store.getState().seedAccount();
    expect(store.getState().error).toBeNull();
    expect(store.getState().items).toHaveLength(18);
    for (const item of store.getState().items) expect(readPreparedSvg(item.processedAsset)).toContain('<svg');
    expect(readPreparedSvg(store.getState().avatar!.assetUrl)).toContain('<svg');
    store.getState().shuffle();
    const selection = { ...store.getState().selection };
    const id = await store.getState().saveOutfit('HTTP integration look');
    expect(store.getState().error).toBeNull();
    expect(id).toBeTruthy();
    expect(store.getState().outfits.find((outfit) => outfit.id === id)).toMatchObject(selection);
    const credits = store.getState().credits;
    clearPreparedAssets();
    const resumed = createAppStore(storage);
    const network = vi.spyOn(globalThis, 'fetch');
    try {
      for (let i = 0; i < 100; i++) resumed.getState().cycle('TOP', 1);
      for (const item of resumed.getState().items)
        expect(readPreparedSvg(item.processedAsset)).toContain('<svg');
      expect(resumed.getState().credits).toBe(credits);
      expect(network).not.toHaveBeenCalled();
      expect(provider.count).toBe(0);
    } finally {
      network.mockRestore();
    }
  });
});
