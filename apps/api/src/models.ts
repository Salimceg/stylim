import type { GarmentLayer, GarmentMetadataSuggestion, PreparationReview } from '@stylim/shared';
export type Category = 'TOP' | 'BOTTOM' | 'SHOES' | 'GLASSES';
export type Status = 'UPLOADING' | 'QUEUED' | 'PROCESSING' | 'READY' | 'FAILED';
export interface User {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  /** Missing on older accounts means version zero. Kept in the repository JSON payload. */
  authVersion?: number;
  credits: number;
  createdAt: string;
}
export interface RefreshToken {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}
export interface ProcessingConsent {
  metadataAnalysis?: boolean;
  provider: 'openai';
  policyVersion: '2026-09';
  grantedAt: string;
}
export interface Avatar {
  qualityReview?: PreparationReview;
  processingConsent?: ProcessingConsent;
  id: string;
  userId: string;
  assetUrl: string;
  originalImage?: string;
  width: 1024;
  height: 1536;
  processingStatus: Status;
  createdAt: string;
  landmarks?: Record<string, { x: number; y: number }>;
}
export interface Item {
  layer?: GarmentLayer;
  qualityReview?: PreparationReview;
  metadataSuggestion?: GarmentMetadataSuggestion;
  metadataAnalysis?: 'ready' | 'unavailable';
  processingConsent?: ProcessingConsent;
  id: string;
  userId: string;
  name: string;
  category: Category;
  subcategory: string;
  colors: string[];
  pattern: string;
  fit: string;
  length: string;
  processingStatus: Status;
  zIndex: number;
  processedAsset: string;
  thumbnail: string;
  source: 'wardrobe' | 'wishlist';
  warmthLevel: number;
  waterproof: boolean;
  seasonTags: string[];
  createdAt: string;
  favorite: boolean;
  originalImage?: string;
  purchasePrice?: number;
  purchaseDate?: string;
  currency?: string;
  sourceUrl?: string;
  brand?: string;
  price?: number;
  deletedAt?: string;
  assetFingerprint?: string;
}
export interface Selection {
  topId: string | null;
  bottomId: string | null;
  shoesId: string | null;
  glassesId: string | null;
}
export interface Outfit extends Selection {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  favorite: boolean;
}
export interface Job {
  provider?: 'mock' | 'openai';
  leaseId?: string;
  supersededBy?: string;
  id: string;
  userId: string;
  targetId: string;
  type: 'AVATAR' | 'WARDROBE' | 'WISHLIST';
  status: Status;
  stage: string;
  attempts: number;
  error: string | null;
  cost: number;
  refunded: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface Credit {
  id: string;
  userId: string;
  jobId: string | null;
  amount: number;
  reason: string;
  createdAt: string;
}
export interface Lookbook {
  id: string;
  userId: string;
  name: string;
  description: string;
  coverOutfitId: string | null;
  outfitIds: string[];
  createdAt: string;
  updatedAt: string;
}
export interface Plan {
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
  outfits: { outfitId: string; date: string }[];
  packingItems: { wardrobeItemId: string; packed: boolean }[];
  createdAt: string;
  updatedAt: string;
}
export interface WearLog {
  id: string;
  userId: string;
  outfitId: string;
  wornAt: string;
  wornOn?: string;
  itemIds: string[];
}
export interface Feedback {
  id: string;
  userId: string;
  outfitId: string;
  type: 'LIKE' | 'DISLIKE' | 'FAVORITE';
  createdAt: string;
}
export interface Asset {
  id: string;
  userId: string;
  key: string;
  mimeType: string;
  createdAt: string;
}
export interface Database {
  users: User[];
  refreshTokens: RefreshToken[];
  avatars: Avatar[];
  items: Item[];
  wishlist: Item[];
  outfits: Outfit[];
  jobs: Job[];
  credits: Credit[];
  lookbooks: Lookbook[];
  plans: Plan[];
  trips: Trip[];
  wearLogs: WearLog[];
  feedback: Feedback[];
  assets: Asset[];
}
export const emptyDatabase = (): Database => ({
  users: [],
  refreshTokens: [],
  avatars: [],
  items: [],
  wishlist: [],
  outfits: [],
  jobs: [],
  credits: [],
  lookbooks: [],
  plans: [],
  trips: [],
  wearLogs: [],
  feedback: [],
  assets: [],
});
export const zIndexes: Record<Category, number> = { TOP: 40, BOTTOM: 30, SHOES: 20, GLASSES: 100 };
export const selectionKeys = ['topId', 'bottomId', 'shoesId', 'glassesId'] as const;
export const selectionCategories: Record<keyof Selection, Category> = {
  topId: 'TOP',
  bottomId: 'BOTTOM',
  shoesId: 'SHOES',
  glassesId: 'GLASSES',
};
export const now = (): string => new Date().toISOString();
export function publicUser(user: User): Omit<User, 'passwordHash' | 'authVersion'> {
  const { passwordHash, authVersion, ...value } = user;
  void passwordHash;
  void authVersion;
  return value;
}
