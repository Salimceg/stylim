import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Avatar, ProcessingStatus } from '@stylim/shared';
import { ApiClient } from '../src/services/api';
import { createAppStore } from '../src/state/core';
import type { LocalJob } from '../src/state/types';

const timestamp = '2026-10-01T12:00:00.000Z';
const user = { id: 'avatar-account', email: 'avatar@example.test', name: 'Avatar', credits: 20 };
const photo = { base64: 'mock-photo', mimeType: 'image/png', filename: 'new-photo.png' };
const capabilities = {
  aiProvider: 'openai',
  requiresPhoto: true,
  externalProcessing: true,
  providerLabel: 'OpenAI',
  canonicalSize: { width: 1024, height: 1536 },
  experimental: true,
};

function avatar(status: ProcessingStatus): Avatar {
  return {
    id: 'current-avatar',
    userId: user.id,
    assetUrl: status === 'READY' ? 'file:///prepared/current-avatar.png' : '',
    width: 1024,
    height: 1536,
    processingStatus: status,
    createdAt: timestamp,
  };
}

function job(status: ProcessingStatus): LocalJob {
  return {
    id: 'avatar-job',
    itemId: 'current-avatar',
    userId: user.id,
    type: 'AVATAR',
    status,
    progress: status === 'READY' ? 100 : 0,
    attempts: status === 'FAILED' ? 3 : 1,
    createdAt: timestamp,
    updatedAt: timestamp,
    startedAt: timestamp,
    readyAt: timestamp,
  };
}

function mockApiClient() {
  let snapshot: unknown = { user, credits: 20, avatar: null, jobs: [] };
  const client = new ApiClient('http://avatar.unit.test', {
    read: async () => null,
    write: async () => {},
  });
  const request = vi.spyOn(client, 'request').mockImplementation(async <T>(path: string): Promise<T> => {
    if (path === '/state') return snapshot as T;
    if (path === '/capabilities') return capabilities as T;
    if (path === '/avatar') return { ok: true } as T;
    throw new Error(`Unexpected API request: ${path}`);
  });
  const imagePayload = vi.spyOn(client, 'imagePayload').mockResolvedValue(photo);
  const requestAsset = vi
    .spyOn(client, 'requestAsset')
    .mockRejectedValue(new Error('Unexpected asset request'));
  const network = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('No network allowed in this test'));
  return {
    client,
    request,
    imagePayload,
    requestAsset,
    network,
    setSnapshot(value: unknown) {
      snapshot = value;
    },
  };
}

function fixture(mode: 'api' | 'demo' = 'api') {
  const api = mockApiClient();
  const values = new Map<string, string>();
  const store = createAppStore(
    {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        values.set(key, value);
      },
      removeItem: (key) => {
        values.delete(key);
      },
    },
    api.client,
    () => Date.parse(timestamp),
  );
  store.setState({ mode, user, credits: 20 });
  return { store, ...api };
}

afterEach(() => vi.restoreAllMocks());

describe('avatar onboarding state', () => {
  it('submits once when preparation is tapped again during a slow photo read', async () => {
    const f = fixture();
    let finish!: (value: typeof photo) => void;
    f.imagePayload.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const first = f.store.getState().completeOnboarding('file:///new-photo.png', true);
    const duplicate = f.store.getState().completeOnboarding('file:///new-photo.png', true);
    expect(f.imagePayload).toHaveBeenCalledOnce();
    expect(f.store.getState().busy).toBe(true);
    finish(photo);
    await Promise.all([first, duplicate]);
    expect(f.request.mock.calls.filter(([path]) => path === '/avatar')).toHaveLength(1);
    expect(f.store.getState().busy).toBe(false);
    expect(f.network).not.toHaveBeenCalled();
  });

  it.each(['api', 'demo'] as const)(
    'preserves a READY avatar and credits in %s mode without preparing a photo',
    async (mode) => {
      const f = fixture(mode);
      const existing = avatar('READY');
      const jobs = [job('READY')];
      f.store.setState({ avatar: existing, jobs });

      await f.store.getState().completeOnboarding('file:///new-photo.png', true);

      expect(f.store.getState().avatar).toBe(existing);
      expect(f.store.getState().avatar?.assetUrl).toBe('file:///prepared/current-avatar.png');
      expect(f.store.getState().credits).toBe(20);
      expect(f.store.getState().jobs).toBe(jobs);
      expect(f.store.getState().creditTransactions).toEqual([]);
      expect(f.imagePayload).not.toHaveBeenCalled();
      expect(f.request).not.toHaveBeenCalled();
      expect(f.requestAsset).not.toHaveBeenCalled();
      expect(f.network).not.toHaveBeenCalled();
      expect(f.store.getState().error).toBeNull();
    },
  );

  it.each(['QUEUED', 'PROCESSING'] as const)(
    'does not prepare or submit a duplicate photo while the current avatar job is %s',
    async (status) => {
      const f = fixture();
      const existing = avatar(status);
      const jobs = [job(status)];
      f.store.setState({ avatar: existing, jobs });

      await f.store.getState().completeOnboarding('file:///duplicate-photo.png', true);

      expect(f.store.getState().avatar).toBe(existing);
      expect(f.store.getState().jobs).toBe(jobs);
      expect(f.store.getState().credits).toBe(20);
      expect(f.imagePayload).not.toHaveBeenCalled();
      expect(f.request).not.toHaveBeenCalled();
      expect(f.network).not.toHaveBeenCalled();
    },
  );

  it('allows a new photo after a FAILED avatar even when the failed job exhausted its retries', async () => {
    const f = fixture();
    f.store.setState({ avatar: avatar('FAILED'), jobs: [job('FAILED')] });
    const replacementJob = { ...job('QUEUED'), id: 'replacement-job', attempts: 0 };
    f.setSnapshot({
      user: { ...user, credits: 15 },
      credits: 15,
      avatar: avatar('QUEUED'),
      jobs: [replacementJob],
    });

    await f.store.getState().completeOnboarding('file:///new-photo.png', true);

    expect(f.imagePayload).toHaveBeenCalledExactlyOnceWith('file:///new-photo.png');
    expect(f.request).toHaveBeenCalledWith('/avatar', 'POST', {
      image: photo,
      externalProcessingConsent: true,
    });
    expect(f.store.getState().avatar?.processingStatus).toBe('QUEUED');
    expect(f.store.getState().jobs[0].id).toBe('replacement-job');
    expect(f.store.getState().credits).toBe(15);
    expect(f.store.getState().error).toBeNull();
    expect(f.network).not.toHaveBeenCalled();
  });

  it('does not let unrelated pending jobs prevent the FAILED avatar photo replacement', async () => {
    const f = fixture();
    f.store.setState({
      avatar: avatar('FAILED'),
      jobs: [
        job('FAILED'),
        { ...job('QUEUED'), id: 'old-avatar-job', itemId: 'old-avatar' },
        { ...job('PROCESSING'), id: 'garment-job', type: 'GARMENT' },
      ],
    });
    f.setSnapshot({ user, avatar: avatar('QUEUED'), jobs: [job('QUEUED')] });

    await f.store.getState().completeOnboarding('file:///new-photo.png', true);

    expect(f.imagePayload).toHaveBeenCalledOnce();
    expect(f.request).toHaveBeenCalledWith('/avatar', 'POST', {
      image: photo,
      externalProcessingConsent: true,
    });
    expect(f.store.getState().error).toBeNull();
    expect(f.network).not.toHaveBeenCalled();
  });

  it('preserves the backend job stage while synchronizing avatar progress', async () => {
    const f = fixture();
    f.setSnapshot({
      user,
      avatar: avatar('PROCESSING'),
      jobs: [{ ...job('PROCESSING'), stage: 'GENERATING_AVATAR', progress: 45 }],
    });

    await f.store.getState().sync();

    expect(f.store.getState().jobs[0]).toMatchObject({
      itemId: 'current-avatar',
      type: 'AVATAR',
      status: 'PROCESSING',
      stage: 'GENERATING_AVATAR',
      progress: 45,
    });
    expect(f.store.getState().error).toBeNull();
    expect(f.imagePayload).not.toHaveBeenCalled();
    expect(f.network).not.toHaveBeenCalled();
  });
});
