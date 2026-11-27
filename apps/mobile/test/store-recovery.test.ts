import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_AVATAR, DEMO_ITEMS } from '@stylim/shared';
import { ApiClient, ApiError } from '../src/services/api';
import { createAppStore } from '../src/state/core';

const user = { id: 'recovery-a', name: 'A', email: 'a@example.test', credits: 99 };
const laterUser = { ...user, id: 'recovery-b', email: 'b@example.test' };
const item = { ...DEMO_ITEMS[0], userId: user.id };
const avatar = { ...DEMO_AVATAR, userId: user.id };
const before = '2026-10-04T10:00:00.000Z';
const now = Date.parse('2026-10-05T10:00:00.000Z');
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  let time = now;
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
  const client = new ApiClient('http://recovery.test', {
    read: async () => null,
    write: async () => {},
  });
  vi.spyOn(client, 'restorePreparedAsset').mockImplementation(async (uri) => uri);
  vi.spyOn(client, 'requestAsset').mockResolvedValue(item.processedAsset);
  vi.spyOn(client, 'logout').mockResolvedValue();
  const authenticate = vi.spyOn(client, 'authenticate').mockResolvedValue(user);
  const snapshot = { user, avatar, items: [item], credits: 99 };
  const request = vi
    .spyOn(client, 'request')
    .mockImplementation(
      async <T>(path: string): Promise<T> =>
        (path === '/state' ? snapshot : { aiProvider: 'mock', externalProcessing: false }) as T,
    );
  const store = createAppStore(storage, client, () => time);
  store.setState({
    mode: 'api',
    user,
    avatar,
    items: [item],
    credits: 99,
    lastSyncedAt: before,
    selection: { topId: item.id, bottomId: null, shoesId: null, glassesId: null },
  });
  return {
    store,
    client,
    request,
    authenticate,
    values,
    storage,
    snapshot,
    advance: (ms: number) => {
      time += ms;
    },
  };
}
afterEach(() => vi.restoreAllMocks());

describe('cached wardrobe and session recovery', () => {
  it('requires synchronization instead of resending a write already accepted by the server', async () => {
    const f = fixture();
    f.request.mockImplementation(async <T>(path: string): Promise<T> => {
      if (path === '/outfits') return { id: 'accepted-outfit' } as T;
      throw new ApiError('Connection lost after write', 0);
    });
    expect(await f.store.getState().saveOutfit('Accepted')).toBeNull();
    expect(f.store.getState()).toMatchObject({ needsSync: true, apiOnline: false, busy: false });
    expect(f.store.getState().error).toContain('sunucuda kaydedildi');
    await f.store.getState().saveOutfit('Do not resend');
    expect(f.request.mock.calls.filter(([path]) => path === '/outfits')).toHaveLength(1);
    expect(JSON.parse(f.values.get('stylim-v1')!).state.needsSync).toBe(true);
    f.request.mockImplementation(
      async <T>(path: string): Promise<T> =>
        (path === '/state' ? f.snapshot : path === '/outfits' ? { id: 'next-outfit' } : {}) as T,
    );
    await f.store.getState().sync();
    expect(f.store.getState()).toMatchObject({ needsSync: false, apiOnline: true, error: null });
    expect(await f.store.getState().saveOutfit('Next')).toBe('next-outfit');
  });

  it('does not let a pre-write snapshot hide an accepted write awaiting synchronization', async () => {
    const f = fixture();
    const old = deferred<typeof f.snapshot>();
    let stateCalls = 0;
    f.request.mockImplementation(async <T>(path: string): Promise<T> => {
      if (path === '/outfits') return { id: 'accepted-outfit' } as T;
      if (path === '/state' && ++stateCalls === 1) return old.promise as Promise<T>;
      throw new ApiError('Connection lost', 0);
    });
    const sync = f.store.getState().sync();
    await f.store.getState().saveOutfit('Accepted');
    old.resolve({ ...f.snapshot, credits: 1 });
    await sync;
    expect(f.store.getState()).toMatchObject({ needsSync: true, credits: 99, apiOnline: false });
    expect(f.store.getState().error).toContain('sunucuda kaydedildi');
  });

  it('keeps the accepted-write marker when post-write synchronization discovers an expired session', async () => {
    const f = fixture();
    f.request.mockImplementation(async <T>(path: string): Promise<T> => {
      if (path === '/outfits') return { id: 'accepted-outfit' } as T;
      throw new ApiError('Expired', 401);
    });
    await f.store.getState().saveOutfit('Accepted');
    expect(f.store.getState()).toMatchObject({ needsSync: true, sessionExpired: true, items: [item] });
    f.store.getState().enterDemo();
    expect(f.store.getState()).toMatchObject({ needsSync: false, mode: 'demo', credits: 100 });
  });

  it.each([400, 0])('does not claim acceptance when the write is unconfirmed (status %s)', async (status) => {
    const f = fixture();
    f.request.mockRejectedValueOnce(new ApiError('Write was not confirmed', status));
    await f.store.getState().saveOutfit('Rejected');
    expect(f.store.getState()).toMatchObject({ needsSync: false, error: 'Write was not confirmed' });
  });

  it('restores the sync requirement after reopening offline without replaying the accepted write', async () => {
    const f = fixture();
    f.request.mockImplementation(async <T>(path: string): Promise<T> => {
      if (path === '/outfits') return { id: 'accepted-outfit' } as T;
      throw new ApiError('Offline', 0);
    });
    await f.store.getState().saveOutfit('Accepted');
    vi.spyOn(f.client, 'restore').mockResolvedValue(true);
    const reopened = createAppStore(f.storage, f.client, () => now);
    await vi.waitFor(() =>
      expect(reopened.getState()).toMatchObject({ hydrated: true, syncing: false, error: 'Offline' }),
    );
    expect(reopened.getState()).toMatchObject({ needsSync: true, credits: 99, items: [item] });
    await reopened.getState().saveOutfit('Do not replay');
    expect(f.request.mock.calls.filter(([path]) => path === '/outfits')).toHaveLength(1);
  });

  it('does not carry an old accepted write marker into an account entered during the response', async () => {
    const f = fixture();
    const response = deferred<{ id: string }>();
    f.request.mockReturnValue(response.promise);
    const saving = f.store.getState().saveOutfit('Old account');
    f.store.getState().enterDemo();
    const demo = f.store.getState().outfits;
    response.resolve({ id: 'old-account-result' });
    expect(await saving).toBeNull();
    expect(f.store.getState()).toMatchObject({ mode: 'demo', needsSync: false, credits: 100, error: null });
    expect(f.store.getState().outfits).toBe(demo);
  });

  it('keeps the cached wardrobe and previous sync time during an outage, then clears the stale error on recovery', async () => {
    const f = fixture();
    f.request.mockRejectedValueOnce(new ApiError('Bağlantı yok', 0));
    await f.store.getState().sync();
    expect(f.store.getState()).toMatchObject({
      apiOnline: false,
      sessionExpired: false,
      syncing: false,
      credits: 99,
      items: [item],
      avatar,
      lastSyncedAt: before,
      error: 'Bağlantı yok',
    });
    await f.store.getState().sync();
    expect(f.store.getState()).toMatchObject({
      apiOnline: true,
      syncing: false,
      error: null,
      lastSyncedAt: new Date(now).toISOString(),
    });
  });

  it('retains local clothes when persisted credentials have disappeared and permits offline outfit browsing', async () => {
    const f = fixture();
    f.store.getState().finishHydration();
    await vi.waitFor(() => expect(f.store.getState().sessionExpired).toBe(true));
    expect(f.store.getState()).toMatchObject({ mode: 'api', user, avatar, items: [item], credits: 99 });
    f.store.getState().cycle('TOP', 1);
    await f.store.getState().sync();
    f.advance(120_000);
    f.store.getState().refreshProcessing();
    await f.store.getState().importGarments([{ name: 'Blocked photo', category: 'TOP' }]);
    expect(f.request).not.toHaveBeenCalled();
    expect(f.store.getState().credits).toBe(99);
    expect(f.store.getState().selection.topId).toBe(item.id);
  });

  it('stops background requests after a definitive expiration without clearing the cached wardrobe', async () => {
    const f = fixture();
    f.request.mockRejectedValueOnce(new ApiError('Expired', 401));
    await f.store.getState().sync();
    expect(f.store.getState()).toMatchObject({ apiOnline: false, sessionExpired: true, items: [item] });
    f.advance(60_001);
    f.store.getState().refreshProcessing();
    await f.store.getState().saveOutfit('Kaydet');
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(f.store.getState().outfits).toEqual([]);
  });

  it('preserves the same account cache when re-login succeeds but its first snapshot is offline', async () => {
    const f = fixture();
    f.store.setState({ sessionExpired: true });
    f.request.mockRejectedValueOnce(new ApiError('Bağlantı yok', 0));
    await f.store.getState().login(user.email, 'fixture-password');
    expect(f.store.getState()).toMatchObject({
      sessionExpired: false,
      apiOnline: false,
      items: [item],
      avatar,
      lastSyncedAt: before,
      busy: false,
      syncing: false,
    });
    await f.store.getState().sync();
    expect(f.store.getState().apiOnline).toBe(true);
  });

  it('keeps the expired cache and displays the actual login error after an incorrect password', async () => {
    const f = fixture();
    f.store.setState({ sessionExpired: true });
    f.authenticate.mockRejectedValueOnce(new ApiError('E-posta veya şifre yanlış.', 401));
    await f.store.getState().login(user.email, 'wrong-password');
    expect(f.store.getState()).toMatchObject({
      sessionExpired: true,
      items: [item],
      busy: false,
      error: 'E-posta veya şifre yanlış.',
    });
    expect(f.request).not.toHaveBeenCalled();
  });

  it('never carries the old account clothes into a different account even if the new snapshot fails', async () => {
    const f = fixture();
    f.store.setState({ sessionExpired: true });
    f.authenticate.mockResolvedValueOnce(laterUser);
    f.request.mockRejectedValueOnce(new ApiError('Bağlantı yok', 0));
    await f.store.getState().login(laterUser.email, 'fixture-password');
    expect(f.store.getState()).toMatchObject({
      user: laterUser,
      sessionExpired: false,
      items: [],
      avatar: null,
      lastSyncedAt: null,
      selection: {
        topId: null,
        bottomId: null,
        shoesId: null,
        glassesId: null,
      },
    });
  });

  it('deduplicates sync clicks and only retries an outage after the bounded background interval', async () => {
    const f = fixture();
    const gate = deferred<unknown>();
    f.request.mockImplementationOnce(async <T>() => (await gate.promise) as T);
    const pending = f.store.getState().sync();
    await f.store.getState().sync();
    expect(f.store.getState().syncing).toBe(true);
    expect(f.request).toHaveBeenCalledTimes(1);
    gate.resolve(f.snapshot);
    await pending;
    f.request.mockRejectedValue(new ApiError('Bağlantı yok', 0));
    await f.store.getState().sync();
    f.request.mockClear();
    f.advance(30_000);
    f.store.getState().refreshProcessing();
    expect(f.request).not.toHaveBeenCalled();
    f.advance(1);
    f.store.getState().refreshProcessing();
    await vi.waitFor(() => expect(f.store.getState().syncing).toBe(false));
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(f.request).toHaveBeenCalledWith('/state');
  });

  it('does not let an old sync prevent or finish a new account sync', async () => {
    const f = fixture();
    const oldGate = deferred<unknown>();
    const newGate = deferred<unknown>();
    f.request.mockImplementationOnce(async <T>() => (await oldGate.promise) as T);
    const oldSync = f.store.getState().sync();
    await f.store.getState().signOut();
    f.authenticate.mockResolvedValueOnce(laterUser);
    f.request.mockImplementationOnce(async <T>() => (await newGate.promise) as T);
    const login = f.store.getState().login(laterUser.email, 'fixture-password');
    await vi.waitFor(() => expect(f.store.getState().user?.id).toBe(laterUser.id));
    expect(f.store.getState().syncing).toBe(true);
    oldGate.resolve(f.snapshot);
    await oldSync;
    expect(f.store.getState()).toMatchObject({ user: laterUser, syncing: true, busy: true, items: [] });
    newGate.resolve({ user: laterUser, items: [], credits: 77 });
    await login;
    expect(f.store.getState()).toMatchObject({ user: laterUser, syncing: false, busy: false, credits: 77 });
  });

  it('does not persist transient connection flags and removes cached data on explicit logout', async () => {
    const f = fixture();
    f.store.setState({ sessionExpired: true, syncing: true, apiOnline: false });
    const persisted = JSON.parse(f.values.get('stylim-v1')!).state;
    expect(persisted.lastSyncedAt).toBe(before);
    for (const key of ['sessionExpired', 'syncing', 'apiOnline', 'busy', 'error'])
      expect(persisted).not.toHaveProperty(key);
    await f.store.getState().signOut();
    expect(f.store.getState()).toMatchObject({
      mode: null,
      user: null,
      items: [],
      avatar: null,
      sessionExpired: false,
      syncing: false,
      lastSyncedAt: null,
    });
  });

  it('offers session recovery if expiration is first discovered while reviewing an original photo', async () => {
    const f = fixture();
    f.store.setState({ apiOnline: true, avatar: { ...avatar, originalImage: '/assets/owned-photo' } });
    vi.spyOn(f.client, 'requestPhotoPreview').mockRejectedValueOnce(new ApiError('Expired', 401));
    await expect(f.store.getState().readOriginalPhoto({ kind: 'avatar', id: avatar.id })).rejects.toThrow(
      'Expired',
    );
    expect(f.store.getState()).toMatchObject({ sessionExpired: true, apiOnline: false, items: [item] });
  });

  it.each(['snapshot', 'error'])(
    'ignores an older %s after a newer account snapshot is applied',
    async (result) => {
      const f = fixture();
      const gate = deferred<unknown>();
      let reads = 0;
      f.request.mockImplementation(async <T>(path: string): Promise<T> => {
        if (path === '/state') {
          if (++reads === 1) {
            const value = await gate.promise;
            if (value instanceof Error) throw value;
            return value as T;
          }
          return { ...f.snapshot, credits: 88, items: [{ ...item, favorite: true }] } as T;
        }
        return {} as T;
      });
      const oldSync = f.store.getState().sync();
      await f.store.getState().toggleItemFavorite(item.id);
      expect(f.store.getState().credits).toBe(88);
      gate.resolve(result === 'snapshot' ? f.snapshot : new ApiError('Old outage', 0));
      await oldSync;
      expect(f.store.getState()).toMatchObject({ credits: 88, apiOnline: true, error: null, syncing: false });
      expect(f.store.getState().items[0].favorite).toBe(true);
    },
  );
});
