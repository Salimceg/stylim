import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRecordsExport, DEMO_ITEMS } from '@stylim/shared';
import { ApiClient, ApiError } from '../src/services/api';
import { createAppStore } from '../src/state/core';
import { dataUriAssetStorage } from '../src/services/asset-localization';
import { shareRecordsFile, type NativeExportDriver } from '../src/services/export-document';

function fixture() {
  const values = new Map<string, string>();
  const client = new ApiClient(
    'http://export.test',
    { read: async () => null, write: async () => {} },
    dataUriAssetStorage,
  );
  const request = vi.spyOn(client, 'request');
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
  store.getState().enterDemo();
  const user = { id: 'export-owner', name: 'Export', email: 'export@example.test', credits: 99 };
  store.setState({
    mode: 'api',
    user,
    apiOnline: true,
    credits: 99,
    items: [{ ...DEMO_ITEMS[0], userId: user.id }],
  });
  const document = createRecordsExport({ ...store.getState(), user }, 'account', '2026-10-10T10:00:00.000Z');
  request.mockResolvedValue(document);
  return { store, request, document, values };
}
function driver(): NativeExportDriver {
  return {
    available: vi.fn(async () => true),
    removeOldFiles: vi.fn(async () => {}),
    write: vi.fn(async () => 'file:///private/export.json'),
    remove: vi.fn(async () => {}),
    share: vi.fn(async () => {}),
  };
}
afterEach(() => vi.restoreAllMocks());
describe('record export account boundary', () => {
  it('reads server records without replacing local state or persisting the export response', async () => {
    const f = fixture();
    f.document.account.name = 'SERVER_EXPORT_ONLY';
    const items = f.store.getState().items;
    const result = await f.store.getState().exportRecords();
    expect(result?.document).toEqual(f.document);
    expect(result?.isCurrent()).toBe(true);
    expect(f.request).toHaveBeenCalledExactlyOnceWith('/account/export');
    expect(f.store.getState().items).toBe(items);
    expect(f.store.getState()).toMatchObject({ credits: 99, user: { name: 'Export' }, busy: false });
    expect([...f.values.values()].join('')).not.toContain('SERVER_EXPORT_ONLY');
  });
  it('exports demo records locally without requesting an account or charging credits', async () => {
    const f = fixture();
    f.store.getState().enterDemo();
    const result = await f.store.getState().exportRecords();
    expect(result?.document.source).toBe('demo');
    expect(result?.document.wardrobe).toHaveLength(18);
    expect(f.request).not.toHaveBeenCalled();
    expect(f.store.getState().credits).toBe(100);
  });
  it('never substitutes cached or demo records for a failed server response', async () => {
    const f = fixture();
    f.request.mockRejectedValue(new ApiError('Bağlantı kesildi.', 0));
    expect(await f.store.getState().exportRecords()).toBeUndefined();
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(f.store.getState()).toMatchObject({ mode: 'api', apiOnline: false, credits: 99, busy: false });
  });
  it('discards a pending export after entering another session without overwriting its error state', async () => {
    const f = fixture();
    let finish!: (value: unknown) => void;
    f.request.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const pending = f.store.getState().exportRecords();
    f.store.getState().enterDemo();
    finish(f.document);
    expect(await pending).toBeUndefined();
    expect(f.store.getState()).toMatchObject({ mode: 'demo', error: null, busy: false });
  });
  it('invalidates already prepared exports after account changes or session expiry', async () => {
    const f = fixture();
    const prepared = await f.store.getState().exportRecords();
    f.store.setState({ sessionExpired: true });
    expect(prepared?.isCurrent()).toBe(false);
    expect(await f.store.getState().exportRecords()).toBeUndefined();
    expect(f.request).toHaveBeenCalledTimes(1);
    f.store.setState({ sessionExpired: false });
    f.store.getState().enterDemo();
    expect(prepared?.isCurrent()).toBe(false);
  });
  it('rejects a response that belongs to another account', async () => {
    const f = fixture();
    f.document.account.id = 'another-owner';
    expect(await f.store.getState().exportRecords()).toBeUndefined();
    expect(f.store.getState().error).toContain('bu hesapla uyumlu değil');
  });
});
describe('native export delivery boundaries', () => {
  it('opens valid JSON with references and retains the file for asynchronous receiving apps', async () => {
    const f = fixture();
    const io = driver();
    expect(await shareRecordsFile(f.document, () => true, io)).toBe('share-opened');
    const [filename, content] = vi.mocked(io.write).mock.calls[0];
    expect(filename).toMatch(/^stylim-kayitlar-.*\.json$/);
    expect(JSON.parse(content)).toEqual(f.document);
    expect(io.share).toHaveBeenCalledWith('file:///private/export.json');
    expect(io.remove).not.toHaveBeenCalled();
  });
  it('creates no file when sharing is unavailable', async () => {
    const f = fixture();
    const io = driver();
    vi.mocked(io.available).mockResolvedValue(false);
    await expect(shareRecordsFile(f.document, () => true, io)).rejects.toThrow('kullanılamıyor');
    expect(io.write).not.toHaveBeenCalled();
    expect(io.share).not.toHaveBeenCalled();
  });
  it.each(['available', 'removeOldFiles'] as const)(
    'cancels before writing when the sheet closes during %s',
    async (step) => {
      const f = fixture();
      const io = driver();
      let current = true;
      if (step === 'available')
        vi.mocked(io.available).mockImplementation(async () => {
          current = false;
          return true;
        });
      else
        vi.mocked(io.removeOldFiles).mockImplementation(async () => {
          current = false;
        });
      await expect(shareRecordsFile(f.document, () => current, io)).rejects.toThrow('iptal');
      expect(io.write).not.toHaveBeenCalled();
      expect(io.share).not.toHaveBeenCalled();
    },
  );
  it('removes a newly written file if the account changes during the write', async () => {
    const f = fixture();
    const io = driver();
    let current = true;
    vi.mocked(io.write).mockImplementation(async () => {
      current = false;
      return 'file:///private/export.json';
    });
    await expect(shareRecordsFile(f.document, () => current, io)).rejects.toThrow('iptal');
    expect(io.share).not.toHaveBeenCalled();
    expect(io.remove).toHaveBeenCalledWith('file:///private/export.json');
  });
  it('cleans a failed share and preserves the original failure even when cleanup fails', async () => {
    const f = fixture();
    const io = driver();
    vi.mocked(io.share).mockRejectedValue(new Error('Share failed'));
    vi.mocked(io.remove).mockRejectedValue(new Error('Cleanup failed'));
    await expect(shareRecordsFile(f.document, () => true, io)).rejects.toThrow('Share failed');
    expect(io.remove).toHaveBeenCalledOnce();
  });
  it('does not write oversized documents or accept an expired session', async () => {
    const f = fixture();
    const io = driver();
    await expect(shareRecordsFile(f.document, () => false, io)).rejects.toThrow('iptal');
    expect(io.available).not.toHaveBeenCalled();
    f.document.account.name = 'x'.repeat(5_000_001);
    await expect(shareRecordsFile(f.document, () => true, io)).rejects.toThrow('kadar büyük');
    expect(io.write).not.toHaveBeenCalled();
  });
});
