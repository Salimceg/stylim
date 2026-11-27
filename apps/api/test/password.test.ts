import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SignJWT } from 'jose';
import { createApp } from '../src/app';
import { AuthService } from '../src/auth';
import { FileRepository } from '../src/repository';
import { LocalStorageProvider } from '../src/storage';
import { MockAIProvider } from '../src/providers';

const secret = new TextEncoder().encode('password-test-only-secret-with-more-than-32-characters');
const oldPassword = 'Before-change-123';
const newPassword = 'After-change-456';
let dir: string;
let runtime: Awaited<ReturnType<typeof createApp>>;
let auth: AuthService;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'stylim-password-'));
  runtime = await createApp({
    repository: new FileRepository(join(dir, 'db.json')),
    storage: new LocalStorageProvider(join(dir, 'assets')),
    provider: new MockAIProvider(),
    secret,
    startWorker: false,
    logger: false,
  });
  auth = runtime.app.get(AuthService);
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await runtime.close();
  await rm(dir, { recursive: true, force: true });
});
const register = (email = 'password@example.test') => auth.register({ email, password: oldPassword });
const change = (token: string, body: unknown = { currentPassword: oldPassword, newPassword }) =>
  request(runtime.app.getHttpServer()).post('/auth/password').auth(token, { type: 'bearer' }).send(body);

describe('password changes and session revocation', () => {
  it('does not bypass the auth attempt limit with mixed-case routes or a trailing slash', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    for (let count = 0; count < 40; count++) await change('invalid').expect(401);
    await request(runtime.app.getHttpServer()).post('/AUTH/PASSWORD/').send({}).expect(429);
    await request(runtime.app.getHttpServer()).post('/Auth/Login/').send({}).expect(429);
    await request(runtime.app.getHttpServer()).get('/health').expect(200);
  });
  it('revokes every old session immediately, keeps wardrobe and credits, and permits only the new password', async () => {
    const first = await register();
    const second = await auth.login({ email: first.user.email, password: oldPassword });
    const other = await register('other@example.test');
    await runtime.domain.seed(first.user.id);
    const before = await runtime.domain.state(first.user.id);
    const process = vi.spyOn(runtime.jobs, 'process');
    await change(first.accessToken).expect(201, { ok: true });
    for (const session of [first, second]) {
      await expect(auth.verify(session.accessToken)).rejects.toThrow('Invalid or expired');
      await expect(auth.refresh(session.refreshToken)).rejects.toThrow('Invalid or expired');
    }
    await expect(auth.verify(other.accessToken)).resolves.toBe(other.user.id);
    await expect(auth.refresh(other.refreshToken)).resolves.toHaveProperty('accessToken');
    expect(await runtime.domain.state(first.user.id)).toEqual(before);
    expect(process).not.toHaveBeenCalled();
    await expect(auth.login({ email: first.user.email, password: oldPassword })).rejects.toThrow();
    const latest = await auth.login({ email: first.user.email, password: newPassword });
    await expect(auth.verify(latest.accessToken)).resolves.toBe(first.user.id);
    expect(latest.user).not.toHaveProperty('authVersion');
    expect(latest.user).not.toHaveProperty('passwordHash');
    const restarted = new AuthService(new FileRepository(join(dir, 'db.json')), secret);
    await expect(restarted.verify(first.accessToken)).rejects.toThrow();
    await expect(restarted.verify(latest.accessToken)).resolves.toBe(first.user.id);
  });

  it('upgrades legacy tokens through refresh without requiring a password and then revokes them on change', async () => {
    const user = await register();
    const legacy = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.user.id)
      .setIssuer('stylim-api')
      .setAudience('stylim-mobile')
      .setExpirationTime('15m')
      .sign(secret);
    await expect(auth.verify(legacy)).rejects.toThrow();
    const upgraded = await auth.refresh(user.refreshToken);
    await expect(auth.verify(upgraded.accessToken)).resolves.toBe(user.user.id);
    await change(upgraded.accessToken).expect(201);
    await expect(auth.verify(legacy)).rejects.toThrow();
    await expect(auth.verify(upgraded.accessToken)).rejects.toThrow();
  });

  it.each([
    { currentPassword: 'Incorrect-123', newPassword },
    { currentPassword: oldPassword, newPassword: oldPassword },
    { currentPassword: oldPassword, newPassword: 'short' },
    { currentPassword: oldPassword, newPassword: 'ş'.repeat(37) },
    { currentPassword: oldPassword, newPassword, userId: 'another-user' },
  ])('rejects invalid changes without altering any account data (%#)', async (body) => {
    const user = await register();
    const before = await runtime.repo.read((state) => state);
    const response = await change(user.accessToken, body).expect(400);
    expect(JSON.stringify(response.body)).not.toContain(body.currentPassword);
    expect(await runtime.repo.read((state) => state)).toEqual(before);
    await expect(auth.verify(user.accessToken)).resolves.toBe(user.user.id);
  });

  it('requires authentication and accepts a 72-byte Unicode password exactly', async () => {
    await change('invalid').expect(401);
    const user = await register();
    await change(user.accessToken, { currentPassword: oldPassword, newPassword: 'ş'.repeat(36) }).expect(201);
    await expect(auth.login({ email: user.user.email, password: 'ş'.repeat(36) })).resolves.toHaveProperty(
      'accessToken',
    );
  });

  it('allows only one of two concurrent changes validated against the old password', async () => {
    const user = await register();
    const results = await Promise.allSettled([
      auth.changePassword(user.user.id, { currentPassword: oldPassword, newPassword }),
      auth.changePassword(user.user.id, { currentPassword: oldPassword, newPassword: 'Other-new-password' }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await runtime.repo.read((state) => state.users[0]!.authVersion)).toBe(1);
    await expect(auth.verify(user.accessToken)).rejects.toThrow();
  });

  it('rejects a login whose verified snapshot predates a committed password change', async () => {
    const user = await register();
    const read = runtime.repo.read.bind(runtime.repo);
    let captured!: () => void;
    let release!: () => void;
    const didCapture = new Promise<void>((resolve) => {
      captured = resolve;
    });
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const spy = vi.spyOn(runtime.repo, 'read').mockImplementationOnce(async (operation) => {
      const snapshot = await read(operation);
      captured();
      await blocked;
      return snapshot;
    });
    const login = auth.login({ email: user.user.email, password: oldPassword });
    const rejected = expect(login).rejects.toThrow('Invalid email or password');
    await didCapture;
    await auth.changePassword(user.user.id, { currentPassword: oldPassword, newPassword });
    release();
    await rejected;
    spy.mockRestore();
    expect(
      await runtime.repo.read((state) => state.refreshTokens.filter((token) => !token.revokedAt)),
    ).toEqual([]);
  });
});
