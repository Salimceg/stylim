/** Prepared image bytes are localized before a layer becomes selectable. Renderers never fetch. */
export type PreparedMime = 'image/svg+xml' | 'image/png' | 'image/webp' | 'image/jpeg';
export type PreparedAsset =
  | { kind: 'svg'; mimeType: 'image/svg+xml'; uri: string; xml: string }
  | { kind: 'raster'; mimeType: 'image/png' | 'image/webp' | 'image/jpeg'; uri: string };
export interface AssetOrigins {
  avatar?: string;
  items: Record<string, { processedAsset: string; thumbnail: string }>;
}

const cache = new Map<string, string>();
const parsed = new Map<string, PreparedAsset>();
const MAX_CACHE_ENTRIES = 120;
export const MAX_PREPARED_ASSET_BYTES = 12 * 1024 * 1024;
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const MIME_TYPES: PreparedMime[] = ['image/svg+xml', 'image/png', 'image/webp', 'image/jpeg'];

export function normalizeAssetMime(value: string | null): PreparedMime | null {
  const mime = value?.split(';')[0].trim().toLowerCase();
  return MIME_TYPES.find((candidate) => candidate === mime) ?? null;
}
export function encodeBase64(bytes: Uint8Array): string {
  const blocks: string[] = [];
  for (let start = 0; start < bytes.length; start += 12288) {
    let block = '';
    for (let i = start; i < Math.min(start + 12288, bytes.length); i += 3) {
      const a = bytes[i];
      const b = bytes[i + 1] ?? 0;
      const c = bytes[i + 2] ?? 0;
      block +=
        BASE64[a >> 2] +
        BASE64[((a & 3) << 4) | (b >> 4)] +
        (i + 1 < bytes.length ? BASE64[((b & 15) << 2) | (c >> 6)] : '=') +
        (i + 2 < bytes.length ? BASE64[c & 63] : '=');
    }
    blocks.push(block);
  }
  return blocks.join('');
}
export function decodeBase64(value: string): Uint8Array {
  if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value))
    throw new Error('Geçersiz görsel verisi.');
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array((value.length / 4) * 3 - padding);
  for (let i = 0, offset = 0; i < value.length; i += 4) {
    const code =
      (BASE64.indexOf(value[i]) << 18) |
      (BASE64.indexOf(value[i + 1]) << 12) |
      (Math.max(0, BASE64.indexOf(value[i + 2])) << 6) |
      Math.max(0, BASE64.indexOf(value[i + 3]));
    if (offset < bytes.length) bytes[offset++] = (code >> 16) & 255;
    if (offset < bytes.length) bytes[offset++] = (code >> 8) & 255;
    if (offset < bytes.length) bytes[offset++] = code & 255;
  }
  return bytes;
}
function decodeUtf8(bytes: Uint8Array): string {
  // Hermes and browsers can both decode UTF-8 without Buffer or a Node polyfill.
  return decodeURIComponent(Array.from(bytes, (byte) => `%${byte.toString(16).padStart(2, '0')}`).join(''));
}
function validateSvg(svg: string): void {
  if (
    !/<svg(?:\s|>)/i.test(svg) ||
    /<!DOCTYPE|<!ENTITY|<script|<foreignObject|<iframe|<object|<embed|<image|\bon\w+\s*=|(?:href|src)\s*=\s*["'](?!#)|url\s*\(\s*["']?(?!#)/i.test(
      svg,
    )
  )
    throw new Error('Geçersiz veya dış içerik yükleyen SVG katmanı.');
}
function matchesRaster(bytes: Uint8Array, mime: PreparedMime): boolean {
  if (mime === 'image/png') return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte);
  if (mime === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === 'image/webp')
    return (
      String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
    );
  return false;
}
export function validatePreparedAsset(mimeValue: string | null, bytes: Uint8Array): PreparedMime {
  const mime = normalizeAssetMime(mimeValue);
  if (!mime) throw new Error('Hazırlanan görselin dosya türü desteklenmiyor.');
  if (!bytes.length || bytes.length > MAX_PREPARED_ASSET_BYTES)
    throw new Error('Hazırlanan görsel boş veya 12 MB sınırını aşıyor.');
  if (mime === 'image/svg+xml') validateSvg(decodeUtf8(bytes));
  else if (!matchesRaster(bytes, mime))
    throw new Error('Görsel içeriği bildirilen dosya türüyle eşleşmiyor.');
  return mime;
}
/** Only our generated raster filenames are renderable file URIs; never arbitrary user files. */
export function preparedFileMime(uri: string): Exclude<PreparedMime, 'image/svg+xml'> | null {
  const match = /^file:\/\/\/[^?#]*\/stylim-prepared-v1\/([a-f0-9]{32})\.(png|webp|jpg)$/.exec(uri);
  if (!match || /(?:^|\/|%2f)(?:\.\.|%2e)(?:\/|%2f|$)/i.test(uri)) return null;
  return match[2] === 'jpg' ? 'image/jpeg' : match[2] === 'png' ? 'image/png' : 'image/webp';
}
function remember(uri: string, value: PreparedAsset): PreparedAsset {
  parsed.set(uri, value);
  if (parsed.size > MAX_CACHE_ENTRIES) parsed.delete(parsed.keys().next().value!);
  return value;
}
export function encodePreparedAsset(mimeValue: string | null, bytes: Uint8Array): string {
  const mime = validatePreparedAsset(mimeValue, bytes);
  if (mime === 'image/svg+xml') {
    const xml = decodeUtf8(bytes);
    validateSvg(xml);
    const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
    remember(uri, { kind: 'svg', mimeType: mime, uri, xml });
    return uri;
  }
  if (!matchesRaster(bytes, mime)) throw new Error('Görsel içeriği bildirilen dosya türüyle eşleşmiyor.');
  const uri = `data:${mime};base64,${encodeBase64(bytes)}`;
  remember(uri, { kind: 'raster', mimeType: mime, uri });
  return uri;
}
export function readPreparedAsset(uri: string): PreparedAsset | null {
  const existing = parsed.get(uri);
  if (existing) return existing;
  const fileMime = preparedFileMime(uri);
  if (fileMime) return remember(uri, { kind: 'raster', mimeType: fileMime, uri });
  const match = /^data:(image\/(?:svg\+xml|png|webp|jpeg))((?:;charset=utf-8)?(?:;base64)?),([\s\S]+)$/i.exec(
    uri,
  );
  if (!match || uri.length > MAX_PREPARED_ASSET_BYTES * 4) return null;
  const mime = normalizeAssetMime(match[1]);
  if (!mime) return null;
  try {
    if (mime === 'image/svg+xml') {
      const xml = match[2].includes(';base64')
        ? decodeUtf8(decodeBase64(match[3]))
        : decodeURIComponent(match[3]);
      validateSvg(xml);
      return remember(uri, { kind: 'svg', mimeType: mime, uri, xml });
    }
    if (!match[2].includes(';base64')) return null;
    // Only decode a small header here. Full bytes have already been validated on ingestion.
    const header = decodeBase64(match[3].slice(0, Math.min(24, match[3].length)));
    if (!matchesRaster(header, mime) || !/^[A-Za-z0-9+/]*={0,2}$/.test(match[3]) || match[3].length % 4 !== 0)
      return null;
    return remember(uri, { kind: 'raster', mimeType: mime, uri });
  } catch {
    return null;
  }
}
export function readPreparedSvg(uri: string): string | null {
  const asset = readPreparedAsset(uri);
  return asset?.kind === 'svg' ? asset.xml : null;
}
export function cachePreparedAsset(namespace: string, remoteUri: string, dataUri: string): void {
  if (!readPreparedAsset(dataUri)) throw new Error('Hazırlanan katman güvenli bir yerel görsel değil.');
  cache.set(`${namespace}\n${remoteUri}`, dataUri);
  if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
}
export function readCachedPreparedAsset(namespace: string, remoteUri: string): string | null {
  return cache.get(`${namespace}\n${remoteUri}`) ?? null;
}
export function clearPreparedAssets(): void {
  cache.clear();
  parsed.clear();
}
