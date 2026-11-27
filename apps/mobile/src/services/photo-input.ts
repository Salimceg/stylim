export interface PhotoInput {
  uri: string;
  width: number;
  height: number;
  fileSize?: number;
  mimeType?: string;
}

const MAX_BYTES = 6 * 1024 * 1024;
const MAX_EDGE = 8000;
const MAX_PIXELS = 25_000_000;
const ACCEPTED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** Early picker-metadata checks only. The server still decodes and validates actual bytes. */
export function validatePhotoInput(input: PhotoInput): string | null {
  if (!input.uri.trim()) return 'Fotoğraf seçilemedi. Lütfen yeniden seç.';
  // Use the picker's output MIME, never the filename of the original HEIC/photo library asset.
  const mime = input.mimeType?.split(';')[0].trim().toLowerCase();
  if (mime && !ACCEPTED_MIME.has(mime)) return 'JPEG, PNG veya WebP formatında bir fotoğraf seç.';
  if (input.fileSize !== undefined) {
    if (!Number.isSafeInteger(input.fileSize) || input.fileSize < 16)
      return 'Fotoğraf dosyası boş veya okunamıyor. Lütfen başka bir fotoğraf seç.';
    if (input.fileSize > MAX_BYTES) return 'Fotoğraf en fazla 6 MB olabilir.';
  }
  if (
    !Number.isSafeInteger(input.width) ||
    !Number.isSafeInteger(input.height) ||
    input.width <= 0 ||
    input.height <= 0
  )
    return 'Fotoğraf boyutları okunamadı. Lütfen başka bir fotoğraf seç.';
  if (Math.max(input.width, input.height) > MAX_EDGE)
    return 'Fotoğrafın uzun kenarı en fazla 8000 piksel olabilir.';
  if (input.width * input.height > MAX_PIXELS) return 'Fotoğraf en fazla 25 megapiksel olabilir.';
  return null;
}
