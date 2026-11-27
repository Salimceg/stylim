import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emptyDatabase, type Database } from '../src/models';
import { createLocalBackup, restoreLocalBackup, verifyLocalBackup } from '../src/local-backup';
import { runBackup } from '../src/backup-cli';
import { AuthService } from '../src/auth';
import { FileRepository } from '../src/repository';

let root: string;
let source: string;
let backup: string;
let restored: string;
let db: Database;
const key = '12345678-1234-1234-1234-123456789abc';
const asset = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
const date = '2026-10-17T12:00:00.000Z';
async function save() {
  await writeFile(join(source, 'database.json'), JSON.stringify(db));
}
async function manifestChange(
  change: (value: { version: number; files: { path: string; bytes: number; sha256: string }[] }) => void,
) {
  const path = join(backup, 'manifest.json');
  const value = JSON.parse(await readFile(path, 'utf8'));
  change(value);
  await writeFile(path, JSON.stringify(value));
}
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'stylim-backup-test-'));
  source = join(root, 'source');
  backup = join(root, 'backup');
  restored = join(root, 'restored');
  await mkdir(join(source, 'assets'), { recursive: true });
  db = emptyDatabase();
  db.users.push({
    id: 'user',
    email: 'fixture@example.test',
    name: 'Fixture',
    passwordHash: 'PRIVATE_HASH_CANARY',
    credits: 99,
    authVersion: 3,
    createdAt: date,
  });
  db.assets.push({ id: key, key, userId: 'user', mimeType: 'image/svg+xml', createdAt: date });
  db.avatars.push({
    id: 'avatar',
    userId: 'user',
    assetUrl: `/assets/${key}`,
    width: 1024,
    height: 1536,
    processingStatus: 'READY',
    createdAt: date,
  });
  db.refreshTokens.push({
    id: 'refresh',
    userId: 'user',
    familyId: 'family',
    tokenHash: 'PRIVATE_TOKEN_CANARY',
    expiresAt: date,
    revokedAt: null,
    createdAt: date,
  });
  await save();
  await writeFile(join(source, 'assets', key), asset);
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

describe('private local backup and recovery', () => {
  it('round trips records and images, invalidates sessions, and excludes secrets and orphan files', async () => {
    await writeFile(join(source, '.env'), 'PRIVATE_ENV_CANARY');
    await writeFile(join(source, 'assets', 'orphan'), 'PRIVATE_ORPHAN');
    const before = await readFile(join(source, 'database.json'));
    expect(await createLocalBackup(source, backup)).toMatchObject({ files: 2, accounts: 1 });
    expect((await verifyLocalBackup(backup)).files).toBe(2);
    await restoreLocalBackup(backup, restored);
    const result = JSON.parse(await readFile(join(restored, 'database.json'), 'utf8'));
    expect(result).toEqual({ ...db, refreshTokens: [], users: [{ ...db.users[0], authVersion: 4 }] });
    expect(await readFile(join(restored, 'assets', key))).toEqual(asset);
    expect(await readFile(join(source, 'database.json'))).toEqual(before);
    expect((await readdir(backup)).sort()).toEqual(['assets', 'database.json', 'manifest.json']);
    expect(await readdir(join(backup, 'assets'))).toEqual([key]);
    expect((await stat(backup)).mode & 0o777).toBe(0o700);
    expect((await stat(join(backup, 'database.json'))).mode & 0o777).toBe(0o600);
    expect((await stat(join(restored, 'assets', key))).mode & 0o777).toBe(0o600);
  });
  it.each(['database.json', `assets/${key}`])(
    'rejects corrupted %s before creating a restore target',
    async (path) => {
      await createLocalBackup(source, backup);
      await writeFile(join(backup, path), 'CORRUPTED');
      await expect(restoreLocalBackup(backup, restored)).rejects.toThrow();
      await expect(stat(restored)).rejects.toMatchObject({ code: 'ENOENT' });
    },
  );
  it.each(['traversal', 'duplicate', 'version', 'missing', 'oversized'])(
    'rejects invalid manifest: %s',
    async (kind) => {
      await createLocalBackup(source, backup);
      await manifestChange((m) => {
        if (kind === 'traversal') m.files[0].path = '../database.json';
        if (kind === 'duplicate') m.files.push(m.files[0]);
        if (kind === 'version') m.version = 2;
        if (kind === 'missing') m.files = m.files.filter((f: { path: string }) => f.path === 'database.json');
        if (kind === 'oversized') m.files[0].bytes = 65 * 1024 * 1024;
      });
      await expect(verifyLocalBackup(backup)).rejects.toThrow();
    },
  );
  it('preserves an existing destination and cleans up only its own failed new backup', async () => {
    await mkdir(backup);
    await writeFile(join(backup, 'keep'), 'KEEP');
    await expect(createLocalBackup(source, backup)).rejects.toThrow();
    expect(await readFile(join(backup, 'keep'), 'utf8')).toBe('KEEP');
    await rm(join(source, 'assets', key));
    await expect(createLocalBackup(source, restored)).rejects.toThrow();
    await expect(stat(restored)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it.each(['file', 'assets', 'source'])('rejects symbolic links at %s', async (kind) => {
    if (kind === 'file') {
      await rm(join(source, 'assets', key));
      await writeFile(join(root, 'external'), asset);
      await symlink(join(root, 'external'), join(source, 'assets', key));
    } else if (kind === 'assets') {
      await rm(join(source, 'assets'), { recursive: true });
      await mkdir(join(root, 'external'));
      await writeFile(join(root, 'external', key), asset);
      await symlink(join(root, 'external'), join(source, 'assets'));
    } else {
      await symlink(source, join(root, 'linked'));
      source = join(root, 'linked');
    }
    await expect(createLocalBackup(source, backup)).rejects.toThrow();
    await expect(stat(backup)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('rejects nested and project destinations', async () => {
    await expect(createLocalBackup(source, join(source, 'backup'))).rejects.toThrow();
    await expect(createLocalBackup(source, join(process.cwd(), 'private-backup-test'))).rejects.toThrow();
  });
  it.each(['pending', 'owner', 'reference', 'table'])('rejects inconsistent records: %s', async (kind) => {
    if (kind === 'pending') db.avatars[0]!.processingStatus = 'PROCESSING';
    if (kind === 'owner') db.assets[0]!.userId = 'missing';
    if (kind === 'reference') db.avatars[0]!.assetUrl = '/assets/missing';
    if (kind === 'table') delete (db as Partial<Database>).trips;
    await save();
    await expect(createLocalBackup(source, backup)).rejects.toThrow();
    await expect(stat(backup)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('restores an empty database without an assets directory', async () => {
    db = emptyDatabase();
    await save();
    await createLocalBackup(source, backup);
    await restoreLocalBackup(backup, restored);
    expect(JSON.parse(await readFile(join(restored, 'database.json'), 'utf8'))).toEqual(db);
  });
  it('rejects old access and refresh tokens while allowing the existing password after recovery', async () => {
    db = emptyDatabase();
    await save();
    const repo = new FileRepository(join(source, 'database.json'));
    const secret = new TextEncoder().encode('isolated-backup-test-secret-32-characters');
    const auth = new AuthService(repo, secret);
    const credentials = { email: 'restore@example.test', password: 'FixturePassword123' };
    const session = await auth.register(credentials);
    await repo.close();
    await createLocalBackup(source, backup);
    await restoreLocalBackup(backup, restored);
    const recoveredRepo = new FileRepository(join(restored, 'database.json'));
    const recovered = new AuthService(recoveredRepo, secret);
    try {
      await expect(recovered.verify(session.accessToken)).rejects.toThrow();
      await expect(recovered.refresh(session.refreshToken)).rejects.toThrow();
      const next = await recovered.login(credentials);
      expect(await recovered.verify(next.accessToken)).toBe(session.user.id);
      expect(next.user.credits).toBe(100);
    } finally {
      await recoveredRepo.close();
    }
  });
  it('does not overwrite an existing restore destination', async () => {
    await createLocalBackup(source, backup);
    await mkdir(restored);
    await writeFile(join(restored, 'database.json'), 'EXISTING_DATA');
    await expect(restoreLocalBackup(backup, restored)).rejects.toThrow();
    expect(await readFile(join(restored, 'database.json'), 'utf8')).toBe('EXISTING_DATA');
    expect(await readdir(restored)).toEqual(['database.json']);
  });
  it('rejects a queued job even if its avatar is already ready', async () => {
    db.jobs.push({
      id: 'job',
      userId: 'user',
      targetId: 'avatar',
      type: 'AVATAR',
      status: 'QUEUED',
      stage: 'queued',
      attempts: 0,
      error: null,
      cost: 1,
      refunded: false,
      createdAt: date,
      updatedAt: date,
    });
    await save();
    await expect(createLocalBackup(source, backup)).rejects.toThrow();
    await expect(stat(backup)).rejects.toMatchObject({ code: 'ENOENT' });
  });
  it('runs the CLI create, verify and restore flow with only aggregate output', async () => {
    vi.stubEnv('DATABASE_DRIVER', 'file');
    vi.stubEnv('STORAGE_DRIVER', 'local');
    vi.stubEnv('QUEUE_DRIVER', 'local');
    vi.stubEnv('DATA_DIR', source);
    const output = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(await runBackup(['create', '--output', backup])).toBe(0);
    expect(await runBackup(['verify', '--source', backup])).toBe(0);
    expect(await runBackup(['restore', '--source', backup, '--output', restored])).toBe(0);
    expect(output).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(output.mock.calls)).not.toMatch(/PRIVATE_|fixture@example|stylim-backup-test/);
    expect(await readFile(join(restored, 'assets', key))).toEqual(asset);
  });
  it('hides private paths and JSON content in CLI errors', async () => {
    const output = vi.spyOn(console, 'error').mockImplementation(() => {});
    await mkdir(backup);
    await writeFile(join(backup, 'manifest.json'), '{PRIVATE_JSON_CANARY');
    expect(await runBackup(['verify', '--source', backup])).toBe(1);
    expect(JSON.stringify(output.mock.calls)).not.toMatch(/PRIVATE_JSON_CANARY|stylim-backup-test/);
  });
  it('refuses cloud database configurations before reading or copying data', async () => {
    vi.stubEnv('DATABASE_DRIVER', 'prisma');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await runBackup(['create', '--output', backup])).toBe(1);
    await expect(stat(backup)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
