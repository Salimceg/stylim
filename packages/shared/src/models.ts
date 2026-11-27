export const CATEGORIES = ['TOP', 'BOTTOM', 'SHOES', 'GLASSES'] as const;
export type WardrobeCategory = (typeof CATEGORIES)[number];
export type ProcessingStatus = 'UPLOADING' | 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED';
export type FeedbackType = 'LIKE' | 'DISLIKE' | 'FAVORITE';
export type ItemSource = 'wardrobe' | 'wishlist';
export const CATEGORY_LABELS: Record<WardrobeCategory, string> = {
  TOP: 'Üst',
  BOTTOM: 'Alt',
  SHOES: 'Ayakkabı',
  GLASSES: 'Gözlük',
};
export const CATEGORY_Z_INDEX: Record<WardrobeCategory, number> = {
  SHOES: 20,
  BOTTOM: 30,
  TOP: 40,
  GLASSES: 100,
};
export const CANONICAL_SIZE = { width: 1024, height: 1536 } as const;
export type Point = { x: number; y: number };
export type BodyLandmarks = Record<
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftElbow'
  | 'rightElbow'
  | 'waist'
  | 'leftHip'
  | 'rightHip'
  | 'leftKnee'
  | 'rightKnee'
  | 'leftAnkle'
  | 'rightAnkle'
  | 'eyes',
  Point
>;

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
  avatarId?: string;
  subscription?: 'FREE' | 'PREMIUM';
  credits?: number;
}
export interface PreparationReview {
  verdict: 'accepted' | 'needs_work';
  note: string;
  reviewedAt: string;
  jobId?: string;
}
export interface Avatar {
  qualityReview?: PreparationReview;
  id: string;
  userId: string;
  assetUrl: string;
  width: 1024;
  height: 1536;
  processingStatus: ProcessingStatus;
  createdAt: string;
  landmarks?: BodyLandmarks;
  originalImage?: string;
}
export interface GarmentMetadataSuggestion {
  name: string | null;
  category: WardrobeCategory | null;
  subcategory: string;
  colors: string[];
  pattern: string;
  fit: string;
  length: string;
}
/**
 * How a prepared picture joins the others on its avatar (canonical 1024 x 1536 coordinates).
 * An upper body is drawn with the head, arms and hands that wear the top, so it replaces those parts.
 */
export type GarmentLayer = { avatarId?: string } & (
  | {
      kind: 'upper-body';
      hem: number;
      sideHem: number;
      left: number;
      right: number;
      hipLeft: number;
      hipRight: number;
      handEnd: number;
    }
  | { kind: 'bottom'; cuff: number; long: boolean }
  | { kind: 'shoes' }
);
export interface WardrobeItem {
  layer?: GarmentLayer;
  qualityReview?: PreparationReview;
  metadataSuggestion?: GarmentMetadataSuggestion;
  metadataAnalysis?: 'ready' | 'unavailable';
  id: string;
  userId?: string;
  name: string;
  category: WardrobeCategory;
  subcategory: string;
  colors: string[];
  pattern: string;
  fit: string;
  length: string;
  processingStatus: ProcessingStatus;
  zIndex: number;
  processedAsset: string;
  thumbnail: string;
  source: ItemSource;
  warmthLevel: number;
  waterproof: boolean;
  seasonTags: string[];
  createdAt: string;
  favorite?: boolean;
  originalImage?: string;
  mask?: string;
  preparationKey?: string;
  processingError?: string;
  coversWaist?: boolean;
  purchasePrice?: number;
  purchaseDate?: string;
  currency?: string;
  sourceUrl?: string;
  brand?: string;
  price?: number;
}
export interface WishlistItem extends WardrobeItem {
  source: 'wishlist';
}
export interface OutfitSelection {
  topId: string | null;
  bottomId: string | null;
  shoesId: string | null;
  glassesId: string | null;
}
export const EMPTY_SELECTION: OutfitSelection = {
  topId: null,
  bottomId: null,
  shoesId: null,
  glassesId: null,
};
export const CATEGORY_SELECTION_KEYS: Record<WardrobeCategory, keyof OutfitSelection> = {
  TOP: 'topId',
  BOTTOM: 'bottomId',
  SHOES: 'shoesId',
  GLASSES: 'glassesId',
};
export interface Outfit extends OutfitSelection {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt?: string;
  favorite?: boolean;
}
export interface OutfitFeedback {
  id: string;
  userId: string;
  outfitId: string;
  type: FeedbackType;
  createdAt: string;
}
export interface Lookbook {
  id: string;
  userId: string;
  name: string;
  description: string;
  coverOutfitId: string | null;
  createdAt: string;
  updatedAt: string;
  outfitIds?: string[];
}
export interface LookbookOutfit {
  lookbookId: string;
  outfitId: string;
  order: number;
}
export interface PlannedOutfit {
  id: string;
  userId: string;
  outfitId: string;
  date: string;
  title: string;
  notes: string;
  eventType: string;
  createdAt: string;
  updatedAt: string;
}
export interface Trip {
  id: string;
  userId: string;
  name: string;
  destination: string;
  startDate: string;
  endDate: string;
  createdAt: string;
  outfitIds?: string[];
  packedItemIds?: string[];
  outfits?: { outfitId: string; date: string }[];
}
export interface TripOutfit {
  tripId: string;
  outfitId: string;
  date: string;
}
export interface PackingItem {
  tripId: string;
  wardrobeItemId: string;
  packed: boolean;
}
export interface WearLog {
  id: string;
  userId: string;
  outfitId: string;
  wornAt: string;
  wornOn?: string;
  selection?: OutfitSelection;
}
export interface ProcessingJob {
  id: string;
  userId: string;
  itemId: string;
  status: ProcessingStatus;
  progress: number;
  createdAt: string;
  updatedAt: string;
  attempts: number;
  error?: string;
  startedAt?: string;
  readyAt?: string;
}
export interface AiCreditTransaction {
  id: string;
  userId: string;
  amount: number;
  reason: 'AVATAR_GENERATION' | 'GARMENT_PROCESSING' | 'WISHLIST_PROCESSING' | 'GRANT' | 'REFUND';
  createdAt: string;
  itemId?: string;
  processingJobId?: string;
}
export interface RefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt?: string;
}
export interface Weather {
  temperature: number;
  feelsLike: number;
  condition: 'sun' | 'cloud' | 'rain' | 'snow' | 'wind';
  rainProbability: number;
  windSpeed: number;
}
export interface WeatherLocation {
  latitude: number;
  longitude: number;
  name?: string;
}
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}
export interface AuthResponse extends AuthTokens {
  user: User;
}
export interface ApiError {
  message: string;
  statusCode?: number;
  code?: string;
}
export interface WardrobeState {
  user: User;
  avatar: Avatar | null;
  items: WardrobeItem[];
  outfits: Outfit[];
  lookbooks: Lookbook[];
  plans: PlannedOutfit[];
  trips: Trip[];
  wishlist: WishlistItem[];
  wearLogs: WearLog[];
  jobs: ProcessingJob[];
  credits: number;
}
