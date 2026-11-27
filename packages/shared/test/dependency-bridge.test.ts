import { afterEach, describe, expect, it } from 'vitest';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const directories: string[] = [];
const original = "const decodeComponent = require('decode-uri-component');\n";
function fixture(rootVersion: string, nestedVersion?: string) {
  const root = mkdtempSync(join(tmpdir(), 'stylim-decoder-test-'));
  directories.push(root);
  const write = (relative: string, value: string) => {
    const file = join(root, relative);
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, value);
  };
  write('node_modules/expo-router/package.json', JSON.stringify({ name: 'expo-router', version: '57.0.26' }));
  write(
    'node_modules/query-string/package.json',
    JSON.stringify({ name: 'query-string', version: '7.1.3', main: 'index.js' }),
  );
  write('node_modules/query-string/index.js', original);
  const decoder = (prefix: string, version: string) => {
    write(
      `${prefix}/package.json`,
      JSON.stringify({ name: 'decode-uri-component', version, main: 'index.js' }),
    );
    write(`${prefix}/index.js`, 'module.exports = decodeURIComponent;');
  };
  decoder('node_modules/decode-uri-component', rootVersion);
  if (nestedVersion) decoder('node_modules/query-string/node_modules/decode-uri-component', nestedVersion);
  const script = join(root, 'patch.mjs');
  copyFileSync(join(__dirname, '../../../scripts/patch-dependencies.mjs'), script);
  return {
    run: () => spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' }),
    source: () => readFileSync(join(root, 'node_modules/query-string/index.js'), 'utf8'),
  };
}
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true });
});

describe('installed decoder guard', () => {
  it('rejects an old root decoder before modifying query-string', () => {
    const f = fixture('0.2.2');
    const result = f.run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('expected 0.5.0');
    expect(f.source()).toBe(original);
  });
  it('rejects an old nested decoder even when the root copy is patched', () => {
    const f = fixture('0.5.0', '0.2.2');
    const result = f.run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('decoder 0.2.2');
    expect(f.source()).toBe(original);
  });
  it('applies the bridge once and accepts a repeat installation with the reviewed decoder', () => {
    const f = fixture('0.5.0');
    expect(f.run().status).toBe(0);
    const patched = f.source();
    expect(patched).toContain('decodeComponentModule.default ?? decodeComponentModule');
    expect(f.run().status).toBe(0);
    expect(f.source()).toBe(patched);
  });
});
