import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, type AuthSession, type TokenPair } from '../src/services/api';

const first: AuthSession = {
  accessToken: 'access-a',
  refreshToken: 'refresh-a',
  user: { id: 'account-a', email: 'a@example.test', name: 'A', credits: 100 },
};
const second: AuthSession = {
  accessToken: 'access-b',
  refreshToken: 'refresh-b',
  user: { id: 'account-b', email: 'b@example.test', name: 'B', credits: 90 },
};
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  let stored: TokenPair | null = { accessToken: first.accessToken, refreshToken: first.refreshToken };
  const write = vi.fn(async (tokens: TokenPair | null) => {
    stored = tokens;
  });
  const client = new ApiClient('http://recovery.test', { read: async () => stored, write });
  return { client, write, tokens: () => stored };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('recoverable API sessions', () => {
  it.each([
    ['login', 401, 'E-posta veya şifre yanlış. Yeniden dene.'],
    ['register', 409, 'Bu e-posta ile zaten bir hesap var. Giriş yapabilirsin.'],
  ] as const)(
    'keeps credentials intact after a rejected %s and shows an actionable message',
    async (kind, status, message) => {
      const { client, tokens, write } = fixture();
      await client.restore();
      const fetch = vi
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(json({ message: 'Server auth detail' }, status));
      await expect(
        client.authenticate(kind, first.user.email, 'fixture-password', 'A'),
      ).rejects.toMatchObject({ status, message });
      expect(write).not.toHaveBeenCalled();
      expect(tokens()?.accessToken).toBe(first.accessToken);
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['network', 429, 500, 503] as const)(
    'preserves refresh credentials after %s and recovers on the next explicit attempt',
    async (failure) => {
      const { client, tokens, write } = fixture();
      await client.restore();
      let refreshes = 0;
      const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        if (String(url).endsWith('/auth/refresh')) {
          refreshes++;
          if (refreshes === 1) {
            if (failure === 'network') throw new TypeError('Network interrupted');
            return json({ message: 'Temporary failure' }, failure);
          }
          return json({ ...first, accessToken: 'renewed-a', refreshToken: 'rotated-a' });
        }
        return new Headers(init?.headers).get('Authorization') === 'Bearer renewed-a'
          ? json({ ok: true })
          : json({}, 401);
      });

      await expect(client.request('/state')).rejects.toMatchObject({
        status: failure === 'network' ? 0 : failure,
      });
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(write).not.toHaveBeenCalled();
      expect(tokens()?.refreshToken).toBe('refresh-a');

      expect(await client.request('/state')).toEqual({ ok: true });
      expect(refreshes).toBe(2);
      expect(tokens()).toEqual({ accessToken: 'renewed-a', refreshToken: 'rotated-a' });
    },
  );

  it.each([401, 403])(
    'clears credentials only when refresh is definitively rejected with %s',
    async (status) => {
      const { client, tokens, write } = fixture();
      await client.restore();
      const fetch = vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async (url) =>
          String(url).endsWith('/auth/refresh')
            ? json({ message: 'Session expired' }, status)
            : json({}, 401),
        );
      await expect(client.request('/state')).rejects.toMatchObject({
        status: 401,
        message: 'Oturumun süresi doldu. Yeniden giriş yap.',
      });
      expect(tokens()).toBeNull();
      expect(write).toHaveBeenCalledExactlyOnceWith(null);
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );

  it('shares a transient refresh failure, then releases it for a later attempt', async () => {
    const { client, tokens } = fixture();
    await client.restore();
    const refresh = deferred<Response>();
    const started = deferred<void>();
    let refreshes = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).endsWith('/auth/refresh')) {
        refreshes++;
        started.resolve();
        return refreshes === 1 ? refresh.promise : json({ ...first, accessToken: 'renewed-a' });
      }
      return new Headers(init?.headers).get('Authorization') === 'Bearer renewed-a'
        ? json({ ok: true })
        : json({}, 401);
    });
    const attempts = Promise.allSettled([client.request('/one'), client.request('/two')]);
    await started.promise;
    refresh.resolve(json({}, 503));
    expect((await attempts).map((attempt) => attempt.status)).toEqual(['rejected', 'rejected']);
    expect(refreshes).toBe(1);
    expect(tokens()?.refreshToken).toBe('refresh-a');
    expect(await client.request('/three')).toEqual({ ok: true });
    expect(refreshes).toBe(2);
  });

  it.each(['accept', 'authenticate'] as const)(
    'detaches the previous account refresh before a new %s session needs its own refresh',
    async (method) => {
      const { client, tokens } = fixture();
      await client.restore();
      const oldRefresh = deferred<Response>();
      const oldStarted = deferred<void>();
      let newRefreshes = 0;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        if (String(url).endsWith('/auth/login')) return json(second);
        if (String(url).endsWith('/auth/refresh')) {
          const input = JSON.parse(String(init?.body)) as { refreshToken: string };
          if (input.refreshToken === 'refresh-a') {
            oldStarted.resolve();
            return oldRefresh.promise;
          }
          expect(input.refreshToken).toBe('refresh-b');
          newRefreshes++;
          return json({ ...second, accessToken: 'renewed-b', refreshToken: 'rotated-b' });
        }
        return new Headers(init?.headers).get('Authorization') === 'Bearer renewed-b'
          ? json({ account: 'b' })
          : json({}, 401);
      });
      const oldRequest = expect(client.request('/old-state')).rejects.toThrow();
      await oldStarted.promise;
      if (method === 'accept') await client.acceptSession(second);
      else await client.authenticate('login', second.user.email, 'test-password');

      expect(await client.request('/new-state')).toEqual({ account: 'b' });
      expect(newRefreshes).toBe(1);
      oldRefresh.resolve(json({ message: 'Old session expired' }, 401));
      await oldRequest;
      expect(tokens()).toEqual({ accessToken: 'renewed-b', refreshToken: 'rotated-b' });
    },
  );

  it.each(['network', 503] as const)('does not automatically repeat a mutation after %s', async (failure) => {
    const { client, tokens } = fixture();
    await client.restore();
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      if (failure === 'network') throw new TypeError('Network interrupted');
      return json({ message: 'Temporary failure' }, failure);
    });
    await expect(client.request('/outfits', 'POST', { name: 'One outfit' })).rejects.toMatchObject({
      status: failure === 'network' ? 0 : failure,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(tokens()?.refreshToken).toBe('refresh-a');
  });
});

describe('complete JSON request deadline', () => {
  it.each(['application/json', 'text/plain'])(
    'bounds a stalled %s response body after headers arrive',
    async (contentType) => {
      vi.useFakeTimers();
      const { client, tokens } = fixture();
      await client.restore();
      let signal: AbortSignal | null | undefined;
      const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
        signal = init?.signal;
        return new Response(new ReadableStream<Uint8Array>(), { headers: { 'content-type': contentType } });
      });
      const request = expect(client.request('/state')).rejects.toMatchObject({
        status: 0,
        message: expect.stringContaining('zamanında'),
      });
      await vi.advanceTimersByTimeAsync(15_000);
      await request;
      expect(signal?.aborted).toBe(true);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(tokens()?.refreshToken).toBe('refresh-a');
    },
  );

  it('times out a fetch transport that ignores AbortSignal', async () => {
    vi.useFakeTimers();
    const { client } = fixture();
    await client.restore();
    const fetch = vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>(() => {}));
    const request = expect(client.request('/state')).rejects.toMatchObject({ status: 0 });
    await vi.advanceTimersByTimeAsync(15_000);
    await request;
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('preserves credentials when the refresh body stalls and allows a later explicit attempt', async () => {
    vi.useFakeTimers();
    const { client, tokens, write } = fixture();
    await client.restore();
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(
        new Response(new ReadableStream<Uint8Array>(), { headers: { 'content-type': 'application/json' } }),
      );
    const request = expect(client.request('/state')).rejects.toMatchObject({ status: 0 });
    await vi.advanceTimersByTimeAsync(15_000);
    await request;
    expect(write).not.toHaveBeenCalled();
    expect(tokens()?.refreshToken).toBe('refresh-a');
    expect(fetch).toHaveBeenCalledTimes(2);

    fetch
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({ ...first, accessToken: 'renewed-a' }))
      .mockResolvedValueOnce(json({ ok: true }));
    expect(await client.request('/state')).toEqual({ ok: true });
    expect(tokens()?.accessToken).toBe('renewed-a');
  });

  it('uses one deadline through refresh and the retried response body', async () => {
    vi.useFakeTimers();
    const { client } = fixture();
    await client.restore();
    const firstResponse = deferred<Response>();
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockReturnValueOnce(firstResponse.promise)
      .mockResolvedValueOnce(json({ ...first, accessToken: 'renewed-a' }))
      .mockResolvedValueOnce(
        new Response(new ReadableStream<Uint8Array>(), { headers: { 'content-type': 'application/json' } }),
      );
    const request = expect(client.request('/state')).rejects.toMatchObject({ status: 0 });
    await vi.advanceTimersByTimeAsync(10_000);
    firstResponse.resolve(json({}, 401));
    await vi.advanceTimersByTimeAsync(5_000);
    await request;
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
