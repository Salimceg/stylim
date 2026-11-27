import {
  decodeBase64,
  encodePreparedAsset,
  preparedFileMime,
  readPreparedAsset,
  validatePreparedAsset,
  type PreparedMime,
} from './assets';

export interface PreparedAssetInput {
  cacheKey: string;
  mimeType: PreparedMime;
  bytes: Uint8Array;
}
/** This boundary has no React Native dependency so API/core tests run directly under Node. */
export interface PreparedAssetStorage {
  localize(input: PreparedAssetInput): Promise<string>;
  restore(uri: string, cacheKey: string): Promise<string | null>;
  clear(): Promise<void>;
}
export const dataUriAssetStorage: PreparedAssetStorage = {
  async localize({ mimeType, bytes }) {
    return encodePreparedAsset(mimeType, bytes);
  },
  async restore(uri) {
    return uri.startsWith('data:') && readPreparedAsset(uri) ? uri : null;
  },
  async clear() {},
};

export interface PreparedFileDriver {
  /** App-owned document directory, ending in /stylim-prepared-v1. */
  rootUri: string;
  createDirectory(): Promise<void>;
  size(uri: string): Promise<number | null>;
  header(uri: string): Promise<Uint8Array>;
  write(uri: string, bytes: Uint8Array): Promise<void>;
  move(source: string, destination: string): Promise<void>;
  remove(uri: string): Promise<void>;
  clearDirectory(): Promise<void>;
}

// A deterministic filename, not an authentication primitive. Account+origin form the key;
// authorization remains at /assets, and no secret or raw account name is written into filenames.
export function preparedFileKey(value: string): string {
  const seeds = [2166136261, 3339675911, 2246822519, 3266489917];
  return seeds
    .map((seed) => {
      let hash = seed;
      for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
      return (hash >>> 0).toString(16).padStart(8, '0');
    })
    .join('');
}

/** Atomic writes publish only complete raster files. SVG demo vectors remain tiny inline values. */
export function createFileAssetStorage(driver: PreparedFileDriver): PreparedAssetStorage {
  const root = driver.rootUri.replace(/\/$/, '');
  if (!/^file:\/\//.test(root) || !root.endsWith('/stylim-prepared-v1'))
    throw new Error('Geçersiz uygulama görsel dizini.');
  const inFlight = new Map<string, Promise<string>>();
  let generation = 0;
  let clearing: Promise<void> = Promise.resolve();
  const assertGeneration = (epoch: number) => {
    if (epoch !== generation) throw new Error('Oturum değişti; görsel önbelleği temizlendi.');
  };
  const fileUri = (key: string, mime: PreparedMime) =>
    `${root}/${preparedFileKey(key)}.${mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png'}`;
  const available = async (uri: string, mime: PreparedMime): Promise<boolean> => {
    try {
      const size = await driver.size(uri);
      if (!size || size > 12 * 1024 * 1024) return false;
      validatePreparedAsset(mime, await driver.header(uri));
      return true;
    } catch {
      return false;
    }
  };
  const storage: PreparedAssetStorage = {
    async localize(input) {
      const mime = validatePreparedAsset(input.mimeType, input.bytes);
      const epoch = generation;
      // A sign-out can finish deleting the directory after a new sign-in has started.
      // New writes must wait for that deletion; old writes are invalidated immediately.
      await clearing;
      assertGeneration(epoch);
      if (mime === 'image/svg+xml') return encodePreparedAsset(mime, input.bytes);
      const destination = fileUri(input.cacheKey, mime);
      const existing = inFlight.get(destination);
      if (existing) return existing;
      const write = (async () => {
        const exists = await available(destination, mime);
        assertGeneration(epoch);
        if (exists) return destination;
        const temporary = `${destination}.${Math.random().toString(36).slice(2)}.tmp`;
        try {
          await driver.createDirectory();
          await driver.write(temporary, input.bytes);
          if ((await driver.size(temporary)) !== input.bytes.length)
            throw new Error('Görsel dosyası eksik yazıldı.');
          if (epoch !== generation) throw new Error('Oturum değişti; görsel önbelleği temizlendi.');
          await driver.move(temporary, destination);
          if (epoch !== generation) {
            await driver.remove(destination);
            throw new Error('Oturum değişti; görsel önbelleği temizlendi.');
          }
          return destination;
        } finally {
          await driver.remove(temporary).catch(() => {});
        }
      })().finally(() => {
        inFlight.delete(destination);
      });
      inFlight.set(destination, write);
      return write;
    },
    async restore(uri, cacheKey) {
      const epoch = generation;
      await clearing;
      assertGeneration(epoch);
      const asset = readPreparedAsset(uri);
      if (!asset) return null;
      if (asset.kind === 'svg') return uri;
      if (uri.startsWith('data:')) {
        const bytes = decodeBase64(uri.slice(uri.indexOf(',') + 1));
        return storage.localize({ cacheKey, mimeType: asset.mimeType, bytes });
      }
      const mime = preparedFileMime(uri);
      if (!mime) return null;
      const destination = fileUri(cacheKey, mime);
      // Rebase a persisted iOS application-container path after an app update/restore.
      if (uri.slice(uri.lastIndexOf('/') + 1) !== destination.slice(destination.lastIndexOf('/') + 1))
        return null;
      const exists = await available(destination, mime);
      assertGeneration(epoch);
      return exists ? destination : null;
    },
    async clear() {
      generation += 1;
      clearing = Promise.allSettled([...inFlight.values(), clearing]).then(() => driver.clearDirectory());
      await clearing;
    },
  };
  return storage;
}
