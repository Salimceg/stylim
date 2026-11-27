import { decodeBase64, validatePreparedAsset } from './assets';

const MAX_BYTES = 6 * 1024 * 1024;
const READ_TIMEOUT_MS = 20_000;
const READ_ERROR = 'Fotoğraf okunamadı. Galeriden yeniden seçip tekrar dene.';
const TIMEOUT_ERROR = 'Fotoğrafın okunması çok uzun sürdü. Galeriden yeniden seçip tekrar dene.';
const FORMAT_ERROR = 'JPEG, PNG veya WebP formatında bir fotoğraf seç.';
const formats = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Local picker files only. A stalled device read must never keep an upload busy forever. */
export async function readPhotoPayload(uri: string) {
  if (
    !/^(?:file:\/\/\/|content:\/\/|blob:(?:https?:\/\/|null\/)|data:image\/(?:jpeg|png|webp)[;,])/i.test(uri)
  )
    throw new Error(READ_ERROR);
  const controller = new AbortController();
  let active = true;
  let reader: FileReader | undefined;
  let rejectReader: ((error: Error) => void) | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const assertActive = () => {
    if (!active) throw new Error(TIMEOUT_ERROR);
  };
  const deadline = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      active = false;
      controller.abort();
      reject(new Error(TIMEOUT_ERROR));
    }, READ_TIMEOUT_MS);
  });
  const read = async () => {
    const response = await fetch(uri, { signal: controller.signal });
    assertActive();
    if (!response.ok) throw new Error(READ_ERROR);
    const declaredSize = Number(response.headers.get('content-length'));
    if (Number.isFinite(declaredSize) && declaredSize > MAX_BYTES)
      throw new Error('Her fotoğraf en fazla 6 MB olabilir.');
    const blob = await response.blob();
    assertActive();
    if (blob.size > MAX_BYTES) throw new Error('Her fotoğraf en fazla 6 MB olabilir.');
    if (blob.size < 16) throw new Error(READ_ERROR);
    const declaredMime = blob.type.split(';')[0].trim().toLowerCase();
    // Some device file readers return a generic type. Infer only recognized raster signatures.
    const genericMime = !declaredMime || declaredMime === 'application/octet-stream';
    if (!genericMime && !formats.some((format) => format === declaredMime)) throw new Error(FORMAT_ERROR);
    const encoded = await new Promise<string>((resolve, reject) => {
      rejectReader = reject;
      reader = new FileReader();
      reader.onerror = () => reject(new Error(READ_ERROR));
      reader.onabort = () => reject(new Error(READ_ERROR));
      reader.onload = () => {
        if (typeof reader?.result !== 'string') {
          reject(new Error(READ_ERROR));
          return;
        }
        resolve(reader.result);
      };
      reader.readAsDataURL(blob);
    });
    assertActive();
    const match = /^data:[^,]*;base64,([A-Za-z0-9+/]*={0,2})$/.exec(encoded);
    if (!match || match[1].length % 4 !== 0 || match[1].length > 4 * Math.ceil(MAX_BYTES / 3))
      throw new Error(READ_ERROR);
    const base64 = match[1];
    const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
    if ((base64.length / 4) * 3 - padding !== blob.size) throw new Error(READ_ERROR);
    const header = decodeBase64(base64.slice(0, 24));
    const mimeType = formats.find((format) => {
      if (!genericMime && declaredMime !== format) return false;
      try {
        validatePreparedAsset(format, header);
        return true;
      } catch {
        return false;
      }
    });
    if (!mimeType) throw new Error(FORMAT_ERROR);
    return { base64, mimeType, filename: `photo.${mimeType === 'image/jpeg' ? 'jpg' : mimeType.slice(6)}` };
  };
  try {
    return await Promise.race([read(), deadline]);
  } catch (error) {
    const safeMessages = [READ_ERROR, TIMEOUT_ERROR, FORMAT_ERROR, 'Her fotoğraf en fazla 6 MB olabilir.'];
    throw new Error(
      error instanceof Error && safeMessages.includes(error.message) ? error.message : READ_ERROR,
    );
  } finally {
    active = false;
    clearTimeout(timeout);
    controller.abort();
    if (reader) {
      reader.onload = null;
      reader.onerror = null;
      reader.onabort = null;
      if (reader.readyState === 1) {
        try {
          reader.abort();
        } catch {
          /* Cleanup must preserve the read error. */
        }
      }
    }
    rejectReader?.(new Error(READ_ERROR));
  }
}
