import { describe, expect, it } from 'vitest';
import {
  appendGarmentPhotos,
  garmentUploadInputs,
  type PickedGarmentPhoto,
} from '../src/services/garment-drafts';

const photo: PickedGarmentPhoto = {
  uri: 'file:///shirt.jpg',
  fileName: 'Gömlek.jpg',
  width: 1200,
  height: 1600,
  mimeType: 'image/jpeg',
  fileSize: 12000,
};
describe('garment selection before submission', () => {
  it('adds analysis permission only when both the disclosed feature and photo consent are enabled', () => {
    const drafts = appendGarmentPhotos([], [photo], 'TOP').drafts;
    expect(garmentUploadInputs(drafts, true, true)[0].metadataAnalysisConsent).toBe(true);
    expect(garmentUploadInputs(drafts, false, true)[0].metadataAnalysisConsent).toBeUndefined();
    expect(garmentUploadInputs(drafts, true, false)[0].metadataAnalysisConsent).toBeUndefined();
  });
  it('keeps reviewed names and categories when more photos are picked, and deduplicates selected URIs', () => {
    const first = appendGarmentPhotos([], [photo, photo], 'TOP').drafts;
    first[0].name = 'Keten gömleğim';
    first[0].category = 'BOTTOM';
    const second = appendGarmentPhotos(
      first,
      [photo, { ...photo, uri: 'file:///shoe.jpg', fileName: 'Ayakkabı.jpg' }],
      'SHOES',
    );
    expect(second.error).toBeNull();
    expect(second.drafts).toEqual([
      first[0],
      { uri: 'file:///shoe.jpg', name: 'Ayakkabı', category: 'SHOES' },
    ]);
    expect(first).toHaveLength(1);
  });
  it('rejects the whole new selection on an invalid photo, preserving the earlier review', () => {
    const first = appendGarmentPhotos([], [photo], 'TOP').drafts;
    const result = appendGarmentPhotos(
      first,
      [
        { ...photo, uri: 'file:///valid.jpg' },
        { ...photo, uri: 'file:///bad.gif', fileName: 'bozuk.gif', mimeType: 'image/gif' },
      ],
      'BOTTOM',
    );
    expect(result.drafts).toEqual(first);
    expect(result.error).toContain('bozuk.gif');
  });
  it('limits the entire draft, not just the last picker response, to thirty photos', () => {
    const photos = Array.from({ length: 30 }, (_, i) => ({ ...photo, uri: `file:///${i}.jpg` }));
    const full = appendGarmentPhotos([], photos, 'TOP');
    expect(full.error).toBeNull();
    expect(appendGarmentPhotos(full.drafts, [photos[0]], 'TOP').error).toBeNull();
    expect(appendGarmentPhotos(full.drafts, [photo], 'TOP')).toMatchObject({
      drafts: full.drafts,
      error: expect.stringContaining('30'),
    });
    expect(appendGarmentPhotos([], photos.slice(0, 2), 'TOP', 1).drafts).toEqual([]);
  });
  it('creates an explicit payload from the reviewed categories and current consent without changing drafts', () => {
    const drafts = appendGarmentPhotos([], [photo], 'GLASSES').drafts;
    drafts[0].name = '  Güneş gözlüğüm  ';
    expect(garmentUploadInputs(drafts, false)).toEqual([
      { uri: photo.uri, name: 'Güneş gözlüğüm', category: 'GLASSES', externalProcessingConsent: false },
    ]);
    expect(garmentUploadInputs(drafts, true)[0].externalProcessingConsent).toBe(true);
    expect(drafts[0].name).toBe('  Güneş gözlüğüm  ');
  });
});
