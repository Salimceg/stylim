import {
  ConflictException,
  BadRequestException,
  Injectable,
  UnauthorizedException,
  CanActivate,
  ExecutionContext,
  Inject,
} from '@nestjs/common';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { compare, hash } from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { Request } from 'express';
import { Repository } from './repository';
import { Database, now, publicUser, User } from './models';

export interface AuthRequest extends Request {
  userId: string;
}
const digest = (value: string): string => createHash('sha256').update(value).digest('hex');
export async function jwtSecret(): Promise<Uint8Array> {
  const configured = process.env.JWT_SECRET;
  if (configured) {
    if (configured.length < 32) throw new Error('JWT_SECRET must contain at least 32 characters');
    return new TextEncoder().encode(configured);
  }
  if (process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET is required in production');
  const dir = resolve(process.env.DATA_DIR ?? '.data');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const path = resolve(dir, 'jwt.key');
  try {
    return await readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    const secret = randomBytes(64);
    await writeFile(path, secret, { mode: 0o600, flag: 'wx' });
    return secret;
  }
}
@Injectable()
export class AuthService {
  constructor(
    private readonly repo: Repository,
    private readonly secret: Uint8Array,
  ) {}
  async register(input: { email: string; password: string; name?: string }) {
    const passwordHash = await hash(input.password, process.env.NODE_ENV === 'test' ? 4 : 12);
    return this.repo.transact(async (state) => {
      if (state.users.some((user) => user.email === input.email))
        throw new ConflictException('This email is already registered');
      const user: User = {
        id: randomUUID(),
        email: input.email,
        name: input.name ?? input.email.split('@')[0]!,
        passwordHash,
        credits: 100,
        createdAt: now(),
      };
      state.users.push(user);
      state.credits.push({
        id: randomUUID(),
        userId: user.id,
        jobId: null,
        amount: 100,
        reason: 'WELCOME',
        createdAt: now(),
      });
      return this.createSession(state, user);
    });
  }
  async login(input: { email: string; password: string }) {
    const user = await this.repo.read((state) =>
      state.users.find((candidate) => candidate.email === input.email),
    );
    if (!user || !(await compare(input.password, user.passwordHash)))
      throw new UnauthorizedException('Invalid email or password');
    return this.repo.transact((state) => {
      const current = state.users.find((candidate) => candidate.id === user.id);
      // A password change may commit while bcrypt is checking the old snapshot.
      if (!current || current.passwordHash !== user.passwordHash)
        throw new UnauthorizedException('Invalid email or password');
      return this.createSession(state, current);
    });
  }
  async changePassword(userId: string, input: { currentPassword: string; newPassword: string }) {
    const user = await this.repo.read((state) => state.users.find((value) => value.id === userId));
    if (!user) throw new UnauthorizedException();
    if (!(await compare(input.currentPassword, user.passwordHash)))
      throw new BadRequestException('Mevcut şifren yanlış. Kontrol edip yeniden dene.');
    if (await compare(input.newPassword, user.passwordHash))
      throw new BadRequestException('Yeni şifren mevcut şifrenden farklı olmalı.');
    const passwordHash = await hash(input.newPassword, process.env.NODE_ENV === 'test' ? 4 : 12);
    await this.repo.transact((state) => {
      const current = state.users.find((value) => value.id === userId);
      if (!current || current.passwordHash !== user.passwordHash)
        throw new ConflictException('Şifren başka bir işlemde değişti. Yeniden giriş yap.');
      current.passwordHash = passwordHash;
      current.authVersion = (current.authVersion ?? 0) + 1;
      const revokedAt = now();
      for (const token of state.refreshTokens)
        if (token.userId === userId && !token.revokedAt) token.revokedAt = revokedAt;
    });
    return { ok: true };
  }
  private async createSession(state: Database, user: User, familyId: string = randomUUID()) {
    const refreshToken = randomBytes(48).toString('base64url');
    state.refreshTokens.push({
      id: randomUUID(),
      userId: user.id,
      familyId,
      tokenHash: digest(refreshToken),
      expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(),
      revokedAt: null,
      createdAt: now(),
    });
    const accessToken = await new SignJWT({ ver: user.authVersion ?? 0, sid: familyId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.id)
      .setIssuer('stylim-api')
      .setAudience('stylim-mobile')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(this.secret);
    return { accessToken, refreshToken, user: publicUser(user) };
  }
  async refresh(raw: string) {
    // Commit family revocation before reporting failure (transaction throwing would rollback it).
    const result = await this.repo.transact(async (state) => {
      const token = state.refreshTokens.find((t) => t.tokenHash === digest(raw));
      if (!token) return null;
      if (token.revokedAt || !(Date.parse(token.expiresAt) > Date.now())) {
        for (const member of state.refreshTokens)
          if (member.familyId === token.familyId) member.revokedAt = now();
        return null;
      }
      const user = state.users.find((u) => u.id === token.userId);
      if (!user) return null;
      token.revokedAt = now();
      return this.createSession(state, user, token.familyId);
    });
    if (!result) throw new UnauthorizedException('Invalid or expired refresh token');
    return result;
  }
  async logout(raw: string) {
    await this.repo.transact((state) => {
      const token = state.refreshTokens.find((t) => t.tokenHash === digest(raw));
      if (token)
        for (const member of state.refreshTokens)
          if (member.familyId === token.familyId) member.revokedAt = now();
    });
    return { ok: true };
  }
  async verify(token: string): Promise<string> {
    try {
      const { payload } = await jwtVerify(token, this.secret, {
        issuer: 'stylim-api',
        audience: 'stylim-mobile',
        algorithms: ['HS256'],
      });
      if (!payload.sub || typeof payload.sid !== 'string') throw new Error('Missing subject or session');
      const valid = await this.repo.read(
        (s) =>
          s.users.some((u) => u.id === payload.sub && (u.authVersion ?? 0) === (payload.ver ?? 0)) &&
          s.refreshTokens.some(
            (session) =>
              session.userId === payload.sub &&
              session.familyId === payload.sid &&
              !session.revokedAt &&
              Date.parse(session.expiresAt) > Date.now(),
          ),
      );
      if (!valid) throw new Error('Unknown subject or revoked session');
      return payload.sub;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }
  async me(id: string) {
    const user = await this.repo.read((s) => s.users.find((u) => u.id === id));
    if (!user) throw new UnauthorizedException();
    return publicUser(user);
  }
}
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) throw new UnauthorizedException('Authentication required');
    request.userId = await this.auth.verify(authorization.slice(7));
    return true;
  }
}
