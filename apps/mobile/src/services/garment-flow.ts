import type { WardrobeItem } from '@stylim/shared';
import type { LocalJob } from '../state/types';

const stageLabels: Record<string, string> = {
  VALIDATION: 'Fotoğraf kontrol ediliyor',
  PREPARATION: 'Kıyafet hazırlanıyor',
  AI_PREPARATION: 'Kıyafet hazırlanıyor',
  METADATA_ANALYSIS: 'Kıyafet bilgileri inceleniyor',
  QUALITY_CHECK: 'Görsel kontrol ediliyor',
};

function newestFirst(a: LocalJob, b: LocalJob) {
  return (
    Date.parse(b.createdAt) - Date.parse(a.createdAt) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  );
}

/** Item status is authoritative, even if an old job has a different status. */
export function garmentFlow(item: WardrobeItem, jobs: readonly LocalJob[]) {
  const job = jobs
    .filter((value) => value.type !== 'AVATAR' && value.itemId === item.id)
    .sort(newestFirst)[0];
  const phase =
    item.processingStatus === 'UPLOADING'
      ? 'unprepared'
      : item.processingStatus === 'READY'
        ? item.processedAsset
          ? 'ready'
          : 'unavailable'
        : item.processingStatus === 'FAILED'
          ? 'failed'
          : item.processingStatus === 'PROCESSING'
            ? 'processing'
            : 'queued';
  const label =
    phase === 'unavailable'
      ? 'Görsel indirilmeli'
      : phase === 'unprepared'
        ? item.source === 'wishlist'
          ? 'Denemeye hazırla'
          : 'Yükleniyor'
        : phase === 'ready'
          ? 'Hazır'
          : phase === 'failed'
            ? 'Hazırlanamadı'
            : phase === 'queued'
              ? 'Sırada'
              : (job?.status === 'PROCESSING' && job.stage && stageLabels[job.stage]) ||
                'Kıyafet hazırlanıyor';
  return {
    phase,
    label,
    job,
    canRetry:
      phase === 'failed' && job?.status === 'FAILED' && job.stage !== 'CONSENT_REQUIRED' && job.attempts < 3,
  } as const;
}

/** Keep only the current preparation job for each existing, unfinished garment. */
export function currentGarmentJobs(items: readonly WardrobeItem[], jobs: readonly LocalJob[]): LocalJob[] {
  const targets = new Map(items.map((item) => [item.id, item]));
  const latest = new Map<string, LocalJob>();
  for (const job of jobs) {
    if (job.type === 'AVATAR' || !targets.has(job.itemId)) continue;
    const previous = latest.get(job.itemId);
    if (!previous || newestFirst(job, previous) < 0) latest.set(job.itemId, job);
  }
  return [...latest.values()]
    .filter((job) => {
      const status = targets.get(job.itemId)?.processingStatus;
      return (
        (status === 'QUEUED' || status === 'PROCESSING' || status === 'FAILED') &&
        (job.status === 'QUEUED' || job.status === 'PROCESSING' || job.status === 'FAILED')
      );
    })
    .sort(newestFirst);
}
