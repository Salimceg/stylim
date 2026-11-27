import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readPhotoPayload } from '../src/services/photo-payload';
import { ApiClient } from '../src/services/api';
import { createAppStore } from '../src/state/core';

const png = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
    'base64',
  ),
);
let readerMode: 'normal' | 'stall' | 'error' | 'abort' | 'corrupt' = 'normal';
const readers: FakeReader[] = [];
class FakeReader {
  result: string | null = null;
  readyState = 0;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  abort = vi.fn(() => {
    this.readyState = 2;
    this.onabort?.();
  });
  constructor() {
    readers.push(this);
  }
  readAsDataURL(blob: Blob) {
    this.readyState = 1;
    if (readerMode === 'stall') return;
    if (readerMode === 'error') {
      this.readyState = 2;
      this.onerror?.();
      return;
    }
    if (readerMode === 'abort') {
      this.abort();
      return;
    }
    void blob.arrayBuffer().then((bytes) => {
      this.result =
        readerMode === 'corrupt'
          ? 'data:image/png;base64,invalid'
          : `data:${blob.type};base64,${Buffer.from(bytes).toString('base64')}`;
      this.readyState = 2;
      this.onload?.();
    });
  }
}
beforeEach(() => {
  readers.length = 0;
  readerMode = 'normal';
  vi.stubGlobal('FileReader', FakeReader);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function respond(bytes = png, type = 'image/png') {
  const fetcher = vi.fn(async () => new Response(bytes, { headers: { 'content-type': type } }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
describe('bounded local photo reads before upload', () => {
  it.each([
    'file:///picker/private-name.png',
    'content://media/external/images/12',
    'blob:http://localhost:8081/photo',
    'data:image/png;base64,' + Buffer.from(png).toString('base64'),
  ])('reads picker source %s without exporting the original filename', async (uri) => {
    const fetcher = respond();
    const payload = await readPhotoPayload(uri);
    expect(payload).toEqual({
      base64: Buffer.from(png).toString('base64'),
      mimeType: 'image/png',
      filename: 'photo.png',
    });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(readers[0].onload).toBeNull();
  });
  it.each([
    'https://private.example/photo',
    'http://localhost:4000/assets/a',
    'javascript:alert(1)',
    'data:image/svg+xml,<svg/>',
    '',
  ])('rejects non-picker source %s before fetching', async (uri) => {
    const fetcher = respond();
    await expect(readPhotoPayload(uri)).rejects.toThrow('yeniden seç');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('infers recognized PNG bytes when the picker supplies no specific MIME', async () => {
    respond(png, 'application/octet-stream');
    expect((await readPhotoPayload('file:///picker/photo')).mimeType).toBe('image/png');
  });
  it('rejects a MIME that disagrees with actual bytes or an unsupported format', async () => {
    for (const type of ['image/jpeg', 'image/gif', 'image/svg+xml']) {
      respond(png, type);
      await expect(readPhotoPayload('file:///picker/photo')).rejects.toThrow('JPEG, PNG veya WebP');
    }
  });
  it('checks the byte limit before reading declared oversized files and after reading a lying header', async () => {
    const body = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        headers: new Headers({ 'content-length': String(6 * 1024 * 1024 + 1) }),
        blob: body,
      })),
    );
    await expect(readPhotoPayload('file:///picker/photo')).rejects.toThrow('6 MB');
    expect(body).not.toHaveBeenCalled();
    respond(new Uint8Array(6 * 1024 * 1024 + 1));
    await expect(readPhotoPayload('file:///picker/photo')).rejects.toThrow('6 MB');
    expect(readers).toHaveLength(0);
  });
  it('rejects empty files and corrupt reader output', async () => {
    respond(new Uint8Array(0));
    await expect(readPhotoPayload('file:///picker/photo')).rejects.toThrow('okunamadı');
    respond();
    readerMode = 'corrupt';
    await expect(readPhotoPayload('file:///picker/photo')).rejects.toThrow('okunamadı');
  });
  it.each(['error', 'abort'] as const)('settles FileReader %s without retaining handlers', async (mode) => {
    respond();
    readerMode = mode;
    await expect(readPhotoPayload('file:///picker/photo')).rejects.toThrow('okunamadı');
    expect(readers[0].onerror).toBeNull();
    expect(readers[0].onabort).toBeNull();
  });
  it.each(['fetch', 'blob', 'reader'] as const)(
    'releases a stalled %s within one total deadline and ignores late completion',
    async (stage) => {
      vi.useFakeTimers();
      let finish!: (value: Response | Blob) => void;
      const pending = new Promise<Response | Blob>((resolve) => {
        finish = resolve;
      });
      const response = new Response(png, { headers: { 'content-type': 'image/png' } });
      if (stage === 'blob') vi.spyOn(response, 'blob').mockReturnValue(pending as Promise<Blob>);
      const fetcher = vi.fn((_uri: string, _options: RequestInit) =>
        stage === 'fetch' ? pending : Promise.resolve(response),
      );
      vi.stubGlobal('fetch', fetcher);
      if (stage === 'reader') readerMode = 'stall';
      const expectation = expect(readPhotoPayload('file:///picker/private-photo')).rejects.toThrow(
        'çok uzun',
      );
      await vi.advanceTimersByTimeAsync(20_000);
      await expectation;
      expect(fetcher.mock.calls[0][1].signal?.aborted).toBe(true);
      if (stage === 'reader') {
        expect(readers[0].abort).toHaveBeenCalledOnce();
        expect(readers[0].onload).toBeNull();
      } else {
        finish(stage === 'fetch' ? response : new Blob([png], { type: 'image/png' }));
        await vi.advanceTimersByTimeAsync(0);
        expect(readers).toHaveLength(0);
      }
      expect(vi.getTimerCount()).toBe(0);
    },
  );
  it('sanitizes device read errors and can retry after failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('file:///private/PHOTO_CANARY')));
    await expect(readPhotoPayload('file:///picker/photo')).rejects.toThrow('Fotoğraf okunamadı.');
    respond();
    expect((await readPhotoPayload('file:///picker/photo')).filename).toBe('photo.png');
  });
  it('clears the avatar busy state after timeout without sending any preparation request', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    const client = new ApiClient('http://photo.test', { read: async () => null, write: async () => {} });
    const request = vi.spyOn(client, 'request');
    const store = createAppStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, client);
    store.setState({
      mode: 'api',
      user: { id: 'photo-user', name: 'Test', email: 'test@example.test', credits: 100 },
      credits: 100,
      apiOnline: true,
    });
    const reading = store.getState().completeOnboarding('file:///picker/photo', true);
    expect(store.getState().busy).toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    await reading;
    expect(request).not.toHaveBeenCalled();
    expect(store.getState()).toMatchObject({ busy: false, credits: 100, jobs: [], avatar: null });
    expect(store.getState().error).toContain('çok uzun');
  });
  it('does not submit a partial wardrobe batch or read later photos when one file stalls', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn((uri: string) =>
      uri.endsWith('stalled.png')
        ? new Promise<Response>(() => {})
        : Promise.resolve(new Response(png, { headers: { 'content-type': 'image/png' } })),
    );
    vi.stubGlobal('fetch', fetcher);
    const client = new ApiClient('http://photo.test', { read: async () => null, write: async () => {} });
    const request = vi.spyOn(client, 'request');
    const store = createAppStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, client);
    store.setState({
      mode: 'api',
      user: { id: 'photo-user', name: 'Test', email: 'test@example.test', credits: 100 },
      credits: 100,
      apiOnline: true,
    });
    const reading = store.getState().importGarments(
      ['valid.png', 'stalled.png', 'later.png'].map((name) => ({
        uri: `file:///picker/${name}`,
        category: 'TOP' as const,
        externalProcessingConsent: true,
      })),
    );
    await vi.advanceTimersByTimeAsync(20_000);
    await reading;
    expect(fetcher.mock.calls.map(([uri]) => uri)).toEqual([
      'file:///picker/valid.png',
      'file:///picker/stalled.png',
    ]);
    expect(request).not.toHaveBeenCalled();
    expect(store.getState()).toMatchObject({ busy: false, credits: 100, items: [], jobs: [] });
    expect(store.getState().error).toContain('çok uzun');
  });
});
