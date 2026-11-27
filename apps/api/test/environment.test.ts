import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { API_WORKSPACE_DIRECTORY, loadEnvironment, resolveDataDirectory } from '../src/environment';

let directory: string;
let apiDirectory: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'stylim-environment-'));
  apiDirectory = join(directory, 'apps/api');
  mkdirSync(apiDirectory, { recursive: true });
});
afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

describe('workspace-anchored API environment', () => {
  it('merges process over root over API-local values without changing inputs', () => {
    writeFileSync(join(directory, '.env'), 'SHARED=root\nROOT_ONLY=root-value\nEMPTY=file-value\n');
    writeFileSync(join(apiDirectory, '.env'), 'SHARED=api\nROOT_ONLY=api-value\nAPI_ONLY=api-value\n');
    const inherited = Object.freeze({ SHARED: 'shell', SHELL_ONLY: 'shell-value', EMPTY: '' });
    expect(loadEnvironment(inherited, apiDirectory)).toEqual({
      SHARED: 'shell',
      ROOT_ONLY: 'root-value',
      API_ONLY: 'api-value',
      SHELL_ONLY: 'shell-value',
      EMPTY: '',
    });
    expect(inherited).toEqual({ SHARED: 'shell', SHELL_ONLY: 'shell-value', EMPTY: '' });
  });

  it('allows root values to win when no shell override exists, including undefined entries', () => {
    writeFileSync(join(directory, '.env'), 'AI_PROVIDER=mock\n');
    writeFileSync(join(apiDirectory, '.env'), 'AI_PROVIDER=openai\n');
    expect(loadEnvironment({ AI_PROVIDER: undefined }, apiDirectory).AI_PROVIDER).toBe('mock');
  });

  it('treats missing env files as optional and returns a separate object', () => {
    const inherited = { PORT: '4300' };
    const loaded = loadEnvironment(inherited, apiDirectory);
    expect(loaded).toEqual(inherited);
    expect(loaded).not.toBe(inherited);
  });

  it('uses Node env parsing for comments, quoted values and multiline strings', () => {
    writeFileSync(
      join(directory, '.env'),
      'export LABEL="contains # and =" # ignored\nMULTILINE="first\nsecond"\n',
    );
    expect(loadEnvironment({}, apiDirectory)).toEqual({
      LABEL: 'contains # and =',
      MULTILINE: 'first\nsecond',
    });
  });

  it('does not mutate process.env while loading synthetic files', () => {
    const key = `STYLIM_ENVIRONMENT_FIXTURE_${basename(directory).replaceAll('-', '_')}`;
    expect(Object.hasOwn(process.env, key)).toBe(false);
    writeFileSync(join(directory, '.env'), `${key}=only-in-fixture\n`);
    expect(loadEnvironment({}, apiDirectory)[key]).toBe('only-in-fixture');
    expect(Object.hasOwn(process.env, key)).toBe(false);
  });

  it('resolves supplied workspace paths independently of the current working directory', () => {
    writeFileSync(join(directory, '.env'), 'PORT=4321\n');
    // The fixture workspace differs from the test runner cwd; an unrelated cwd is never searched.
    expect(resolve(apiDirectory)).not.toBe(process.cwd());
    expect(loadEnvironment({}, apiDirectory)).toEqual({ PORT: '4321' });
    expect(API_WORKSPACE_DIRECTORY).toBe(resolve(__dirname, '..'));
  });

  it('preserves the normal npm API data directory for default and relative paths', () => {
    expect(resolveDataDirectory({}, apiDirectory)).toBe(join(apiDirectory, '.data'));
    expect(resolveDataDirectory({ DATA_DIR: '.data' }, apiDirectory)).toBe(join(apiDirectory, '.data'));
    expect(resolveDataDirectory({ DATA_DIR: 'custom/data' }, apiDirectory)).toBe(
      join(apiDirectory, 'custom/data'),
    );
    expect(resolveDataDirectory({ DATA_DIR: '../shared-data' }, apiDirectory)).toBe(
      join(directory, 'apps/shared-data'),
    );
  });

  it('preserves explicitly absolute data directories', () => {
    const absolute = join(directory, 'private-data');
    expect(resolveDataDirectory({ DATA_DIR: absolute }, apiDirectory)).toBe(absolute);
  });

  it('reports root file read failures without exposing paths or decoder details', () => {
    mkdirSync(join(directory, '.env'));
    expect(() => loadEnvironment({}, apiDirectory)).toThrow('Proje kökündeki .env dosyası okunamadı.');
  });

  it('reports API file read failures without exposing paths or decoder details', () => {
    mkdirSync(join(apiDirectory, '.env'));
    expect(() => loadEnvironment({}, apiDirectory)).toThrow('API klasöründeki .env dosyası okunamadı.');
  });
});
