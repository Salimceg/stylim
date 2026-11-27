import {
  CATEGORIES,
  CATEGORY_SELECTION_KEYS,
  EMPTY_SELECTION,
  type Avatar,
  type OutfitSelection,
  type WardrobeItem,
  type Weather,
  type WeatherLocation,
} from './models';
import { isReadyItem, randomOutfit } from './outfits';

export interface RecommendationContext {
  wardrobeItems: readonly WardrobeItem[];
  weather?: Weather | null;
  occasion?: string;
  userPreferences?: { colors?: string[]; fits?: string[] };
  previousLikes?: readonly OutfitSelection[];
  previousDislikes?: readonly OutfitSelection[];
  favoriteOutfits?: readonly OutfitSelection[];
  recentlyWornItems?: readonly string[];
}
export interface OutfitRecommendationProvider {
  generateRecommendation(context: RecommendationContext): OutfitSelection | Promise<OutfitSelection>;
}
export class RandomRecommendationProvider implements OutfitRecommendationProvider {
  constructor(private readonly random: () => number = Math.random) {}
  generateRecommendation(context: RecommendationContext): OutfitSelection {
    return randomOutfit(context.wardrobeItems, this.random);
  }
}

export function warmthForWeather(temperature: number): number {
  return temperature <= 10 ? 4 : temperature <= 18 ? 3 : temperature <= 25 ? 2 : 1;
}
export class RuleBasedRecommendationProvider implements OutfitRecommendationProvider {
  generateRecommendation(context: RecommendationContext): OutfitSelection {
    const result = { ...EMPTY_SELECTION };
    const target = warmthForWeather(context.weather?.feelsLike ?? 21);
    const rainy = context.weather?.condition === 'rain' || (context.weather?.rainProbability ?? 0) >= 50;
    for (const category of CATEGORIES) {
      const key = CATEGORY_SELECTION_KEYS[category];
      const candidates = context.wardrobeItems.filter(
        (item) => item.category === category && item.source === 'wardrobe' && isReadyItem(item),
      );
      const score = (item: WardrobeItem) => {
        let value = 10 - Math.abs(item.warmthLevel - target) * 2;
        if (rainy && item.waterproof) value += 4;
        if (context.userPreferences?.colors?.some((color) => item.colors.includes(color))) value += 2;
        if (context.userPreferences?.fits?.includes(item.fit)) value += 2;
        if (context.recentlyWornItems?.includes(item.id)) value -= 3;
        if (item.favorite) value += 1;
        return value;
      };
      candidates.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
      result[key] = candidates[0]?.id ?? null;
    }
    return result;
  }
}

export interface WeatherProvider {
  getWeather(location: WeatherLocation | string, date?: string): Promise<Weather>;
}
export const DEMO_WEATHER: Weather = {
  temperature: 22,
  feelsLike: 23,
  condition: 'sun',
  rainProbability: 8,
  windSpeed: 11,
};
export class MockWeatherProvider implements WeatherProvider {
  async getWeather(_location: WeatherLocation | string, _date?: string): Promise<Weather> {
    return { ...DEMO_WEATHER };
  }
}
export async function weatherWithFallback(
  provider: WeatherProvider,
  location: WeatherLocation | string,
  date?: string,
): Promise<{ weather: Weather; fallback: boolean }> {
  try {
    return { weather: await provider.getWeather(location, date), fallback: false };
  } catch {
    return { weather: { ...DEMO_WEATHER }, fallback: true };
  }
}
export interface OutfitCompatibilityService {
  score(wishlistItem: WardrobeItem, wardrobeItem: WardrobeItem): number;
}
export class MockCompatibilityProvider implements OutfitCompatibilityService {
  score(wishlistItem: WardrobeItem, wardrobeItem: WardrobeItem): number {
    if (wishlistItem.category === wardrobeItem.category) return 0;
    const neutral = new Set(['black', 'white', 'cream', 'beige', 'navy', 'gray', '#202522', '#f5f0e7']);
    let value = 55;
    if (
      wishlistItem.colors.some((color) => neutral.has(color.toLowerCase())) ||
      wardrobeItem.colors.some((color) => neutral.has(color.toLowerCase()))
    )
      value += 20;
    if (wishlistItem.seasonTags.some((season) => wardrobeItem.seasonTags.includes(season))) value += 15;
    if (Math.abs(wishlistItem.warmthLevel - wardrobeItem.warmthLevel) <= 1) value += 10;
    return Math.min(value, 100);
  }
}

export interface GarmentPreparationInput {
  item: WardrobeItem;
  avatar: Avatar;
  originalImage: string;
  preparationKey: string;
}
export interface PreparedGarment {
  processedAsset: string;
  thumbnail: string;
  metadata: Pick<
    WardrobeItem,
    'category' | 'subcategory' | 'colors' | 'pattern' | 'fit' | 'length' | 'zIndex'
  >;
}
export interface VirtualTryOnProvider {
  createAvatar(input: { userId: string; originalImage: string }): Promise<Avatar>;
  processGarment(input: GarmentPreparationInput): Promise<PreparedGarment>;
}
export interface StorageService {
  put(key: string, content: Uint8Array, contentType: string): Promise<string>;
  get(key: string): Promise<{ content: Uint8Array; contentType: string } | null>;
  delete(key: string): Promise<void>;
}

/** Meter only preparation. Browsing existing assets never spends credits. */
export const AI_CREDIT_COSTS = {
  AVATAR_GENERATION: 5,
  GARMENT_PROCESSING: 1,
  WISHLIST_PROCESSING: 1,
  SWIPE: 0,
  SHUFFLE: 0,
  SAVE_OUTFIT: 0,
  LOAD_OUTFIT: 0,
  PLANNER: 0,
  LOOKBOOK: 0,
  PACKING: 0,
  ANALYTICS: 0,
  EXISTING_PREVIEW: 0,
} as const;
