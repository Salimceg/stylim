import { describe, expect, it, vi } from 'vitest';
import { DEMO_ITEMS, itemMatchesSearch } from '@stylim/shared';
import { createAppStore } from '../src/state/core';
import { readPreparedAsset } from '../src/services/assets';

function fixture() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
  const store = createAppStore(storage);
  store.getState().enterDemo();
  return { store, storage };
}

describe('garment detail editing', () => {
  it('persists a personal result review for avatar and garment without a job, image change or credit debit', async () => {
    const { store, storage } = fixture();
    const before = store.getState();
    const item = before.items[0];
    await store
      .getState()
      .reviewPreparation({ kind: 'item', id: item.id }, 'needs_work', '  Kenar taşması var.  ');
    await store.getState().reviewPreparation({ kind: 'avatar', id: before.avatar!.id }, 'accepted', 'Uygun.');
    const resumed = createAppStore(storage);
    expect(resumed.getState().items[0]).toMatchObject({
      processedAsset: item.processedAsset,
      processingStatus: 'READY',
      qualityReview: { verdict: 'needs_work', note: 'Kenar taşması var.' },
    });
    expect(resumed.getState().avatar).toMatchObject({
      assetUrl: before.avatar!.assetUrl,
      qualityReview: { verdict: 'accepted' },
    });
    expect(resumed.getState().credits).toBe(before.credits);
    expect(resumed.getState().jobs).toEqual(before.jobs);
    expect(resumed.getState().selection).toEqual(before.selection);
    await resumed
      .getState()
      .reviewPreparation({ kind: 'item', id: item.id }, 'accepted', 'Tekrar kontrol edildi.');
    expect(resumed.getState().items[0].qualityReview?.verdict).toBe('accepted');
  });
  it('rejects result notes on pending or missing records and oversized notes', async () => {
    const { store } = fixture();
    const item = store.getState().items[0];
    await store.getState().reviewPreparation({ kind: 'item', id: item.id }, 'accepted', 'x'.repeat(601));
    expect(store.getState().error).toBeTruthy();
    expect(store.getState().items[0].qualityReview).toBeUndefined();
    store.setState({ items: [{ ...item, processingStatus: 'QUEUED' }] });
    await store.getState().reviewPreparation({ kind: 'item', id: item.id }, 'accepted', '');
    expect(store.getState().error).toContain('hazır');
    await store.getState().reviewPreparation({ kind: 'avatar', id: 'missing-avatar' }, 'accepted', '');
    expect(store.getState().error).toContain('hazır');
  });
  it('keeps the original queued demo layer after editing metadata and restarting', async () => {
    const { store, storage } = fixture();
    await store.getState().importGarments([
      { name: 'First', category: 'TOP' },
      { name: 'Second', category: 'TOP' },
    ]);
    const queued = store.getState().items.find((value) => value.name === 'Second')!;
    const template = DEMO_ITEMS.find((value) => value.thumbnail === queued.thumbnail)!;
    expect(template.id).toBe('top-black');
    await store.getState().updateItem(queued.id, { colors: ['white'], subcategory: 'SHIRT', fit: 'slim' });
    const resumed = createAppStore(storage, undefined, () => Date.now() + 60_000);
    resumed.getState().refreshProcessing();
    expect(resumed.getState().items.find((value) => value.id === queued.id)).toMatchObject({
      colors: ['white'],
      subcategory: 'SHIRT',
      fit: 'slim',
      processingStatus: 'READY',
      processedAsset: template.processedAsset,
      thumbnail: template.thumbnail,
    });
    expect(resumed.getState().credits).toBe(98);
    expect(resumed.getState().jobs).toHaveLength(2);
  });
  it('persists searchable metadata without replacing assets, jobs, selection, outfits or credits', async () => {
    const { store, storage } = fixture();
    await store.getState().saveOutfit('Metadata before');
    const before = store.getState();
    const item = before.items.find((value) => value.category === 'TOP')!;
    const asset = readPreparedAsset(item.processedAsset);
    const network = vi.spyOn(globalThis, 'fetch');
    try {
      await store.getState().updateItem(item.id, {
        name: '  Yeni isim  ',
        colors: [' NAVY ', '#ABC', 'navy'],
        subcategory: 'SHIRT',
        pattern: 'striped',
        fit: 'relaxed',
        length: 'long',
      });
      const after = store.getState();
      expect(after.error).toBeNull();
      expect(after.items.find((value) => value.id === item.id)).toMatchObject({
        name: 'Yeni isim',
        colors: ['navy', '#aabbcc'],
        subcategory: 'SHIRT',
        pattern: 'striped',
        fit: 'relaxed',
        length: 'long',
        processedAsset: item.processedAsset,
        thumbnail: item.thumbnail,
        preparationKey: item.preparationKey,
      });
      expect(after.selection).toEqual(before.selection);
      expect(after.outfits).toEqual(before.outfits);
      expect(after.jobs).toEqual(before.jobs);
      expect(after.credits).toBe(before.credits);
      expect(after.creditTransactions).toEqual(before.creditTransactions);
      expect(readPreparedAsset(item.processedAsset)).toEqual(asset);
      const resumed = createAppStore(storage);
      const edited = resumed.getState().items.find((value) => value.id === item.id)!;
      expect(itemMatchesSearch(edited, 'lacivert çizgili gömlek')).toBe(true);
      expect(network).not.toHaveBeenCalled();
    } finally {
      network.mockRestore();
    }
  });

  it('allows an unknown color and fields without guessing or changing legacy values on unrelated edits', async () => {
    const { store } = fixture();
    const item = store.getState().items[0];
    store.setState({
      items: store
        .getState()
        .items.map((value) =>
          value.id === item.id ? { ...value, colors: ['özel eski renk'], fit: 'özel eski kalıp' } : value,
        ),
    });
    await store.getState().updateItem(item.id, { name: 'a'.repeat(120) });
    expect(store.getState().items[0]).toMatchObject({
      name: 'a'.repeat(120),
      colors: ['özel eski renk'],
      fit: 'özel eski kalıp',
    });
    await store.getState().updateItem(item.id, {
      colors: [],
      fit: 'unknown',
      subcategory: 'unknown',
      pattern: 'unknown',
      length: 'unknown',
    });
    expect(store.getState().error).toBeNull();
    expect(store.getState().items[0]).toMatchObject({ colors: [], fit: 'unknown' });
  });

  it('rejects invalid edits atomically and preserves the item on error', async () => {
    const { store } = fixture();
    const original = store.getState().items[0];
    for (const patch of [
      { name: ' ' },
      { name: 'x'.repeat(121) },
      { fit: '' },
      { length: 'x'.repeat(41) },
      { colors: ['#GGG'] },
      { colors: [''] },
    ]) {
      await store.getState().updateItem(original.id, patch);
      expect(store.getState().error).toBeTruthy();
      expect(store.getState().items[0]).toEqual(original);
    }
  });
});
