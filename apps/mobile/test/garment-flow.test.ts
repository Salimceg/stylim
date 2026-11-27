import { describe, expect, it } from 'vitest';
import type { WardrobeItem } from '@stylim/shared';
import type { LocalJob } from '../src/state/types';
import { currentGarmentJobs, garmentFlow } from '../src/services/garment-flow';

function item(patch: Partial<WardrobeItem> = {}): WardrobeItem {
  return {
    id: 'shirt',
    name: 'Gömlek',
    category: 'TOP',
    subcategory: 'shirt',
    colors: ['blue'],
    pattern: 'solid',
    fit: 'regular',
    length: 'regular',
    processingStatus: 'PROCESSING',
    zIndex: 20,
    processedAsset: '',
    thumbnail: '',
    source: 'wardrobe',
    warmthLevel: 1,
    waterproof: false,
    seasonTags: [],
    createdAt: '2026-10-01T09:00:00Z',
    ...patch,
  };
}
function job(patch: Partial<LocalJob> = {}): LocalJob {
  return {
    id: 'shirt-job',
    userId: 'user-1',
    itemId: 'shirt',
    type: 'GARMENT',
    status: 'PROCESSING',
    stage: 'PREPARATION',
    attempts: 1,
    progress: 40,
    createdAt: '2026-10-01T09:00:00Z',
    updatedAt: '2026-10-01T09:02:00Z',
    startedAt: '2026-10-01T09:00:01Z',
    readyAt: '2026-10-01T09:05:00Z',
    ...patch,
  };
}

describe('garment preparation presentation', () => {
  it('separates a missing ready layer from a failed preparation', () => {
    expect(
      garmentFlow(item({ processingStatus: 'READY', processedAsset: '' }), [job({ status: 'FAILED' })]),
    ).toMatchObject({
      phase: 'unavailable',
      label: 'Görsel indirilmeli',
      canRetry: false,
    });
  });
  it('keeps ready, queued, and failed item statuses authoritative over old jobs', () => {
    expect(
      garmentFlow(item({ processingStatus: 'READY', processedAsset: '/assets/layer' }), [
        job({ status: 'FAILED' }),
      ]),
    ).toMatchObject({
      phase: 'ready',
      label: 'Hazır',
      canRetry: false,
    });
    expect(garmentFlow(item({ processingStatus: 'QUEUED' }), [job({ status: 'READY' })])).toMatchObject({
      phase: 'queued',
      label: 'Sırada',
      canRetry: false,
    });
    expect(garmentFlow(item({ processingStatus: 'FAILED' }), [job()])).toMatchObject({
      phase: 'failed',
      label: 'Hazırlanamadı',
      canRetry: false,
    });
  });
  it('presents an unprepared wishlist item as an action instead of an active upload', () => {
    const waiting = item({ source: 'wishlist', processingStatus: 'UPLOADING' });
    expect(garmentFlow(waiting, [])).toMatchObject({
      phase: 'unprepared',
      label: 'Denemeye hazırla',
      job: undefined,
      canRetry: false,
    });
    expect(garmentFlow({ ...waiting, source: 'wardrobe' }, []).label).toBe('Yükleniyor');
  });
  it.each([
    ['VALIDATION', 'Fotoğraf kontrol ediliyor'],
    ['PREPARATION', 'Kıyafet hazırlanıyor'],
    ['AI_PREPARATION', 'Kıyafet hazırlanıyor'],
    ['QUALITY_CHECK', 'Görsel kontrol ediliyor'],
  ])('describes processing stage %s without invented progress', (stage, label) => {
    expect(garmentFlow(item(), [job({ stage })])).toMatchObject({ phase: 'processing', label });
  });
  it('uses a generic processing label for missing, unknown, or stale job stages', () => {
    expect(garmentFlow(item(), []).label).toBe('Kıyafet hazırlanıyor');
    expect(garmentFlow(item(), [job({ stage: 'FUTURE_STAGE' })]).label).toBe('Kıyafet hazırlanıyor');
    expect(garmentFlow(item(), [job({ status: 'FAILED', stage: 'QUALITY_CHECK' })]).label).toBe(
      'Kıyafet hazırlanıyor',
    );
  });
  it('selects the newest matching non-avatar job without mutating its input', () => {
    const latest = job({ id: 'latest', createdAt: '2026-10-01T10:00:00Z', stage: 'QUALITY_CHECK' });
    const entries = Object.freeze([
      job({ id: 'other', itemId: 'other', createdAt: '2026-10-01T12:00:00Z' }),
      latest,
      job({ id: 'avatar', type: 'AVATAR', createdAt: '2026-10-01T13:00:00Z' }),
      job({ id: 'old', updatedAt: '2026-10-01T14:00:00Z' }),
    ]);
    const before = entries.map((value) => value.id);
    expect(garmentFlow(item(), entries).job).toBe(latest);
    expect(garmentFlow(item(), [...entries].reverse()).job).toBe(latest);
    expect(entries.map((value) => value.id)).toEqual(before);
  });
  it('allows retry only for the latest failed job below the attempt limit with valid consent', () => {
    const failed = item({ processingStatus: 'FAILED' });
    for (const attempts of [1, 2])
      expect(garmentFlow(failed, [job({ status: 'FAILED', attempts })]).canRetry).toBe(true);
    for (const attempts of [3, 4])
      expect(garmentFlow(failed, [job({ status: 'FAILED', attempts })]).canRetry).toBe(false);
    expect(garmentFlow(failed, []).canRetry).toBe(false);
    expect(garmentFlow(failed, [job({ status: 'FAILED', stage: 'CONSENT_REQUIRED' })]).canRetry).toBe(false);
    expect(
      garmentFlow(failed, [
        job({ status: 'FAILED' }),
        job({ id: 'retry', status: 'QUEUED', createdAt: '2026-10-01T10:00:00Z' }),
      ]).canRetry,
    ).toBe(false);
  });
});

describe('current garment preparation queue', () => {
  it('excludes orphans, avatars, ready items, and unprepared wishlist items', () => {
    const items = Object.freeze([
      item(),
      item({ id: 'ready', processingStatus: 'READY' }),
      item({ id: 'wishlist', source: 'wishlist', processingStatus: 'UPLOADING' }),
    ]);
    const current = job();
    expect(
      currentGarmentJobs(items, [
        job({ itemId: 'orphan' }),
        job({ type: 'AVATAR' }),
        job({ itemId: 'ready', status: 'FAILED' }),
        job({ itemId: 'wishlist', type: 'WISHLIST' }),
        current,
      ]),
    ).toEqual([current]);
  });
  it('keeps only the latest job per item and never revives a failed job behind a completed one', () => {
    const current = job({ id: 'retry', status: 'QUEUED', createdAt: '2026-10-01T11:00:00Z' });
    const entries = Object.freeze([
      job({ id: 'old-failure', status: 'FAILED' }),
      job({ id: 'second-failure', itemId: 'second', status: 'FAILED' }),
      current,
      job({ id: 'second-complete', itemId: 'second', status: 'READY', createdAt: '2026-10-01T12:00:00Z' }),
    ]);
    expect(currentGarmentJobs([item(), item({ id: 'second' })], entries)).toEqual([current]);
    expect(currentGarmentJobs([item(), item({ id: 'second' })], [...entries].reverse())).toEqual([current]);
  });
  it('retains wishlist preparation after moving the item into the wardrobe', () => {
    const preparing = job({ type: 'WISHLIST' });
    expect(currentGarmentJobs([item({ source: 'wardrobe' })], [preparing])).toEqual([preparing]);
    expect(garmentFlow(item({ source: 'wardrobe' }), [preparing]).job).toBe(preparing);
  });
  it('retains failure details without inventing an active processing job', () => {
    const failed = job({ status: 'FAILED', stage: 'FAILED', error: 'Fotoğraf hazırlanamadı.' });
    const failedItem = item({ processingStatus: 'FAILED' });
    const queue = currentGarmentJobs([failedItem], [failed]);
    expect(queue).toEqual([failed]);
    expect(garmentFlow(failedItem, queue)).toMatchObject({ phase: 'failed', canRetry: true });
    expect(queue.some((value) => value.status === 'QUEUED' || value.status === 'PROCESSING')).toBe(false);
  });
});
