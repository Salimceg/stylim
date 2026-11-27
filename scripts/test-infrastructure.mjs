/** Fail explicitly instead of silently skipping the opt-in infrastructure suite. */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

for (const [name, protocols] of [
  ['TEST_DATABASE_URL', ['postgres:', 'postgresql:']],
  ['TEST_REDIS_URL', ['redis:', 'rediss:']],
]) {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is required. Use a dedicated local/CI test service; see docs/CI.md.`);
    process.exit(1);
  }
  try {
    if (!protocols.includes(new URL(value).protocol)) throw new Error('protocol');
  } catch {
    console.error(`${name} must be a valid ${protocols.join(' or ')} URL.`);
    process.exit(1);
  }
}

const root = fileURLToPath(new URL('../', import.meta.url));
const result = spawnSync(
  process.execPath,
  ['node_modules/vitest/vitest.mjs', 'run', 'apps/api/test/infrastructure.test.ts'],
  { cwd: root, env: process.env, stdio: 'inherit' },
);
if (result.error) {
  console.error(`Could not start infrastructure tests: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
