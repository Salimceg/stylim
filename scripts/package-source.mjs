import { spawnSync } from 'node:child_process';
import { constants } from 'node:fs';
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const excludedDirectories = new Set([
  'node_modules',
  'dist',
  'dist-native',
  '.expo',
  '.data',
  'data',
  '.git',
  'coverage',
  '__pycache__',
]);
const archiveRoot = 'stylim';
const fixedTimestamp = new Date('2000-01-01T00:00:00Z');

/** Pure path policy, shared by discovery and final archive verification. */
export function shouldIncludeSourcePath(relativePath) {
  if (typeof relativePath !== 'string' || !relativePath || /[\\\r\n\0]/.test(relativePath)) return false;
  const parts = relativePath.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) return false;
  return parts.every(
    (part) =>
      !excludedDirectories.has(part) &&
      part !== '.DS_Store' &&
      !(part === '.env' || (part.startsWith('.env.') && part !== '.env.example')) &&
      !/\.(?:log|tsbuildinfo|pyc)$/.test(part),
  );
}

/** Never follows symbolic links, including links to apparently safe source files. */
export async function selectSourceFiles(sourceDirectory) {
  const selected = [];
  const visit = async (directory, prefix = '') => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (/[\\\r\n\0]/.test(entry.name)) throw new Error('Kaynak dosya adı güvenli paketlemeye uygun değil.');
      if (!shouldIncludeSourcePath(relativePath)) continue;
      if (entry.isDirectory()) await visit(path.join(directory, entry.name), relativePath);
      else if (entry.isFile()) selected.push(relativePath);
    }
  };
  await visit(sourceDirectory);
  return selected.sort();
}

async function readSourceFile(sourceDirectory, relativePath) {
  // Check ancestors again before opening; do not copy a newly replaced symbolic link.
  let current = sourceDirectory;
  for (const segment of relativePath.split('/')) {
    current = path.join(current, segment);
    if ((await lstat(current)).isSymbolicLink())
      throw new Error('Paketleme sırasında kaynak dosya yapısı değişti.');
  }
  const handle = await open(current, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const metadata = await handle.stat();
    if (!metadata.isFile()) throw new Error('Paketlenecek kaynak normal bir dosya değil.');
    return { contents: await handle.readFile(), executable: Boolean(metadata.mode & 0o111) };
  } finally {
    await handle.close();
  }
}

function runArchiveTool(command, args, options = {}) {
  const environment = { ...process.env, TZ: 'UTC' };
  // User shell defaults must not change the exact allowlist or extraction behavior.
  for (const name of ['ZIPOPT', 'UNZIP', 'UNZIPOPT', 'ZIPINFO', 'ZIPINFOOPT']) delete environment[name];
  const result = spawnSync(command, args, {
    ...options,
    env: environment,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error || result.status !== 0)
    throw new Error('ZIP oluşturma veya doğrulama başarısız; zip ve unzip araçlarını kontrol edin.');
  return result.stdout;
}

/** Build a fresh archive, verify every file, then atomically replace the previous package. */
export async function packageSource(sourceDirectory, destinationFile) {
  const source = await realpath(sourceDirectory);
  const destinationParent = await realpath(path.dirname(destinationFile));
  const destination = path.join(destinationParent, path.basename(destinationFile));
  const relativeDestination = path.relative(source, destination);
  if (
    !relativeDestination ||
    (!relativeDestination.startsWith(`..${path.sep}`) && !path.isAbsolute(relativeDestination)) ||
    path.extname(destination) !== '.zip'
  )
    throw new Error('ZIP hedefi kaynak klasörünün dışında olmalı.');

  const selected = await selectSourceFiles(source);
  if (!selected.length) throw new Error('Paketlenecek kaynak dosya bulunamadı.');
  // This directory shares the destination filesystem, so final rename is atomic.
  const temporary = await mkdtemp(path.join(destinationParent, '.stylim-package-'));
  try {
    const staging = path.join(temporary, 'stage');
    for (const relativePath of selected) {
      const target = path.join(staging, archiveRoot, relativePath);
      const file = await readSourceFile(source, relativePath);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, file.contents, { flag: 'wx' });
      await chmod(target, file.executable ? 0o755 : 0o644);
      await utimes(target, fixedTimestamp, fixedTimestamp);
    }
    const temporaryArchive = path.join(temporary, 'source.zip');
    const expectedEntries = selected.map((relativePath) => `${archiveRoot}/${relativePath}`);
    runArchiveTool('zip', ['-q', '-X', temporaryArchive, '-@'], {
      cwd: staging,
      input: `${expectedEntries.join('\n')}\n`,
    });
    runArchiveTool('unzip', ['-tqq', temporaryArchive]);
    const entries = runArchiveTool('unzip', ['-Z', '-1', temporaryArchive]).trimEnd().split('\n');
    if (
      entries.length !== expectedEntries.length ||
      entries.some(
        (entry, index) =>
          entry !== expectedEntries[index] ||
          !entry.startsWith(`${archiveRoot}/`) ||
          !shouldIncludeSourcePath(entry.slice(archiveRoot.length + 1)),
      )
    )
      throw new Error('ZIP içeriği seçilen kaynaklarla eşleşmiyor.');

    // Extract only after the complete archive path list has passed the allowlist.
    const verification = path.join(temporary, 'verify');
    await mkdir(verification);
    runArchiveTool('unzip', ['-q', temporaryArchive, '-d', verification]);
    for (const relativePath of selected) {
      const archived = await readFile(path.join(verification, archiveRoot, relativePath));
      const sourceFile = await readSourceFile(source, relativePath);
      if (!archived.equals(sourceFile.contents))
        throw new Error('Paketleme sırasında kaynak dosyası değişti; mevcut ZIP korundu.');
    }
    if (JSON.stringify(await selectSourceFiles(source)) !== JSON.stringify(selected))
      throw new Error('Paketleme sırasında kaynak dosya listesi değişti; mevcut ZIP korundu.');
    const size = (await stat(temporaryArchive)).size;
    await rename(temporaryArchive, destination);
    return {
      files: selected.length,
      pngFiles: selected.filter((name) => name.toLowerCase().endsWith('.png')).length,
      bytes: size,
    };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const source = fileURLToPath(new URL('../', import.meta.url));
  try {
    const result = await packageSource(source, path.resolve(source, '../STYLIM-source.zip'));
    console.log(
      `Kaynak ZIP doğrulandı: ${result.files} dosya, ${result.pngFiles} PNG, ${(result.bytes / 1024 / 1024).toFixed(1)} MiB.`,
    );
  } catch {
    console.error(
      'Kaynak ZIP oluşturulamadı; mevcut paket korundu. zip/unzip araçlarını ve kaynak dosyalarını kontrol edin.',
    );
    process.exitCode = 1;
  }
}
