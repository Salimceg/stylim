import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decodeJwt, SignJWT } from 'jose';
import request from 'supertest';
import { createApp } from '../src/app';
import { AuthService } from '../src/auth';
import { FileRepository } from '../src/repository';
import { LocalStorageProvider } from '../src/storage';
import { MockAIProvider } from '../src/providers';
import { ApiClient, type TokenPair } from '../../mobile/src/services/api';

const secret = new TextEncoder().encode('session-revocation-test-only-secret-32');
let dir: string;
let runtime: Awaited<ReturnType<typeof createApp>>;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'stylim-sessions-'));
  runtime = await createApp({
    repository: new FileRepository(join(dir, 'db.json')),
    storage: new LocalStorageProvider(join(dir, 'assets')),
    secret,
    provider: new MockAIProvider(),
    startWorker: false,
    logger: false,
  });
});
afterEach(async () => {
  vi.restoreAllMocks();
  await runtime.close();
  await rm(dir, { recursive: true, force: true });
});
const register = (email = 'session@example.test') =>
  runtime.auth.register({ email, password: 'Session-fixture-123' });
const tokenWith = (userId: string, payload: Record<string, unknown>) =>
  new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer('stylim-api')
    .setAudience('stylim-mobile')
    .setExpirationTime('15m')
    .sign(secret);

describe('access tokens follow their session family', () => {
  it('invalidates a logged-out device immediately while preserving other logins and account data', async () => {
    const first = await register();
    const second = await runtime.auth.login({ email: first.user.email, password: 'Session-fixture-123' });
    await runtime.domain.seed(first.user.id);
    const before = await runtime.domain.state(first.user.id);
    await request(runtime.app.getHttpServer())
      .post('/auth/logout')
      .send({ refreshToken: first.refreshToken })
      .expect(201);
    await request(runtime.app.getHttpServer())
      .get('/state')
      .auth(first.accessToken, { type: 'bearer' })
      .expect(401);
    await request(runtime.app.getHttpServer())
      .get('/state')
      .auth(second.accessToken, { type: 'bearer' })
      .expect(200);
    await expect(runtime.auth.refresh(first.refreshToken)).rejects.toThrow();
    expect(await runtime.domain.state(first.user.id)).toEqual(before);
    const restarted = new AuthService(new FileRepository(join(dir, 'db.json')), secret);
    await expect(restarted.verify(first.accessToken)).rejects.toThrow();
    await expect(restarted.verify(second.accessToken)).resolves.toBe(first.user.id);
  });
  it('keeps unexpired access tokens usable during normal refresh rotation, then rejects the whole family on reuse', async () => {
    const first = await register();
    const next = await runtime.auth.refresh(first.refreshToken);
    await expect(runtime.auth.verify(first.accessToken)).resolves.toBe(first.user.id);
    await expect(runtime.auth.verify(next.accessToken)).resolves.toBe(first.user.id);
    await expect(runtime.auth.refresh(first.refreshToken)).rejects.toThrow();
    await expect(runtime.auth.verify(first.accessToken)).rejects.toThrow();
    await expect(runtime.auth.verify(next.accessToken)).rejects.toThrow();
  });
  it('uses a rotated-out refresh token to close its full family and treats repeated logout as harmless', async () => {
    const first = await register();
    const next = await runtime.auth.refresh(first.refreshToken);
    await runtime.auth.logout(first.refreshToken);
    await runtime.auth.logout(first.refreshToken);
    await runtime.auth.logout('unknown-fixture-refresh-token');
    await expect(runtime.auth.verify(next.accessToken)).rejects.toThrow();
    await expect(runtime.auth.refresh(next.refreshToken)).rejects.toThrow();
  });
  it.each(['2020-01-01T00:00:00.000Z', 'not-a-date'])(
    'rejects an expired or malformed session expiry (%s)',
    async (expiresAt) => {
      const session = await register();
      await runtime.repo.transact((state) => {
        state.refreshTokens[0].expiresAt = expiresAt;
      });
      await expect(runtime.auth.verify(session.accessToken)).rejects.toThrow();
      await expect(runtime.auth.refresh(session.refreshToken)).rejects.toThrow();
    },
  );
  it('does not allow another user, an unknown family, or an invalid session claim to authenticate', async () => {
    const first = await register();
    const other = await register('other@example.test');
    const otherFamily = decodeJwt(other.accessToken).sid;
    for (const sid of [otherFamily, 'unknown-family', 123, null])
      await expect(runtime.auth.verify(await tokenWith(first.user.id, { ver: 0, sid }))).rejects.toThrow();
  });
  it('lets the existing client transparently exchange an old unbound access token once', async () => {
    const session = await register();
    let saved: TokenPair | null = {
      accessToken: await tokenWith(session.user.id, {}),
      refreshToken: session.refreshToken,
    };
    await runtime.app.listen(0, '127.0.0.1');
    const server = runtime.app.getHttpServer();
    const address = server.address();
    const api = new ApiClient(`http://127.0.0.1:${address.port}`, {
      read: async () => saved,
      write: async (value) => {
        saved = value;
      },
    });
    await api.restore();
    const seen: string[] = [];
    server.on('request', (req: { url: string }) => {
      seen.push(req.url);
    });
    expect(await api.request('/auth/me')).toMatchObject({ id: session.user.id });
    expect(seen).toEqual(['/auth/me', '/auth/refresh', '/auth/me']);
    expect(decodeJwt(saved!.accessToken).sid).toBeTypeOf('string');
    await runtime.auth.logout(saved!.refreshToken);
    await expect(api.request('/auth/me')).rejects.toThrow();
    expect(saved).toBeNull();
  });
});
