import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../src/state/core';
import { ApiClient } from '../src/services/api';
import type { Outfit, WearLog } from '@stylim/shared';
function fixture(instant = '2026-10-01T22:30:00Z') {
  let time = Date.parse(instant);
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
    undefined,
    () => time,
  );
  store.getState().enterDemo();
  return {
    store,
    setTime: (next: string) => {
      time = Date.parse(next);
    },
  };
}
afterEach(() => vi.restoreAllMocks());

function slowAccount() {
  const client = new ApiClient('http://wear.test', { read: async () => null, write: async () => {} });
  const store = createAppStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, client, () =>
    Date.parse('2026-10-01T22:30:00Z'),
  );
  store.getState().enterDemo();
  store.setState({ mode: 'api', apiOnline: true, outfits: [] });
  const initial = store.getState();
  const remote = {
    user: initial.user!,
    items: initial.items,
    outfits: [] as Outfit[],
    wearLogs: [] as WearLog[],
    credits: 100,
    avatar: null,
  };
  const outfit: Outfit = {
    ...initial.selection,
    id: 'outfit-one',
    userId: initial.user!.id,
    name: 'Gece',
    createdAt: '2026-10-01T22:30:00Z',
  };
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const request = vi.spyOn(client, 'request').mockImplementation(async (path) => {
    if (path === '/outfits') {
      await gate;
      remote.outfits = [outfit];
      return outfit;
    }
    if (path === '/state') return structuredClone(remote);
    if (path === '/capabilities') return null;
    if (path === '/wear-logs') {
      const log = {
        id: 'wear-one',
        outfitId: outfit.id,
        userId: remote.user.id,
        wornAt: '2026-10-01T22:30:00Z',
        wornOn: '2026-10-02',
      };
      remote.wearLogs = [log];
      return log;
    }
    throw new Error(`Unexpected fixture request: ${path}`);
  });
  return { store, request, finish };
}

describe('slow fitting-room mutations', () => {
  it.each(['save', 'wear'] as const)(
    'prevents repeated %s taps from creating two outfits',
    async (action) => {
      vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-180);
      const f = slowAccount();
      const run = () =>
        action === 'save' ? f.store.getState().saveOutfit('Gece') : f.store.getState().markWorn();
      const first = run();
      expect(await run()).toBe(action === 'save' ? null : false);
      expect(f.request.mock.calls.filter(([path]) => path === '/outfits')).toHaveLength(1);
      f.finish();
      expect(await first).toBe(action === 'save' ? 'outfit-one' : true);
      expect(f.store.getState().outfits).toHaveLength(1);
      expect(f.store.getState().busy).toBe(false);
      if (action === 'wear') {
        expect(f.store.getState().wearLogs).toHaveLength(1);
        expect(f.request).toHaveBeenCalledWith('/wear-logs', 'POST', {
          outfitId: 'outfit-one',
          wornAt: '2026-10-01T22:30:00.000Z',
          utcOffsetMinutes: 180,
        });
      }
    },
  );
  it.each(['save', 'wear'] as const)(
    'does not return %s success into a different account',
    async (action) => {
      const f = slowAccount();
      const first = action === 'save' ? f.store.getState().saveOutfit('Gece') : f.store.getState().markWorn();
      f.store.getState().enterDemo();
      const demoOutfits = f.store.getState().outfits;
      f.finish();
      expect(await first).toBe(action === 'save' ? null : false);
      expect(f.request.mock.calls.some(([path]) => path === '/wear-logs')).toBe(false);
      expect(f.store.getState()).toMatchObject({
        mode: 'demo',
        busy: false,
        error: null,
        wearLogs: [],
      });
      expect(f.store.getState().outfits).toBe(demoOutfits);
    },
  );
});
describe('wear logging on the device calendar', () => {
  it('does not duplicate a day when UTC crosses midnight, and permits the next local day', async () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-180);
    const f = fixture();
    const outfit = await f.store.getState().saveOutfit('Gece');
    await f.store.getState().markWorn(outfit!);
    f.setTime('2026-10-02T10:00:00Z');
    await f.store.getState().markWorn(outfit!);
    expect(f.store.getState().wearLogs).toHaveLength(1);
    expect(f.store.getState().wearLogs[0].wornOn).toBe('2026-10-02');
    f.setTime('2026-10-02T21:05:00Z');
    await f.store.getState().markWorn(outfit!);
    expect(f.store.getState().wearLogs.map((log) => log.wornOn)).toEqual(['2026-10-02', '2026-10-03']);
    expect(f.store.getState().credits).toBe(100);
    expect((await f.store.getState().exportRecords())?.document.wearLogs[1].wornOn).toBe('2026-10-03');
  });
  it('reconciles legacy logs using the current device offset without rewriting them', async () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(420);
    const f = fixture('2026-10-02T03:00:00Z');
    const outfit = await f.store.getState().saveOutfit('Akşam');
    const old = { id: 'legacy', userId: 'demo-user', outfitId: outfit!, wornAt: '2026-10-01T22:00:00Z' };
    f.store.setState({ wearLogs: [old] });
    await f.store.getState().markWorn(outfit!);
    expect(f.store.getState().wearLogs).toEqual([old]);
  });
});
