import { metadataEnabled } from './garment-analysis';
import { MockAIProvider, type VirtualTryOnProvider } from './providers';
import { OpenAIImagesProvider, selectGarmentStrategy } from './openai-provider';
import { selectImageQuality } from './image-model';
export function createProvider(env: NodeJS.ProcessEnv = process.env): VirtualTryOnProvider {
  if (!env.AI_PROVIDER || env.AI_PROVIDER === 'mock') return new MockAIProvider();
  if (env.AI_PROVIDER !== 'openai') throw new Error('AI_PROVIDER mock veya openai olmalı.');
  return new OpenAIImagesProvider({
    garmentMetadata: metadataEnabled(env.OPENAI_GARMENT_METADATA),
    apiKey: env.OPENAI_API_KEY ?? '',
    model: env.OPENAI_IMAGE_MODEL,
    quality: selectImageQuality(env.OPENAI_IMAGE_QUALITY),
    garmentStrategy: selectGarmentStrategy(env.OPENAI_GARMENT_STRATEGY),
  });
}
