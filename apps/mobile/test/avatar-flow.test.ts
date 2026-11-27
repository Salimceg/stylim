import { describe, expect, it } from 'vitest';
import type { Avatar } from '@stylim/shared';
import type { LocalJob } from '../src/state/types';
import { avatarFlow } from '../src/services/avatar-flow';

const avatar: Avatar = {
  id: 'current-avatar',
  userId: 'user-1',
  assetUrl: '/assets/avatar',
  width: 1024,
  height: 1536,
  processingStatus: 'PROCESSING',
  createdAt: '2026-10-01T09:00:00Z',
};
function job(patch: Partial<LocalJob> = {}): LocalJob {
  return {
    id: 'avatar-job',
    userId: avatar.userId,
    itemId: avatar.id,
    type: 'AVATAR',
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

describe('authoritative avatar preparation presentation', () => {
  it('offers download recovery rather than paid preparation when the ready avatar file is missing', () => {
    expect(
      avatarFlow({ ...avatar, processingStatus: 'READY', assetUrl: '' }, [job({ status: 'FAILED' })]),
    ).toMatchObject({
      phase: 'unavailable',
      title: 'Avatar görselin bu cihazda bulunamadı',
      actionLabel: 'Görseli geri yükle',
      canRetry: false,
    });
  });
  it('keeps a completed avatar ready even when an old matching job failed', () => {
    const flow = avatarFlow({ ...avatar, processingStatus: 'READY' }, [
      job({ status: 'FAILED', stage: 'FAILED', error: 'Earlier failure' }),
    ]);
    expect(flow).toMatchObject({
      phase: 'ready',
      title: 'Avatarın hazır',
      actionLabel: 'Avatarı görüntüle',
      canRetry: false,
    });
    expect(flow.description).not.toContain('tekrar');
  });
  it('selects the newest matching avatar job regardless of list order or unrelated jobs', () => {
    const latest = job({ id: 'latest', createdAt: '2026-10-01T10:00:00Z', stage: 'QUALITY_CHECK' });
    const entries = Object.freeze([
      job({ id: 'other-avatar', itemId: 'old-avatar', createdAt: '2026-10-01T12:00:00Z' }),
      latest,
      job({ id: 'same-id-garment', type: 'GARMENT', createdAt: '2026-10-01T13:00:00Z' }),
      job({ id: 'older', createdAt: '2026-10-01T08:00:00Z', updatedAt: '2026-10-01T14:00:00Z' }),
    ]);
    const order = entries.map((value) => value.id);
    expect(avatarFlow(avatar, entries).job).toBe(latest);
    expect(avatarFlow(avatar, [...entries].reverse()).job).toBe(latest);
    expect(entries.map((value) => value.id)).toEqual(order);
  });
  it.each([
    ['VALIDATION', 'Fotoğrafın kontrol ediliyor'],
    ['PREPARATION', 'Avatarın hazırlanıyor'],
    ['AI_PREPARATION', 'Avatarın hazırlanıyor'],
    ['QUALITY_CHECK', 'Hazırlanan görsel kontrol ediliyor'],
  ])('presents backend stage %s with a user-facing title', (stage, title) => {
    expect(avatarFlow(avatar, [job({ stage })])).toMatchObject({
      phase: 'processing',
      title,
      canRetry: false,
      actionLabel: 'Hazırlığı görüntüle',
    });
  });
  it('uses a generic processing title for absent or newer unknown backend stages', () => {
    expect(avatarFlow(avatar, []).title).toBe('Avatarın hazırlanıyor');
    expect(avatarFlow(avatar, [job({ stage: 'FUTURE_PROVIDER_STEP' })]).title).toBe('Avatarın hazırlanıyor');
    expect(avatarFlow(avatar, [job({ itemId: 'unrelated', stage: 'VALIDATION' })]).job).toBeUndefined();
  });
  it('does not promote a queued avatar or invent one from a completed job', () => {
    const completed = job({ status: 'READY', stage: 'READY' });
    expect(avatarFlow({ ...avatar, processingStatus: 'QUEUED' }, [completed])).toMatchObject({
      phase: 'queued',
      title: 'Avatarın sırada',
      canRetry: false,
    });
    expect(avatarFlow(null, [completed])).toMatchObject({
      phase: 'empty',
      job: undefined,
      actionLabel: 'Avatar oluştur',
      canRetry: false,
    });
  });
  it('allows failed-job retry only below the server three-attempt bound', () => {
    const failed = { ...avatar, processingStatus: 'FAILED' as const };
    for (const attempts of [1, 2])
      expect(avatarFlow(failed, [job({ status: 'FAILED', attempts })]).canRetry).toBe(true);
    for (const attempts of [3, 4])
      expect(avatarFlow(failed, [job({ status: 'FAILED', attempts })]).canRetry).toBe(false);
    expect(avatarFlow(failed, []).canRetry).toBe(false);
    expect(avatarFlow(failed, [job({ itemId: 'unrelated', status: 'FAILED' })]).canRetry).toBe(false);
    expect(
      avatarFlow(failed, [job({ status: 'FAILED', stage: 'CONSENT_REQUIRED', attempts: 1 })]).canRetry,
    ).toBe(false);
  });
  it('does not offer another retry when a newer matching retry is already queued', () => {
    const oldFailure = job({ status: 'FAILED', attempts: 1 });
    const retry = job({
      id: 'retry',
      status: 'QUEUED',
      stage: 'QUEUED',
      attempts: 2,
      createdAt: '2026-10-01T11:00:00Z',
    });
    const flow = avatarFlow({ ...avatar, processingStatus: 'FAILED' }, [retry, oldFailure]);
    expect(flow.job).toBe(retry);
    expect(flow.canRetry).toBe(false);
    expect(flow.actionLabel).toBe('İşlemi gözden geçir');
  });
});
