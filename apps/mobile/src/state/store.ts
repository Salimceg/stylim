import AsyncStorage from '@react-native-async-storage/async-storage';
import { useStore } from 'zustand';
import { Platform } from 'react-native';
import { api } from '../services/session';
import { createAppStore } from './core';
import type { AppState } from './types';

const storage =
  Platform.OS === 'web' && typeof window === 'undefined'
    ? { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} }
    : AsyncStorage;
export const appStore = createAppStore(storage, api);
function useAppStoreHook(): AppState;
function useAppStoreHook<T>(selector: (state: AppState) => T): T;
function useAppStoreHook<T>(selector?: (state: AppState) => T) {
  return useStore(appStore, selector ?? ((state: AppState) => state as T));
}
export const useAppStore = Object.assign(useAppStoreHook, appStore);
export type { AppState, AppData, AppTrip, UploadInput, WishlistInput, ItemEdit, LocalJob } from './types';
export { uniquePackingIds, PREPARATION_COST, AVATAR_COST } from './core';
