import type { Avatar } from '@stylim/shared';
import type { LocalJob } from '../state/types';

const stageLabels: Record<string, string> = {
  VALIDATION: 'Fotoğrafın kontrol ediliyor',
  PREPARATION: 'Avatarın hazırlanıyor',
  AI_PREPARATION: 'Avatarın hazırlanıyor',
  QUALITY_CHECK: 'Hazırlanan görsel kontrol ediliyor',
};
/** The avatar is authoritative; old or unrelated jobs must not reopen completed preparation. */
export function avatarFlow(avatar: Avatar | null, jobs: readonly LocalJob[]) {
  const job = avatar
    ? jobs
        .filter((value) => value.type === 'AVATAR' && value.itemId === avatar.id)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0]
    : undefined;
  const phase = !avatar
    ? 'empty'
    : avatar.processingStatus === 'READY'
      ? avatar.assetUrl
        ? 'ready'
        : 'unavailable'
      : avatar.processingStatus === 'FAILED'
        ? 'failed'
        : avatar.processingStatus === 'PROCESSING'
          ? 'processing'
          : 'queued';
  const title =
    phase === 'unavailable'
      ? 'Avatar görselin bu cihazda bulunamadı'
      : phase === 'empty'
        ? 'Önce, sen.'
        : phase === 'ready'
          ? 'Avatarın hazır'
          : phase === 'failed'
            ? 'Avatarın hazırlanamadı'
            : phase === 'queued'
              ? 'Avatarın sırada'
              : (job?.stage && stageLabels[job.stage]) || 'Avatarın hazırlanıyor';
  const description =
    phase === 'unavailable'
      ? 'Hazır avatarını sunucudan yeniden indir. Bu işlem avatarını yeniden oluşturmaz ve kredi kullanmaz.'
      : phase === 'empty'
        ? 'Sabit avatarını oluştur ve kıyafetlerini üzerinde denemeye başla.'
        : phase === 'ready'
          ? 'Kıyafetlerini değiştirirken yüzün, vücudun ve pozun sabit kalır.'
          : phase === 'failed'
            ? 'İşlemi gözden geçirip aynı fotoğrafla veya yeni bir fotoğrafla tekrar deneyebilirsin.'
            : 'Hazırlık sürerken dolabına göz atabilirsin. Geri geldiğinde işlem durumunu burada görebilirsin.';
  return {
    phase,
    title,
    description,
    job,
    canRetry:
      phase === 'failed' && job?.status === 'FAILED' && job.stage !== 'CONSENT_REQUIRED' && job.attempts < 3,
    actionLabel:
      phase === 'unavailable'
        ? 'Görseli geri yükle'
        : phase === 'empty'
          ? 'Avatar oluştur'
          : phase === 'failed'
            ? 'İşlemi gözden geçir'
            : phase === 'ready'
              ? 'Avatarı görüntüle'
              : 'Hazırlığı görüntüle',
  } as const;
}
