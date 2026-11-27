import { describe, expect, it } from 'vitest';
import { DEMO_AVATAR, DEMO_ITEMS } from '@stylim/shared';
import { demoCatalogId, isDemoAvatarAsset } from '../src/services/demo-assets';

describe('bundled photographic demo provenance', () => {
  it('recognizes every marked catalog item including persisted and server-seeded IDs', () => {
    expect(DEMO_ITEMS).toHaveLength(18);
    for (const item of DEMO_ITEMS) {
      expect(demoCatalogId(item)).toBe(item.id);
      expect(demoCatalogId({ ...item, id: 'server-uuid', userId: 'registered-user' })).toBe(item.id);
      expect(demoCatalogId(JSON.parse(JSON.stringify(item)))).toBe(item.id);
    }
  });
  it('never substitutes a photo by matching only its name, item ID or old demo SVG', () => {
    const item = DEMO_ITEMS[0];
    expect(demoCatalogId({ ...item, preparationKey: undefined })).toBeNull();
    expect(demoCatalogId({ ...item, preparationKey: 'local-upload-hash' })).toBeNull();
    expect(demoCatalogId({ ...item, preparationKey: `demo-v1:${item.id}-custom` })).toBeNull();
    expect(demoCatalogId({ ...item, preparationKey: 'demo-v1:__proto__' })).toBeNull();
    expect(demoCatalogId({ ...item, category: 'SHOES' })).toBeNull();
    expect(demoCatalogId({ ...item, processingStatus: 'QUEUED' })).toBeNull();
  });
  it('keeps a personal avatar separate while upgrading the Welcome and old demo avatar', () => {
    expect(isDemoAvatarAsset()).toBe(true);
    expect(isDemoAvatarAsset(DEMO_AVATAR.assetUrl)).toBe(true);
    expect(isDemoAvatarAsset('data:image/png;base64,personal-avatar')).toBe(false);
    expect(isDemoAvatarAsset('file:///private/personal-avatar.png')).toBe(false);
    expect(isDemoAvatarAsset('/assets/avatar-demo')).toBe(false);
    expect(isDemoAvatarAsset('')).toBe(false);
  });
});
