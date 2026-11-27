import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_AVATAR, DEMO_ITEMS } from '@stylim/shared';
import { ApiClient, ApiError } from '../src/services/api';
import { createAppStore } from '../src/state/core';
import { passwordChangeError } from '../src/services/password';
import { dataUriAssetStorage } from '../src/services/asset-localization';

function fixture() {
  const values = new Map<string, string>();
  const clearFiles = vi.fn(async () => {});
  const vault = { read: async () => null, write: vi.fn(async () => {}) };
  const client = new ApiClient('http://password.test', vault, { ...dataUriAssetStorage, clear: clearFiles });
  const request = vi.spyOn(client, 'request').mockResolvedValue({ ok: true });
  const clear = vi.spyOn(client, 'clearSession');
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
    client,
  );
  const user = { id: 'password-user', name: 'Fixture', email: 'password@example.test', credits: 99 };
  const item = { ...DEMO_ITEMS[0], userId: user.id };
  store.setState({
    mode: 'api',
    user,
    apiOnline: true,
    credits: 99,
    avatar: { ...DEMO_AVATAR, userId: user.id },
    items: [item],
    selection: { topId: item.id, bottomId: null, shoesId: null, glassesId: null },
  });
  return { store, client, request, clear, clearFiles, values, vault };
}
afterEach(() => vi.restoreAllMocks());
describe('password change form rules and account state', () => {
  it('validates UTF-8 byte length, minimum length and unchanged passwords', () => {
    expect(passwordChangeError('old-password', 'ş'.repeat(36))).toBeNull();
    expect(passwordChangeError('old-password', 'ş'.repeat(37))).toContain('çok uzun');
    expect(passwordChangeError('old-password', '😀'.repeat(18))).toBeNull();
    expect(passwordChangeError('old-password', '😀'.repeat(19))).toContain('çok uzun');
    expect(passwordChangeError('old-password', 'short')).toContain('8 karakter');
    expect(passwordChangeError('old-password', 'old-password')).toContain('farklı');
  });
  it('clears credentials after success, preserves ready clothes, and never persists passwords', async () => {
    const f = fixture();
    const { items, avatar, selection } = f.store.getState();
    expect(await f.store.getState().changePassword('Old-fixture-123', 'New-fixture-456')).toBe(true);
    expect(f.request).toHaveBeenCalledExactlyOnceWith('/auth/password', 'POST', {
      currentPassword: 'Old-fixture-123',
      newPassword: 'New-fixture-456',
    });
    expect(f.clear).toHaveBeenCalledOnce();
    expect(f.vault.write).toHaveBeenCalledWith(null);
    expect(f.clearFiles).not.toHaveBeenCalled();
    expect(f.store.getState()).toMatchObject({
      mode: 'api',
      sessionExpired: true,
      apiOnline: false,
      busy: false,
      items,
      avatar,
      selection,
      credits: 99,
      jobs: [],
    });
    expect([...f.values.values()].join('')).not.toMatch(/Old-fixture-123|New-fixture-456/);
    await f.store.getState().sync();
    expect(f.request).toHaveBeenCalledTimes(1);
  });
  it('keeps the session and data when the current password is wrong', async () => {
    const f = fixture();
    f.request.mockRejectedValue(new ApiError('Mevcut şifren yanlış.', 400));
    expect(await f.store.getState().changePassword('Wrong-fixture-123', 'New-fixture-456')).toBe(false);
    expect(f.clear).not.toHaveBeenCalled();
    expect(f.store.getState()).toMatchObject({
      sessionExpired: false,
      apiOnline: true,
      credits: 99,
      error: 'Mevcut şifren yanlış.',
      busy: false,
    });
  });
  it('does not automatically resend a change after a connection failure', async () => {
    const f = fixture();
    f.request.mockRejectedValue(new ApiError('Bağlantı kesildi.', 0));
    expect(await f.store.getState().changePassword('Old-fixture-123', 'New-fixture-456')).toBe(false);
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(f.clear).not.toHaveBeenCalled();
    expect(f.store.getState()).toMatchObject({ apiOnline: false, credits: 99, busy: false });
  });
  it('ignores a late success from an account that has already signed out', async () => {
    const f = fixture();
    let finish!: (value: unknown) => void;
    f.request.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const changing = f.store.getState().changePassword('Old-fixture-123', 'New-fixture-456');
    await f.store.getState().signOut();
    f.store.getState().enterDemo();
    f.clear.mockClear();
    finish({ ok: true });
    expect(await changing).toBe(false);
    expect(f.clear).not.toHaveBeenCalled();
    expect(f.store.getState()).toMatchObject({
      mode: 'demo',
      sessionExpired: false,
      credits: 100,
      error: null,
    });
  });
  it('blocks double submission while a change is pending', async () => {
    const f = fixture();
    let finish!: (value: unknown) => void;
    f.request.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = f.store.getState().changePassword('Old-fixture-123', 'New-fixture-456');
    expect(await f.store.getState().changePassword('Old-fixture-123', 'Other-fixture-789')).toBe(false);
    finish({ ok: true });
    expect(await first).toBe(true);
    expect(f.request).toHaveBeenCalledTimes(1);
  });
  it('still requires a new login if device token cleanup fails after the server changed the password', async () => {
    const f = fixture();
    f.vault.write.mockRejectedValueOnce(new Error('Disk unavailable'));
    expect(await f.store.getState().changePassword('Old-fixture-123', 'New-fixture-456')).toBe(true);
    expect(f.store.getState()).toMatchObject({ sessionExpired: true, busy: false, credits: 99 });
    expect(f.store.getState().error).toContain('Şifren değişti');
  });
});
