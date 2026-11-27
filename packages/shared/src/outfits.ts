import {
  CATEGORIES,
  CATEGORY_SELECTION_KEYS,
  EMPTY_SELECTION,
  type Outfit,
  type OutfitSelection,
  type WardrobeCategory,
  type WardrobeItem,
  type WearLog,
} from './models';

/** Rendering is deliberately pure: no provider, network, job, or credit side effects. */
export function isReadyItem(item: WardrobeItem): boolean {
  return item.processingStatus === 'READY' && isUsableAsset(item.processedAsset);
}

/** Reject blank/active-content schemes before handing a URI to a renderer. */
export function isUsableAsset(asset: string): boolean {
  if (/^data:image\/(?:svg\+xml|png|webp|jpeg);(?:charset=utf-8,|base64,).+/i.test(asset)) return true;
  if (/^\/(?:api\/)?assets\/[^\s]+$/.test(asset)) return true;
  try {
    const url = new URL(asset);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? Boolean(url.hostname)
      : url.protocol === 'file:' && url.pathname.length > 1;
  } catch {
    return false;
  }
}

export function sanitizeSelection(
  selection: OutfitSelection,
  items: readonly WardrobeItem[],
): OutfitSelection {
  const result = { ...EMPTY_SELECTION };
  for (const category of CATEGORIES) {
    const key = CATEGORY_SELECTION_KEYS[category];
    const item = items.find(
      (candidate) =>
        candidate.id === selection[key] && candidate.category === category && isReadyItem(candidate),
    );
    result[key] = item?.id ?? null;
  }
  return result;
}

export function getLayers(selection: OutfitSelection, items: readonly WardrobeItem[]): WardrobeItem[] {
  const clean = sanitizeSelection(selection, items);
  return CATEGORIES.flatMap((category) => {
    const selected = items.find((item) => item.id === clean[CATEGORY_SELECTION_KEYS[category]]);
    return selected ? [selected] : [];
  }).sort((a, b) => a.zIndex - b.zIndex || a.id.localeCompare(b.id));
}

export function cycleItem(
  selection: OutfitSelection,
  items: readonly WardrobeItem[],
  category: WardrobeCategory,
  direction: 1 | -1,
): OutfitSelection {
  const key = CATEGORY_SELECTION_KEYS[category];
  const eligible = items.filter(
    (item) => item.category === category && item.source === 'wardrobe' && isReadyItem(item),
  );
  const current = eligible.findIndex((item) => item.id === selection[key]);
  if (eligible.length === 0) return { ...selection, [key]: null };
  const next =
    current < 0
      ? direction === 1
        ? 0
        : eligible.length - 1
      : (current + direction + eligible.length) % eligible.length;
  return { ...selection, [key]: eligible[next].id };
}

export function randomOutfit(
  items: readonly WardrobeItem[],
  random: () => number = Math.random,
): OutfitSelection {
  const result = { ...EMPTY_SELECTION };
  for (const category of CATEGORIES) {
    const eligible = items.filter(
      (item) => item.category === category && item.source === 'wardrobe' && isReadyItem(item),
    );
    if (!eligible.length) continue;
    const value = random();
    const bounded = Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.999999999) : 0;
    result[CATEGORY_SELECTION_KEYS[category]] = eligible[Math.floor(bounded * eligible.length)].id;
  }
  return result;
}

export function packingItems(
  outfits: readonly OutfitSelection[],
  items: readonly WardrobeItem[],
): WardrobeItem[] {
  const ids = new Set(
    outfits.flatMap((outfit) =>
      CATEGORIES.map((category) => outfit[CATEGORY_SELECTION_KEYS[category]]).filter(
        (id): id is string => id !== null,
      ),
    ),
  );
  return items.filter((item) => item.source === 'wardrobe' && ids.has(item.id));
}

export interface ItemAnalytics {
  itemId: string;
  item: WardrobeItem;
  totalWearCount: number;
  lastWorn: string | null;
  outfitUsageCount: number;
  favoriteCount: number;
  costPerWear: number | null;
}
export interface WardrobeAnalytics {
  totalItems: number;
  totalOutfits: number;
  totalWearLogs: number;
  wornItems: number;
  unwornItems: number;
  unwornPercentage: number;
  mostWornItem: ItemAnalytics | null;
  mostUsedColor: string | null;
  itemStats: ItemAnalytics[];
  categoryCounts: Record<WardrobeCategory, number>;
}
export function calculateAnalytics(
  items: readonly WardrobeItem[],
  outfits: readonly Outfit[],
  wearLogs: readonly WearLog[],
): WardrobeAnalytics {
  const wardrobe = items.filter((item) => item.source === 'wardrobe');
  const contains = (selection: OutfitSelection, itemId: string) =>
    CATEGORIES.some((category) => selection[CATEGORY_SELECTION_KEYS[category]] === itemId);
  const itemStats = wardrobe
    .map((item): ItemAnalytics => {
      const logs = wearLogs.filter((log) => {
        const selection = log.selection ?? outfits.find((outfit) => outfit.id === log.outfitId);
        return selection ? contains(selection, item.id) : false;
      });
      const usage = outfits.filter((outfit) => contains(outfit, item.id));
      return {
        itemId: item.id,
        item,
        totalWearCount: logs.length,
        lastWorn:
          logs
            .map((log) => log.wornAt)
            .sort()
            .at(-1) ?? null,
        outfitUsageCount: usage.length,
        favoriteCount: usage.filter((outfit) => outfit.favorite).length,
        costPerWear:
          logs.length && item.purchasePrice !== undefined ? item.purchasePrice / logs.length : null,
      };
    })
    .sort((a, b) => b.totalWearCount - a.totalWearCount || a.item.name.localeCompare(b.item.name));
  const colors = new Map<string, number>();
  for (const stat of itemStats) {
    for (const color of stat.item.colors) colors.set(color, (colors.get(color) ?? 0) + stat.totalWearCount);
  }
  const wornItems = itemStats.filter((stat) => stat.totalWearCount > 0).length;
  const categoryCounts = { TOP: 0, BOTTOM: 0, SHOES: 0, GLASSES: 0 };
  for (const item of wardrobe) categoryCounts[item.category] += 1;
  return {
    totalItems: wardrobe.length,
    totalOutfits: outfits.length,
    totalWearLogs: wearLogs.length,
    wornItems,
    unwornItems: wardrobe.length - wornItems,
    unwornPercentage: wardrobe.length
      ? Math.round(((wardrobe.length - wornItems) / wardrobe.length) * 100)
      : 0,
    mostWornItem: itemStats.find((stat) => stat.totalWearCount > 0) ?? null,
    mostUsedColor:
      [...colors.entries()].filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    itemStats,
    categoryCounts,
  };
}
