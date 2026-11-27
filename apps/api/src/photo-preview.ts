import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import { MAX_PRIVATE_ASSET_BYTES } from './storage';

const MAX_PREVIEW_PIXELS = 25_000_000;
export const MAX_PHOTO_PREVIEW_BYTES = 2 * 1024 * 1024;
const PHOTO_MIME_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpeg',
  'image/webp': 'webp',
};

/** Ephemeral review image: bounded raster decode, upright orientation, no embedded metadata. */
export async function createPhotoPreview(bytes: Buffer, mimeType: string): Promise<Buffer> {
  const format = PHOTO_MIME_TYPES[mimeType];
  if (!format)
    throw new BadRequestException('Önizleme yalnız PNG, JPEG veya WebP fotoğraflar için kullanılabilir.');
  try {
    if (bytes.length < 16 || bytes.length > MAX_PRIVATE_ASSET_BYTES) throw new Error('Invalid size');
    const hasRasterSignature =
      format === 'png'
        ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : format === 'jpeg'
          ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
          : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
    if (!hasRasterSignature) throw new Error('Invalid raster signature');
    const image = sharp(bytes, { limitInputPixels: MAX_PREVIEW_PIXELS, failOn: 'warning' });
    const metadata = await image.metadata();
    if (
      metadata.format !== format ||
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > MAX_PREVIEW_PIXELS ||
      (metadata.pages ?? 1) !== 1
    )
      throw new Error('Invalid photo');
    // sharp strips EXIF/XMP/IPTC/ICC by default; never call withMetadata on this pipeline.
    const preview = await image
      .rotate()
      .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
      .toColourspace('srgb')
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer();
    if (preview.length > MAX_PHOTO_PREVIEW_BYTES) throw new Error('Preview too large');
    return preview;
  } catch {
    throw new BadRequestException(
      'Fotoğraf önizlemesi oluşturulamadı. Geçerli, tek kare ve en fazla 25 megapiksel fotoğraf gerekli.',
    );
  }
}
