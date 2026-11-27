import sharp from 'sharp';
import { createHash } from 'node:crypto';

export class EvaluationImageError extends Error {
  constructor() {
    super(
      'Deneme görseli okunamadı. Tek kare PNG, JPEG veya WebP; en fazla 6 MiB ve 25 megapiksel kullanın.',
    );
  }
}

/** Upright pixels with no EXIF/GPS, filenames, public URLs or embedded metadata. */
export async function normalizeEvaluationInput(input: Buffer): Promise<Buffer> {
  try {
    if (!input.length || input.length > 6 * 1024 * 1024) throw new Error();
    const image = sharp(input, { limitInputPixels: 25_000_000, failOn: 'warning' });
    const meta = await image.metadata();
    if (
      !['png', 'jpeg', 'webp'].includes(meta.format ?? '') ||
      (meta.pages ?? 1) !== 1 ||
      !meta.width ||
      !meta.height ||
      Math.min(meta.width, meta.height) < 128 ||
      Math.max(meta.width / meta.height, meta.height / meta.width) > 8
    )
      throw new Error();
    const result = await image
      .rotate()
      .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 95 })
      .toBuffer();
    if (result.length > 6 * 1024 * 1024) throw new Error();
    return result;
  } catch {
    throw new EvaluationImageError();
  }
}

/** A valid full photo is NOT proof of visual fidelity and NOT a valid wardrobe layer. */
export async function validateEvaluationOutput(input: Buffer): Promise<Buffer> {
  try {
    if (input.length < 16 || input.length > 12 * 1024 * 1024) throw new Error();
    const image = sharp(input, { limitInputPixels: 16_000_000, failOn: 'warning' });
    const meta = await image.metadata();
    if (
      meta.format !== 'png' ||
      (meta.pages ?? 1) !== 1 ||
      !meta.width ||
      !meta.height ||
      Math.min(meta.width, meta.height) < 128
    )
      throw new Error();
    return await image.toColourspace('srgb').png().toBuffer();
  } catch {
    throw new EvaluationImageError();
  }
}

export const imageDigest = (image: Buffer) => createHash('sha256').update(image).digest('hex');
