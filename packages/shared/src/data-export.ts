import type {
  Avatar,
  Lookbook,
  Outfit,
  OutfitFeedback,
  PlannedOutfit,
  Trip,
  WardrobeItem,
  WearLog,
  PreparationReview,
} from './models';

export interface ExportSource {
  user: { id: string; name: string; email: string; createdAt?: string };
  avatar: Pick<Avatar, 'id' | 'userId' | 'processingStatus' | 'createdAt' | 'qualityReview'> | null;
  items: (WardrobeItem & { deletedAt?: string })[];
  outfits: Outfit[];
  lookbooks: Lookbook[];
  plans: PlannedOutfit[];
  trips: (Trip & { userId: string; packingItems?: { wardrobeItemId: string; packed: boolean }[] })[];
  wearLogs: (WearLog & { itemIds?: string[] })[];
  feedback: OutfitFeedback[];
  credits: number;
  creditTransactions: {
    id: string;
    userId: string;
    amount: number;
    reason: string;
    createdAt: string;
    jobId?: string | null;
    processingJobId?: string;
  }[];
}

const pick = <T, K extends keyof T>(value: T, keys: readonly K[]): Pick<T, K> =>
  Object.fromEntries(keys.map((key) => [key, value[key]])) as Pick<T, K>;
const review = (value: PreparationReview | undefined) =>
  value ? pick(value, ['verdict', 'note', 'reviewedAt', 'jobId']) : undefined;

/** Explicit field allowlists: never export credentials, storage paths, or image/base64 fields. */
export function createRecordsExport(data: ExportSource, source: 'account' | 'demo', exportedAt: string) {
  const owned = <T extends { userId?: string }>(values: T[]) =>
    values.filter(
      (value) => value.userId === data.user.id || (source === 'demo' && value.userId === undefined),
    );
  const items = owned(data.items).map((item) => ({
    ...pick(item, [
      'id',
      'name',
      'category',
      'subcategory',
      'pattern',
      'fit',
      'length',
      'processingStatus',
      'source',
      'warmthLevel',
      'waterproof',
      'createdAt',
      'favorite',
      'purchasePrice',
      'purchaseDate',
      'currency',
      'sourceUrl',
      'brand',
      'price',
      'deletedAt',
      'metadataAnalysis',
    ]),
    colors: [...item.colors],
    seasonTags: [...item.seasonTags],
    qualityReview: review(item.qualityReview),
    metadataSuggestion: item.metadataSuggestion
      ? {
          ...pick(item.metadataSuggestion, ['name', 'category', 'subcategory', 'pattern', 'fit', 'length']),
          colors: [...item.metadataSuggestion.colors],
        }
      : undefined,
  }));
  return {
    format: 'stylim-records' as const,
    version: 1 as const,
    exportedAt,
    source,
    includesImages: false as const,
    account: pick(data.user, ['id', 'name', 'email', 'createdAt']),
    avatar:
      data.avatar?.userId === data.user.id
        ? {
            ...pick(data.avatar, ['id', 'processingStatus', 'createdAt']),
            qualityReview: review(data.avatar.qualityReview),
          }
        : null,
    wardrobe: items.filter((item) => item.source === 'wardrobe'),
    wishlist: items.filter((item) => item.source === 'wishlist'),
    outfits: owned(data.outfits).map((value) =>
      pick(value, [
        'id',
        'name',
        'topId',
        'bottomId',
        'shoesId',
        'glassesId',
        'createdAt',
        'updatedAt',
        'favorite',
      ]),
    ),
    lookbooks: owned(data.lookbooks).map((value) => ({
      ...pick(value, ['id', 'name', 'description', 'coverOutfitId', 'createdAt', 'updatedAt']),
      outfitIds: [...(value.outfitIds ?? [])],
    })),
    plans: owned(data.plans).map((value) =>
      pick(value, ['id', 'outfitId', 'date', 'title', 'notes', 'eventType', 'createdAt', 'updatedAt']),
    ),
    trips: owned(data.trips).map((value) => ({
      ...pick(value, ['id', 'name', 'destination', 'startDate', 'endDate', 'createdAt']),
      outfits: (value.outfits ?? []).map((entry) => pick(entry, ['outfitId', 'date'])),
      packedItemIds: value.packingItems
        ? value.packingItems.filter((entry) => entry.packed).map((entry) => entry.wardrobeItemId)
        : [...(value.packedItemIds ?? [])],
    })),
    wearLogs: owned(data.wearLogs).map((value) => ({
      ...pick(value, ['id', 'outfitId', 'wornAt', 'wornOn']),
      itemIds: value.itemIds
        ? [...value.itemIds]
        : Object.values(value.selection ?? {}).filter((id): id is string => typeof id === 'string'),
    })),
    credits: {
      balance: data.credits,
      transactions: owned(data.creditTransactions).map((value) => ({
        ...pick(value, ['id', 'amount', 'reason', 'createdAt']),
        jobId: value.jobId ?? value.processingJobId,
      })),
    },
    feedback: owned(data.feedback).map((value) => pick(value, ['id', 'outfitId', 'type', 'createdAt'])),
  };
}
export type RecordsExport = ReturnType<typeof createRecordsExport>;
export function exportFilename(exportedAt: string): string {
  const date = new Date(exportedAt);
  if (!Number.isFinite(date.getTime())) throw new Error('Geçersiz dışa aktarma tarihi.');
  return `stylim-kayitlar-${date.toISOString().replaceAll(':', '-').replaceAll('.', '-')}.json`;
}
