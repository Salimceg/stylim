import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { RecordsExport } from '@stylim/shared';
import { shareRecordsFile } from './export-document';

const directory = new Directory(Paths.cache, 'stylim-record-exports-v1');
export function saveRecordsFile(document: RecordsExport, isCurrent: () => boolean) {
  return shareRecordsFile(document, isCurrent, {
    available: () => Sharing.isAvailableAsync(),
    async removeOldFiles() {
      directory.create({ intermediates: true, idempotent: true });
      for (const entry of directory.list()) {
        if (
          entry instanceof File &&
          entry.name.startsWith('stylim-kayitlar-') &&
          entry.lastModified != null &&
          entry.lastModified < Date.now() - 86400_000
        )
          entry.delete();
      }
    },
    async write(filename, content) {
      const unique = filename.replace('.json', `-${Math.random().toString(36).slice(2, 10)}.json`);
      const file = new File(directory, unique);
      let created = false;
      try {
        file.create({ overwrite: false });
        created = true;
        file.write(content);
        return file.uri;
      } catch (error) {
        if (created && file.exists) file.delete();
        throw error;
      }
    },
    async remove(uri) {
      const file = new File(uri);
      if (file.exists) file.delete();
    },
    share: (uri) =>
      Sharing.shareAsync(uri, {
        mimeType: 'application/json',
        UTI: 'public.json',
        dialogTitle: 'STYLIM kayıtlarını kaydet',
      }),
  });
}
