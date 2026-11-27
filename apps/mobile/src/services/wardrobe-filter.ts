import { itemMatchesSearch, type WardrobeCategory, type WardrobeItem } from '@stylim/shared';

export const REVIEW_FILTERS = [
  { value: 'ALL', label: 'Tüm sonuçlar' },
  { value: 'unreviewed', label: 'Değerlendirmedim' },
  { value: 'accepted', label: 'Uygun buldum' },
  { value: 'needs_work', label: 'Sorun notum var' },
] as const;
export type ReviewFilter = (typeof REVIEW_FILTERS)[number]['value'];
export interface WardrobeFilters {
  source: WardrobeItem['source'];
  category: WardrobeCategory | 'ALL';
  search: string;
  favoritesOnly: boolean;
  review: ReviewFilter;
}

/** A preparation failure is not a personal review; only READY results can be reviewed. */
export function reviewState(item: WardrobeItem): Exclude<ReviewFilter, 'ALL'> | null {
  if (item.processingStatus !== 'READY') return null;
  return item.qualityReview?.verdict ?? 'unreviewed';
}

export function filterWardrobe(items: readonly WardrobeItem[], filters: WardrobeFilters) {
  const matching = items.filter(
    (item) =>
      item.source === filters.source &&
      (filters.category === 'ALL' || item.category === filters.category) &&
      (!filters.favoritesOnly || item.favorite) &&
      itemMatchesSearch(item, filters.search),
  );
  const counts: Record<ReviewFilter, number> = {
    ALL: matching.length,
    unreviewed: 0,
    accepted: 0,
    needs_work: 0,
  };
  for (const item of matching) {
    const state = reviewState(item);
    if (state) counts[state]++;
  }
  return {
    items: matching.filter((item) => filters.review === 'ALL' || reviewState(item) === filters.review),
    counts,
  };
}
