import type { RecordsExport } from '@stylim/shared';
import { assertExportCurrent, prepareExportDocument } from './export-document';

export async function saveRecordsFile(
  documentData: RecordsExport,
  isCurrent: () => boolean,
): Promise<'download-started'> {
  assertExportCurrent(isCurrent);
  if (typeof document === 'undefined') throw new Error('Dosya indirmek için uygulamayı tarayıcıda aç.');
  const { filename, json } = prepareExportDocument(documentData);
  const uri = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  try {
    link.href = uri;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    assertExportCurrent(isCurrent);
    link.click();
  } finally {
    link.remove();
    // Give the browser time to acquire the download before releasing its in-memory URL.
    setTimeout(() => URL.revokeObjectURL(uri), 30_000);
  }
  return 'download-started';
}
