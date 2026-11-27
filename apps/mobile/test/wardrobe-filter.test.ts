import { describe, expect, it } from 'vitest';
import { DEMO_ITEMS, type WardrobeItem } from '@stylim/shared';
import { filterWardrobe, reviewState, type WardrobeFilters } from '../src/services/wardrobe-filter';

const base: WardrobeFilters = {
  source: 'wardrobe',
  category: 'ALL',
  search: '',
  favoritesOnly: false,
  review: 'ALL',
};
const review = (verdict: 'accepted' | 'needs_work') => ({
  verdict,
  note: '',
  reviewedAt: '2026-10-07T10:00:00Z',
});
const items: WardrobeItem[] = [
  {
    ...DEMO_ITEMS[0],
    id: 'accepted',
    name: 'Mavi Çizgili Gömlek',
    colors: ['blue'],
    favorite: true,
    qualityReview: review('accepted'),
  },
  { ...DEMO_ITEMS[0], id: 'problem', favorite: true, qualityReview: review('needs_work') },
  { ...DEMO_ITEMS[0], id: 'unreviewed', favorite: false },
  { ...DEMO_ITEMS[0], id: 'queued', processingStatus: 'QUEUED' },
  { ...DEMO_ITEMS[0], id: 'failed', processingStatus: 'FAILED', qualityReview: review('needs_work') },
  { ...DEMO_ITEMS[0], id: 'wishlist', source: 'wishlist', qualityReview: review('needs_work') },
  { ...DEMO_ITEMS[5], id: 'bottom', favorite: true, qualityReview: review('accepted') },
];

describe('wardrobe review filters', () => {
  it('keeps pending and failed preparations in all results but outside personal review counts', () => {
    const result = filterWardrobe(items, base);
    expect(result.items.map((item) => item.id)).toEqual([
      'accepted',
      'problem',
      'unreviewed',
      'queued',
      'failed',
      'bottom',
    ]);
    expect(result.counts).toEqual({ ALL: 6, accepted: 2, needs_work: 1, unreviewed: 1 });
    expect(reviewState(items[4])).toBeNull();
    expect(filterWardrobe(items, { ...base, review: 'unreviewed' }).items.map((item) => item.id)).toEqual([
      'unreviewed',
    ]);
  });
  it('intersects category, Turkish search, favorite and review without changing the source items', () => {
    const before = structuredClone(items);
    const result = filterWardrobe(items, {
      ...base,
      category: 'TOP',
      search: 'cizgili mavi',
      favoritesOnly: true,
      review: 'accepted',
    });
    expect(result.items.map((item) => item.id)).toEqual(['accepted']);
    expect(result.counts).toEqual({ ALL: 1, accepted: 1, needs_work: 0, unreviewed: 0 });
    expect(items).toEqual(before);
    expect(
      filterWardrobe(items, { ...base, category: 'TOP', search: 'cizgili mavi', review: 'needs_work' }).items,
    ).toEqual([]);
  });
  it('keeps wishlist review counts separate and includes old ready items without a review', () => {
    expect(
      filterWardrobe(items, { ...base, source: 'wishlist', review: 'needs_work' }).items.map(
        (item) => item.id,
      ),
    ).toEqual(['wishlist']);
    expect(filterWardrobe(DEMO_ITEMS, base).counts.unreviewed).toBe(
      DEMO_ITEMS.filter((item) => item.source === 'wardrobe' && item.processingStatus === 'READY').length,
    );
  });
});
