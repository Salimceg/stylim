import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { DEMO_AVATAR, DEMO_ITEMS, DEMO_MODELS } from '@stylim/shared';

vi.mock('../src/services/demo-model-layers', async (original) => {
  const actual = await original<typeof import('../src/services/demo-model-layers')>();
  return {
    MODEL_LAYERS: Object.fromEntries(Object.keys(actual.MODEL_LAYERS).map((id) => [id, () => ({ uri: id })])),
  };
});
import { demoModelId, demoModelLayers, isDemoAvatarAsset } from '../src/services/demo-assets';
import { MODEL_LAYERS } from '../src/services/demo-model-layers';
import { createAppStore } from '../src/state/core';

const asset = (id: string) =>
  fileURLToPath(new URL(`../assets/demo-realistic/${id}.webp`, import.meta.url).href);
const item = (id: string) => DEMO_ITEMS.find((entry) => entry.id === id)!;
const uri = (value: unknown) => (value as { uri: string } | undefined)?.uri;
const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
};

describe('bundled example people', () => {
  it('ships one prepared transparent WebP for every person and piece on the canonical canvas', async () => {
    const expected = DEMO_MODELS.flatMap((model) => [
      `${model.id}/base`,
      `${model.id}/legs-top`,
      ...DEMO_ITEMS.flatMap((entry) =>
        entry.category === 'BOTTOM'
          ? [`${model.id}/${entry.id}`, `${model.id}/${entry.id}-waist`]
          : entry.category === 'SHOES'
            ? [`${model.id}/${entry.id}`, `${model.id}/${entry.id}-low`]
            : [`${model.id}/${entry.id}`],
      ),
    ]);
    expect(Object.keys(MODEL_LAYERS).sort()).toEqual(expected.sort());
    let bytes = 0;
    for (const id of expected) {
      const file = asset(id);
      expect(existsSync(file), id).toBe(true);
      bytes += statSync(file).size;
      expect(await sharp(readFileSync(file)).metadata(), id).toMatchObject({
        format: 'webp',
        width: 1024,
        height: 1536,
        hasAlpha: true,
      });
    }
    expect(bytes).toBeLessThan(6 * 1024 * 1024);
  }, 30000);

  it('never leaves backdrop colour or an empty picture in a piece', async () => {
    for (const id of Object.keys(MODEL_LAYERS)) {
      const file = asset(id);
      const { data } = await sharp(readFileSync(file))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      let visible = 0;
      let key = 0;
      for (let o = 0; o < data.length; o += 4) {
        if (data[o + 3] < 128) continue;
        visible++;
        const [r, g, b] = [data[o], data[o + 1], data[o + 2]];
        if ((g > 130 && r < 70 && b < 140 && g - b > 50) || (r > 170 && b > 150 && g < 60)) key++;
      }
      // A thin spectacle frame is the smallest piece.
      expect(visible, id).toBeGreaterThan(id.includes('glasses') ? 400 : 1500);
      expect(key, id).toBeLessThan(30);
    }
  }, 60000);

  it('keeps the head identical for one person whichever top is worn', async () => {
    const head = async (id: string) =>
      sharp(readFileSync(asset(id)))
        .flatten({ background: '#808080' })
        .extract({ left: 440, top: 110, width: 144, height: 130 })
        .raw()
        .toBuffer();
    for (const model of DEMO_MODELS) {
      const base = await head(`${model.id}/base`);
      for (const entry of DEMO_ITEMS.filter((value) => value.category === 'TOP')) {
        const worn = await head(`${model.id}/${entry.id}`);
        let sum = 0;
        for (let i = 0; i < base.length; i++) sum += Math.abs(base[i] - worn[i]);
        expect(sum / base.length, `${model.id}/${entry.id}`).toBeLessThan(3);
      }
    }
  }, 30000);

  it('picks variants so waist and shoe collars stay hidden only when something covers them', () => {
    const full = [item('shoes-boots'), item('bottom-denim'), item('top-blue'), item('glasses-dark')];
    const worn = demoModelLayers('stylim-demo:model-2', full)!;
    expect(uri(worn.base)).toBe('model-2/legs-top');
    expect(full.map((entry) => uri(worn.pieces.get(entry.id)))).toEqual([
      'model-2/shoes-boots-low',
      'model-2/bottom-denim',
      'model-2/top-blue',
      'model-2/glasses-dark',
    ]);
    const bare = demoModelLayers('stylim-demo:model-3', [item('shoes-boots'), item('bottom-denim')])!;
    expect(uri(bare.base)).toBe('model-3/base');
    expect(uri(bare.pieces.get('bottom-denim'))).toBe('model-3/bottom-denim-waist');
    const shorts = demoModelLayers(undefined, [
      item('shoes-boots'),
      item('bottom-shorts'),
      item('top-blue'),
    ])!;
    expect(uri(shorts.pieces.get('shoes-boots'))).toBe('model-1/shoes-boots');
  });

  it('leaves personal avatars and personal pieces alone', () => {
    expect(demoModelLayers('data:image/png;base64,personal', [item('top-blue')])).toBeNull();
    expect(demoModelId('stylim-demo:model-9')).toBeNull();
    expect(isDemoAvatarAsset('stylim-demo:model-2')).toBe(true);
    const own = { ...item('top-blue'), id: 'own', preparationKey: 'TOP:local-1' };
    const layers = demoModelLayers(DEMO_AVATAR.assetUrl, [own])!;
    expect(uri(layers.base)).toBe('model-1/base');
    expect(layers.pieces.size).toBe(0);
  });

  it('switches the person in the demo without touching the outfit, credits or wardrobe', () => {
    const store = createAppStore(memory());
    store.getState().selectDemoModel('model-2');
    expect(store.getState().avatar).toBeNull();
    store.getState().enterDemo();
    const before = store.getState();
    store.getState().selectDemoModel('model-3');
    const after = store.getState();
    expect(after.avatar?.assetUrl).toBe('stylim-demo:model-3');
    expect(after.selection).toEqual(before.selection);
    expect(after.credits).toBe(before.credits);
    expect(after.items).toBe(before.items);
    store.setState({ avatar: { ...after.avatar!, assetUrl: 'data:image/png;base64,own' } });
    store.getState().selectDemoModel('model-1');
    expect(store.getState().avatar?.assetUrl).toBe('data:image/png;base64,own');
  });

  it('offers new pieces once to an existing demo wardrobe and respects later removals', () => {
    const store = createAppStore(memory());
    store.getState().enterDemo();
    const added = ['top-white', 'bottom-black-jeans', 'shoes-cream-runner'];
    store.setState({
      demoCatalog: 1,
      items: store.getState().items.filter((entry) => !added.includes(entry.id)),
    });
    store.getState().finishHydration();
    expect(store.getState().items).toHaveLength(18);
    store.setState({ items: store.getState().items.filter((entry) => entry.id !== 'top-white') });
    store.getState().finishHydration();
    expect(store.getState().items).toHaveLength(17);
  });
});
