import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  platform: { OS: 'web' },
  cache: vi.fn(),
  download: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: mocks.platform }));
vi.mock('../src/services/demo-assets', () => ({
  bundledDemoEntries: () => Array.from({ length: 16 }, (_, index) => [`asset-${index}`, index]),
  cacheDemoSource: mocks.cache,
}));
vi.mock('expo-asset', () => ({
  Asset: {
    fromModule: (index: number) => ({
      uri: `http://localhost/assets/${index}.png`,
      localUri: `file:///cache/${index}.png`,
      downloadAsync: () => mocks.download(index),
    }),
  },
}));
const png = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
    'base64',
  ),
);
beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.platform.OS = 'web';
  mocks.download.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('demo preparation before offline outfit changes', () => {
  it('coalesces startup, limits loading to three and retains only local image sources', async () => {
    let active = 0;
    let peak = 0;
    const fetcher = vi.fn(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 2));
      active--;
      return new Response(png, { status: 200 });
    });
    vi.stubGlobal('fetch', fetcher);
    const { prepareDemoImages, demoImagesReady } = await import('../src/services/demo-preload');
    expect(demoImagesReady()).toBe(false);
    const first = prepareDemoImages();
    expect(prepareDemoImages()).toBe(first);
    await first;
    expect(peak).toBe(3);
    expect(demoImagesReady()).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(16);
    expect(new Set(mocks.cache.mock.calls.map(([id]) => id)).size).toBe(16);
    for (const [, source] of mocks.cache.mock.calls) expect(source.uri).toMatch(/^data:image\/png;base64,/);
    await prepareDemoImages();
    expect(fetcher).toHaveBeenCalledTimes(16);
  });

  it('does not mark failed preparation ready and can recover on an explicit retry', async () => {
    const fetcher = vi.fn(async () => new Response('unavailable', { status: 503 }));
    vi.stubGlobal('fetch', fetcher);
    const { prepareDemoImages, demoImagesReady } = await import('../src/services/demo-preload');
    await expect(prepareDemoImages()).rejects.toThrow('yüklenemedi');
    expect(demoImagesReady()).toBe(false);
    expect(mocks.cache).not.toHaveBeenCalled();
    fetcher.mockImplementation(async () => new Response(png, { status: 200 }));
    await prepareDemoImages();
    expect(demoImagesReady()).toBe(true);
    expect(mocks.cache).toHaveBeenCalledTimes(16);
  });

  it('uses downloaded file URIs on native without browser data URI downloads', async () => {
    mocks.platform.OS = 'ios';
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const { prepareDemoImages } = await import('../src/services/demo-preload');
    await prepareDemoImages();
    expect(fetcher).not.toHaveBeenCalled();
    expect(mocks.download).toHaveBeenCalledTimes(16);
    for (const [, source] of mocks.cache.mock.calls) expect(source.uri).toMatch(/^file:\/\/\/cache\//);
  });
});
