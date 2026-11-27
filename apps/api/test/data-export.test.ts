import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app';
import { FileRepository } from '../src/repository';
import { LocalStorageProvider } from '../src/storage';
import { MockAIProvider } from '../src/providers';
let dir: string;
let runtime: Awaited<ReturnType<typeof createApp>>;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'stylim-export-'));
  runtime = await createApp({
    repository: new FileRepository(join(dir, 'db.json')),
    storage: new LocalStorageProvider(join(dir, 'assets')),
    secret: new TextEncoder().encode('export-test-only-secret-with-32-characters'),
    provider: new MockAIProvider(),
    startWorker: false,
    logger: false,
  });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await runtime.close();
  await rm(dir, { recursive: true, force: true });
});
describe('private record export endpoint', () => {
  it('requires a valid session', async () => {
    await request(runtime.app.getHttpServer()).get('/account/export').expect(401);
    await request(runtime.app.getHttpServer())
      .get('/account/export')
      .auth('invalid', { type: 'bearer' })
      .expect(401);
  });
  it('exports only owned metadata and preserved history without reading images or changing any records', async () => {
    const owner = await runtime.auth.register({ email: 'export@example.test', password: 'Test-export-123' });
    const other = await runtime.auth.register({
      email: 'FOREIGN_CANARY@example.test',
      password: 'Test-export-456',
    });
    await runtime.domain.seed(owner.user.id);
    await runtime.domain.seed(other.user.id);
    const snapshot = await runtime.domain.state(owner.user.id);
    const item = snapshot.items[0];
    const outfit = await runtime.domain.createOutfit(owner.user.id, {
      name: 'Dışa aktarılacak kombin',
      topId: item.id,
    });
    await runtime.domain.wear(owner.user.id, { outfitId: outfit.id });
    await runtime.domain.deleteItem(owner.user.id, item.id);
    const before = await runtime.repo.read((state) => state);
    const read = vi.spyOn(runtime.storage, 'get');
    const put = vi.spyOn(runtime.storage, 'put');
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await request(runtime.app.getHttpServer())
        .get(`/account/export?userId=${other.user.id}`)
        .auth(owner.accessToken, { type: 'bearer' })
        .expect(200);
      expect(result.headers['cache-control']).toBe('no-store');
      expect(result.headers['content-disposition']).toMatch(
        /^attachment; filename="stylim-kayitlar-.*\.json"$/,
      );
      expect(result.body.account).toMatchObject({ id: owner.user.id, email: owner.user.email });
      expect(result.body.wardrobe).toHaveLength(18);
      expect(result.body.wardrobe.find((entry: { id: string }) => entry.id === item.id)).toHaveProperty(
        'deletedAt',
      );
      expect(result.body.wearLogs[0].itemIds).toContain(item.id);
      expect(JSON.stringify(result.body)).not.toMatch(
        /FOREIGN_CANARY|passwordHash|refreshToken|tokenHash|assetUrl|processedAsset|originalImage|\/assets\//,
      );
      expect(result.body.credits.balance).toBe(100);
    }
    expect(read).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
    expect(await runtime.repo.read((state) => state)).toEqual(before);
  });
});
