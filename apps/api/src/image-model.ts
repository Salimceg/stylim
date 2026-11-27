/** Explicit adapter contracts, not an automatic newest-model or fallback selector. */
export const OPENAI_IMAGE_MODELS = [
  'gpt-image-2.5-sunburst',
  'gpt-image-2.5-flare',
  'gpt-image-2',
  'gpt-image-1.5',
] as const;
export type OpenAIImageModel = (typeof OPENAI_IMAGE_MODELS)[number];
export type OpenAIImageQuality = 'low' | 'medium' | 'high';

// OpenAI documents opaque and transparent edit backgrounds for the 2.5 family (not preview).
export const DEFAULT_OPENAI_IMAGE_MODEL: OpenAIImageModel = 'gpt-image-2.5-sunburst';

// Announced shutdowns (developers.openai.com/api/docs/deprecations, checked 20 Nov 2026).
export const LEGACY_IMAGE_SHUTDOWN_MS = Date.UTC(2026, 11, 1); // gpt-image-1.5
export const GPT_IMAGE_2_SHUTDOWN_MS = Date.UTC(2027, 1, 10); // gpt-image-2
export const IMAGE_MODEL_SHUTDOWN: Readonly<Partial<Record<OpenAIImageModel, number>>> = Object.freeze({
  'gpt-image-1.5': LEGACY_IMAGE_SHUTDOWN_MS,
  'gpt-image-2': GPT_IMAGE_2_SHUTDOWN_MS,
});
/** Models whose transparent background support OpenAI labels preview. */
export const PREVIEW_TRANSPARENCY_MODELS: readonly OpenAIImageModel[] = ['gpt-image-2'];

export function selectImageModel(value: string = DEFAULT_OPENAI_IMAGE_MODEL): OpenAIImageModel {
  const model = OPENAI_IMAGE_MODELS.find((candidate) => candidate === value);
  if (model) return model;
  // Never interpolate a value: a secret may have been pasted into the wrong setting.
  throw new Error(`OPENAI_IMAGE_MODEL şunlardan biri olmalı: ${OPENAI_IMAGE_MODELS.join(', ')}.`);
}

export function selectImageQuality(value: string = 'medium'): OpenAIImageQuality {
  if (value === 'low' || value === 'medium' || value === 'high') return value;
  throw new Error('OPENAI_IMAGE_QUALITY low, medium veya high olmalı.');
}

export function assertImageModelAvailable(model: OpenAIImageModel, at = Date.now()): void {
  const shutdown = IMAGE_MODEL_SHUTDOWN[model];
  if (shutdown !== undefined && at >= shutdown)
    throw new Error(`${model} kullanım süresi doldu. Sunucu model ayarını güncelleyin; istek gönderilmedi.`);
}

export function imageEditSettings(model: OpenAIImageModel, quality: OpenAIImageQuality) {
  return {
    model,
    quality,
    n: 1,
    size: '1024x1536',
    background: 'transparent',
    output_format: 'png',
    // Only 1.5 documents input_fidelity=high; image 2 rejects it and 2.5 does not document it.
    ...(model === 'gpt-image-1.5' ? { input_fidelity: 'high' } : {}),
  } as const;
}
