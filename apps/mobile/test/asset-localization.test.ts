import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_AVATAR, DEMO_ITEMS, EMPTY_SELECTION } from '@stylim/shared';
import { ApiClient, type TokenVault } from '../src/services/api';
import {
  createFileAssetStorage,
  dataUriAssetStorage,
  type PreparedFileDriver,
} from '../src/services/asset-localization';
import { clearPreparedAssets, encodePreparedAsset, readPreparedAsset } from '../src/services/assets';
import { createAppStore } from '../src/state/core';

const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 4, 0]);
const vault: TokenVault = {
  read: async () => ({ accessToken: 'access', refreshToken: 'refresh' }),
  write: async () => {},
};
function files(root = 'file:///app/Documents/stylim-prepared-v1') {
  const values = new Map<string, Uint8Array>();
  const driver: PreparedFileDriver = {
    rootUri: root,
    createDirectory: async () => {},
    size: async (uri) => values.get(uri)?.length ?? null,
    header: async (uri) => values.get(uri)?.slice(0, 16) ?? new Uint8Array(),
    write: async (uri, bytes) => {
      values.set(uri, bytes.slice());
    },
    move: async (source, destination) => {
      const bytes = values.get(source);
      if (!bytes) throw new Error('Missing temporary');
      values.set(destination, bytes);
      values.delete(source);
    },
    remove: async (uri) => {
      values.delete(uri);
    },
    clearDirectory: async () => {
      values.clear();
    },
  };
  return { values, driver, storage: createFileAssetStorage(driver) };
}
function memory() {
  const values = new Map<string, string>();
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}
afterEach(() => {
  vi.restoreAllMocks();
  clearPreparedAssets();
});

describe('native persistent prepared-file boundary', () => {
  it('keeps server READY status while a missing avatar file is recovered using GETs only', async () => {
    const stateStorage = memory();
    const disk = files();
    const user = { id: 'recover-account', name: 'Test', email: 'recover@example.test', credits: 95 };
    const source = '/assets/recover-avatar';
    const uri = await disk.storage.localize({
      cacheKey: `http://unit.test|${user.id}\n${source}`,
      mimeType: 'image/png',
      bytes: png,
    });
    const avatar = { ...DEMO_AVATAR, userId: user.id, assetUrl: uri };
    const seeded = createAppStore(stateStorage);
    seeded.setState({ mode: 'api', user, credits: 95, avatar, assetOrigins: { avatar: source, items: {} } });
    disk.values.clear();
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Offline'));
    const resumed = createAppStore(stateStorage, new ApiClient('http://unit.test', vault, disk.storage));
    await vi.waitFor(() => expect(resumed.getState().hydrated).toBe(true));
    await vi.waitFor(() => expect(resumed.getState().syncing).toBe(false));
    expect(resumed.getState().avatar).toMatchObject({ processingStatus: 'READY', assetUrl: '' });
    expect(resumed.getState().credits).toBe(95);
    expect(resumed.getState().jobs).toEqual([]);
    network.mockImplementation(async (input) => {
      if (String(input).includes('/assets/'))
        return new Response(png, { headers: { 'content-type': 'image/png' } });
      const data = String(input).endsWith('/state')
        ? { user, avatar: { ...avatar, assetUrl: source }, credits: 95, items: [], jobs: [] }
        : { aiProvider: 'mock' };
      return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
    });
    await resumed.getState().sync();
    expect(resumed.getState().avatar).toMatchObject({ processingStatus: 'READY', assetUrl: uri });
    expect(resumed.getState().apiOnline).toBe(true);
    expect(resumed.getState().credits).toBe(95);
    expect(resumed.getState().jobs).toEqual([]);
    expect(network.mock.calls.every(([, options]) => (options?.method ?? 'GET') === 'GET')).toBe(true);
    expect(network.mock.calls.filter(([input]) => String(input).includes('/assets/'))).toHaveLength(1);
  });
  it.each(['web', 'native'] as const)(
    'reuses all %s wardrobe assets when a collection exceeds the memory-cache capacity',
    async (platform) => {
      const stateStorage = memory();
      const disk = files();
      const assetStorage = platform === 'native' ? disk.storage : dataUriAssetStorage;
      const user = { id: 'large-account', name: 'Test', email: 'large@example.test', credits: 100 };
      const inline = encodePreparedAsset('image/png', png);
      const items = Array.from({ length: 70 }, (_, index) => ({
        ...DEMO_ITEMS[index % DEMO_ITEMS.length],
        id: `item-${index}`,
        userId: user.id,
        processedAsset: `/assets/layer-${index}`,
        thumbnail: `/assets/thumbnail-${index}`,
      }));
      const snapshot = {
        user,
        avatar: { ...DEMO_AVATAR, userId: user.id, assetUrl: '/assets/avatar' },
        items,
        outfits: [],
        jobs: [],
      };
      const seeded = createAppStore(stateStorage);
      seeded.setState({
        mode: 'api',
        user,
        avatar: { ...snapshot.avatar, assetUrl: inline },
        items: items.map((item) => ({ ...item, processedAsset: inline, thumbnail: inline })),
        assetOrigins: {
          avatar: '/assets/avatar',
          items: Object.fromEntries(
            items.map((item) => [
              item.id,
              { processedAsset: item.processedAsset, thumbnail: item.thumbnail },
            ]),
          ),
        },
      });
      const network = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/assets/')) return new Response(png, { headers: { 'content-type': 'image/png' } });
        return new Response(
          JSON.stringify(url.endsWith('/state') ? snapshot : { aiProvider: 'mock', requiresPhoto: false }),
          { headers: { 'content-type': 'application/json' } },
        );
      });
      const store = createAppStore(stateStorage, new ApiClient('http://unit.test', vault, assetStorage));
      await vi.waitFor(() => expect(store.getState().apiOnline).toBe(true));
      expect(store.getState().items).toHaveLength(70);
      expect(network.mock.calls.filter(([url]) => String(url).includes('/assets/'))).toHaveLength(0);
      clearPreparedAssets();
      network.mockClear();
      const resumed = createAppStore(stateStorage, new ApiClient('http://unit.test', vault, assetStorage));
      await vi.waitFor(() => expect(resumed.getState().apiOnline).toBe(true));
      await resumed.getState().sync();
      expect(network.mock.calls.filter(([url]) => String(url).includes('/assets/'))).toHaveLength(0);
      network.mockClear();
      for (let index = 0; index < 100; index++) resumed.getState().cycle('TOP', 1);
      expect(network).not.toHaveBeenCalled();
      expect(resumed.getState().credits).toBe(100);
      expect(resumed.getState().jobs).toEqual([]);
    },
  );
  it('migrates legacy PNG data to an app-owned file without persisting base64 or fetching', async () => {
    const disk = files();
    const network = vi.spyOn(globalThis, 'fetch');
    const inline = encodePreparedAsset('image/png', png);
    const uri = (await disk.storage.restore(inline, 'account-a\n/assets/layer'))!;
    expect(uri).toMatch(/^file:\/\/\/app\/Documents\/stylim-prepared-v1\/[a-f0-9]{32}\.png$/);
    expect(disk.values.get(uri)).toEqual(png);
    clearPreparedAssets();
    expect(readPreparedAsset(uri)).toMatchObject({ kind: 'raster', mimeType: 'image/png', uri });
    expect(await disk.storage.restore(uri, 'account-a\n/assets/layer')).toBe(uri);
    expect(await disk.storage.restore(uri, 'account-b\n/assets/layer')).toBeNull();
    expect(network).not.toHaveBeenCalled();
  });
  it('rebases an iOS app-container URL and detects missing or corrupted files', async () => {
    const disk = files();
    const uri = await disk.storage.localize({ cacheKey: 'key', mimeType: 'image/png', bytes: png });
    const oldUri = uri.replace('/app/', '/old-container/');
    expect(await disk.storage.restore(oldUri, 'key')).toBe(uri);
    disk.values.set(uri, Uint8Array.from([1, 2, 3]));
    expect(await disk.storage.restore(uri, 'key')).toBeNull();
    disk.values.delete(uri);
    expect(await disk.storage.restore(uri, 'key')).toBeNull();
    expect(readPreparedAsset('file:///private/other.png')).toBeNull();
    expect(readPreparedAsset(uri.replace('/stylim-prepared-v1/', '/stylim-prepared-v1/../'))).toBeNull();
  });
  it('publishes only complete files and removes partial writes on failure', async () => {
    const disk = files();
    disk.driver.write = async (uri, bytes) => {
      disk.values.set(uri, bytes.slice(0, 8));
    };
    await expect(
      disk.storage.localize({ cacheKey: 'failed', mimeType: 'image/png', bytes: png }),
    ).rejects.toThrow('eksik');
    expect(disk.values.size).toBe(0);
  });
  it('coalesces concurrent preparation of the same asset into one disk write', async () => {
    const disk = files();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const originalWrite = disk.driver.write;
    const write = vi.fn(async (uri: string, bytes: Uint8Array) => {
      await gate;
      await originalWrite(uri, bytes);
    });
    disk.driver.write = write;
    const input = {
      cacheKey: 'same-account\n/assets/same-layer',
      mimeType: 'image/png' as const,
      bytes: png,
    };
    const first = disk.storage.localize(input);
    const second = disk.storage.localize(input);
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    release();
    const [firstUri, secondUri] = await Promise.all([first, second]);
    expect(firstUri).toBe(secondUri);
    expect(write).toHaveBeenCalledTimes(1);
    expect([...disk.values.keys()]).toEqual([firstUri]);
  });
  it('clears an in-flight write without publishing its asset into the next session', async () => {
    const disk = files();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const originalWrite = disk.driver.write;
    const write = vi.fn(async (uri: string, bytes: Uint8Array) => {
      await originalWrite(uri, bytes);
      await gate;
    });
    disk.driver.write = write;
    const pending = disk.storage.localize({ cacheKey: 'old-session', mimeType: 'image/png', bytes: png });
    const rejected = expect(pending).rejects.toThrow('Oturum değişti');
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1));
    expect([...disk.values.keys()].every((uri) => uri.endsWith('.tmp'))).toBe(true);
    const cleared = disk.storage.clear();
    release();
    await Promise.all([cleared, rejected]);
    expect(disk.values.size).toBe(0);
    const nextUri = await disk.storage.localize({
      cacheKey: 'new-session',
      mimeType: 'image/png',
      bytes: png,
    });
    expect([...disk.values.keys()]).toEqual([nextUri]);
  });
  it('keeps a new session write behind an unfinished directory clear', async () => {
    const disk = files();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const removeDirectory = disk.driver.clearDirectory;
    const clearDirectory = vi.fn(async () => {
      await gate;
      await removeDirectory();
    });
    disk.driver.clearDirectory = clearDirectory;
    const cleared = disk.storage.clear();
    await vi.waitFor(() => expect(clearDirectory).toHaveBeenCalledOnce());
    const write = vi.spyOn(disk.driver, 'write');
    const pending = disk.storage.localize({ cacheKey: 'new-session', mimeType: 'image/png', bytes: png });
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    // Flush several async driver steps while the prior session's clear remains blocked.
    for (let index = 0; index < 12; index++) await Promise.resolve();
    expect(write).not.toHaveBeenCalled();
    expect(settled).toBe(false);
    release();
    const [, uri] = await Promise.all([cleared, pending]);
    expect(disk.values.get(uri)).toEqual(png);
    expect(await disk.storage.restore(uri, 'new-session')).toBe(uri);
  });
  it.each(['localize', 'restore'] as const)(
    'does not return an existing file when a clear invalidates its %s check',
    async (method) => {
      const disk = files();
      const input = { cacheKey: 'old-session', mimeType: 'image/png' as const, bytes: png };
      const uri = await disk.storage.localize(input);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const originalHeader = disk.driver.header;
      const header = vi.fn(async (uri: string) => {
        const value = await originalHeader(uri);
        await gate;
        return value;
      });
      disk.driver.header = header;
      const pending =
        method === 'localize' ? disk.storage.localize(input) : disk.storage.restore(uri, input.cacheKey);
      const rejected = expect(pending).rejects.toThrow('Oturum değişti');
      await vi.waitFor(() => expect(header).toHaveBeenCalledOnce());
      const cleared = disk.storage.clear();
      release();
      await Promise.all([rejected, cleared]);
      expect(disk.values.size).toBe(0);
    },
  );
  it('stores alpha WebP locally while keeping the small SVG demo inline', async () => {
    const disk = files();
    const webp = Uint8Array.from([82, 73, 70, 70, 8, 0, 0, 0, 87, 69, 66, 80, 86, 80, 56, 76]);
    const uri = await disk.storage.localize({ cacheKey: 'webp', mimeType: 'image/webp', bytes: webp });
    expect(uri.endsWith('.webp')).toBe(true);
    expect(readPreparedAsset(uri)).toMatchObject({ kind: 'raster', mimeType: 'image/webp' });
    const demo = DEMO_ITEMS[0].processedAsset;
    expect(await disk.storage.restore(demo, 'demo')).toBe(demo);
    expect(disk.values.size).toBe(1);
  });
  it('downloads through the injected localizer and clears private files even if logout fails', async () => {
    const disk = files();
    const client = new ApiClient('http://unit.test', vault, disk.storage);
    await client.restore();
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(png, { headers: { 'content-type': 'image/png' } }));
    const uri = await client.requestAsset('/assets/item', true, 'account\n/assets/item');
    expect(uri.startsWith('file:')).toBe(true);
    expect(fetch.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer access' });
    fetch.mockRejectedValueOnce(new Error('Offline'));
    await expect(client.logout()).rejects.toThrow();
    expect(disk.values.size).toBe(0);
  });
  it('hydrates old state into small file references and restores after restart without asset requests', async () => {
    const disk = files();
    const stateStorage = memory();
    const inline = encodePreparedAsset('image/png', png);
    const user = { id: 'account', name: 'Test', email: 'test@example.com', credits: 10 };
    const item = { ...DEMO_ITEMS[0], processedAsset: inline, thumbnail: inline };
    const avatar = { ...DEMO_AVATAR, assetUrl: inline };
    const seeded = createAppStore(stateStorage);
    seeded.setState({
      mode: 'api',
      user,
      items: [item],
      avatar,
      selection: { ...EMPTY_SELECTION, topId: item.id },
      assetOrigins: {
        avatar: '/assets/avatar',
        items: { [item.id]: { processedAsset: '/assets/layer', thumbnail: '/assets/thumbnail' } },
      },
    });
    const snapshot = {
      user,
      avatar: { ...avatar, assetUrl: '/assets/avatar' },
      items: [{ ...item, processedAsset: '/assets/layer', thumbnail: '/assets/thumbnail' }],
      outfits: [],
      jobs: [],
    };
    const network = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/state'))
        return new Response(JSON.stringify(snapshot), { headers: { 'content-type': 'application/json' } });
      if (url.endsWith('/capabilities'))
        return new Response(JSON.stringify({ aiProvider: 'mock', requiresPhoto: false }), {
          headers: { 'content-type': 'application/json' },
        });
      throw new Error(`Unexpected asset request: ${url}`);
    });
    const first = createAppStore(stateStorage, new ApiClient('http://unit.test', vault, disk.storage));
    await vi.waitFor(() => expect(first.getState().apiOnline).toBe(true));
    expect(first.getState().items[0].processedAsset.startsWith('file:')).toBe(true);
    expect(stateStorage.values.get('stylim-v1')).not.toContain('data:image/png');
    expect(disk.values.size).toBe(3);
    clearPreparedAssets();
    const resumed = createAppStore(stateStorage, new ApiClient('http://unit.test', vault, disk.storage));
    await vi.waitFor(() => expect(resumed.getState().apiOnline).toBe(true));
    network.mockClear();
    resumed.getState().cycle('TOP', 1);
    resumed.getState().shuffle();
    expect(resumed.getState().avatar?.assetUrl).toBe(first.getState().avatar?.assetUrl);
    expect(network).not.toHaveBeenCalled();
    expect(resumed.getState().selection.topId).toBe(item.id);
    // A removed device file is repaired during explicit sync, never inside a swipe.
    disk.values.clear();
    network.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/assets/')) return new Response(png, { headers: { 'content-type': 'image/png' } });
      if (url.endsWith('/state'))
        return new Response(JSON.stringify(snapshot), { headers: { 'content-type': 'application/json' } });
      return new Response('{"aiProvider":"mock"}', { headers: { 'content-type': 'application/json' } });
    });
    await resumed.getState().sync();
    expect(network.mock.calls.filter(([url]) => String(url).includes('/assets/'))).toHaveLength(3);
    expect(disk.values.size).toBe(3);
  });
});
