import { describe, expect, it, vi } from 'vitest';
import { createAppStore, uniquePackingIds } from '../src/state/core';
import { ApiClient, type TokenVault } from '../src/services/api';
const memory = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
};
function fixture() {
  const storage = memory();
  let time = Date.parse('2026-09-27T12:00:00Z');
  const store = createAppStore(storage, undefined, () => time);
  store.getState().enterDemo();
  return {
    store,
    storage,
    advance: (ms: number) => {
      time += ms;
      store.getState().refreshProcessing();
    },
    clock: () => time,
  };
}
describe('offline application workflow', () => {
  it('cycles only one ready category and does not spend credits or call the network', () => {
    const { store } = fixture();
    const net = vi.spyOn(globalThis, 'fetch');
    const before = { ...store.getState().selection };
    for (let i = 0; i < 10000; i++) store.getState().cycle('TOP', 1);
    expect(store.getState().selection.bottomId).toBe(before.bottomId);
    expect(store.getState().selection.shoesId).toBe(before.shoesId);
    expect(store.getState().credits).toBe(100);
    expect(net).not.toHaveBeenCalled();
    net.mockRestore();
  });
  it('durably resumes 30 jobs after rehydration and charges once', async () => {
    const f = fixture();
    await f.store
      .getState()
      .importGarments(
        Array.from({ length: 30 }, (_, i) => ({ uri: `data:photo-${i}`, category: 'TOP' as const })),
      );
    expect(f.store.getState().credits).toBe(70);
    expect(f.store.getState().jobs).toHaveLength(30);
    const resumed = createAppStore(f.storage, undefined, () => f.clock() + 20000);
    resumed.getState().refreshProcessing();
    expect(resumed.getState().jobs.every((j) => j.status === 'READY')).toBe(true);
    await resumed.getState().importGarments([{ uri: 'data:photo-0', category: 'TOP' }]);
    expect(resumed.getState().jobs).toHaveLength(30);
    expect(resumed.getState().credits).toBe(70);
  });
  it('reuses wishlist asset and ID when purchased without another credit', async () => {
    const f = fixture();
    const id = (await f.store.getState().addWishlist({ name: 'Yeni tişört', category: 'TOP' }))!;
    await f.store.getState().tryWishlist(id);
    f.advance(10000);
    const asset = f.store.getState().items.find((i) => i.id === id)!.processedAsset;
    expect(asset).not.toBe('');
    await f.store.getState().tryWishlist(id);
    await f.store.getState().moveToWardrobe(id);
    expect(f.store.getState().credits).toBe(99);
    expect(f.store.getState().items.find((i) => i.id === id)).toMatchObject({
      source: 'wardrobe',
      processedAsset: asset,
    });
  });
  it('restores saved layers, populates lookbooks/plans, and removes deleted references', async () => {
    const f = fixture();
    const state = f.store.getState();
    const id = (await state.saveOutfit('Akşam'))!;
    const selection = { ...f.store.getState().selection };
    state.shuffle();
    state.loadOutfit(id);
    expect(f.store.getState().selection).toEqual(selection);
    await state.createLookbook('İş', [id]);
    await state.planOutfit(id, '2026-10-01', 'Toplantı');
    expect(f.store.getState().lookbooks.at(-1)?.outfitIds).toContain(id);
    await state.deleteItem(selection.topId!);
    expect(f.store.getState().outfits.find((o) => o.id === id)?.topId).toBeNull();
    await state.deleteOutfit(id);
    expect(f.store.getState().plans).toHaveLength(0);
    expect(f.store.getState().lookbooks.at(-1)?.outfitIds).toEqual([]);
  });
  it('deduplicates packing items and persists checked entries', async () => {
    const f = fixture();
    const outfit = f.store.getState().outfits[0];
    const trip = (await f.store.getState().createTrip('Kaçamak', 'İstanbul', '2026-10-01', '2026-10-03'))!;
    await f.store.getState().assignTripOutfit(trip, '2026-10-01', outfit.id);
    await f.store.getState().assignTripOutfit(trip, '2026-10-02', outfit.id);
    const ids = uniquePackingIds(
      f.store.getState().trips[0],
      f.store.getState().outfits,
      f.store.getState().items,
    );
    expect(ids).toHaveLength(4);
    await f.store.getState().togglePacked(trip, ids[0]);
    expect(f.store.getState().trips[0].packedItemIds).toEqual([ids[0]]);
  });
  it('logs one wear for a repeated same-day action, preserving history after removal', async () => {
    const f = fixture();
    await f.store.getState().markWorn();
    await f.store.getState().markWorn();
    expect(f.store.getState().wearLogs).toHaveLength(1);
    const snapshot = f.store.getState().wearLogs[0].selection;
    await f.store.getState().deleteOutfit(f.store.getState().wearLogs[0].outfitId);
    expect(f.store.getState().wearLogs[0].selection).toEqual(snapshot);
  });
  it('rejects oversized upload batches and invalid trip ranges atomically', async () => {
    const f = fixture();
    await f.store.getState().importGarments(Array.from({ length: 31 }, () => ({ name: 'test' })));
    expect(f.store.getState().jobs).toHaveLength(0);
    expect(f.store.getState().credits).toBe(100);
    const id = await f.store.getState().createTrip('test', 'test', '2026-12-20', '2026-10-01');
    expect(id).toBeNull();
  });
  it('preserves current selection on zero-ready wardrobe and reports save failure', async () => {
    const f = fixture();
    f.store.setState({ items: [] });
    f.store.getState().shuffle();
    expect(Object.values(f.store.getState().selection)).toEqual([null, null, null, null]);
    expect(await f.store.getState().saveOutfit()).toBeNull();
  });
});
describe('API session client', () => {
  it('refreshes once and retries an expired access token', async () => {
    const vault: TokenVault = {
      read: async () => ({ accessToken: 'old', refreshToken: 'refresh' }),
      write: async () => {},
    };
    const client = new ApiClient('http://test', vault);
    await client.restore();
    const calls = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response('{}', { status: 401, headers: { 'content-type': 'application/json' } }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accessToken: 'new', refreshToken: 'newrefresh' }), {
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }),
      );
    expect(await client.request('/state')).toEqual({ ok: true });
    expect(calls).toHaveBeenCalledTimes(3);
    expect(calls.mock.calls[2][1]?.headers).toMatchObject({ Authorization: 'Bearer new' });
    calls.mockRestore();
  });
});
