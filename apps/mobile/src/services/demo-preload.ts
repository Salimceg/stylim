import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import { bundledDemoEntries, cacheDemoSource } from './demo-assets';
import { encodePreparedAsset } from './assets';

let preparation: Promise<void> | undefined;
let ready = false;
export const demoImagesReady = () => ready;

/** Preparation happens once before the wardrobe opens, never from swipe/shuffle. */
export function prepareDemoImages(): Promise<void> {
  if (preparation) return preparation;
  preparation = (async () => {
    const entries = bundledDemoEntries();
    let cursor = 0;
    const results = await Promise.allSettled(
      Array.from({ length: 3 }, async () => {
        while (cursor < entries.length) {
          const [id, source] = entries[cursor++];
          const asset = Asset.fromModule(source as number);
          if (Platform.OS === 'web') {
            // Local data URIs prevent a later browser request when switching categories.
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 20000);
            try {
              const response = await fetch(asset.uri, { signal: controller.signal });
              if (!response.ok) throw new Error('Demo görselleri yüklenemedi.');
              const bytes = new Uint8Array(await response.arrayBuffer());
              const mime = String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' ? 'image/webp' : 'image/png';
              cacheDemoSource(id, { uri: encodePreparedAsset(mime, bytes) });
            } finally {
              clearTimeout(timeout);
            }
          } else {
            await asset.downloadAsync();
            if (!asset.localUri) throw new Error('Demo görselleri cihaza kaydedilemedi.');
            cacheDemoSource(id, { uri: asset.localUri });
          }
        }
      }),
    );
    const failure = results.find((result) => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    ready = true;
  })().catch((error: unknown) => {
    preparation = undefined;
    throw error;
  });
  return preparation;
}
