import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { DomainService } from '../src/domain';
import { JobService } from '../src/jobs';
import { FileRepository } from '../src/repository';
import { LocalStorageProvider, type StorageProvider } from '../src/storage';
import { MockAIProvider, type ProviderCapabilities } from '../src/providers';
import type { Item } from '../src/models';

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
class RecordingExternalProvider extends MockAIProvider {
  override readonly capabilities: ProviderCapabilities = {
    ...new MockAIProvider().capabilities,
    aiProvider: 'openai',
    externalProcessing: true,
    requiresPhoto: true,
  };
  calls = 0;
  override async processGarment(item: Item) {
    this.calls++;
    return super.processGarment(item);
  }
}
class ControlledProvider extends MockAIProvider {
  readonly entered = signal();
  readonly release = signal();
  override async processGarment(item: Item) {
    this.entered.resolve();
    await this.release.promise;
    return super.processGarment(item);
  }
}
class PausedReadStorage implements StorageProvider {
  readonly entered = signal();
  readonly release = signal();
  pausedKey?: string;
  constructor(private readonly delegate: StorageProvider) {}
  put(key: string, data: Buffer, mimeType: string) {
    return this.delegate.put(key, data, mimeType);
  }
  async get(key: string) {
    if (key === this.pausedKey) {
      this.entered.resolve();
      await this.release.promise;
    }
    return this.delegate.get(key);
  }
}
let directory: string;
let repository: FileRepository;
let storage: LocalStorageProvider;
let domain: DomainService;
let image: { base64: string; mimeType: 'image/png' };
const userId = 'processing-review-owner';
beforeEach(async () => {
  vi.stubEnv('MOCK_PROCESSING_MS', '0');
  directory = await mkdtemp(join(tmpdir(), 'stylim-processing-review-'));
  repository = new FileRepository(join(directory, 'database.json'));
  storage = new LocalStorageProvider(join(directory, 'assets'));
  domain = new DomainService(repository, storage);
  await repository.transact((state) => {
    state.users.push({
      id: userId,
      email: 'processing-review@example.test',
      name: 'Review',
      passwordHash: 'not-a-login',
      credits: 100,
      createdAt: new Date().toISOString(),
    });
  });
  await domain.seed(userId);
  const pixels = await sharp({ create: { width: 24, height: 24, channels: 3, background: '#326e4f' } })
    .png()
    .toBuffer();
  image = { base64: pixels.toString('base64'), mimeType: 'image/png' };
});
afterEach(async () => {
  await repository.close();
  await rm(directory, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

/** These tests never call a paid provider; recording fakes expose privacy and preparation races. */
describe('provider changes and preparation race regressions', () => {
  it('charges concurrent retries once and refunds each failed attempt exactly once', async () => {
    const batch = await domain.bulk(userId, { items: [{ image, category: 'TOP' }] });
    const id = batch.jobs[0].id;
    const provider = new MockAIProvider();
    const calls = vi.spyOn(provider, 'processGarment').mockRejectedValue(new Error('Fixture failure'));
    const worker = new JobService(repository, storage, provider);
    await worker.process(id);
    await worker.process(id);
    expect((await domain.state(userId)).credits).toBe(100);
    await Promise.all([worker.retry(userId, id), worker.retry(userId, id)]);
    expect((await domain.state(userId)).credits).toBe(99);
    await Promise.all([worker.process(id), worker.process(id)]);
    const state = await domain.state(userId);
    expect(state.credits).toBe(100);
    expect(state.jobs.find((job) => job.id === id)).toMatchObject({ status: 'FAILED', attempts: 2 });
    expect(calls).toHaveBeenCalledTimes(2);
    const ledger = await repository.read((s) => s.credits.filter((entry) => entry.jobId === id));
    expect(ledger.filter((entry) => entry.reason === 'RETRY')).toHaveLength(1);
    expect(ledger.filter((entry) => entry.reason === 'REFUND')).toHaveLength(2);
  });

  it('preserves metadata edited while preparation is running without another job or debit', async () => {
    const batch = await domain.bulk(userId, { items: [{ image, category: 'TOP' }] });
    const provider = new ControlledProvider();
    const processing = new JobService(repository, storage, provider).process(batch.jobs[0].id);
    await provider.entered.promise;
    try {
      await domain.patchItem(userId, batch.items[0].id, {
        name: 'Düzenlenen parça',
        colors: ['blue'],
        subcategory: 'SHIRT',
        pattern: 'striped',
        fit: 'relaxed',
      });
    } finally {
      provider.release.resolve();
      await processing;
    }
    const state = await domain.state(userId);
    expect(state.items.find((item) => item.id === batch.items[0].id)).toMatchObject({
      name: 'Düzenlenen parça',
      colors: ['blue'],
      subcategory: 'SHIRT',
      pattern: 'striped',
      fit: 'relaxed',
      processingStatus: 'READY',
    });
    expect(state.jobs).toHaveLength(1);
    expect(state.jobs[0].status).toBe('READY');
    expect(state.credits).toBe(99);
  });
  it('does not send a queued photo uploaded in mock mode to a newly enabled external provider', async () => {
    const batch = await domain.bulk(userId, { items: [{ image, category: 'TOP' }] });
    const provider = new RecordingExternalProvider();
    await new JobService(repository, storage, provider).process(batch.jobs[0].id);
    expect(provider.calls).toBe(0);
    const state = await domain.state(userId);
    expect(state.jobs[0].status).toBe('FAILED');
    expect(state.credits).toBe(100);
  });

  it('rejects a retry under a different provider without debiting credits', async () => {
    const failing = new MockAIProvider();
    vi.spyOn(failing, 'processGarment').mockRejectedValue(new Error('Mock preparation failed'));
    const batch = await domain.bulk(userId, { items: [{ image, category: 'TOP' }] });
    await new JobService(repository, storage, failing).process(batch.jobs[0].id);
    const provider = new RecordingExternalProvider();
    await expect(
      new JobService(repository, storage, provider).retry(userId, batch.jobs[0].id),
    ).rejects.toThrow();
    expect((await domain.state(userId)).credits).toBe(100);
    expect(provider.calls).toBe(0);
  });

  it('requires new consent before preparing a wishlist photo originally saved in mock mode', async () => {
    const item = await domain.wishlist(userId, { image, category: 'TOP' });
    const provider = new RecordingExternalProvider();
    const externalDomain = new DomainService(repository, storage, provider.capabilities);
    await expect(externalDomain.tryWishlist(userId, item.id)).rejects.toThrow();
    expect((await domain.state(userId)).jobs).toHaveLength(0);
    expect((await domain.state(userId)).credits).toBe(100);
  });

  it('does not permit changing category while its old category layer is being prepared', async () => {
    const batch = await domain.bulk(userId, { items: [{ image, category: 'TOP' }] });
    const provider = new ControlledProvider();
    const processing = new JobService(repository, storage, provider).process(batch.jobs[0].id);
    await provider.entered.promise;
    try {
      await expect(domain.patchItem(userId, batch.items[0].id, { category: 'BOTTOM' })).rejects.toThrow();
    } finally {
      provider.release.resolve();
      await processing;
    }
    expect((await domain.state(userId)).items.find((item) => item.id === batch.items[0].id)?.category).toBe(
      'TOP',
    );
  });

  it('rechecks deletion after reading photos and before invoking a paid provider', async () => {
    const provider = new RecordingExternalProvider();
    const controlledStorage = new PausedReadStorage(storage);
    const externalDomain = new DomainService(repository, controlledStorage, provider.capabilities);
    const batch = await externalDomain.bulk(userId, {
      items: [{ image, category: 'TOP', externalProcessingConsent: true }],
    });
    controlledStorage.pausedKey = batch.items[0].originalImage!.split('/').at(-1);
    const processing = new JobService(repository, controlledStorage, provider).process(batch.jobs[0].id);
    await controlledStorage.entered.promise;
    try {
      await externalDomain.deleteItem(userId, batch.items[0].id);
    } finally {
      controlledStorage.release.resolve();
      await processing;
    }
    expect(provider.calls).toBe(0);
    expect((await domain.state(userId)).credits).toBe(100);
  });

  it('recovers a consent-blocked avatar when its owner explicitly uploads a new consented photo', async () => {
    const secondUserId = 'avatar-recovery-owner';
    await repository.transact((state) => {
      state.users.push({
        id: secondUserId,
        email: 'avatar-recovery@example.test',
        name: 'Recovery',
        passwordHash: 'not-a-login',
        credits: 100,
        createdAt: new Date().toISOString(),
      });
    });
    const old = await domain.avatar(secondUserId, { image });
    const provider = new RecordingExternalProvider();
    const worker = new JobService(repository, storage, provider);
    await worker.process(old.job!.id);
    const externalDomain = new DomainService(repository, storage, provider.capabilities);
    const retried = await externalDomain.avatar(secondUserId, { image, externalProcessingConsent: true });
    expect(retried.avatar.processingStatus).toBe('QUEUED');
    expect(retried.job?.id).not.toBe(old.job!.id);
    await worker.process(retried.job!.id);
    expect((await externalDomain.state(secondUserId)).avatar?.processingStatus).toBe('READY');
  });

  it('recovers a consent-blocked duplicate garment after an explicit consented re-upload', async () => {
    const old = await domain.bulk(userId, { items: [{ image, category: 'TOP' }] });
    const provider = new RecordingExternalProvider();
    const worker = new JobService(repository, storage, provider);
    await worker.process(old.jobs[0].id);
    const externalDomain = new DomainService(repository, storage, provider.capabilities);
    const reuploaded = await externalDomain.bulk(userId, {
      items: [{ image, category: 'TOP', externalProcessingConsent: true }],
    });
    expect(reuploaded.items[0].processingStatus).toBe('QUEUED');
    expect(reuploaded.jobs[0].id).not.toBe(old.jobs[0].id);
    await worker.process(reuploaded.jobs[0].id);
    expect(provider.calls).toBe(1);
    expect((await externalDomain.state(userId)).credits).toBe(99);
  });

  it.each(['QUEUED', 'READY', 'FAILED'] as const)(
    'does not retry a superseded failed job when the replacement is %s',
    async (replacementStatus) => {
      const provider = new RecordingExternalProvider();
      const calls = vi.spyOn(provider, 'processGarment');
      const externalDomain = new DomainService(repository, storage, provider.capabilities);
      const worker = new JobService(repository, storage, provider);
      const input = { items: [{ image, category: 'TOP', externalProcessingConsent: true }] };
      calls.mockRejectedValueOnce(new Error('Initial preparation failed'));
      const original = await externalDomain.bulk(userId, input);
      await worker.process(original.jobs[0].id);
      expect((await externalDomain.state(userId)).credits).toBe(100);

      const replacement = await externalDomain.bulk(userId, input);
      expect(replacement.items[0].id).toBe(original.items[0].id);
      expect(replacement.jobs[0].id).not.toBe(original.jobs[0].id);
      if (replacementStatus === 'FAILED') calls.mockRejectedValueOnce(new Error('Replacement failed'));
      if (replacementStatus !== 'QUEUED') await worker.process(replacement.jobs[0].id);
      const before = await externalDomain.state(userId);
      expect(before.jobs.find((job) => job.id === replacement.jobs[0].id)?.status).toBe(replacementStatus);
      const callCount = calls.mock.calls.length;

      await expect(worker.retry(userId, original.jobs[0].id)).rejects.toThrow();
      await worker.process(original.jobs[0].id);
      const after = await externalDomain.state(userId);
      expect(after.credits).toBe(before.credits);
      expect(after.creditTransactions).toEqual(before.creditTransactions);
      expect(after.jobs).toEqual(before.jobs);
      expect(calls).toHaveBeenCalledTimes(callCount);

      if (replacementStatus === 'FAILED') {
        const latestRetry = await worker.retry(userId, replacement.jobs[0].id);
        expect(latestRetry.id).toBe(replacement.jobs[0].id);
        expect(latestRetry.status).toBe('QUEUED');
        expect((await externalDomain.state(userId)).credits).toBe(before.credits - latestRetry.cost);
        await worker.process(latestRetry.id);
        const completed = await externalDomain.state(userId);
        expect(completed.jobs.find((job) => job.id === latestRetry.id)?.status).toBe('READY');
        expect(completed.jobs.some((job) => job.id === original.jobs[0].id)).toBe(false);
        expect(calls).toHaveBeenCalledTimes(callCount + 1);
      }
    },
  );

  it('deduplicates omitted category and explicit TOP for the same photo and canonical avatar', async () => {
    const provider = new RecordingExternalProvider();
    const externalDomain = new DomainService(repository, storage, provider.capabilities);
    const worker = new JobService(repository, storage, provider);
    const automatic = await externalDomain.bulk(userId, {
      items: [{ image, externalProcessingConsent: true }],
    });
    const explicit = await externalDomain.bulk(userId, {
      items: [{ image, category: 'TOP', externalProcessingConsent: true }],
    });
    expect(automatic.items[0].category).toBe('TOP');
    expect(explicit.items[0].id).toBe(automatic.items[0].id);
    expect(explicit.jobs[0].id).toBe(automatic.jobs[0].id);
    await worker.process(automatic.jobs[0].id);
    await worker.process(explicit.jobs[0].id);
    const state = await externalDomain.state(userId);
    expect(state.jobs).toHaveLength(1);
    expect(state.credits).toBe(99);
    expect(state.creditTransactions.filter((transaction) => transaction.amount < 0)).toHaveLength(1);
    expect(provider.calls).toBe(1);
  });

  it('rejects retry of a deleted preparation target before debit or provider invocation', async () => {
    const provider = new RecordingExternalProvider();
    const calls = vi.spyOn(provider, 'processGarment').mockRejectedValueOnce(new Error('Preparation failed'));
    const externalDomain = new DomainService(repository, storage, provider.capabilities);
    const worker = new JobService(repository, storage, provider);
    const batch = await externalDomain.bulk(userId, {
      items: [{ image, category: 'TOP', externalProcessingConsent: true }],
    });
    await worker.process(batch.jobs[0].id);
    await externalDomain.deleteItem(userId, batch.items[0].id);
    const before = await externalDomain.state(userId);
    expect(before.credits).toBe(100);
    await expect(worker.retry(userId, batch.jobs[0].id)).rejects.toThrow();
    await worker.process(batch.jobs[0].id);
    const after = await externalDomain.state(userId);
    expect(after.credits).toBe(before.credits);
    expect(after.creditTransactions).toEqual(before.creditTransactions);
    expect(after.jobs).toEqual(before.jobs);
    expect(calls).toHaveBeenCalledTimes(1);
  });
});
