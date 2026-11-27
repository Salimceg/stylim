import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { emptyDatabase, type Database } from './models';

export class LocalBackupError extends Error {}

const DB_LIMIT = 64 * 1024 * 1024;
const ASSET_LIMIT = 32 * 1024 * 1024;
const TOTAL_LIMIT = 2 * 1024 * 1024 * 1024;
const FILE_LIMIT = 20_000;
const KEY = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const FORMAT = 'stylim-local-backup';
const projectRoot = resolve(__dirname, '../../..');
interface Entry {
  path: string;
  bytes: number;
  sha256: string;
}
interface Manifest {
  format: typeof FORMAT;
  version: 1;
  createdAt: string;
  files: Entry[];
}
export interface BackupSummary {
  files: number;
  bytes: number;
  accounts: number;
  createdAt: string;
}
const digest = (value: Buffer) => createHash('sha256').update(value).digest('hex');
function inside(parent: string, child: string) {
  const path = relative(parent, child);
  return !path || (!isAbsolute(path) && path !== '..' && !path.startsWith('../'));
}
async function directory(path: string) {
  const info = await lstat(path);
  if (!info.isDirectory() || info.isSymbolicLink())
    throw new LocalBackupError('Normal bir klasör gerekiyor.');
  return realpath(path);
}
async function readBounded(root: string, name: string, limit: number) {
  // Paths are generated from validated keys, never arbitrary manifest paths.
  if (name.startsWith('assets/')) await directory(join(root, 'assets'));
  const file = await open(join(root, name), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size < 1 || info.size > limit)
      throw new LocalBackupError('Dosya boyutu veya türü geçersiz.');
    // A bounded read also handles a file growing after stat without allocating its full size.
    const buffer = Buffer.alloc(Math.min(info.size + 1, limit + 1));
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== info.size) throw new LocalBackupError('Dosya okuma sırasında değişti.');
    return buffer.subarray(0, offset);
  } finally {
    await file.close();
  }
}
function database(bytes: Buffer): Database {
  const value = JSON.parse(bytes.toString('utf8')) as Database;
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new LocalBackupError('Veritabanı biçimi geçersiz.');
  const tables = Object.keys(emptyDatabase()) as (keyof Database)[];
  if (Object.keys(value).some((key) => !tables.includes(key as keyof Database)))
    throw new LocalBackupError('Bilinmeyen veritabanı sürümü.');
  for (const table of tables) {
    if (!Array.isArray(value[table])) throw new LocalBackupError('Eksik veritabanı tablosu.');
    const ids = new Set<string>();
    for (const row of value[table]) {
      if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !row.id || ids.has(row.id))
        throw new LocalBackupError('Geçersiz veya yinelenen kayıt kimliği.');
      ids.add(row.id);
    }
  }
  const owners = new Set(value.users.map((user) => user.id));
  for (const table of tables.filter((name) => name !== 'users'))
    for (const row of value[table])
      if (!('userId' in row) || !owners.has(row.userId))
        throw new LocalBackupError('Sahipsiz kayıt bulundu.');
  for (const user of value.users)
    if (
      typeof user.passwordHash !== 'string' ||
      !Number.isSafeInteger(user.credits) ||
      user.credits < 0 ||
      !Number.isSafeInteger(user.authVersion ?? 0) ||
      (user.authVersion ?? 0) < 0 ||
      (user.authVersion ?? 0) >= Number.MAX_SAFE_INTEGER
    )
      throw new LocalBackupError('Hesap kaydı geçersiz.');
  if (
    value.jobs.some((job) => !['READY', 'FAILED'].includes(job.status)) ||
    [...value.avatars, ...value.items, ...value.wishlist].some((item) =>
      ['UPLOADING', 'QUEUED', 'PROCESSING'].includes(item.processingStatus),
    )
  )
    throw new LocalBackupError(
      'Önce bekleyen hazırlama işlerinin tamamlanmasını bekle ve API sunucusunu durdur.',
    );
  const assets = new Map(value.assets.map((asset) => [asset.id, asset]));
  const keys = new Set<string>();
  for (const asset of value.assets) {
    if (
      !KEY.test(asset.key) ||
      keys.has(asset.key) ||
      !['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(asset.mimeType)
    )
      throw new LocalBackupError('Görsel kaydı geçersiz.');
    keys.add(asset.key);
  }
  for (const item of [...value.avatars, ...value.items, ...value.wishlist]) {
    const urls =
      'assetUrl' in item
        ? [item.assetUrl, item.originalImage]
        : [item.processedAsset, item.thumbnail, item.originalImage];
    for (const url of urls) {
      if (url === undefined || url === '') continue;
      if (typeof url !== 'string' || !url.startsWith('/assets/'))
        throw new LocalBackupError('Desteklenmeyen görsel referansı.');
      const asset = assets.get(url.slice('/assets/'.length));
      if (!asset || asset.userId !== item.userId)
        throw new LocalBackupError('Eksik veya farklı hesaba ait görsel referansı.');
    }
  }
  if (value.assets.length + 1 > FILE_LIMIT) throw new LocalBackupError('Yedek dosya sınırı aşıldı.');
  return value;
}
function paths(db: Database) {
  return ['database.json', ...db.assets.map((asset) => `assets/${asset.key}`).sort()];
}
async function outputDirectory(source: string, output: string) {
  const destination = join(await realpath(dirname(resolve(output))), basename(resolve(output)));
  if (
    inside(source, destination) ||
    inside(destination, source) ||
    inside(await realpath(projectRoot), destination)
  )
    throw new LocalBackupError('Hedef, kaynak ve proje klasörlerinin dışında yeni bir klasör olmalı.');
  await mkdir(destination, { mode: 0o700 }); // No recursive creation: existing destinations are never overwritten.
  return destination;
}
async function writePrivate(root: string, name: string, bytes: Buffer) {
  if (name.startsWith('assets/')) await mkdir(join(root, 'assets'), { recursive: true, mode: 0o700 });
  await writeFile(join(root, name), bytes, { mode: 0o600, flag: 'wx' });
}
function summary(manifest: Manifest, db: Database): BackupSummary {
  return {
    files: manifest.files.length,
    bytes: manifest.files.reduce((sum, file) => sum + file.bytes, 0),
    accounts: db.users.length,
    createdAt: manifest.createdAt,
  };
}
async function inspect(backup: string) {
  const root = await directory(backup);
  const manifest = JSON.parse(
    (await readBounded(root, 'manifest.json', 8 * 1024 * 1024)).toString('utf8'),
  ) as Manifest;
  if (
    manifest?.format !== FORMAT ||
    manifest.version !== 1 ||
    !Array.isArray(manifest.files) ||
    !manifest.files.length ||
    manifest.files.length > FILE_LIMIT ||
    typeof manifest.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(manifest.createdAt))
  )
    throw new LocalBackupError('Yedek manifesti geçersiz.');
  let total = 0;
  const names = new Set<string>();
  for (const entry of manifest.files) {
    if (
      !entry ||
      typeof entry.path !== 'string' ||
      (entry.path !== 'database.json' &&
        !(entry.path.startsWith('assets/') && KEY.test(entry.path.slice(7)))) ||
      names.has(entry.path) ||
      !Number.isSafeInteger(entry.bytes) ||
      entry.bytes < 1 ||
      entry.bytes > (entry.path === 'database.json' ? DB_LIMIT : ASSET_LIMIT) ||
      typeof entry.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(entry.sha256)
    )
      throw new LocalBackupError('Yedek dosya listesi geçersiz.');
    names.add(entry.path);
    total += entry.bytes;
  }
  if (total > TOTAL_LIMIT || !names.has('database.json'))
    throw new LocalBackupError('Yedek sınırı veya veritabanı kaydı geçersiz.');
  let db: Database | undefined;
  for (const entry of manifest.files) {
    const bytes = await readBounded(
      root,
      entry.path,
      entry.path === 'database.json' ? DB_LIMIT : ASSET_LIMIT,
    );
    if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256)
      throw new LocalBackupError('Yedek bütünlük kontrolü başarısız.');
    if (entry.path === 'database.json') db = database(bytes);
  }
  if (!db || JSON.stringify(paths(db).sort()) !== JSON.stringify([...names].sort()))
    throw new LocalBackupError('Veritabanı ve yedek görselleri eşleşmiyor.');
  return { root, manifest, db };
}

/** Only for a quiescent FileRepository + LocalStorageProvider, outside the source tree. */
export async function createLocalBackup(dataDirectory: string, output: string): Promise<BackupSummary> {
  const source = await directory(dataDirectory);
  const original = await readBounded(source, 'database.json', DB_LIMIT);
  const db = database(original);
  const destination = await outputDirectory(source, output);
  try {
    const manifest: Manifest = { format: FORMAT, version: 1, createdAt: new Date().toISOString(), files: [] };
    let total = 0;
    for (const name of paths(db)) {
      const bytes = name === 'database.json' ? original : await readBounded(source, name, ASSET_LIMIT);
      total += bytes.length;
      if (total > TOTAL_LIMIT) throw new LocalBackupError('Yedek toplam boyut sınırı aşıldı.');
      await writePrivate(destination, name, bytes);
      manifest.files.push({ path: name, bytes: bytes.length, sha256: digest(bytes) });
    }
    if (!(await readBounded(source, 'database.json', DB_LIMIT)).equals(original))
      throw new LocalBackupError('Yedekleme sırasında veritabanı değişti; sunucuyu durdurup yeniden dene.');
    await writePrivate(destination, 'manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
    await inspect(destination);
    return summary(manifest, db);
  } catch (error) {
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
}
export async function verifyLocalBackup(backup: string): Promise<BackupSummary> {
  const { manifest, db } = await inspect(backup);
  return summary(manifest, db);
}
export async function restoreLocalBackup(backup: string, output: string): Promise<BackupSummary> {
  const { root, manifest, db } = await inspect(backup);
  const destination = await outputDirectory(root, output);
  try {
    for (const entry of manifest.files.filter((file) => file.path !== 'database.json')) {
      const bytes = await readBounded(root, entry.path, ASSET_LIMIT);
      if (bytes.length !== entry.bytes || digest(bytes) !== entry.sha256)
        throw new LocalBackupError('Yedek geri yükleme sırasında değişti.');
      await writePrivate(destination, entry.path, bytes);
    }
    // A backup must not resurrect sessions revoked after it was captured.
    db.refreshTokens = [];
    db.users = db.users.map((user) => ({ ...user, authVersion: (user.authVersion ?? 0) + 1 }));
    await writePrivate(destination, 'database.json', Buffer.from(JSON.stringify(db)));
    return summary(manifest, db);
  } catch (error) {
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
}
