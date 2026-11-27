import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, type AuthSession, type TokenPair } from '../src/services/api';
import { createAppStore } from '../src/state/core';

const user = { id: 'account-a', email: 'a@example.test', name: 'A', credits: 100 };
const session: AuthSession = { user, accessToken: 'access-a', refreshToken: 'refresh-a' };
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  let tokens: TokenPair | null = session;
  const client = new ApiClient('http://session.test', {
    read: async () => tokens,
    write: async (value) => {
      tokens = value;
    },
  });
  const values = new Map<string, string>();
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
  store.setState({ mode: 'api', user });
  return { client, store, tokens: () => tokens };
}
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' },
  });
afterEach(() => vi.restoreAllMocks());

describe('session boundaries during in-flight work', () => {
  it('does not restore an old snapshot after sign-out or overwrite a new demo session', async () => {
    const { client, store } = fixture();
    await client.restore();
    const pending = deferred<Response>();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/state')) return pending.promise;
      return json({ ok: true });
    });
    const sync = store.getState().sync();
    await store.getState().signOut();
    store.getState().enterDemo();
    pending.resolve(json({ user, credits: 1, items: [], avatar: null }));
    await sync;
    expect(store.getState().mode).toBe('demo');
    expect(store.getState().user?.id).toBe('demo-user');
    expect(store.getState().credits).toBe(100);
    expect(store.getState().error).toBeNull();
  });

  it('does not let a late token refresh resurrect a signed-out session', async () => {
    const { client, tokens } = fixture();
    await client.restore();
    const refresh = deferred<Response>();
    const started = deferred<void>();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/auth/refresh')) {
        started.resolve();
        return refresh.promise;
      }
      if (String(url).endsWith('/auth/logout')) return json({ ok: true });
      return json({}, 401);
    });
    const request = client.request('/state');
    const rejected = expect(request).rejects.toThrow('Oturum değişti');
    await started.promise;
    await client.logout();
    refresh.resolve(json({ ...session, accessToken: 'late-access' }));
    await rejected;
    expect(tokens()).toBeNull();
  });

  it('keeps a new account intact when an old refresh fails later', async () => {
    const { client, tokens } = fixture();
    await client.restore();
    const refresh = deferred<Response>();
    const started = deferred<void>();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('/auth/refresh')) {
        started.resolve();
        return refresh.promise;
      }
      return json({}, 401);
    });
    const rejected = expect(client.request('/state')).rejects.toThrow();
    await started.promise;
    await client.acceptSession({ ...session, accessToken: 'account-b', refreshToken: 'refresh-b' });
    refresh.resolve(json({ message: 'Expired old refresh' }, 401));
    await rejected;
    expect(tokens()?.accessToken).toBe('account-b');
  });

  it('does not accept a late sign-in after the user signs out', async () => {
    const { client, tokens } = fixture();
    const pending = deferred<Response>();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
      String(url).endsWith('/auth/login') ? pending.promise : json({ ok: true }),
    );
    const rejected = expect(client.authenticate('login', user.email, 'test-password')).rejects.toThrow(
      'Oturum değişti',
    );
    await client.logout();
    pending.resolve(json(session));
    await rejected;
    expect(tokens()).toBeNull();
  });

  it.each(['demo', 'sign-out'] as const)(
    'discards pending login credentials after choosing %s from the welcome screen',
    async (destination) => {
      const { store, tokens } = fixture();
      store.setState({ mode: null, user: null });
      const pending = deferred<Response>();
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
        String(url).endsWith('/auth/login') ? pending.promise : json({ ok: true }),
      );
      const login = store.getState().login(user.email, 'fixture-password');
      if (destination === 'demo') store.getState().enterDemo();
      else await store.getState().signOut();
      pending.resolve(json(session));
      await login;
      expect(tokens()).toBeNull();
      expect(store.getState()).toMatchObject({
        mode: destination === 'demo' ? 'demo' : null,
        busy: false,
        error: null,
      });
    },
  );
});
