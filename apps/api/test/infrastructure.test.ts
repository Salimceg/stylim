import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PrismaRepository } from '../src/prisma-repository';
import { LocalStorageProvider } from '../src/storage';
import { MockAIProvider } from '../src/providers';
import { createApp } from '../src/app';
import { AuthService } from '../src/auth';
import type { Item } from '../src/models';

/** Opt-in: creates and removes only its own random PostgreSQL schema and Redis queue. */
describe.runIf(Boolean(process.env.TEST_DATABASE_URL && process.env.TEST_REDIS_URL))(
  'PostgreSQL + Redis live integration',
  () => {
    const schema = `stylim_test_${randomUUID().replaceAll('-', '')}`;
    let admin: PrismaClient, client: PrismaClient, repository: PrismaRepository;
    let runtime: Awaited<ReturnType<typeof createApp>> | undefined;
    let directory: string;
    let url: string;
    let created = false;
    beforeAll(async () => {
      const address = new URL(process.env.TEST_DATABASE_URL!);
      admin = new PrismaClient({ datasources: { db: { url: address.toString() } } });
      await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
      created = true;
      address.searchParams.set('schema', schema);
      url = address.toString();
      execFileSync(
        process.execPath,
        [
          resolve('node_modules/prisma/build/index.js'),
          'migrate',
          'deploy',
          '--schema',
          resolve('apps/api/prisma/schema.prisma'),
        ],
        {
          env: { ...process.env, DATABASE_URL: url },
          stdio: 'pipe',
          timeout: 30000,
        },
      );
      client = new PrismaClient({ datasources: { db: { url } } });
      repository = new PrismaRepository(client);
      directory = await mkdtemp(join(tmpdir(), 'stylim-infrastructure-'));
    }, 40000);
    afterAll(async () => {
      await runtime?.close();
      await repository?.close();
      if (created) await admin.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
      await admin?.$disconnect();
      if (directory) await rm(directory, { recursive: true, force: true });
      vi.unstubAllEnvs();
    });
    it('keeps concurrent writes consistent and does not rewrite untouched rows', async () => {
      await repository.transact((s) => {
        s.users.push({
          id: 'first',
          email: 'one@example.test',
          name: 'First',
          passwordHash: 'test-only',
          credits: 100,
          createdAt: new Date().toISOString(),
        });
        s.users.push({
          id: 'untouched',
          email: 'two@example.test',
          name: 'Second',
          passwordHash: 'test-only',
          credits: 100,
          createdAt: new Date().toISOString(),
        });
      });
      const before = await client.$queryRaw<
        { version: string }[]
      >`SELECT xmin::text AS version FROM "User" WHERE id='untouched'`;
      await Promise.all(
        Array.from({ length: 6 }, () =>
          repository.transact(async (s) => {
            const user = s.users.find((u) => u.id === 'first')!;
            await new Promise((resolve) => setTimeout(resolve, 5));
            user.credits++;
          }),
        ),
      );
      expect(await repository.read((s) => s.users.find((u) => u.id === 'first')!.credits)).toBe(106);
      const after = await client.$queryRaw<
        { version: string }[]
      >`SELECT xmin::text AS version FROM "User" WHERE id='untouched'`;
      expect(after[0].version).toBe(before[0].version);
      const another = new PrismaRepository(new PrismaClient({ datasources: { db: { url } } }));
      expect(await another.read((s) => s.users.length)).toBe(2);
      await another.close();
    });
    it('persists password changes and access revocation in PostgreSQL without changing the schema', async () => {
      const secret = new TextEncoder().encode('infrastructure-password-test-only-secret');
      const auth = new AuthService(repository, secret);
      const session = await auth.register({
        email: 'password-infra@example.test',
        password: 'Before-password-123',
      });
      await auth.changePassword(session.user.id, {
        currentPassword: 'Before-password-123',
        newPassword: 'After-password-456',
      });
      const another = new PrismaRepository(new PrismaClient({ datasources: { db: { url } } }));
      try {
        const restarted = new AuthService(another, secret);
        await expect(restarted.verify(session.accessToken)).rejects.toThrow();
        await expect(restarted.refresh(session.refreshToken)).rejects.toThrow();
        const login = await restarted.login({ email: session.user.email, password: 'After-password-456' });
        await expect(restarted.verify(login.accessToken)).resolves.toBe(session.user.id);
        const row = await client.user.findUniqueOrThrow({ where: { id: session.user.id } });
        expect(row.data).toMatchObject({ authVersion: 1, passwordHash: row.passwordHash });
        expect(row.credits).toBe(100);
        expect(login.user).not.toHaveProperty('authVersion');
      } finally {
        await another.close();
      }
    });
    it('processes durable jobs through BullMQ and preserves private assets and reuse', async () => {
      vi.stubEnv('QUEUE_DRIVER', 'bullmq');
      vi.stubEnv('REDIS_URL', process.env.TEST_REDIS_URL!);
      vi.stubEnv('QUEUE_NAME', schema);
      vi.stubEnv('MOCK_PROCESSING_MS', '0');
      class Counter extends MockAIProvider {
        calls = 0;
        override async processGarment(item: Item) {
          this.calls++;
          return super.processGarment(item);
        }
      }
      const provider = new Counter();
      runtime = await createApp({
        repository,
        storage: new LocalStorageProvider(join(directory, 'assets')),
        provider,
        secret: new TextEncoder().encode('isolated-infrastructure-test-secret-32'),
        logger: false,
      });
      const session = await runtime.auth.register({
        email: 'queue@example.test',
        password: 'Test-password123',
        name: 'Queue',
      });
      const userId = session.user.id;
      const createdAvatar = await runtime.domain.avatar(userId, { useMock: true });
      async function ready(id: string) {
        for (let i = 0; i < 80; i++) {
          const job = await repository.read((s) => s.jobs.find((j) => j.id === id));
          if (job?.status === 'READY') return job;
          if (job?.status === 'FAILED') throw new Error(job.error ?? 'Queue failed');
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        throw new Error('Queue did not complete');
      }
      await ready(createdAvatar.job!.id);
      const batch = await runtime.domain.bulk(userId, { items: [{ useMock: true, category: 'TOP' }] });
      await ready(batch.jobs[0].id);
      const snapshot = await runtime.domain.state(userId);
      expect(snapshot.credits).toBe(94);
      const uri = snapshot.items[0].processedAsset;
      expect((await runtime.domain.asset(userId, uri.split('/').pop()!)).mimeType).toBe('image/svg+xml');
      await expect(runtime.domain.asset('untouched', uri.split('/').pop()!)).rejects.toThrow();
      await runtime.jobs.process(batch.jobs[0].id);
      expect(provider.calls).toBe(1);
      expect((await runtime.domain.state(userId)).items[0].processedAsset).toBe(uri);
      const outfit = await runtime.domain.createOutfit(userId, {
        name: 'Queue result',
        topId: snapshot.items[0].id,
      });
      await runtime.domain.lookbook(userId, { name: 'Test book', outfitIds: [outfit.id] });
      await runtime.domain.trip(userId, {
        name: 'Test trip',
        destination: 'Test',
        startDate: '2026-10-01',
        endDate: '2026-10-02',
        outfits: [{ outfitId: outfit.id, date: '2026-10-01' }],
      });
      expect(await client.lookbookOutfit.count()).toBe(1);
      expect(await client.tripOutfit.count()).toBe(1);
      const wear = await runtime.domain.wear(userId, {
        outfitId: outfit.id,
        wornAt: '2026-10-01T22:30:00Z',
        utcOffsetMinutes: 180,
      });
      expect(wear.wornOn).toBe('2026-10-02');
      await runtime.domain.deleteOutfit(userId, outfit.id);
      expect(await client.lookbookOutfit.count()).toBe(0);
      expect(await client.tripOutfit.count()).toBe(0);
      expect((await client.wearLog.findUnique({ where: { id: wear.id } }))?.data).toMatchObject({
        wornOn: '2026-10-02',
      });
      expect((await runtime.domain.analytics(userId)).wearCount).toBe(1);
      expect((await runtime.domain.state(userId)).wearLogs[0].itemIds).toContain(snapshot.items[0].id);
    }, 20000);
  },
);
