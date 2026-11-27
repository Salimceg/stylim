import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app';
import { FileRepository } from '../src/repository';
import { LocalStorageProvider } from '../src/storage';
import { MockAIProvider } from '../src/providers';
let dir: string;
let runtime: Awaited<ReturnType<typeof createApp>>;
let account: Awaited<ReturnType<typeof runtime.auth.register>>;
let outfitId: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'stylim-calendar-'));
  runtime = await createApp({
    repository: new FileRepository(join(dir, 'db.json')),
    storage: new LocalStorageProvider(join(dir, 'assets')),
    secret: new TextEncoder().encode('calendar-test-only-secret-with-32-characters'),
    provider: new MockAIProvider(),
    startWorker: false,
    logger: false,
  });
  account = await runtime.auth.register({ email: 'calendar@example.test', password: 'Calendar-test-123' });
  await runtime.domain.seed(account.user.id);
  const snapshot = await runtime.domain.state(account.user.id);
  outfitId = (
    await runtime.domain.createOutfit(account.user.id, { name: 'Gece', topId: snapshot.items[0].id })
  ).id;
});
afterEach(async () => {
  await runtime.close();
  await rm(dir, { recursive: true, force: true });
});
const wear = (wornAt: string, utcOffsetMinutes?: number) =>
  runtime.domain.wear(account.user.id, {
    outfitId,
    wornAt,
    ...(utcOffsetMinutes === undefined ? {} : { utcOffsetMinutes }),
  });
describe('wear day normalization and idempotency', () => {
  it('coalesces simultaneous requests and UTC midnights within the same local day', async () => {
    const [first, repeated] = await Promise.all([
      wear('2026-10-01T22:30:00Z', 180),
      wear('2026-10-02T10:00:00Z', 180),
    ]);
    expect(first.id).toBe(repeated.id);
    expect(first.wornOn).toBe('2026-10-02');
    const next = await wear('2026-10-02T21:30:00Z', 180);
    expect(next.id).not.toBe(first.id);
    expect(next.wornOn).toBe('2026-10-03');
    expect((await runtime.domain.state(account.user.id)).wearLogs).toHaveLength(2);
    expect((await runtime.domain.exportRecords(account.user.id)).wearLogs[1].wornOn).toBe('2026-10-03');
  });
  it('distinguishes consecutive local days on the same UTC date west of UTC', async () => {
    const first = await wear('2026-10-02T01:00:00Z', -420);
    const next = await wear('2026-10-02T08:00:00Z', -420);
    expect(first.wornOn).toBe('2026-10-01');
    expect(next.wornOn).toBe('2026-10-02');
    expect(next.id).not.toBe(first.id);
  });
  it('supports old clients and old persisted logs without changing their timestamps', async () => {
    const first = await wear('2026-10-01T22:30:00Z');
    expect(first.wornOn).toBe('2026-10-01');
    await runtime.repo.transact((state) => {
      delete state.wearLogs[0].wornOn;
    });
    expect((await wear('2026-10-02T10:00:00Z', 180)).id).toBe(first.id);
    expect((await runtime.domain.state(account.user.id)).wearLogs[0].wornAt).toBe(first.wornAt);
  });
  it('validates offsets and derives the day on the server rather than accepting a client date', async () => {
    for (const body of [
      { utcOffsetMinutes: 841 },
      { utcOffsetMinutes: -841 },
      { utcOffsetMinutes: 1.5 },
      { utcOffsetMinutes: '180' },
      { wornOn: '2026-10-01' },
    ]) {
      await request(runtime.app.getHttpServer())
        .post('/wear-logs')
        .auth(account.accessToken, { type: 'bearer' })
        .send({ outfitId, wornAt: '2026-10-01T22:30:00Z', ...body })
        .expect(400);
    }
    const result = await request(runtime.app.getHttpServer())
      .post('/wear-logs')
      .auth(account.accessToken, { type: 'bearer' })
      .send({ outfitId, wornAt: '2026-10-01T22:30:00Z', utcOffsetMinutes: 180 })
      .expect(201);
    expect(result.body.wornOn).toBe('2026-10-02');
    await expect(wear('2099-01-01T00:00:00Z', -840)).rejects.toThrow('future');
  });
});
