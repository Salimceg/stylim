import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

/** Both src/ and the compiled dist/ sit directly inside the API workspace. */
export const API_WORKSPACE_DIRECTORY = resolve(__dirname, '..');

function readEnvironmentFile(path: string, label: string): NodeJS.ProcessEnv {
  try {
    return parseEnv(readFileSync(path, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    // Never expose the input, underlying diagnostic, or values in an environment file.
    throw new Error(`${label} .env dosyası okunamadı.`);
  }
}

/** Read configuration without starting services or changing the caller's environment. */
export function loadEnvironment(
  env: NodeJS.ProcessEnv = process.env,
  apiDirectory: string = API_WORKSPACE_DIRECTORY,
): NodeJS.ProcessEnv {
  const root = readEnvironmentFile(resolve(apiDirectory, '../../.env'), 'Proje kökündeki');
  const api = readEnvironmentFile(resolve(apiDirectory, '.env'), 'API klasöründeki');
  const inherited = Object.fromEntries(Object.entries(env).filter((entry) => entry[1] !== undefined));
  return { ...api, ...root, ...inherited };
}

/** Keep the existing npm workspace data location when started from another directory. */
export function resolveDataDirectory(
  env: NodeJS.ProcessEnv,
  apiDirectory: string = API_WORKSPACE_DIRECTORY,
): string {
  return resolve(apiDirectory, env.DATA_DIR ?? '.data');
}
