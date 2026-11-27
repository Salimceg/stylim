import { Logger } from '@nestjs/common';
import type { Database } from './models';
import type { Repository } from './repository';
import type { StorageProvider } from './storage';

const logger = new Logger('AssetTransaction');

/** Only use with fresh, random keys created by storeAsset; never with existing object keys. */
export async function withAssetTransaction<T>(
  repo: Repository,
  storage: StorageProvider,
  operation: (state: Database, writes: StorageProvider) => Promise<T>,
): Promise<T> {
  const attempted = new Set<string>();
  const writes: StorageProvider = {
    get: (key) => storage.get(key),
    async put(key, data, mimeType) {
      // A failed remote write can still have reached storage, so include attempted keys.
      attempted.add(key);
      try {
        await storage.put(key, data, mimeType);
      } catch {
        throw new Error('Görsel kaydedilemedi. Bağlantıyı kontrol edip yeniden dene.');
      }
    },
  };
  try {
    return await repo.transact((state) => operation(state, writes));
  } catch (error) {
    if (attempted.size) {
      try {
        // A lost commit acknowledgement is not proof of rollback. Never remove a referenced asset.
        const referenced = await repo.read((state) =>
          state.assets.filter((asset) => attempted.has(asset.key)).map((asset) => asset.key),
        );
        const keep = new Set(referenced);
        const unused = [...attempted].filter((key) => !keep.has(key));
        if (unused.length && !storage.remove) {
          logger.warn('Storage adapter does not support rollback cleanup. Unreferenced files may remain.');
        } else {
          // Bound cleanup concurrency and keep the original transaction error.
          for (let offset = 0; offset < unused.length; offset += 3) {
            const results = await Promise.allSettled(
              unused.slice(offset, offset + 3).map((key) => storage.remove!(key)),
            );
            if (results.some((result) => result.status === 'rejected'))
              logger.warn('Asset rollback cleanup was incomplete. Unreferenced files may remain.');
          }
        }
      } catch {
        logger.warn('Could not verify asset references after a failed transaction; cleanup was skipped.');
      }
    }
    throw error;
  }
}
