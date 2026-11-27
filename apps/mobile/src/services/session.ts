import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { fetch as expoFetch } from 'expo/fetch';
import { ApiClient, type TokenPair, type TokenVault } from './api';
import { preparedAssetStorage } from './asset-storage';

const KEY = 'stylim-session-v1';
const vault: TokenVault = {
  async read() {
    const raw =
      Platform.OS === 'web'
        ? typeof sessionStorage !== 'undefined'
          ? sessionStorage.getItem(KEY)
          : null
        : await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === 'object' &&
        'accessToken' in parsed &&
        'refreshToken' in parsed &&
        typeof parsed.accessToken === 'string' &&
        typeof parsed.refreshToken === 'string'
      )
        return parsed as TokenPair;
    } catch {
      /* Discard a damaged session; never leave a half authenticated state. */
    }
    return null;
  },
  async write(tokens) {
    if (Platform.OS === 'web') {
      if (typeof sessionStorage !== 'undefined') {
        if (tokens) sessionStorage.setItem(KEY, JSON.stringify(tokens));
        else sessionStorage.removeItem(KEY);
      }
    } else if (tokens) await SecureStore.setItemAsync(KEY, JSON.stringify(tokens));
    else await SecureStore.deleteItemAsync(KEY);
  },
};

export const api = new ApiClient(
  process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000',
  vault,
  preparedAssetStorage,
  Platform.OS === 'web' ? (input, init) => fetch(input, init) : expoFetch,
);
