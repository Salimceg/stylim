import { describe, expect, it } from 'vitest';
import {
  AI_CREDIT_COSTS,
  CATEGORIES,
  DEMO_ITEMS,
  DEMO_SELECTION,
  EMPTY_SELECTION,
  MockCompatibilityProvider,
  RuleBasedRecommendationProvider,
  baseAvatarSvg,
  calculateAnalytics,
  composeAvatarSvg,
  cycleItem,
  garmentSvg,
  getLayers,
  isUsableAsset,
  packingItems,
  randomOutfit,
  sanitizeSelection,
  warmthForWeather,
  weatherWithFallback,
  type Outfit,
  type WardrobeItem,
} from '../src';

const outfit: Outfit = {
  ...DEMO_SELECTION,
  id: 'outfit-1',
  userId: 'user-1',
  name: 'Daily',
  createdAt: '2026-09-01',
  favorite: true,
};
describe('local fitting engine', () => {
  it('ships exactly one asset per demo garment, all in a stable canonical space', () => {
    expect(
      CATEGORIES.map((category) => DEMO_ITEMS.filter((item) => item.category === category).length),
    ).toEqual([6, 6, 4, 2]);
    for (const item of DEMO_ITEMS) {
      const prepared = decodeURIComponent(item.processedAsset.split(',')[1]);
      expect(prepared).toBe(garmentSvg(item));
      expect(prepared).toContain('viewBox="0 0 1024 1536"');
      expect(prepared).not.toContain('av-skin');
      expect(isUsableAsset(item.processedAsset)).toBe(true);
    }
    expect(baseAvatarSvg()).toContain('viewBox="0 0 1024 1536"');
  });
  it('swipes one category instantly, wraps, and skips pending, wishlist, or missing assets', () => {
    const items: WardrobeItem[] = [
      { ...DEMO_ITEMS[0], processingStatus: 'PROCESSING' },
      { ...DEMO_ITEMS[1], source: 'wishlist' },
      { ...DEMO_ITEMS[2], processedAsset: '' },
      DEMO_ITEMS[3],
      DEMO_ITEMS[4],
    ];
    const next = cycleItem(DEMO_SELECTION, items, 'TOP', 1);
    expect(next).toEqual({ ...DEMO_SELECTION, topId: DEMO_ITEMS[3].id });
    expect(cycleItem(next, items, 'TOP', -1).topId).toBe(DEMO_ITEMS[4].id);
    expect(cycleItem(next, [], 'TOP', 1)).toEqual({ ...next, topId: null });
    expect(DEMO_SELECTION.topId).toBe('top-ivory');
  });
  it('removes deleted, wrong-category, or unready selections without replacing unrelated IDs', () => {
    const items = DEMO_ITEMS.filter((item) => item.id !== DEMO_SELECTION.topId);
    const clean = sanitizeSelection({ ...DEMO_SELECTION, glassesId: DEMO_SELECTION.bottomId }, items);
    expect(clean).toEqual({ ...DEMO_SELECTION, topId: null, glassesId: null });
    expect(sanitizeSelection(DEMO_SELECTION, [])).toEqual(EMPTY_SELECTION);
  });
  it('draws selected ready layers in z order and reuses their exact cached asset URIs', () => {
    expect(getLayers(DEMO_SELECTION, DEMO_ITEMS).map((item) => item.category)).toEqual([
      'SHOES',
      'BOTTOM',
      'TOP',
      'GLASSES',
    ]);
    const result = composeAvatarSvg(DEMO_SELECTION, DEMO_ITEMS);
    for (const layer of getLayers(DEMO_SELECTION, DEMO_ITEMS))
      expect(result).toContain(layer.processedAsset.replace(/&/g, '&amp;').replace(/'/g, '&apos;'));
    expect(result.match(/<image /g)).toHaveLength(4);
    expect(composeAvatarSvg(EMPTY_SELECTION, [])).not.toContain('<image ');
  });
  it('supports empty/partial wardrobes and bounds injected random values', () => {
    expect(randomOutfit([], () => 0)).toEqual(EMPTY_SELECTION);
    const selected = randomOutfit([DEMO_ITEMS[0]], () => 1);
    expect(selected).toEqual({ ...EMPTY_SELECTION, topId: DEMO_ITEMS[0].id });
    expect(randomOutfit([DEMO_ITEMS[0]], () => Number.NaN)).toEqual(selected);
  });
  it('never bills browsing and selection operations', () => {
    const assetsBefore = DEMO_ITEMS.map((item) => item.processedAsset);
    for (let i = 0; i < 300; i++) cycleItem(DEMO_SELECTION, DEMO_ITEMS, 'TOP', 1);
    expect(DEMO_ITEMS.map((item) => item.processedAsset)).toEqual(assetsBefore);
    expect(
      AI_CREDIT_COSTS.SWIPE +
        AI_CREDIT_COSTS.SHUFFLE +
        AI_CREDIT_COSTS.SAVE_OUTFIT +
        AI_CREDIT_COSTS.LOAD_OUTFIT,
    ).toBe(0);
  });
  it('rejects malformed or active-content asset URLs', () => {
    for (const value of ['', 'https://', 'javascript:alert(1)', 'data:text/html;base64,AAAA', 'garment.svg'])
      expect(isUsableAsset(value)).toBe(false);
    expect(isUsableAsset('https://example.com/private/item.png')).toBe(true);
  });
});

describe('wardrobe services', () => {
  it('deduplicates packing across days and ignores removed/wishlist items', () => {
    const list = packingItems(
      [outfit, { ...outfit, topId: DEMO_ITEMS[1].id }, { ...outfit, glassesId: 'deleted' }],
      DEMO_ITEMS,
    );
    expect(list).toHaveLength(5);
    expect(new Set(list.map((item) => item.id)).size).toBe(5);
  });
  it('keeps wear history after saved outfit deletion via an immutable selection snapshot', () => {
    const logs = [
      {
        id: 'wear-1',
        userId: 'user-1',
        outfitId: 'deleted',
        wornAt: '2026-09-20',
        selection: { ...DEMO_SELECTION },
      },
    ];
    const result = calculateAnalytics(DEMO_ITEMS, [], logs);
    expect(result.wornItems).toBe(4);
    expect(result.unwornItems).toBe(14);
    expect(result.mostWornItem?.totalWearCount).toBe(1);
    expect(result.itemStats.find((stat) => stat.itemId === 'top-ivory')?.costPerWear).toBe(790);
    const empty = calculateAnalytics([], [], []);
    expect(empty.unwornPercentage).toBe(0);
    expect(empty.mostWornItem).toBe(null);
  });
  it('chooses warm/rain-ready layers locally, and handles no inventory', () => {
    const provider = new RuleBasedRecommendationProvider();
    const cold = provider.generateRecommendation({
      wardrobeItems: DEMO_ITEMS,
      weather: { temperature: 5, feelsLike: 3, condition: 'rain', rainProbability: 90, windSpeed: 14 },
    });
    expect(cold.topId).toBe('top-stone');
    expect(cold.shoesId).toBe('shoes-boots');
    expect(provider.generateRecommendation({ wardrobeItems: [] })).toEqual(EMPTY_SELECTION);
    expect([10, 18, 25, 26].map(warmthForWeather)).toEqual([4, 3, 2, 1]);
  });
  it('returns an explicit weather fallback when the provider is unavailable', async () => {
    const result = await weatherWithFallback(
      {
        getWeather: async () => {
          throw new Error('offline');
        },
      },
      'Istanbul',
    );
    expect(result.fallback).toBe(true);
    expect(Number.isFinite(result.weather.temperature)).toBe(true);
  });
  it('does not mark two items in the same category as an outfit match', () => {
    const provider = new MockCompatibilityProvider();
    expect(provider.score(DEMO_ITEMS[0], DEMO_ITEMS[1])).toBe(0);
    const bottom = DEMO_ITEMS.find((item) => item.category === 'BOTTOM')!;
    expect(provider.score(DEMO_ITEMS[0], bottom)).toBeGreaterThan(50);
  });
});
