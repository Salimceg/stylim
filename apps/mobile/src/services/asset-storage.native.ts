import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { createFileAssetStorage } from './asset-localization';

// Documents persists across restarts; the OS may evict cache-directory files at any time.
// File sharing remains disabled, so these private assets stay inside the app container.
const directory = new Directory(Paths.document, 'stylim-prepared-v1');
export const preparedAssetStorage = createFileAssetStorage({
  rootUri: directory.uri,
  async createDirectory() {
    directory.create({ intermediates: true, idempotent: true });
  },
  async size(uri) {
    const file = new File(uri);
    return file.exists ? file.size : null;
  },
  async header(uri) {
    const handle = new File(uri).open(FileMode.ReadOnly);
    try {
      return handle.readBytes(16);
    } finally {
      handle.close();
    }
  },
  async write(uri, bytes) {
    const file = new File(uri);
    file.create({ intermediates: true, overwrite: true });
    file.write(bytes);
  },
  async move(source, destination) {
    await new File(source).move(new File(destination), { overwrite: true });
  },
  async remove(uri) {
    const file = new File(uri);
    if (file.exists) file.delete();
  },
  async clearDirectory() {
    if (directory.exists) directory.delete();
  },
});
