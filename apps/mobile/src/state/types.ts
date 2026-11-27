import type {
  DemoModelId,
  Avatar,
  AiCreditTransaction,
  FeedbackType,
  Lookbook,
  Outfit,
  OutfitFeedback,
  OutfitSelection,
  PlannedOutfit,
  ProcessingJob,
  Trip,
  WardrobeCategory,
  WardrobeItem,
  WearLog,
  Weather,
  RecordsExport,
} from '@stylim/shared';
import type { SessionUser } from '../services/api';
import type { AssetOrigins } from '../services/assets';

export interface ApiCapabilities {
  aiProvider: 'mock' | 'openai';
  requiresPhoto: boolean;
  externalProcessing: boolean;
  providerLabel: string;
  canonicalSize: { width: 1024; height: 1536 };
  experimental: boolean;
  garmentMetadata?: { model: string };
  imagePreparation?: { model: string; quality: 'low' | 'medium' | 'high' };
}

export interface LocalJob extends ProcessingJob {
  stage?: string;
  startedAt: string;
  readyAt: string;
  type: 'AVATAR' | 'GARMENT' | 'WISHLIST';
}
export interface AppTrip extends Trip {
  outfits: { outfitId: string; date: string }[];
  packedItemIds: string[];
}
export interface UploadInput {
  metadataAnalysisConsent?: boolean;
  externalProcessingConsent?: boolean;
  uri?: string;
  name?: string;
  category?: WardrobeCategory;
}
export interface WishlistInput extends UploadInput {
  sourceUrl?: string;
  brand?: string;
  price?: number;
}
export type ItemEdit = Partial<
  Pick<
    WardrobeItem,
    | 'name'
    | 'colors'
    | 'fit'
    | 'subcategory'
    | 'pattern'
    | 'length'
    | 'purchasePrice'
    | 'currency'
    | 'warmthLevel'
    | 'waterproof'
    | 'seasonTags'
    | 'favorite'
  >
>;
export interface AppData {
  mode: 'demo' | 'api' | null;
  needsSync: boolean;
  lastSyncedAt: string | null;
  user: SessionUser | null;
  avatar: Avatar | null;
  assetOrigins: AssetOrigins;
  capabilities: ApiCapabilities | null;
  items: WardrobeItem[];
  selection: OutfitSelection;
  pendingTryOnId: string | null;
  outfits: Outfit[];
  lookbooks: Lookbook[];
  plans: PlannedOutfit[];
  trips: AppTrip[];
  wearLogs: WearLog[];
  jobs: LocalJob[];
  creditTransactions: AiCreditTransaction[];
  credits: number;
  feedback: OutfitFeedback[];
  weather: Weather;
  /** Bundled demo pieces already offered to this demo wardrobe. */
  demoCatalog: number;
}
export interface AppActions {
  hydrated: boolean;
  busy: boolean;
  error: string | null;
  apiOnline: boolean;
  syncing: boolean;
  sessionExpired: boolean;
  clearError(): void;
  finishHydration(): void;
  enterDemo(): void;
  selectDemoModel(id: DemoModelId): void;
  login(email: string, password: string): Promise<void>;
  register(email: string, password: string, name: string): Promise<void>;
  signOut(): Promise<void>;
  changePassword(currentPassword: string, newPassword: string): Promise<boolean>;
  exportRecords(): Promise<{ document: RecordsExport; isCurrent(): boolean } | undefined>;
  sync(): Promise<void>;
  reviewPreparation(
    target: { kind: 'avatar' | 'item'; id: string },
    verdict: 'accepted' | 'needs_work',
    note: string,
  ): Promise<void>;
  readOriginalPhoto(target: { kind: 'avatar' | 'item'; id: string }): Promise<string>;
  seedAccount(): Promise<void>;
  completeOnboarding(uri?: string, externalProcessingConsent?: boolean): Promise<void>;
  refreshProcessing(): void;
  importGarments(uploads: UploadInput[]): Promise<boolean>;
  retryJob(id: string): Promise<void>;
  selectItem(id: string): void;
  clearCategory(category: WardrobeCategory): void;
  cycle(category: WardrobeCategory, direction: 1 | -1): void;
  shuffle(): void;
  recommendWeather(): void;
  saveOutfit(name?: string): Promise<string | null>;
  loadOutfit(id: string): void;
  deleteOutfit(id: string): Promise<void>;
  renameOutfit(id: string, name: string): Promise<void>;
  toggleOutfitFavorite(id: string): Promise<void>;
  toggleItemFavorite(id: string): Promise<void>;
  updateItem(id: string, patch: ItemEdit): Promise<void>;
  deleteItem(id: string): Promise<void>;
  createLookbook(name: string, outfitIds?: string[], description?: string): Promise<void>;
  addToLookbook(bookId: string, outfitId: string): Promise<void>;
  removeFromLookbook(bookId: string, outfitId: string): Promise<void>;
  deleteLookbook(id: string): Promise<void>;
  planOutfit(outfitId: string, date: string, title: string, notes?: string): Promise<void>;
  deletePlan(id: string): Promise<void>;
  createTrip(name: string, destination: string, startDate: string, endDate: string): Promise<string | null>;
  assignTripOutfit(tripId: string, date: string, outfitId: string): Promise<void>;
  removeTripOutfit(tripId: string, date: string): Promise<void>;
  deleteTrip(id: string): Promise<void>;
  togglePacked(tripId: string, itemId: string): Promise<void>;
  addWishlist(input: WishlistInput): Promise<string | null>;
  tryWishlist(id: string): Promise<void>;
  moveToWardrobe(id: string): Promise<void>;
  markWorn(outfitId?: string): Promise<boolean>;
  feedbackOutfit(type: FeedbackType, outfitId?: string): Promise<void>;
}
export type AppState = AppData & AppActions;
