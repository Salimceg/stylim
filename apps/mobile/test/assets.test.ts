import { describe, expect, it } from 'vitest';
import { DEMO_ITEMS } from '@stylim/shared';
import {
  encodeBase64,
  encodePreparedAsset,
  readPreparedAsset,
  clearPreparedAssets,
  cachePreparedAsset,
  readCachedPreparedAsset,
} from '../src/services/assets';
describe('offline prepared raster and vector boundary', () => {
  it('encodes binary across chunk boundaries and padding exactly', () => {
    for (const size of [1, 2, 3, 12287, 12288, 12289, 25003]) {
      const bytes = Uint8Array.from({ length: size }, (_, i) => i % 256);
      expect(encodeBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
    }
  });
  it('retains raster data after memory cache eviction without loading a remote URI', () => {
    const bytes = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const uri = encodePreparedAsset('image/png', bytes);
    clearPreparedAssets();
    expect(readPreparedAsset(uri)).toMatchObject({ kind: 'raster', mimeType: 'image/png', uri });
    expect(readPreparedAsset('https://example.test/photo.png')).toBeNull();
  });
  it('rejects script, external SVG resources, false MIME and malformed data', () => {
    const encode = (s: string) => new TextEncoder().encode(s);
    expect(() =>
      encodePreparedAsset('image/svg+xml', encode('<svg><image href="https://external.test/x"/></svg>')),
    ).toThrow();
    expect(() => encodePreparedAsset('image/svg+xml', encode('<svg onload="run()"/>'))).toThrow();
    expect(() => encodePreparedAsset('image/png', encode('<script/>'))).toThrow();
    expect(readPreparedAsset('data:image/png;base64,INVALID')).toBeNull();
  });
  it('keeps authenticated cache entries separated by account and clears on sign-out', () => {
    const uri = DEMO_ITEMS[0].processedAsset;
    cachePreparedAsset('account-a', '/assets/example', uri);
    expect(readCachedPreparedAsset('account-b', '/assets/example')).toBeNull();
    expect(readCachedPreparedAsset('account-a', '/assets/example')).toBe(uri);
    clearPreparedAssets();
    expect(readCachedPreparedAsset('account-a', '/assets/example')).toBeNull();
  });
});
