import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenAIImagesProvider } from '../src/openai-provider';

// The quality validator has separate real-PNG coverage; these tests isolate transport lifetimes.
vi.mock('../src/asset-quality', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/asset-quality')>()),
  rasterizeAsset: async () => Buffer.from('synthetic-reference'),
  validatePreparedPng: async (data: Buffer) => ({ data, mimeType: 'image/png' }),
}));

const payload = JSON.stringify({ data: [{ b64_json: Buffer.from('prepared').toString('base64') }] });
const maxBytes = 24 * 1024 * 1024;
const never = <T>() => new Promise<T>(() => undefined);
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function prepare(fetcher: typeof fetch, timeoutMs?: number) {
  return new OpenAIImagesProvider({ apiKey: 'synthetic-transport-key', fetcher, timeoutMs }).createAvatar(
    Buffer.from('synthetic-photo'),
  );
}
function transport(status = 200, contentLength?: string) {
  const reader = {
    read: vi.fn<ReadableStreamDefaultReader<Uint8Array>['read']>().mockImplementation(never),
    cancel: vi.fn<ReadableStreamDefaultReader<Uint8Array>['cancel']>().mockResolvedValue(undefined),
    releaseLock: vi.fn(),
  };
  const body = {
    getReader: vi.fn().mockReturnValue(reader),
    cancel: vi.fn().mockResolvedValue(undefined),
  };
  const response = {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(contentLength ? { 'Content-Length': contentLength } : undefined),
    body,
  } as unknown as Response;
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
  return { reader, body, response, fetcher };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('bounded paid image transport', () => {
  it('explains unsupported transparency without another paid request', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          error: {
            code: 'invalid_value',
            param: 'background',
            message: 'transparent is not supported PRIVATE',
          },
        },
        { status: 400 },
      ),
    );
    const error = await prepare(fetcher).catch((value: Error) => value);
    expect((error as Error).message).toContain('şeffaf arka planı desteklemiyor');
    expect((error as Error).message).not.toContain('PRIVATE');
    expect(fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('surfaces insufficient API quota without retrying the image request', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { error: { code: 'insufficient_quota', message: 'PRIVATE_UPSTREAM_MESSAGE' } },
          { status: 429 },
        ),
      );
    const error = await prepare(fetcher).catch((value: Error) => value);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('API bakiyesi');
    expect((error as Error).message).not.toContain('PRIVATE_UPSTREAM_MESSAGE');
    expect(fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends at the default 180 seconds even when fetch ignores abort, without retrying', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(never);
    const settled = vi.fn();
    const outcome = prepare(fetcher).catch(settled);
    await vi.advanceTimersByTimeAsync(179_999);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(settled).not.toHaveBeenCalled();
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await outcome;
    expect(settled.mock.calls[0][0].message).toContain('zaman aşımına');
    expect(settled.mock.calls[0][0].message).toContain('yeni sağlayıcı ücreti');
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps one deadline across headers and a stalled stream, including stalled cancellation', async () => {
    const t = transport();
    const headers = deferred<Response>();
    t.fetcher.mockReturnValue(headers.promise);
    t.reader.cancel.mockImplementation(never);
    const settled = vi.fn();
    const outcome = prepare(t.fetcher, 100).catch(settled);
    await vi.advanceTimersByTimeAsync(70);
    headers.resolve(t.response);
    await vi.advanceTimersByTimeAsync(29);
    expect(t.reader.read).toHaveBeenCalledOnce();
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await outcome;
    expect(settled.mock.calls[0][0].message).toContain('zaman aşımına');
    expect(t.reader.cancel).toHaveBeenCalledOnce();
    expect(t.reader.releaseLock).toHaveBeenCalledOnce();
    expect(t.fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(t.fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels a response arriving after timeout without reading it or waiting for cleanup', async () => {
    const t = transport();
    const late = deferred<Response>();
    t.fetcher.mockReturnValue(late.promise);
    t.body.cancel.mockImplementation(never);
    const outcome = expect(prepare(t.fetcher, 10)).rejects.toThrow('zaman aşımına');
    await vi.advanceTimersByTimeAsync(10);
    await outcome;
    late.resolve(t.response);
    await vi.advanceTimersByTimeAsync(0);
    expect(t.body.cancel).toHaveBeenCalledOnce();
    expect(t.body.getReader).not.toHaveBeenCalled();
    expect(t.fetcher).toHaveBeenCalledOnce();
  });

  it.each([
    [401, 'anahtarını doğrulayamadı (401)'],
    [403, 'erişim izni vermedi (403)'],
    [503, 'HTTP 503'],
  ])('discards HTTP %s bodies without reading or retrying them', async (status, message) => {
    const t = transport(status as number);
    t.body.cancel.mockRejectedValue(new Error('upstream secret in cancellation failure'));
    await expect(prepare(t.fetcher)).rejects.toThrow(message as string);
    expect(t.body.cancel).toHaveBeenCalledOnce();
    expect(t.body.getReader).not.toHaveBeenCalled();
    expect(t.fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['throw', 'reject'] as const)('sanitizes a synchronous/asynchronous fetch %s', async (kind) => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => {
      const error = new Error('synthetic-transport-key; original-photo private payload');
      if (kind === 'throw') throw error;
      return Promise.reject(error);
    });
    const error = await prepare(fetcher).catch((value: Error) => value);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('bağlantı kesildi');
    expect((error as Error).message).not.toMatch(/synthetic|original-photo|private/);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sanitizes a stream failure and releases its lock even if cancellation throws', async () => {
    const t = transport();
    t.reader.read.mockRejectedValue(new Error('original-photo private payload'));
    t.reader.cancel.mockImplementation(() => {
      throw new Error('secret cancellation details');
    });
    await expect(prepare(t.fetcher)).rejects.toThrow('bağlantı kesildi');
    expect(t.reader.cancel).toHaveBeenCalledOnce();
    expect(t.reader.releaseLock).toHaveBeenCalledOnce();
    expect(t.fetcher).toHaveBeenCalledOnce();
  });

  it('rejects declared oversize before reading the body and never waits for its cancellation', async () => {
    const t = transport(200, String(maxBytes + 1));
    t.body.cancel.mockImplementation(never);
    await expect(prepare(t.fetcher)).rejects.toThrow('boyut sınırını');
    expect(t.body.getReader).not.toHaveBeenCalled();
    expect(t.body.cancel).toHaveBeenCalledOnce();
    expect(t.fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([undefined, '1', 'not-a-number'])(
    'enforces streamed bytes regardless of Content-Length %s',
    async (contentLength) => {
      const t = transport(200, contentLength);
      t.reader.read
        .mockResolvedValueOnce({ done: false, value: new Uint8Array(maxBytes) })
        .mockResolvedValueOnce({ done: false, value: new Uint8Array(1) });
      t.reader.cancel.mockImplementation(never);
      await expect(prepare(t.fetcher)).rejects.toThrow('boyut sınırını');
      expect(t.reader.read).toHaveBeenCalledTimes(2);
      expect(t.reader.cancel).toHaveBeenCalledOnce();
      expect(t.reader.releaseLock).toHaveBeenCalledOnce();
      expect(t.fetcher).toHaveBeenCalledOnce();
    },
  );

  it('accepts a valid chunked response at the declared size limit and releases the native stream', async () => {
    const chunks = [payload.slice(0, 10), payload.slice(10)];
    const canceled = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks.shift();
        if (chunk === undefined) controller.close();
        else controller.enqueue(Buffer.from(chunk));
      },
      cancel: canceled,
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(stream, {
        headers: { 'Content-Length': String(maxBytes) },
      }),
    );
    const result = await prepare(fetcher);
    expect(result.asset.data).toEqual(Buffer.from('prepared'));
    expect(stream.locked).toBe(false);
    expect(canceled).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['private original-photo invalid json', 'geçersiz yanıt'],
    [JSON.stringify({ data: [] }), 'geçerli bir görsel'],
    [JSON.stringify({ data: [{ b64_json: '!!!=' }] }), 'kodlaması geçersiz'],
  ])('rejects invalid response payload safely: %s', async (text, message) => {
    const response = new Response(text);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    await expect(prepare(fetcher)).rejects.toThrow(message);
    expect(response.body?.locked).toBe(false);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects a response without a body', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null));
    await expect(prepare(fetcher)).rejects.toThrow('boş yanıt');
    expect(fetcher).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
