/**
 * query-string 7 is the CommonJS API required by Expo Router 57.
 * Its patched decoder (decode-uri-component 0.5.0) exports an ESM default.
 * Keep the router API intact while consuming the upstream security fix.
 * Remove this bridge when Expo Router supports a patched query-string release.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const routerRequire = createRequire(require.resolve('expo-router/package.json'));
const sourcePath = routerRequire.resolve('query-string');
// Check the decoder actually resolved by query-string, including a nested copy.
// npm can retain an older nested package even with a root override present.
const decoderPath = createRequire(sourcePath).resolve('decode-uri-component');
const decoderMetadata = JSON.parse(readFileSync(join(dirname(decoderPath), 'package.json'), 'utf8'));
if (decoderMetadata.version !== '0.5.0') {
  throw new Error(`Unsafe or unreviewed query-string decoder ${decoderMetadata.version}; expected 0.5.0. Rebuild the dependency lock before continuing.`);
}
const metadata = JSON.parse(readFileSync(join(dirname(sourcePath), 'package.json'), 'utf8'));
if (metadata.version !== '7.1.3') {
  throw new Error(`Review query-string decoder compatibility before installing ${metadata.version}. Expected 7.1.3.`);
}
const original = "const decodeComponent = require('decode-uri-component');";
const replacement = "const decodeComponentModule = require('decode-uri-component');\nconst decodeComponent = decodeComponentModule.default ?? decodeComponentModule;";
const source = readFileSync(sourcePath, 'utf8');
if (source.includes(original)) {
  writeFileSync(sourcePath, source.replace(original, replacement));
  console.log('Applied query-string 7 / decode-uri-component 0.5 compatibility bridge.');
} else if (!source.includes(replacement)) {
  throw new Error('query-string source changed; inspect the decoder compatibility bridge before installing.');
}
