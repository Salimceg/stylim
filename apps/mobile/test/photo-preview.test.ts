import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_AVATAR, DEMO_ITEMS } from '@stylim/shared';
import { ApiClient, type AuthSession, type TokenPair } from '../src/services/api';
import type { PreparedAssetStorage } from '../src/services/asset-localization';
import { createAppStore } from '../src/state/core';

const user = { id: 'account-a', email: 'a@example.test', name: 'A', credits: 100 };
const session: AuthSession = { user, accessToken: 'private-access', refreshToken: 'private-refresh' };
const jpeg = Uint8Array.from([255, 216, 255, 224, 0, 2, 255, 217]);
const preview = `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}`;
const MAX_BYTES = 2 * 1024 * 1024;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const image = () => new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } });
function clientFixture() {
  let tokens: TokenPair | null = session;
  const assetStorage: PreparedAssetStorage = {
    localize: vi.fn(),
    restore: vi.fn(),
    clear: vi.fn(async () => {}),
  };
  const client = new ApiClient(
    'http://preview.test',
    {
      read: async () => tokens,
      write: async (value) => {
        tokens = value;
      },
    },
    assetStorage,
  );
  return { client, assetStorage };
}
function storeFixture() {
  const { client, assetStorage } = clientFixture();
  const values = new Map<string, string>();
  const setItem = vi.fn((key: string, value: string) => {
    values.set(key, value);
  });
  const store = createAppStore(
    {
      getItem: (key) => values.get(key) ?? null,
      setItem,
      removeItem: (key) => {
        values.delete(key);
      },
    },
    client,
  );
  const avatar = {
    ...DEMO_AVATAR,
    id: 'avatar-a',
    userId: user.id,
    originalImage: '/assets/avatar-original',
  };
  const item = { ...DEMO_ITEMS[0], id: 'item-a', userId: user.id, originalImage: '/assets/item-original' };
  store.setState({
    mode: 'api',
    user,
    avatar,
    items: [item],
    credits: 100,
    busy: false,
    error: 'Existing local message',
  });
  setItem.mockClear();
  return { client, assetStorage, store, setItem, values, avatar, item };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('bounded ephemeral photo-preview transport', () => {
  it('returns JPEG bytes without touching prepared caches and keeps credentials out of URLs', async () => {
    const { client, assetStorage } = clientFixture();
    await client.restore();
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(image());
    expect(await client.requestPhotoPreview('/api/assets/photo_123-abc')).toBe(preview);
    expect(fetch).toHaveBeenCalledWith(
      'http://preview.test/api/assets/photo_123-abc/preview',
      expect.objectContaining({
        cache: 'no-store',
        headers: { Accept: 'image/jpeg', Authorization: 'Bearer private-access' },
      }),
    );
    expect(assetStorage.localize).not.toHaveBeenCalled();
    expect(assetStorage.restore).not.toHaveBeenCalled();
    expect(assetStorage.clear).not.toHaveBeenCalled();
  });
  it.each([
    'https://other.test/assets/a',
    '/assets/a?token=x',
    '/assets/a#x',
    '/assets/a/preview',
    '/assets/../a',
    '/assets/%2e%2e',
    '/assets/a%2fb',
    'data:image/jpeg;base64,x',
    '/assets/',
  ])('rejects a non-original private path before any request: %s', async (path) => {
    const { client } = clientFixture();
    await client.restore();
    const fetch = vi.spyOn(globalThis, 'fetch');
    await expect(client.requestPhotoPreview(path)).rejects.toThrow('adresi geçersiz');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('shares a single refresh across concurrent previews and retries each request only once', async () => {
    const { client } = clientFixture();
    await client.restore();
    const refresh = deferred<Response>();
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) return refresh.promise;
      return (init?.headers as Record<string, string>)?.Authorization === 'Bearer renewed'
        ? image()
        : json({}, 401);
    });
    const first = client.requestPhotoPreview('/assets/first');
    const second = client.requestPhotoPreview('/assets/second');
    await vi.waitFor(() =>
      expect(fetch.mock.calls.filter(([url]) => String(url).endsWith('/auth/refresh'))).toHaveLength(1),
    );
    refresh.resolve(json({ ...session, accessToken: 'renewed' }));
    expect(await Promise.all([first, second])).toEqual([preview, preview]);
    expect(fetch.mock.calls.filter(([url]) => String(url).endsWith('/preview'))).toHaveLength(4);
  });
  it('does not retry a second authorization failure', async () => {
    const { client } = clientFixture();
    await client.restore();
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (url) =>
        String(url).endsWith('/auth/refresh') ? json({ ...session, accessToken: 'renewed' }) : json({}, 401),
      );
    await expect(client.requestPhotoPreview('/assets/first')).rejects.toThrow('(401)');
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it.each([undefined, '1'])(
    'enforces 2 MiB while streaming with missing or false Content-Length (%s)',
    async (declaredLength) => {
      const { client } = clientFixture();
      await client.restore();
      const cancel = vi.fn();
      let chunk = 0;
      const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
          controller.enqueue(new Uint8Array(chunk++ === 0 ? MAX_BYTES : 1));
        },
        cancel,
      });
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(stream, {
          headers: {
            'content-type': 'image/jpeg',
            ...(declaredLength ? { 'content-length': declaredLength } : {}),
          },
        }),
      );
      await expect(client.requestPhotoPreview('/assets/oversize')).rejects.toThrow('2 MB');
      expect(cancel).toHaveBeenCalledTimes(1);
    },
  );
  it('accepts the exact maximum size and rejects oversized declared lengths before reading', async () => {
    const { client } = clientFixture();
    await client.restore();
    const bytes = new Uint8Array(MAX_BYTES);
    bytes.set(jpeg.slice(0, 3));
    bytes.set(jpeg.slice(-2), bytes.length - 2);
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(bytes, { headers: { 'content-type': 'image/jpeg' } }));
    expect((await client.requestPhotoPreview('/assets/exact')).length).toBe(
      'data:image/jpeg;base64,'.length + Math.ceil(MAX_BYTES / 3) * 4,
    );
    const response = new Response(jpeg, {
      headers: { 'content-type': 'image/jpeg', 'content-length': String(MAX_BYTES + 1) },
    });
    const read = vi.spyOn(response.body!, 'getReader');
    fetch.mockResolvedValue(response);
    await expect(client.requestPhotoPreview('/assets/declared')).rejects.toThrow('2 MB');
    expect(read).not.toHaveBeenCalled();
  });
  it('fails closed for a non-streaming transport, invalid MIME, or truncated JPEG', async () => {
    const { client } = clientFixture();
    await client.restore();
    const noBody = image();
    Object.defineProperty(noBody, 'body', { value: null });
    const unboundedRead = vi.spyOn(noBody, 'arrayBuffer');
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(noBody);
    await expect(client.requestPhotoPreview('/assets/no-stream')).rejects.toThrow(
      'güvenli fotoğraf önizlemesi',
    );
    expect(unboundedRead).not.toHaveBeenCalled();
    fetch.mockResolvedValue(new Response(jpeg, { headers: { 'content-type': 'text/html' } }));
    await expect(client.requestPhotoPreview('/assets/wrong-mime')).rejects.toThrow('dosya türü');
    fetch.mockResolvedValue(new Response(jpeg.slice(0, -2), { headers: { 'content-type': 'image/jpeg' } }));
    await expect(client.requestPhotoPreview('/assets/truncated')).rejects.toThrow('okunamadı');
  });
  it('keeps the deadline active while an otherwise successful response body stalls', async () => {
    const { client } = clientFixture();
    await client.restore();
    vi.useFakeTimers();
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({ cancel });
    const read = vi.spyOn(stream, 'getReader');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(stream, { headers: { 'content-type': 'image/jpeg' } }),
    );
    const rejected = expect(client.requestPhotoPreview('/assets/stalled')).rejects.toThrow('zaman aşımına');
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(20_000);
    await rejected;
    expect(cancel).toHaveBeenCalledTimes(1);
  });
  it('rejects a response that completes after its session changed during body reading', async () => {
    const { client } = clientFixture();
    await client.restore();
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        body = controller;
      },
    });
    const reading = vi.spyOn(stream, 'getReader');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(stream, { headers: { 'content-type': 'image/jpeg' } }),
    );
    const rejected = expect(client.requestPhotoPreview('/assets/racing')).rejects.toThrow('Oturum değişti');
    // Stream pull may run eagerly before fetch resolves; wait until the client
    // has accepted the response and actually started reading its body.
    await vi.waitFor(() => expect(reading).toHaveBeenCalledTimes(1));
    await client.clearSession();
    body.enqueue(jpeg);
    body.close();
    await rejected;
  });
  it('rejects a late refresh without using another account credentials for the old preview', async () => {
    const { client } = clientFixture();
    await client.restore();
    const refresh = deferred<Response>();
    const started = deferred<void>();
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/auth/refresh')) {
        started.resolve();
        return refresh.promise;
      }
      return json({}, 401);
    });
    const rejected = expect(client.requestPhotoPreview('/assets/old')).rejects.toThrow('Oturum değişti');
    await started.promise;
    await client.acceptSession({ ...session, accessToken: 'account-b', refreshToken: 'refresh-b' });
    refresh.resolve(json({ ...session, accessToken: 'late-account-a' }));
    await rejected;
    expect(fetch.mock.calls.filter(([url]) => String(url).endsWith('/preview'))).toHaveLength(1);
  });
});

describe('source-photo review leaves wardrobe state untouched', () => {
  it('supports avatar and wishlist origins without store writes, loading flags, AI work or persisted bytes', async () => {
    const { client, store, item, setItem, values } = storeFixture();
    store.setState({ items: [{ ...item, source: 'wishlist' }] });
    setItem.mockClear();
    const request = vi.spyOn(client, 'requestPhotoPreview').mockResolvedValue(preview);
    const changes = vi.fn();
    const unsubscribe = store.subscribe(changes);
    const before = JSON.stringify(store.getState());
    expect(await store.getState().readOriginalPhoto({ kind: 'avatar', id: 'avatar-a' })).toBe(preview);
    expect(await store.getState().readOriginalPhoto({ kind: 'item', id: item.id })).toBe(preview);
    expect(request.mock.calls).toEqual([['/assets/avatar-original'], ['/assets/item-original']]);
    expect(JSON.stringify(store.getState())).toBe(before);
    expect(changes).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect([...values.values()].join('')).not.toContain(preview);
    unsubscribe();
  });
  it('rejects demo, local paths, missing targets and owner mismatches before requesting bytes', async () => {
    const { client, store, item } = storeFixture();
    const request = vi.spyOn(client, 'requestPhotoPreview');
    await expect(store.getState().readOriginalPhoto({ kind: 'item', id: 'absent' })).rejects.toThrow(
      'bulunamadı',
    );
    store.setState({ items: [{ ...item, userId: 'another-user' }] });
    await expect(store.getState().readOriginalPhoto({ kind: 'item', id: item.id })).rejects.toThrow(
      'Bu hesaba ait',
    );
    store.setState({ items: [{ ...item, originalImage: 'file:///picker/photo.jpg' }] });
    await expect(store.getState().readOriginalPhoto({ kind: 'item', id: item.id })).rejects.toThrow(
      'bulunmuyor',
    );
    store.setState({ mode: 'demo' });
    await expect(store.getState().readOriginalPhoto({ kind: 'avatar', id: 'avatar-a' })).rejects.toThrow(
      'giriş yap',
    );
    expect(request).not.toHaveBeenCalled();
  });
  it.each(['delete', 'path', 'owner', 'account'] as const)(
    'discards a pending item preview after %s changes',
    async (change) => {
      const { client, store, item } = storeFixture();
      const pending = deferred<string>();
      vi.spyOn(client, 'requestPhotoPreview').mockReturnValue(pending.promise);
      const rejected = expect(
        store.getState().readOriginalPhoto({ kind: 'item', id: item.id }),
      ).rejects.toThrow('kaydı veya oturum değişti');
      if (change === 'delete') store.setState({ items: [] });
      if (change === 'path') store.setState({ items: [{ ...item, originalImage: '/assets/replacement' }] });
      if (change === 'owner') store.setState({ items: [{ ...item, userId: 'another-user' }] });
      if (change === 'account') store.setState({ user: { ...user, id: 'account-b' } });
      pending.resolve(preview);
      await rejected;
      expect(store.getState().error).toBe('Existing local message');
    },
  );
  it('discards an old avatar preview when a new avatar replaces it', async () => {
    const { client, store, avatar } = storeFixture();
    const pending = deferred<string>();
    vi.spyOn(client, 'requestPhotoPreview').mockReturnValue(pending.promise);
    const rejected = expect(
      store.getState().readOriginalPhoto({ kind: 'avatar', id: avatar.id }),
    ).rejects.toThrow('kaydı veya oturum değişti');
    store.setState({ avatar: { ...avatar, id: 'new-avatar' } });
    pending.resolve(preview);
    await rejected;
  });
  it('rejects a signed-out request even if the same account signs back in before it resolves', async () => {
    const { client, store, avatar, item } = storeFixture();
    const pending = deferred<string>();
    vi.spyOn(client, 'requestPhotoPreview').mockReturnValue(pending.promise);
    vi.spyOn(client, 'logout').mockResolvedValue();
    const rejected = expect(
      store.getState().readOriginalPhoto({ kind: 'avatar', id: avatar.id }),
    ).rejects.toThrow('kaydı veya oturum değişti');
    await store.getState().signOut();
    store.setState({ mode: 'api', user, avatar, items: [item] });
    pending.resolve(preview);
    await rejected;
  });
});
