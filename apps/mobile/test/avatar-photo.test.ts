import { describe, expect, it } from 'vitest';
import { validateAvatarPhoto, type AvatarPhotoInput } from '../src/services/avatar-photo';

const photo: AvatarPhotoInput = {
  uri: 'file:///picker/photo.jpg',
  width: 1024,
  height: 1536,
  fileSize: 1024 * 1024,
  mimeType: 'image/jpeg',
};

describe('early avatar photo validation', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp', 'IMAGE/JPEG; charset=binary'])(
    'accepts supported output MIME %s',
    (mimeType) => {
      expect(validateAvatarPhoto({ ...photo, mimeType })).toBeNull();
    },
  );
  it('allows unknown optional metadata and a JPEG output from an original HEIC selection', () => {
    expect(validateAvatarPhoto({ uri: 'file:///picker/photo', width: 1000, height: 1500 })).toBeNull();
    expect(
      validateAvatarPhoto({ ...photo, uri: 'file:///picker/original.HEIC', mimeType: 'image/jpeg' }),
    ).toBeNull();
    expect(validateAvatarPhoto({ ...photo, mimeType: '' })).toBeNull();
  });
  it.each(['image/heic', 'image/heif', 'image/gif', 'image/svg+xml', 'application/octet-stream'])(
    'rejects unsupported known output MIME %s',
    (mimeType) => {
      expect(validateAvatarPhoto({ ...photo, mimeType })).toContain('JPEG, PNG veya WebP');
    },
  );
  it('accepts the byte limit and rejects oversized or unusable known file sizes', () => {
    expect(validateAvatarPhoto({ ...photo, fileSize: 6 * 1024 * 1024 })).toBeNull();
    expect(validateAvatarPhoto({ ...photo, fileSize: 6 * 1024 * 1024 + 1 })).toContain('6 MB');
    for (const fileSize of [0, 15, -1, NaN, Infinity, 20.5])
      expect(validateAvatarPhoto({ ...photo, fileSize })).toContain('dosyası boş veya okunamıyor');
  });
  it('rejects missing or invalid dimensions without inventing photo-quality judgments', () => {
    for (const invalid of [0, -1, NaN, Infinity, 12.5]) {
      expect(validateAvatarPhoto({ ...photo, width: invalid })).toContain('boyutları okunamadı');
      expect(validateAvatarPhoto({ ...photo, height: invalid })).toContain('boyutları okunamadı');
    }
    expect(validateAvatarPhoto({ ...photo, uri: '   ' })).toContain('yeniden seç');
  });
  it('enforces each edge and the separate total-pixel bound inclusively', () => {
    expect(validateAvatarPhoto({ ...photo, width: 8000, height: 3000 })).toBeNull();
    expect(validateAvatarPhoto({ ...photo, width: 8001, height: 1000 })).toContain('8000');
    expect(validateAvatarPhoto({ ...photo, width: 1000, height: 8001 })).toContain('8000');
    expect(validateAvatarPhoto({ ...photo, width: 5000, height: 5000 })).toBeNull();
    expect(validateAvatarPhoto({ ...photo, width: 5001, height: 5000 })).toContain('25 megapiksel');
  });
  it('allows landscape photos; metadata cannot establish a person, pose or lighting', () => {
    expect(validateAvatarPhoto({ ...photo, width: 3000, height: 1800 })).toBeNull();
    expect(validateAvatarPhoto({ ...photo, width: 1, height: 1 })).toBeNull();
  });
});
