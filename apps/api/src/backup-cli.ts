import { parseArgs } from 'node:util';
import { loadEnvironment, resolveDataDirectory } from './environment';
import { createLocalBackup, LocalBackupError, restoreLocalBackup, verifyLocalBackup } from './local-backup';

const usage = `Yerel veri yedeği (API sunucusu durdurulmuş olmalı):
  npm run backup -- create --output /proje-disinda/yeni-yedek
  npm run backup -- verify --source /proje-disinda/yeni-yedek
  npm run backup -- restore --source /proje-disinda/yeni-yedek --output /proje-disinda/yeni-veri
Yedek özel fotoğrafları ve hesap kayıtlarını içerir; şifreli değildir.
Geri yükleme var olan klasörü değiştirmez ve bütün eski oturumları geçersiz kılar.`;

export async function runBackup(args: string[] = process.argv.slice(2)): Promise<number> {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        source: { type: 'string' },
        output: { type: 'string' },
        help: { type: 'boolean' },
      },
    });
    if (values.help) {
      console.log(usage);
      return 0;
    }
    if (positionals.length !== 1) throw new LocalBackupError(usage);
    const [command] = positionals;
    let result;
    if (command === 'create' && values.output && !values.source) {
      const env = loadEnvironment();
      if (
        (env.DATABASE_DRIVER ?? 'file') !== 'file' ||
        (env.STORAGE_DRIVER ?? 'local') !== 'local' ||
        (env.QUEUE_DRIVER ?? 'local') !== 'local'
      )
        throw new LocalBackupError(
          'Bu araç yalnız file/local/local sürücüleri içindir; PostgreSQL, S3 veya BullMQ yedeği oluşturmaz.',
        );
      result = await createLocalBackup(resolveDataDirectory(env), values.output);
    } else if (command === 'verify' && values.source && !values.output) {
      result = await verifyLocalBackup(values.source);
    } else if (command === 'restore' && values.source && values.output) {
      result = await restoreLocalBackup(values.source, values.output);
    } else throw new LocalBackupError(usage);
    console.log(
      `Tamamlandı: ${result.accounts} hesap, ${result.files} veri dosyası, ${result.bytes} bayt. Kişisel alanlar gizlendi.`,
    );
    return 0;
  } catch (error) {
    console.error(
      error instanceof LocalBackupError
        ? error.message
        : 'Yedek işlemi tamamlanamadı. Dosya izinlerini, boş hedef klasör yolunu ve yedek bütünlüğünü kontrol et. Ayrıntılar gizlendi.',
    );
    return 1;
  }
}
if (require.main === module)
  void runBackup().then((code) => {
    process.exitCode = code;
  });
