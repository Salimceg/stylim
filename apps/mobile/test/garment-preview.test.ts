import { describe, expect, it, vi } from 'vitest';
import { CATEGORIES, CATEGORY_SELECTION_KEYS, DEMO_ITEMS, DEMO_SELECTION } from '@stylim/shared';
import { garmentPreviewSelection } from '../src/services/garment-preview';
import { createAppStore } from '../src/state/core';

describe('temporary garment result review', () => {
  it.each(CATEGORIES)(
    'changes or hides only %s without mutating the saved selection or items',
    (category) => {
      const key = CATEGORY_SELECTION_KEYS[category];
      const candidate = DEMO_ITEMS.find(
        (item) => item.category === category && item.id !== DEMO_SELECTION[key],
      )!;
      const selection = Object.freeze({ ...DEMO_SELECTION });
      const items = Object.freeze([...DEMO_ITEMS]);
      const shown = garmentPreviewSelection(candidate.id, selection, items);
      const hidden = garmentPreviewSelection(candidate.id, selection, items, false);
      expect(shown).toEqual({ ...selection, [key]: candidate.id });
      expect(hidden).toEqual({ ...selection, [key]: null });
      expect(selection).toEqual(DEMO_SELECTION);
      expect(items).toEqual(DEMO_ITEMS);
    },
  );
  it('does not preview deleted, unfinished or unusable layers', () => {
    const item = DEMO_ITEMS[0];
    expect(garmentPreviewSelection('deleted', DEMO_SELECTION, DEMO_ITEMS)).toBeNull();
    for (const processingStatus of ['QUEUED', 'PROCESSING', 'FAILED', 'UPLOADING'] as const)
      expect(garmentPreviewSelection(item.id, DEMO_SELECTION, [{ ...item, processingStatus }])).toBeNull();
    expect(garmentPreviewSelection(item.id, DEMO_SELECTION, [{ ...item, processedAsset: '' }])).toBeNull();
  });
  it('can review a ready wishlist piece without purchasing, selecting, preparing or charging it', () => {
    const store = createAppStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} });
    store.getState().enterDemo();
    const wishlist = { ...DEMO_ITEMS[1], id: 'wishlist-review', source: 'wishlist' as const };
    store.setState({ items: [...store.getState().items, wishlist] });
    const before = store.getState();
    const network = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network'));
    try {
      expect(garmentPreviewSelection(wishlist.id, before.selection, before.items)?.topId).toBe(wishlist.id);
      expect(store.getState()).toBe(before);
      expect(store.getState().credits).toBe(100);
      expect(store.getState().jobs).toEqual([]);
      expect(network).not.toHaveBeenCalled();
    } finally {
      network.mockRestore();
    }
  });
});
