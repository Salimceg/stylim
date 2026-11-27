import type { WardrobeCategory } from '@stylim/shared';
import type { UploadInput } from '../state/types';
import { validatePhotoInput, type PhotoInput } from './photo-input';

export interface GarmentDraft {
  uri: string;
  name: string;
  category: WardrobeCategory;
}
export interface PickedGarmentPhoto extends PhotoInput {
  fileName?: string | null;
}
/** Selection only: no upload, persistence or processing happens before explicit submission. */
export function appendGarmentPhotos(
  current: readonly GarmentDraft[],
  photos: readonly PickedGarmentPhoto[],
  category: WardrobeCategory,
  limit = 30,
): { drafts: GarmentDraft[]; error: string | null } {
  const unique = new Map(photos.map((photo) => [photo.uri, photo]));
  for (const draft of current) unique.delete(draft.uri);
  if (current.length + unique.size > limit)
    return {
      drafts: [...current],
      error: `En fazla ${limit} fotoğraf seçebilirsin. Önce bazılarını kaldır.`,
    };
  const added: GarmentDraft[] = [];
  for (const photo of unique.values()) {
    const error = validatePhotoInput(photo);
    if (error) return { drafts: [...current], error: `${photo.fileName || 'Seçilen fotoğraf'}: ${error}` };
    added.push({
      uri: photo.uri,
      name: (
        photo.fileName?.replace(/\.[^.]+$/, '').trim() || `Yeni parça ${current.length + added.length + 1}`
      ).slice(0, 100),
      category,
    });
  }
  return { drafts: [...current, ...added], error: null };
}
export function garmentUploadInputs(
  drafts: readonly GarmentDraft[],
  consent: boolean,
  metadataConsent = false,
): UploadInput[] {
  return drafts.map(({ uri, name, category }) => ({
    uri,
    name: name.trim().slice(0, 100) || undefined,
    category,
    externalProcessingConsent: consent,
    ...(consent && metadataConsent ? { metadataAnalysisConsent: true } : {}),
  }));
}
