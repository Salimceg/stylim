import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  packageSource,
  selectSourceFiles,
  shouldIncludeSourcePath,
} from '../../../scripts/package-source.mjs';

const fixtures: string[] = [];
async function fixture() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'stylim-source-package-test-'));
  fixtures.push(directory);
  const source = path.join(directory, 'project');
  await mkdir(source);
  return { directory, source, destination: path.join(directory, 'source.zip') };
}
async function put(source: string, relativePath: string, contents = 'synthetic fixture') {
  const target = path.join(source, relativePath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, contents);
}
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const directory of fixtures.splice(0)) await rm(directory, { recursive: true, force: true });
});

describe('safe source distribution', () => {
  it('excludes generated and private paths at every nesting level while keeping templates', () => {
    for (const excluded of [
      'node_modules/dependency/index.js',
      'dist/server.js',
      'dist-native/ios.js',
      '.expo/settings.json',
      '.data/db.json',
      '.data/tryon-evaluations/private-run/person.jpg',
      '.data/tryon-evaluations/private-run/review.html',
      'data/photo.png',
      '.git/config',
      'coverage/result.json',
      '__pycache__/test.pyc',
      '.env',
      '.env.local',
      '.env.production',
      'debug.log',
      'build.tsbuildinfo',
      'module.pyc',
      '.DS_Store',
    ]) {
      expect(shouldIncludeSourcePath(excluded)).toBe(false);
      expect(shouldIncludeSourcePath(`apps/api/${excluded}`)).toBe(false);
    }
    for (const allowed of [
      '.env.example',
      'apps/api/.env.example',
      '.vscode/tasks.json',
      'apps/mobile/assets/avatar.png',
      'docs/README.md',
    ])
      expect(shouldIncludeSourcePath(allowed)).toBe(true);
    for (const unsafe of [
      '/absolute.txt',
      '../outside.txt',
      'a/../secret',
      'a//b',
      'a\\b',
      'a\nb',
      'a\rb',
      'a\0b',
    ])
      expect(shouldIncludeSourcePath(unsafe)).toBe(false);
  });

  it('does not traverse directory links or include file links', async () => {
    const { source, directory } = await fixture();
    await put(source, 'src/main.ts');
    await put(source, '.vscode/tasks.json');
    await put(source, 'apps/api/.data/private.json', 'synthetic secret');
    const outside = path.join(directory, 'outside');
    await mkdir(outside);
    await writeFile(path.join(outside, 'private.txt'), 'synthetic secret');
    await symlink(outside, path.join(source, 'linked-directory'));
    await symlink(path.join(outside, 'private.txt'), path.join(source, 'linked-file.txt'));
    await symlink(path.join(source, 'src/main.ts'), path.join(source, 'linked-source.ts'));
    expect(await selectSourceFiles(source)).toEqual(['.vscode/tasks.json', 'src/main.ts']);
  });

  it('replaces stale archives with an exact, byte-verified, repeatable source package', async () => {
    const { source, directory, destination } = await fixture();
    await put(source, 'src/main.ts', 'export const greeting = "Merhaba";\n');
    await put(source, 'docs/my guide.md', 'A source path containing spaces.');
    await put(source, 'apps/api/.env.example', 'SYNTHETIC_PLACEHOLDER=');
    await put(source, 'apps/api/.env', 'SYNTHETIC_SECRET=not-real');
    await put(source, 'apps/api/.data/state.json', 'synthetic private state');
    await put(source, 'apps/mobile/dist/private-bundle.js', 'synthetic embedded secret');
    await put(source, 'packages/shared/dist/old.js', 'stale compiled output');
    await writeFile(destination, 'old archive must be replaced');
    vi.stubEnv('ZIPOPT', '--invalid-user-default');
    vi.stubEnv('UNZIPOPT', '--invalid-user-default');
    const result = await packageSource(source, destination);
    expect(result.files).toBe(3);
    const first = await readFile(destination);
    const contents = spawnSync('unzip', ['-Z', '-1', destination], { encoding: 'utf8' });
    expect(contents.status).toBe(0);
    expect(contents.stdout.trimEnd().split('\n')).toEqual([
      'stylim/apps/api/.env.example',
      'stylim/docs/my guide.md',
      'stylim/src/main.ts',
    ]);
    await packageSource(source, destination);
    expect(await readFile(destination)).toEqual(first);
    expect((await readdir(directory)).some((entry) => entry.startsWith('.stylim-package-'))).toBe(false);
  });

  it('keeps the previous artifact when source discovery cannot safely finish', async () => {
    const { source, directory, destination } = await fixture();
    await writeFile(destination, 'previous valid package');
    await put(source, 'unsafe\nname.txt');
    await expect(packageSource(source, destination)).rejects.toThrow('dosya adı');
    expect(await readFile(destination, 'utf8')).toBe('previous valid package');
    expect((await readdir(directory)).some((entry) => entry.startsWith('.stylim-package-'))).toBe(false);
  });

  it('keeps the previous package and removes staging files when an archive tool is unavailable', async () => {
    const { source, directory, destination } = await fixture();
    await writeFile(destination, 'previous valid package');
    await put(source, 'README.md', 'safe synthetic source');
    vi.stubEnv('PATH', directory);
    await expect(packageSource(source, destination)).rejects.toThrow('zip ve unzip');
    expect(await readFile(destination, 'utf8')).toBe('previous valid package');
    expect((await readdir(directory)).some((entry) => entry.startsWith('.stylim-package-'))).toBe(false);
  });

  it('refuses empty source trees and a destination inside the source tree', async () => {
    const { source, destination } = await fixture();
    await expect(packageSource(source, destination)).rejects.toThrow('bulunamadı');
    await put(source, 'README.md');
    await expect(packageSource(source, path.join(source, 'recursive.zip'))).rejects.toThrow('dışında');
  });
});
