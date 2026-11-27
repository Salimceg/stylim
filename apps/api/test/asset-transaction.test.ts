import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { mkdtemp, readdir, rm, mkdir, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { createApp } from '../src/app';
import { FileRepository, type Repository } from '../src/repository';
import { LocalStorageProvider, storeAsset } from '../src/storage';
import { MockAIProvider } from '../src/providers';
import { withAssetTransaction } from '../src/asset-transaction';

let dir: string;
let runtime: Awaited<ReturnType<typeof createApp>>;
let storage: LocalStorageProvider;
let ownerId: string;
let warn: ReturnType<typeof vi.spyOn>;
const files = async () => (await readdir(join(dir, 'assets'))).sort();
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'stylim-asset-rollback-'));
  storage = new LocalStorageProvider(join(dir, 'assets'));
  runtime = await createApp({
    repository: new FileRepository(join(dir, 'db.json')),
    storage,
    secret: new TextEncoder().encode('asset-transaction-test-only-secret-32'),
    provider: new MockAIProvider(),
    startWorker: false,
    logger: false,
  });
  ownerId = (
    await runtime.auth.register({ email: 'rollback@example.test', password: 'Fixture-password-123' })
  ).user.id;
  warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  vi.stubEnv('MOCK_PROCESSING_MS', '0');
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await runtime.close();
  await rm(dir, { recursive: true, force: true });
});
async function photo() {
  return {
    base64: (
      await sharp({ create: { width: 32, height: 32, channels: 3, background: '#8899aa' } })
        .png()
        .toBuffer()
    ).toString('base64'),
    mimeType: 'image/png' as const,
  };
}
function failWrite(number: number, afterWrite = false) {
  const put = storage.put.bind(storage);
  let writes = 0;
  vi.spyOn(storage, 'put').mockImplementation(async (key, bytes, mime) => {
    writes++;
    if (writes === number && !afterWrite) throw new Error('PRIVATE_STORAGE_PATH_CANARY');
    await put(key, bytes, mime);
    if (writes === number) throw new Error('PRIVATE_STORAGE_PATH_CANARY');
  });
}
describe('transactional asset failure cleanup', () => {
  it('cleans partial bulk sources while preserving all existing assets, credits and jobs', async () => {
    await runtime.domain.seed(ownerId);
    const before = await runtime.repo.read((state) => state);
    const kept = await files();
    failWrite(2, true);
    const image = await photo();
    await expect(
      runtime.domain.bulk(ownerId, {
        items: [
          { image, category: 'TOP' },
          { image, category: 'BOTTOM' },
        ],
      }),
    ).rejects.toThrow('Görsel kaydedilemedi');
    expect(await files()).toEqual(kept);
    expect(await runtime.repo.read((state) => state)).toEqual(before);
  });
  it.each(['avatar', 'wishlist'] as const)(
    'cleans an uncommitted %s source even if storage wrote before rejecting',
    async (kind) => {
      failWrite(1, true);
      const before = await runtime.repo.read((state) => state);
      const input = { image: await photo() };
      await expect(
        kind === 'avatar' ? runtime.domain.avatar(ownerId, input) : runtime.domain.wishlist(ownerId, input),
      ).rejects.toThrow('Görsel kaydedilemedi');
      expect(await files()).toEqual([]);
      expect(await runtime.repo.read((state) => state)).toEqual(before);
    },
  );
  it('cleans a partly written demo collection without deleting another account assets', async () => {
    const other = await runtime.auth.register({
      email: 'other@example.test',
      password: 'Fixture-password-123',
    });
    await runtime.domain.seed(other.user.id);
    const kept = await files();
    const before = await runtime.repo.read((state) => state);
    failWrite(4);
    await expect(runtime.domain.seed(ownerId)).rejects.toThrow('Görsel kaydedilemedi');
    expect(await files()).toEqual(kept);
    expect(await runtime.repo.read((state) => state)).toEqual(before);
  });
  it('cleans generated layers on thumbnail write failure and refunds the job once', async () => {
    await runtime.domain.seed(ownerId);
    const image = await photo();
    const uploaded = await runtime.domain.bulk(ownerId, { items: [{ image, category: 'TOP' }] });
    const kept = await files();
    failWrite(2, true);
    await runtime.jobs.process(uploaded.jobs[0].id);
    const state = await runtime.domain.state(ownerId);
    expect(state.items.find((item) => item.id === uploaded.items[0].id)).toMatchObject({
      processingStatus: 'FAILED',
      processedAsset: '',
      thumbnail: '',
    });
    expect(state.jobs[0]).toMatchObject({ status: 'FAILED', refunded: true });
    expect(state.jobs[0].error).not.toContain('PRIVATE_STORAGE_PATH_CANARY');
    expect(state.credits).toBe(100);
    expect(await files()).toEqual(kept);
    await runtime.jobs.process(uploaded.jobs[0].id);
    expect((await runtime.domain.state(ownerId)).credits).toBe(100);
    vi.mocked(storage.put).mockRestore();
    await runtime.jobs.retry(ownerId, uploaded.jobs[0].id);
    await runtime.jobs.process(uploaded.jobs[0].id);
    const retried = await runtime.domain.state(ownerId);
    expect(retried.jobs[0].status).toBe('READY');
    expect(retried.credits).toBe(99);
    expect(await files()).toHaveLength(kept.length + 2);
  });
  it('removes new files when the database refuses to commit', async () => {
    const broken: Repository = {
      read: runtime.repo.read.bind(runtime.repo),
      close: async () => {},
      transact: async (operation) => {
        await operation(await runtime.repo.read((state) => state));
        throw new Error('Commit failed');
      },
    };
    await expect(
      withAssetTransaction(broken, storage, async (state, writes) =>
        storeAsset(writes, state, ownerId, Buffer.from('private'), 'image/png'),
      ),
    ).rejects.toThrow('Commit failed');
    expect(await files()).toEqual([]);
  });
  it('keeps committed assets when the commit acknowledgement is lost', async () => {
    const uncertain: Repository = {
      read: runtime.repo.read.bind(runtime.repo),
      close: async () => {},
      transact: async (operation) => {
        await runtime.repo.transact(operation);
        throw new Error('Commit acknowledgement lost');
      },
    };
    await expect(
      withAssetTransaction(uncertain, storage, async (state, writes) =>
        storeAsset(writes, state, ownerId, Buffer.from('private'), 'image/png'),
      ),
    ).rejects.toThrow('acknowledgement');
    const asset = (await runtime.repo.read((state) => state.assets))[0]!;
    expect(await storage.get(asset.key)).toEqual(Buffer.from('private'));
    expect(await files()).toEqual([asset.key]);
  });
  it('leaves files untouched if database references cannot be checked, and logs no private details', async () => {
    const unreadable: Repository = {
      read: async () => {
        throw new Error('PRIVATE_DB_CANARY');
      },
      close: async () => {},
      transact: async (operation) => {
        await operation(await runtime.repo.read((state) => state));
        throw new Error('Commit failed');
      },
    };
    await expect(
      withAssetTransaction(unreadable, storage, async (state, writes) =>
        storeAsset(writes, state, ownerId, Buffer.from('private'), 'image/png'),
      ),
    ).rejects.toThrow('Commit failed');
    expect(await files()).toHaveLength(1);
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('PRIVATE_DB_CANARY');
  });
  it('preserves the original error when cleanup fails and logs a sanitized warning', async () => {
    vi.spyOn(storage, 'remove').mockRejectedValue(new Error('PRIVATE_DELETE_CANARY'));
    await expect(
      withAssetTransaction(runtime.repo, storage, async (state, writes) => {
        await storeAsset(writes, state, ownerId, Buffer.from('private'), 'image/png');
        throw new Error('Original transaction failure');
      }),
    ).rejects.toThrow('Original transaction failure');
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('PRIVATE_DELETE_CANARY');
    expect(await runtime.repo.read((state) => state.assets)).toEqual([]);
  });
  it('publishes complete local files, removes failed temporary files, and restricts deletion to valid keys', async () => {
    const key = randomUUID();
    await storage.put(key, Buffer.from('complete'), 'image/png');
    expect(await storage.get(key)).toEqual(Buffer.from('complete'));
    expect((await stat(join(dir, 'assets', key))).mode & 0o777).toBe(0o600);
    const blocked = randomUUID();
    await mkdir(join(dir, 'assets', blocked));
    await expect(storage.put(blocked, Buffer.from('failure'), 'image/png')).rejects.toThrow();
    expect((await files()).some((name) => name.includes('.tmp-'))).toBe(false);
    await expect(storage.remove('../outside')).rejects.toThrow('Invalid storage key');
    await storage.remove(key);
    await storage.remove(key);
    expect(await files()).toEqual([blocked]);
  });
});
