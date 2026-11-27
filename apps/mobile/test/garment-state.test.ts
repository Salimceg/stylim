import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_AVATAR, DEMO_ITEMS, type WardrobeItem } from '@stylim/shared';
import { ApiClient, ApiError } from '../src/services/api';
import { createAppStore } from '../src/state/core';
import type { AppState, LocalJob } from '../src/state/types';

const timestamp = '2026-10-01T12:00:00.000Z';
const user = { id: 'garment-account', email: 'garment@example.test', name: 'Garment', credits: 20 };
const photo = { base64: 'unit-photo', mimeType: 'image/png', filename: 'garment.png' };
const avatar = { ...DEMO_AVATAR, userId: user.id, assetUrl: '' };
const item: WardrobeItem = {
  ...DEMO_ITEMS[0],
  id: 'wishlist-item',
  userId: user.id,
  source: 'wishlist',
  processingStatus: 'FAILED',
  processedAsset: '',
  thumbnail: '',
};
const failedJob: LocalJob = {
  id: 'failed-job',
  userId: user.id,
  itemId: item.id,
  type: 'WISHLIST',
  status: 'FAILED',
  stage: 'FAILED',
  progress: 0,
  attempts: 1,
  error: 'Preparation failed',
  createdAt: timestamp,
  updatedAt: timestamp,
  startedAt: timestamp,
  readyAt: timestamp,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function fixture(mode: 'api' | 'demo' = 'api') {
  const client = new ApiClient('http://garment.unit.test', {
    read: async () => null,
    write: async () => {},
  });
  let snapshot: unknown = { user, avatar, credits: 20, items: [], wishlist: [], jobs: [] };
  const request = vi.spyOn(client, 'request').mockImplementation(async <T>(path: string): Promise<T> => {
    if (path === '/state') return snapshot as T;
    if (path === '/capabilities')
      return { aiProvider: 'mock', requiresPhoto: false, externalProcessing: false } as T;
    return { id: item.id } as T;
  });
  const imagePayload = vi.spyOn(client, 'imagePayload').mockResolvedValue(photo);
  vi.spyOn(client, 'logout').mockResolvedValue();
  const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network call'));
  const values = new Map<string, string>();
  const store = createAppStore(
    {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value);
      },
      removeItem: (key) => {
        values.delete(key);
      },
    },
    client,
    () => Date.parse(timestamp),
  );
  store.setState({ mode, user, avatar, credits: 20 });
  return {
    store,
    request,
    imagePayload,
    network,
    setSnapshot(value: unknown) {
      snapshot = value;
    },
  };
}

afterEach(() => vi.restoreAllMocks());

describe('explicit photo submission', () => {
  const submissions: [string, (state: AppState) => Promise<unknown>][] = [
    [
      'wardrobe',
      (state) =>
        state.importGarments([
          { uri: 'file:///old-photo.png', category: 'TOP', externalProcessingConsent: true },
        ]),
    ],
    [
      'wishlist',
      (state) =>
        state.addWishlist({ uri: 'file:///old-photo.png', category: 'TOP', externalProcessingConsent: true }),
    ],
    ['avatar', (state) => state.completeOnboarding('file:///old-photo.png', true)],
  ];

  it.each(submissions)(
    'does not submit the %s photo under a newly signed-in account',
    async (_name, submit) => {
      const f = fixture();
      f.store.setState({ avatar: null });
      const pending = deferred<typeof photo>();
      f.imagePayload.mockReturnValue(pending.promise);
      const submission = submit(f.store.getState());
      expect(f.imagePayload).toHaveBeenCalledOnce();

      await f.store.getState().signOut();
      const nextUser = { ...user, id: 'new-account', credits: 77 };
      f.store.setState({ mode: 'api', user: nextUser, credits: 77 });
      pending.resolve(photo);
      await submission;

      expect(f.request).not.toHaveBeenCalled();
      expect(f.network).not.toHaveBeenCalled();
      expect(f.store.getState()).toMatchObject({ user: nextUser, credits: 77, error: null, busy: false });
      expect(f.store.getState().items).toEqual([]);
    },
  );

  it('stops reading the rest of a batch when its account signs out', async () => {
    const f = fixture();
    const pending = deferred<typeof photo>();
    f.imagePayload.mockReturnValue(pending.promise);
    const submission = f.store
      .getState()
      .importGarments(
        Array.from({ length: 30 }, (_, index) => ({ uri: `file:///photo-${index}.png`, category: 'TOP' })),
      );
    expect(f.imagePayload).toHaveBeenCalledTimes(2);
    await f.store.getState().signOut();
    pending.resolve(photo);
    await submission;
    expect(f.imagePayload).toHaveBeenCalledTimes(2);
    expect(f.request).not.toHaveBeenCalled();
    expect(f.store.getState().mode).toBeNull();
  });

  it.each(submissions)(
    'does not submit a %s photo after session expiration during its read',
    async (_name, submit) => {
      const f = fixture();
      f.store.setState({ avatar: null });
      const pending = deferred<typeof photo>();
      f.imagePayload.mockReturnValue(pending.promise);
      const submission = submit(f.store.getState());
      f.request.mockRejectedValueOnce(new ApiError('Expired', 401));
      await f.store.getState().sync();
      expect(f.store.getState().sessionExpired).toBe(true);
      const error = f.store.getState().error;
      f.request.mockClear();
      pending.resolve(photo);
      await submission;
      expect(f.request).not.toHaveBeenCalled();
      expect(f.store.getState()).toMatchObject({ sessionExpired: true, error, credits: 20, busy: false });
    },
  );

  it('returns false instead of success when a wardrobe upload is abandoned after sign-out', async () => {
    const f = fixture();
    const pending = deferred<typeof photo>();
    f.imagePayload.mockReturnValue(pending.promise);
    const submission = f.store.getState().importGarments([{ uri: 'file:///old.png' }]);
    await f.store.getState().signOut();
    pending.resolve(photo);
    expect(await submission).toBe(false);
    expect(f.request).not.toHaveBeenCalled();
  });

  it('does not return an old wishlist id after switching accounts during submission', async () => {
    const f = fixture();
    const pending = deferred<{ id: string }>();
    const started = deferred<void>();
    f.request.mockImplementation(async <T>(path: string): Promise<T> => {
      if (path !== '/wishlist') throw new Error('Unexpected request');
      started.resolve();
      return pending.promise as Promise<T>;
    });
    const submission = f.store.getState().addWishlist({ uri: 'file:///old.png' });
    await started.promise;
    await f.store.getState().signOut();
    f.store.getState().enterDemo();
    pending.resolve({ id: 'old-account-item' });
    expect(await submission).toBeNull();
    expect(f.store.getState()).toMatchObject({ mode: 'demo', credits: 100, error: null });
  });

  it.each(submissions.slice(0, 2))(
    'does not submit %s twice while the same photo is being read',
    async (name, submit) => {
      const f = fixture();
      const pending = deferred<typeof photo>();
      f.imagePayload.mockReturnValue(pending.promise);
      const first = submit(f.store.getState());
      expect(await submit(f.store.getState())).toBe(name === 'wishlist' ? null : false);
      expect(f.imagePayload).toHaveBeenCalledOnce();
      expect(f.store.getState().busy).toBe(true);
      pending.resolve(photo);
      expect(await first).toBe(name === 'wishlist' ? item.id : true);
      expect(f.request.mock.calls.filter(([, method]) => method === 'POST')).toHaveLength(1);
      expect(f.store.getState().busy).toBe(false);
    },
  );

  it('does not report a completed wardrobe upload to a different session', async () => {
    const f = fixture();
    const pending = deferred<{ ok: boolean }>();
    const started = deferred<void>();
    f.request.mockImplementation(async <T>(path: string): Promise<T> => {
      if (path !== '/wardrobe/bulk') throw new Error('Unexpected request');
      started.resolve();
      return pending.promise as Promise<T>;
    });
    const submission = f.store.getState().importGarments([{ uri: 'file:///old.png' }]);
    await started.promise;
    await f.store.getState().signOut();
    f.store.getState().enterDemo();
    const items = f.store.getState().items;
    pending.resolve({ ok: true });
    expect(await submission).toBe(false);
    expect(f.store.getState()).toMatchObject({ mode: 'demo', credits: 100, error: null });
    expect(f.store.getState().items).toBe(items);
  });

  it('reports successful demo imports and failed imports distinctly', async () => {
    const f = fixture('demo');
    expect(await f.store.getState().importGarments([{ name: 'New top', category: 'TOP' }])).toBe(true);
    expect(f.store.getState()).toMatchObject({ credits: 19, error: null });
    expect(f.store.getState().items).toHaveLength(1);
    expect(await f.store.getState().importGarments([])).toBe(false);
    expect(f.store.getState().credits).toBe(19);
    expect(f.store.getState().error).toContain('En az bir');
    expect(f.network).not.toHaveBeenCalled();
  });
});

describe('wishlist preparation and retries', () => {
  it.each(['retry', 'wishlist', 'item-alias'] as const)(
    'sends one slow preparation request for repeated %s actions',
    async (action) => {
      const f = fixture();
      f.store.setState({ items: [item], jobs: [failedJob] });
      const response = deferred<{ id: string }>();
      const original = f.request.getMockImplementation()!;
      f.request.mockImplementation(async <T>(path: string): Promise<T> => {
        if (path.endsWith('/retry')) return response.promise as Promise<T>;
        return original(path) as Promise<T>;
      });
      const run = () =>
        action !== 'wishlist'
          ? f.store.getState().retryJob(failedJob.id)
          : f.store.getState().tryWishlist(item.id);
      const first = run();
      const duplicate = action === 'item-alias' ? f.store.getState().retryJob(item.id) : run();
      expect(f.request.mock.calls.filter(([path]) => path.endsWith('/retry'))).toHaveLength(1);
      response.resolve({ id: failedJob.id });
      await Promise.all([first, duplicate]);
      expect(f.store.getState().busy).toBe(false);
    },
  );

  it('releases a failed retry lock so a later explicit retry remains possible', async () => {
    const f = fixture();
    f.store.setState({ items: [item], jobs: [failedJob] });
    f.request.mockRejectedValueOnce(new ApiError('Offline', 0));
    await f.store.getState().retryJob(failedJob.id);
    expect(f.store.getState().error).toBe('Offline');
    await f.store.getState().retryJob(failedJob.id);
    expect(f.request.mock.calls.filter(([path]) => path.endsWith('/retry'))).toHaveLength(2);
    expect(f.store.getState().busy).toBe(false);
  });

  it('retries the latest failed wishlist job instead of reusing the failed try-on request', async () => {
    const f = fixture();
    const latest = { ...failedJob, id: 'latest-failed', createdAt: '2026-10-01T13:00:00.000Z' };
    f.store.setState({ items: [item], jobs: [failedJob, latest] });
    f.setSnapshot({
      user,
      avatar,
      credits: 19,
      wishlist: [{ ...item, processingStatus: 'QUEUED' }],
      jobs: [{ ...latest, status: 'QUEUED' }],
    });

    await f.store.getState().tryWishlist(item.id);

    expect(f.request).toHaveBeenCalledWith('/jobs/latest-failed/retry', 'POST', undefined);
    expect(f.request.mock.calls.some(([path]) => path.endsWith('/try-on'))).toBe(false);
    expect(f.store.getState()).toMatchObject({ credits: 19, pendingTryOnId: item.id, error: null });
  });

  it.each(['UPLOADING', 'FAILED'] as const)(
    'clears a pending selection when %s preparation is rejected',
    async (status) => {
      const f = fixture();
      f.store.setState({
        items: [{ ...item, processingStatus: status }],
        jobs: status === 'FAILED' ? [failedJob] : [],
      });
      f.request.mockRejectedValue(new Error('Insufficient AI credits'));

      await f.store.getState().tryWishlist(item.id);

      expect(f.store.getState().pendingTryOnId).toBeNull();
      expect(f.store.getState().error).toBe('Insufficient AI credits');
      expect(f.store.getState().credits).toBe(20);
    },
  );

  it('does not queue or charge an already pending wishlist job twice', async () => {
    const f = fixture();
    f.store.setState({
      items: [{ ...item, processingStatus: 'PROCESSING' }],
      jobs: [{ ...failedJob, status: 'PROCESSING' }],
    });
    await f.store.getState().tryWishlist(item.id);
    expect(f.request).not.toHaveBeenCalled();
    expect(f.store.getState().credits).toBe(20);
    expect(f.store.getState().pendingTryOnId).toBe(item.id);
  });

  it('charges each demo retry once and stops after three preparation attempts', async () => {
    const f = fixture('demo');
    f.store.setState({ items: [item], jobs: [failedJob], credits: 3 });

    await f.store.getState().retryJob(failedJob.id);
    await f.store.getState().retryJob(failedJob.id);
    expect(f.store.getState().credits).toBe(2);
    expect(f.store.getState().jobs[0]).toMatchObject({ status: 'QUEUED', stage: 'QUEUED', attempts: 2 });
    expect(f.store.getState().creditTransactions).toHaveLength(1);

    f.store.setState({ items: [item], jobs: [{ ...failedJob, attempts: 2 }] });
    await f.store.getState().retryJob(failedJob.id);
    expect(f.store.getState().credits).toBe(1);
    expect(f.store.getState().jobs[0].attempts).toBe(3);

    f.store.setState({ items: [item], jobs: [{ ...failedJob, attempts: 3 }] });
    await f.store.getState().retryJob(failedJob.id);
    expect(f.store.getState().credits).toBe(1);
    expect(f.store.getState().jobs[0].status).toBe('FAILED');
    expect(f.store.getState().creditTransactions).toHaveLength(2);
    expect(f.store.getState().error).toContain('sınırına');
  });

  it('leaves a failed demo job unchanged when its retry cannot be funded', async () => {
    const f = fixture('demo');
    f.store.setState({ items: [item], jobs: [failedJob], credits: 0 });
    await f.store.getState().tryWishlist(item.id);
    expect(f.store.getState().jobs[0]).toEqual(failedJob);
    expect(f.store.getState().creditTransactions).toEqual([]);
    expect(f.store.getState().pendingTryOnId).toBeNull();
    expect(f.store.getState().error).toContain('yeterli');
  });

  it('charges five credits for a demo avatar retry', async () => {
    const f = fixture('demo');
    f.store.setState({
      avatar: { ...avatar, processingStatus: 'FAILED' },
      jobs: [{ ...failedJob, type: 'AVATAR', itemId: avatar.id }],
    });
    await f.store.getState().retryJob(failedJob.id);
    expect(f.store.getState().credits).toBe(15);
    expect(f.store.getState().avatar?.processingStatus).toBe('QUEUED');
  });
});

describe('demo photo and category deduplication', () => {
  it('prepares independent categories from the same photo and charges only for new photo/category pairs', async () => {
    const f = fixture('demo');
    const uri = 'file:///same-outfit-photo.png';
    await f.store.getState().importGarments([
      { uri, category: 'TOP' },
      { uri, category: 'BOTTOM' },
      { uri, category: 'TOP' },
    ]);
    const prepared = f.store.getState().items;
    expect(prepared.map((value) => value.category)).toEqual(['TOP', 'BOTTOM']);
    expect(new Set(prepared.map((value) => value.id)).size).toBe(2);
    expect(f.store.getState().jobs).toHaveLength(2);
    expect(f.store.getState().credits).toBe(18);
    f.store.setState({ jobs: f.store.getState().jobs.map((job) => ({ ...job, readyAt: timestamp })) });
    f.store.getState().refreshProcessing();
    const ready = f.store.getState().items;
    expect(ready.every((value) => value.processingStatus === 'READY')).toBe(true);
    expect(ready[0].processedAsset).not.toBe(ready[1].processedAsset);

    await f.store.getState().importGarments([{ uri, category: 'BOTTOM' }]);
    expect(f.store.getState().items).toEqual(ready);
    expect(f.store.getState().jobs).toHaveLength(2);
    expect(f.store.getState().credits).toBe(18);
  });

  it('reuses a wishlist photo only within the selected category, including the default TOP category', async () => {
    const f = fixture('demo');
    const uri = 'file:///wishlist-photo.png';
    const top = await f.store.getState().addWishlist({ uri });
    const bottom = await f.store.getState().addWishlist({ uri, category: 'BOTTOM' });
    const reused = await f.store.getState().addWishlist({ uri, category: 'TOP' });
    expect(top).not.toBe(bottom);
    expect(reused).toBe(top);
    expect(f.store.getState().items).toHaveLength(2);
    expect(f.store.getState().items.find((value) => value.id === top)?.category).toBe('TOP');
    expect(f.store.getState().credits).toBe(20);
    expect(f.store.getState().jobs).toEqual([]);
  });

  it.each([true, false])(
    'reuses legacy URI-only keys without changing saved items (source photo: %s)',
    async (keepSource) => {
      const f = fixture('demo');
      const uri = 'file:///legacy-photo.png';
      await f.store.getState().importGarments([{ uri, category: 'BOTTOM' }]);
      const current = f.store.getState().items[0];
      const legacy = {
        ...current,
        preparationKey: current.preparationKey!.replace('BOTTOM:', ''),
        originalImage: keepSource ? uri : undefined,
      };
      f.store.setState({ items: [legacy] });
      await f.store.getState().importGarments([{ uri, category: 'BOTTOM' }]);
      expect(await f.store.getState().addWishlist({ uri, category: 'BOTTOM' })).toBe(legacy.id);
      expect(f.store.getState().items).toEqual([legacy]);
      expect(f.store.getState().credits).toBe(19);

      await f.store.getState().importGarments([{ uri, category: 'TOP' }]);
      expect(f.store.getState().items).toHaveLength(2);
      expect(f.store.getState().credits).toBe(18);
      expect(f.store.getState().items.find((value) => value.id === legacy.id)).toEqual(legacy);
    },
  );
});

describe('wishlist purchases', () => {
  it.each(['UPLOADING', 'QUEUED', 'PROCESSING', 'FAILED'] as const)(
    'does not move or charge a %s demo item',
    async (status) => {
      const f = fixture('demo');
      const unprepared = { ...item, processingStatus: status };
      f.store.setState({ items: [unprepared] });
      await f.store.getState().moveToWardrobe(item.id);
      expect(f.store.getState().items).toEqual([unprepared]);
      expect(f.store.getState().credits).toBe(20);
      expect(f.store.getState().jobs).toEqual([]);
      expect(f.store.getState().error).toContain('denemeye hazırla');
    },
  );

  it('moves a ready demo item with its original identity and prepared layer at no cost', async () => {
    const f = fixture('demo');
    const ready = {
      ...item,
      processingStatus: 'READY' as const,
      processedAsset: 'file:///prepared-layer.png',
    };
    f.store.setState({ items: [ready] });
    await f.store.getState().moveToWardrobe(item.id);
    expect(f.store.getState().items).toEqual([{ ...ready, source: 'wardrobe' }]);
    expect(f.store.getState().credits).toBe(20);
    expect(f.store.getState().creditTransactions).toEqual([]);
  });
});
