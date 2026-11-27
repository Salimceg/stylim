// Metro selects asset-storage.native.ts on iOS/Android. Web and Node keep data URIs.
export { dataUriAssetStorage as preparedAssetStorage } from './asset-localization';
