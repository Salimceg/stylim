const { createHash } = require('node:crypto');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Expo loads environment files before this config and inlines public values in
// production transforms. Keep exports for different API servers out of the same
// transform cache, including exports that switch back to the default URL.
const apiEnvironmentHash = createHash('sha256')
  .update(process.env.EXPO_PUBLIC_API_URL || '')
  .digest('hex');
config.cacheVersion = `${config.cacheVersion}:stylim-api:${apiEnvironmentHash}`;

module.exports = config;
