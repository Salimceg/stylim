import { exportFilename, type RecordsExport } from '@stylim/shared';
export function prepareExportDocument(document: RecordsExport) {
  const filename = exportFilename(document.exportedAt);
  const json = `${JSON.stringify(document, null, 2)}\n`;
  if (json.length > 5_000_000)
    throw new Error('Bu dışa aktarma dosyası cihazda hazırlanamayacak kadar büyük.');
  return { filename, json };
}
export function assertExportCurrent(isCurrent: () => boolean) {
  if (!isCurrent()) throw new Error('Oturum veya pencere değişti; dışa aktarma iptal edildi.');
}
export interface NativeExportDriver {
  available(): Promise<boolean>;
  removeOldFiles(): Promise<void>;
  write(filename: string, content: string): Promise<string>;
  remove(uri: string): Promise<void>;
  share(uri: string): Promise<void>;
}
export async function shareRecordsFile(
  document: RecordsExport,
  isCurrent: () => boolean,
  driver: NativeExportDriver,
): Promise<'share-opened'> {
  assertExportCurrent(isCurrent);
  if (!(await driver.available()))
    throw new Error('Bu cihazda dosya paylaşımı kullanılamıyor. Web sürümünden indirebilirsin.');
  assertExportCurrent(isCurrent);
  const prepared = prepareExportDocument(document);
  await driver.removeOldFiles();
  assertExportCurrent(isCurrent);
  let uri: string | undefined;
  try {
    uri = await driver.write(prepared.filename, prepared.json);
    assertExportCurrent(isCurrent);
    await driver.share(uri);
    // Android can resolve on selection while the recipient is still reading the file.
    // Keep successful shares in the private cache until the next age-based cleanup.
    return 'share-opened';
  } catch (error) {
    if (uri) await driver.remove(uri).catch(() => {});
    throw error;
  }
}
