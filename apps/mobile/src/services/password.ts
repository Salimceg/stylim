/** bcrypt accepts at most 72 UTF-8 bytes, which can be fewer than 72 characters. */
export function passwordChangeError(currentPassword: string, newPassword: string): string | null {
  if (!currentPassword) return 'Mevcut şifreni yaz.';
  if (newPassword.length < 8) return 'Yeni şifren en az 8 karakter olmalı.';
  const bytes = Array.from(newPassword).reduce((total, char) => {
    const point = char.codePointAt(0)!;
    return total + (point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4);
  }, 0);
  if (bytes > 72) return 'Yeni şifren çok uzun. Türkçe karakterler ve emojiler daha fazla yer kaplar.';
  if (currentPassword === newPassword) return 'Yeni şifren mevcut şifrenden farklı olmalı.';
  return null;
}
