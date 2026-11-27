import { ConflictException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Queue, Worker } from 'bullmq';
import { Database, Job, now } from './models';
import { Repository } from './repository';
import { StorageProvider, storeAsset } from './storage';
import { withAssetTransaction } from './asset-transaction';
import { MockAIProvider, VirtualTryOnProvider, type PreparedAsset, type PreparedGarment } from './providers';
export function enqueue(
  state: Database,
  userId: string,
  type: Job['type'],
  targetId: string,
  provider: 'mock' | 'openai' = 'mock',
): Job {
  const previous = state.jobs.find(
    (j) => j.userId === userId && j.type === type && j.targetId === targetId && j.status !== 'FAILED',
  );
  if (previous) return previous;
  const cost = type === 'AVATAR' ? 5 : 1;
  const user = state.users.find((u) => u.id === userId)!;
  if (user.credits < cost) throw new ConflictException('Insufficient AI credits');
  const job: Job = {
    id: randomUUID(),
    provider,
    userId,
    targetId,
    type,
    status: 'QUEUED',
    stage: 'QUEUED',
    attempts: 0,
    error: null,
    cost,
    refunded: false,
    createdAt: now(),
    updatedAt: now(),
  };
  user.credits -= cost;
  state.credits.push({
    id: randomUUID(),
    userId,
    jobId: job.id,
    amount: -cost,
    reason:
      type === 'AVATAR'
        ? 'AVATAR_GENERATION'
        : type === 'WARDROBE'
          ? 'GARMENT_PROCESSING'
          : 'WISHLIST_PROCESSING',
    createdAt: now(),
  });
  for (const old of state.jobs)
    if (
      old.userId === userId &&
      old.type === type &&
      old.targetId === targetId &&
      old.status === 'FAILED' &&
      !old.supersededBy
    )
      old.supersededBy = job.id;
  state.jobs.push(job);
  return job;
}
export class JobService {
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private queue: Queue | undefined;
  private worker: Worker | undefined;
  private stopped = false;
  private active: Promise<void> | null = null;
  constructor(
    private readonly repo: Repository,
    private readonly storage: StorageProvider,
    private readonly provider: VirtualTryOnProvider = new MockAIProvider(),
  ) {}
  get capabilities() {
    return this.provider.capabilities;
  }
  async start(): Promise<void> {
    this.stopped = false;
    // Local mode has one process. Redis owns stalled-job recovery for multi-process mode.
    if (process.env.QUEUE_DRIVER !== 'bullmq')
      await this.repo.transact((s) => {
        for (const j of s.jobs)
          if (j.status === 'PROCESSING') {
            j.status = this.provider.capabilities.externalProcessing ? 'FAILED' : 'QUEUED';
            j.stage = this.provider.capabilities.externalProcessing ? 'INTERRUPTED' : 'RECOVERED';
            if (this.provider.capabilities.externalProcessing) {
              j.error = 'AI hazırlama kesildi. Yeniden deneme sağlayıcıda yeni ücret oluşturabilir.';
              this.refund(s, j);
            }
            j.updatedAt = now();
            this.targetStatus(s, j, j.status);
          }
      });
    if (process.env.QUEUE_DRIVER === 'bullmq') {
      const url = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
      const connection = {
        host: url.hostname,
        port: Number(url.port || 6379),
        ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
        ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
        db: Number(url.pathname.slice(1) || 0),
        ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
      };
      this.queue = new Queue(process.env.QUEUE_NAME ?? 'stylim-processing', { connection });
      this.worker = new Worker(
        process.env.QUEUE_NAME ?? 'stylim-processing',
        async (job) => {
          await this.process(String(job.data.id), true);
        },
        { connection, concurrency: 2 },
      );
      this.worker.on('error', (error) => console.error('Processing worker:', error.message));
    }
    this.timer = setInterval(() => {
      if (!this.busy && !this.stopped) {
        this.active = this.tick().catch((error) =>
          console.error('Queue dispatcher:', error instanceof Error ? error.message : error),
        );
      }
    }, 250);
    this.timer.unref();
  }
  async tick(): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      const jobs = await this.repo.read((s) => s.jobs.filter((j) => j.status === 'QUEUED'));
      if (this.queue) {
        for (const job of jobs)
          await this.queue.add(
            'prepare',
            { id: job.id },
            { jobId: job.id, removeOnComplete: true, removeOnFail: true },
          );
      } else if (jobs[0]) await this.process(jobs[0].id);
    } finally {
      this.busy = false;
    }
  }
  private targetStatus(state: Database, job: Job, status: Job['status']): void {
    const target =
      job.type === 'AVATAR'
        ? state.avatars.find((a) => a.id === job.targetId)
        : [...state.items, ...state.wishlist].find((i) => i.id === job.targetId);
    if (target) target.processingStatus = status;
  }
  async process(id: string, recoverStalled = false): Promise<void> {
    const claimed = await this.repo.transact((s) => {
      const j = s.jobs.find((job) => job.id === id);
      if (!j || (j.status !== 'QUEUED' && !(recoverStalled && j.status === 'PROCESSING'))) return null;
      if (j.status === 'PROCESSING' && this.provider.capabilities.externalProcessing) {
        j.status = 'FAILED';
        j.stage = 'INTERRUPTED';
        j.error = 'AI hazırlama kesildi. Yeniden deneme sağlayıcıda yeni ücret oluşturabilir.';
        this.targetStatus(s, j, 'FAILED');
        this.refund(s, j);
        return null;
      }
      const item = [...s.items, ...s.wishlist].find((v) => v.id === j.targetId);
      const avatar = s.avatars.find((v) => v.id === j.targetId);
      if ((j.type === 'AVATAR' && !avatar) || (j.type !== 'AVATAR' && (!item || item.deletedAt))) {
        j.status = 'FAILED';
        j.error = 'Target removed';
        this.refund(s, j);
        return null;
      }
      const target = j.type === 'AVATAR' ? avatar : item;
      if (
        (j.provider ?? 'mock') !== this.provider.capabilities.aiProvider ||
        (this.provider.capabilities.externalProcessing &&
          target?.processingConsent?.provider !== this.provider.capabilities.aiProvider)
      ) {
        j.status = 'FAILED';
        j.stage = 'CONSENT_REQUIRED';
        j.error =
          'Hazırlama sağlayıcısı veya fotoğraf işleme izni değişti. Fotoğrafı geçerli izinle yeniden yükle.';
        j.updatedAt = now();
        this.targetStatus(s, j, 'FAILED');
        this.refund(s, j);
        return null;
      }
      j.leaseId = randomUUID();
      j.status = 'PROCESSING';
      j.stage = 'VALIDATION';
      j.attempts++;
      j.updatedAt = now();
      this.targetStatus(s, j, 'PROCESSING');
      return {
        job: j,
        item,
        avatar,
        canonicalAvatar: s.avatars.find((a) => a.userId === j.userId && a.processingStatus === 'READY'),
      };
    });
    if (!claimed) return;
    try {
      const delay = this.provider.capabilities.externalProcessing
        ? 0
        : Number(process.env.MOCK_PROCESSING_MS ?? 1200);
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      let original: Buffer | undefined;
      const source = claimed.item?.originalImage ?? claimed.avatar?.originalImage;
      if (source) {
        const asset = await this.repo.read((s) =>
          s.assets.find((a) => `/assets/${a.id}` === source && a.userId === claimed.job.userId),
        );
        if (asset) original = await this.storage.get(asset.key);
      }
      let avatarAsset: PreparedAsset | undefined;
      if (claimed.canonicalAvatar?.assetUrl) {
        const asset = await this.repo.read((s) =>
          s.assets.find(
            (a) => `/assets/${a.id}` === claimed.canonicalAvatar!.assetUrl && a.userId === claimed.job.userId,
          ),
        );
        if (asset && ['image/svg+xml', 'image/png', 'image/webp'].includes(asset.mimeType))
          avatarAsset = {
            data: await this.storage.get(asset.key),
            mimeType: asset.mimeType as PreparedAsset['mimeType'],
          };
      }
      const context = {
        requestId: `${claimed.job.id}-${claimed.job.attempts}`,
        metadataAnalysisAllowed: claimed.item?.processingConsent?.metadataAnalysis === true,
        avatarAsset,
        onStage: async (stage: string) => {
          await this.repo.transact((s) => {
            const job = s.jobs.find((j) => j.id === id);
            if (!job || job.status !== 'PROCESSING' || job.leaseId !== claimed.job.leaseId)
              throw new Error('Preparation was cancelled or replaced');
            const target =
              job.type === 'AVATAR'
                ? s.avatars.find((a) => a.id === job.targetId && a.userId === job.userId)
                : [...s.items, ...s.wishlist].find(
                    (i) => i.id === job.targetId && i.userId === job.userId && !i.deletedAt,
                  );
            if (!target || target.processingStatus !== 'PROCESSING')
              throw new Error('Preparation target removed or changed');
            if ('category' in target && target.category !== claimed.item?.category)
              throw new Error('Preparation category changed');
            if (
              this.provider.capabilities.externalProcessing &&
              target.processingConsent?.provider !== this.provider.capabilities.aiProvider
            )
              throw new Error('Photo processing consent is no longer valid');
            if (stage === 'METADATA_ANALYSIS' && target.processingConsent?.metadataAnalysis !== true)
              throw new Error('Kıyafet bilgisi analizi izni artık geçerli değil.');
            job.stage = stage;
            job.updatedAt = now();
          });
        },
      };
      // Storage reads may finish after deletion, cancellation or a worker takeover.
      await context.onStage('PREPARATION');
      const prepared =
        claimed.job.type === 'AVATAR'
          ? await this.provider.createAvatar(original, context)
          : await this.provider.processGarment(claimed.item!, original, context);
      await withAssetTransaction(this.repo, this.storage, async (s, storage) => {
        const job = s.jobs.find((j) => j.id === id);
        if (!job || job.status !== 'PROCESSING' || job.leaseId !== claimed.job.leaseId) return;
        if (job.type === 'AVATAR') {
          const avatar = s.avatars.find((a) => a.id === job.targetId);
          if (!avatar) throw new Error('Avatar removed');
          avatar.assetUrl = await storeAsset(
            storage,
            s,
            job.userId,
            prepared.asset.data,
            prepared.asset.mimeType,
          );
          avatar.processingStatus = 'READY';
        } else {
          const item = [...s.items, ...s.wishlist].find((i) => i.id === job.targetId);
          if (!item || item.deletedAt) throw new Error('Item removed');
          item.processedAsset = await storeAsset(
            storage,
            s,
            job.userId,
            prepared.asset.data,
            prepared.asset.mimeType,
          );
          item.thumbnail = await storeAsset(
            storage,
            s,
            job.userId,
            (prepared.thumbnail ?? prepared.asset).data,
            (prepared.thumbnail ?? prepared.asset).mimeType,
          );
          item.processingStatus = 'READY';
          const garment = prepared as PreparedGarment;
          // The picture contains this avatar's head and arms; never draw it on another one.
          if (garment.layer) item.layer = { ...garment.layer, avatarId: claimed.canonicalAvatar?.id };
          else delete item.layer;
          if (garment.metadataAnalysis) item.metadataAnalysis = garment.metadataAnalysis;
          if (garment.metadataSuggestion) item.metadataSuggestion = garment.metadataSuggestion;
        }
        job.status = 'READY';
        job.stage = 'READY';
        job.error = null;
        job.updatedAt = now();
      });
    } catch (error) {
      await this.repo.transact((s) => {
        const job = s.jobs.find((j) => j.id === id);
        if (!job || job.status !== 'PROCESSING' || job.leaseId !== claimed.job.leaseId) return;
        job.status = 'FAILED';
        job.stage = 'FAILED';
        job.error = error instanceof Error ? error.message : 'Processing failed';
        job.updatedAt = now();
        this.targetStatus(s, job, 'FAILED');
        this.refund(s, job);
      });
    }
  }
  private refund(s: Database, job: Job): void {
    if (job.refunded) return;
    const user = s.users.find((u) => u.id === job.userId);
    if (user) user.credits += job.cost;
    job.refunded = true;
    s.credits.push({
      id: randomUUID(),
      userId: job.userId,
      jobId: job.id,
      amount: job.cost,
      reason: 'REFUND',
      createdAt: now(),
    });
  }
  async retry(userId: string, id: string): Promise<Job> {
    return this.repo.transact((s) => {
      const job = s.jobs.find((j) => j.id === id && j.userId === userId);
      if (!job) throw new NotFoundException();
      if (job.status !== 'FAILED') return job;
      const target =
        job.type === 'AVATAR'
          ? s.avatars.find((a) => a.id === job.targetId)
          : [...s.items, ...s.wishlist].find((i) => i.id === job.targetId);
      if (!target || ('deletedAt' in target && target.deletedAt))
        throw new ConflictException('Preparation target was removed');
      if (
        job.supersededBy ||
        s.jobs.some(
          (other) =>
            other.id !== job.id &&
            other.targetId === job.targetId &&
            other.userId === userId &&
            other.status !== 'FAILED',
        )
      )
        throw new ConflictException('A newer preparation already exists for this item');
      if (
        (job.provider ?? 'mock') !== this.provider.capabilities.aiProvider ||
        (this.provider.capabilities.externalProcessing &&
          target?.processingConsent?.provider !== this.provider.capabilities.aiProvider)
      )
        throw new ConflictException('Fotoğrafı geçerli sağlayıcı izniyle yeniden yükle.');
      if (job.attempts >= 3) throw new ConflictException('Maximum retry count reached');
      const user = s.users.find((u) => u.id === userId)!;
      if (user.credits < job.cost) throw new ConflictException('Insufficient AI credits');
      user.credits -= job.cost;
      job.refunded = false;
      job.status = 'QUEUED';
      job.stage = 'QUEUED';
      job.error = null;
      job.updatedAt = now();
      this.targetStatus(s, job, 'QUEUED');
      s.credits.push({
        id: randomUUID(),
        userId,
        jobId: id,
        amount: -job.cost,
        reason: 'RETRY',
        createdAt: now(),
      });
      return job;
    });
  }
  async close(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    await this.active;
    await this.worker?.close();
    await this.queue?.close();
  }
}
