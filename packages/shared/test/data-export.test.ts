import { describe, expect, it } from 'vitest';
import { DEMO_AVATAR, DEMO_ITEMS, createRecordsExport, exportFilename, type ExportSource } from '../src';
const date = '2026-10-09T10:30:00.000Z';
function fixture(): ExportSource {
  const userId = 'export-owner';
  return {
    user: { id: userId, name: 'Deniz', email: 'deniz@example.test', createdAt: date },
    avatar: { ...DEMO_AVATAR, userId },
    items: [{ ...DEMO_ITEMS[0], userId }],
    outfits: [
      {
        id: 'outfit',
        userId,
        name: 'İş günü',
        createdAt: date,
        topId: DEMO_ITEMS[0].id,
        bottomId: null,
        shoesId: null,
        glassesId: null,
      },
    ],
    lookbooks: [
      {
        id: 'book',
        userId,
        name: 'Favoriler',
        description: 'Notum',
        coverOutfitId: 'outfit',
        outfitIds: ['outfit'],
        createdAt: date,
        updatedAt: date,
      },
    ],
    plans: [
      {
        id: 'plan',
        userId,
        outfitId: 'outfit',
        date: '2026-10-12',
        title: 'Toplantı',
        notes: 'Akşam',
        eventType: 'work',
        createdAt: date,
        updatedAt: date,
      },
    ],
    trips: [
      {
        id: 'trip',
        userId,
        name: 'Tatil',
        destination: 'İzmir',
        startDate: '2026-10-12',
        endDate: '2026-10-14',
        createdAt: date,
        outfits: [{ outfitId: 'outfit', date: '2026-10-12' }],
        packedItemIds: [DEMO_ITEMS[0].id],
      },
    ],
    wearLogs: [{ id: 'wear', userId, outfitId: 'outfit', wornAt: date, itemIds: [DEMO_ITEMS[0].id] }],
    feedback: [{ id: 'feedback', userId, outfitId: 'outfit', type: 'LIKE', createdAt: date }],
    credits: 99,
    creditTransactions: [
      { id: 'credit', userId, amount: -1, reason: 'GARMENT_PROCESSING', createdAt: date, jobId: 'job' },
    ],
  };
}
describe('portable record export', () => {
  it('preserves wardrobe, outfit, calendar, packing and history references without images', () => {
    const data = fixture();
    const result = createRecordsExport(data, 'account', date);
    expect(result).toMatchObject({
      format: 'stylim-records',
      version: 1,
      includesImages: false,
      source: 'account',
      exportedAt: date,
    });
    expect(result.wardrobe[0].id).toBe(result.outfits[0].topId);
    expect(result.plans[0]).toMatchObject({ outfitId: 'outfit', notes: 'Akşam' });
    expect(result.lookbooks[0].outfitIds).toEqual(['outfit']);
    expect(result.trips[0]).toMatchObject({
      outfits: [{ outfitId: 'outfit', date: '2026-10-12' }],
      packedItemIds: [DEMO_ITEMS[0].id],
    });
    expect(result.wearLogs[0].itemIds).toEqual([DEMO_ITEMS[0].id]);
    expect(result.credits).toMatchObject({ balance: 99, transactions: [{ amount: -1, jobId: 'job' }] });
    expect(result.feedback[0].type).toBe('LIKE');
  });
  it('uses nested allowlists and excludes credentials, local files, raw photos and storage paths', () => {
    const data = fixture();
    Object.assign(data.user, {
      passwordHash: 'PASSWORD_CANARY',
      authVersion: 9,
      refreshToken: 'TOKEN_CANARY',
    });
    Object.assign(data.avatar!, { assetUrl: 'AVATAR_CANARY', originalImage: 'PHOTO_CANARY' });
    Object.assign(data.items[0], {
      originalImage: 'PHOTO_CANARY',
      processedAsset: 'LAYER_CANARY',
      thumbnail: 'THUMB_CANARY',
      mask: 'MASK_CANARY',
      assetFingerprint: 'FINGERPRINT_CANARY',
    });
    data.items[0].qualityReview = { verdict: 'accepted', note: 'Doku iyi', reviewedAt: date };
    Object.assign(data.items[0].qualityReview, { secret: 'NESTED_CANARY' });
    data.items[0].metadataSuggestion = {
      name: 'Gömlek',
      category: 'TOP',
      subcategory: 'shirt',
      colors: ['white'],
      pattern: 'solid',
      fit: 'regular',
      length: 'regular',
    };
    Object.assign(data.items[0].metadataSuggestion, { rawResponse: 'RESPONSE_CANARY' });
    const result = createRecordsExport(data, 'account', date);
    expect(JSON.stringify(result)).not.toContain('CANARY');
    expect(result.wardrobe[0].qualityReview?.note).toBe('Doku iyi');
    expect(result.wardrobe[0].metadataSuggestion?.name).toBe('Gömlek');
  });
  it('filters every collection by account, including records without an owner', () => {
    const data = fixture();
    for (const key of [
      'items',
      'outfits',
      'lookbooks',
      'plans',
      'trips',
      'wearLogs',
      'feedback',
      'creditTransactions',
    ] as const) {
      const values = data[key] as { userId?: string }[];
      values.push({ ...values[0], userId: 'FOREIGN_CANARY' });
      values.push({ ...values[0], userId: undefined });
    }
    data.avatar!.userId = 'FOREIGN_CANARY';
    const result = createRecordsExport(data, 'account', date);
    for (const values of [
      result.wardrobe,
      result.outfits,
      result.lookbooks,
      result.plans,
      result.trips,
      result.wearLogs,
      result.feedback,
      result.credits.transactions,
    ])
      expect(values).toHaveLength(1);
    expect(result.avatar).toBeNull();
    expect(JSON.stringify(result)).not.toContain('FOREIGN_CANARY');
  });
  it('retains archived item metadata and copies nested arrays without mutating the source', () => {
    const data = fixture();
    data.items[0].deletedAt = date;
    const before = structuredClone(data);
    const result = createRecordsExport(data, 'account', date);
    expect(result.wardrobe[0].deletedAt).toBe(date);
    result.wardrobe[0].colors.push('red');
    result.lookbooks[0].outfitIds.push('another');
    result.trips[0].outfits[0].date = '2027-01-01';
    result.wearLogs[0].itemIds.push('another');
    expect(data).toEqual(before);
  });
  it('supports local demo history and labels it separately from server records', () => {
    const data = fixture();
    data.items[0].userId = undefined;
    data.wearLogs[0].itemIds = undefined;
    data.wearLogs[0].selection = { topId: DEMO_ITEMS[0].id, bottomId: null, shoesId: null, glassesId: null };
    const result = createRecordsExport(data, 'demo', date);
    expect(result.source).toBe('demo');
    expect(result.wardrobe).toHaveLength(1);
    expect(result.wearLogs[0].itemIds).toEqual([DEMO_ITEMS[0].id]);
    expect(exportFilename(date)).toBe('stylim-kayitlar-2026-10-09T10-30-00-000Z.json');
    expect(() => exportFilename('../../bad')).toThrow();
  });
});
