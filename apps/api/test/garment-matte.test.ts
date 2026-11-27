import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { DEMO_ITEMS } from '@stylim/shared';
import { CANVAS, flattenAvatarForInpaint } from '../src/asset-quality';
import { layerFromMatte, matteFor } from '../src/garment-matte';
import { OpenAIImagesProvider } from '../src/openai-provider';
import type { Category, Item } from '../src/models';

const SKIN = '#bc9374';
const GREEN = 'rgb(0,190,90)';
const svg = (content: string, background = '') =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536">${background}${content}</svg>`,
  );
const png = (content: string, background = '') => sharp(svg(content, background)).png().toBuffer();
const R = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const head = R(452, 122, 120, 215, SKIN);
const shorts = R(372, 760, 280, 140, 'rgb(150,152,158)');
const legs = R(385, 880, 100, 500, SKIN) + R(539, 880, 100, 500, SKIN);
const feet = R(350, 1370, 135, 56, SKIN) + R(539, 1370, 135, 56, SKIN);
const tank = R(372, 335, 280, 430, 'rgb(190,192,198)');
const arms = (shift = 0) => R(290 + shift, 340, 70, 560, SKIN) + R(664 - shift, 340, 70, 560, SKIN);
const person = head + arms() + tank + shorts + legs + feet;
const avatar = () => png(person);
const on = (content: string, background = GREEN) =>
  png(content, `<rect width="1024" height="1536" fill="${background}"/>`);
const shirt = (fill: string) => R(292, 330, 440, 170, fill) + R(374, 330, 276, 460, fill);
const trousers = (fill: string) =>
  R(372, 700, 280, 190, fill) + R(372, 880, 125, 480, fill) + R(527, 880, 125, 480, fill);
const pair = (fill: string) => R(344, 1310, 146, 122, fill) + R(534, 1310, 146, 122, fill);
const worn: Record<'TOP' | 'BOTTOM' | 'SHOES', (fill: string) => string> = {
  // The model drew the arms 12 px closer to the body, as real edits do.
  TOP: (fill) => head + arms(12) + shorts + legs + feet + shirt(fill),
  BOTTOM: (fill) => head + arms() + tank + legs + feet + trousers(fill),
  SHOES: (fill) => head + arms() + tank + shorts + legs + feet + pair(fill),
};
const build = async (category: 'TOP' | 'BOTTOM' | 'SHOES', fill: string) =>
  layerFromMatte(
    await on(worn[category](fill)),
    await on(worn[category]('#ff00ff')),
    await flattenAvatarForInpaint(await avatar()),
    await avatar(),
    category as Category,
  );
const at = async (image: Buffer, x: number, y: number) => {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
};
const item = (category: Category): Item => ({
  ...DEMO_ITEMS.find((entry) => entry.category === category)!,
  userId: 'test-user',
  favorite: false,
});
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 10, 25));
});
afterEach(() => vi.restoreAllMocks());

describe('layers from a recoloured copy', () => {
  it('chooses a matte colour away from each backdrop', () => {
    expect(matteFor([0, 190, 90])).toBe('magenta');
    expect(matteFor([215, 0, 190])).toBe('green');
    expect(matteFor([0, 110, 235])).toBe('green');
  });

  it.each(['#f4f4f4', '#111111', SKIN, 'rgb(190,192,198)', '#6e462d'])(
    'keeps a %s top with its own arms, also when it matches skin or undershirt',
    async (fill) => {
      const { asset, layer, garment } = await build('TOP', fill);
      expect(layer).toMatchObject({ kind: 'upper-body' });
      expect((await at(asset, 512, 600))[3]).toBe(255);
      expect((await at(asset, 380, 700))[3]).toBeGreaterThan(200);
      expect((await at(asset, 330, 700))[3]).toBe(255); // the arm that wears it
      expect((await at(asset, 512, 1100))[3]).toBe(0); // legs stay with the avatar
      expect((await at(asset, 430, 1000))[3]).toBe(0);
      expect((await at(asset, 512, 830))[3]).toBe(0); // shorts are not part of the top
      expect((await at(asset, 512, 180))[3]).toBe(255);
      expect((await at(garment, 512, 180))[3]).toBe(0); // wardrobe picture has no face
      expect((await at(garment, 512, 600))[3]).toBe(255);
    },
    20000,
  );

  it('reports where the hem, hips and hands are so the parts join', async () => {
    const { layer } = await build('TOP', '#1e285a');
    if (layer.kind !== 'upper-body') throw new Error('upper-body expected');
    expect(Math.abs(layer.hem - 789)).toBeLessThanOrEqual(3);
    expect(Math.abs(layer.left - 374)).toBeLessThanOrEqual(4);
    expect(Math.abs(layer.right - 649)).toBeLessThanOrEqual(4);
    expect(layer.handEnd).toBeGreaterThanOrEqual(898);
    expect(layer.hipLeft).toBeGreaterThan(360);
  });

  it.each(['#1e285a', SKIN, '#e8dcc2'])('keeps %s trousers without hands or feet', async (fill) => {
    const { asset, layer } = await build('BOTTOM', fill);
    expect(layer).toMatchObject({ kind: 'bottom', long: true });
    expect((await at(asset, 430, 1100))[3]).toBe(255);
    expect((await at(asset, 512, 1100))[3]).toBe(0);
    expect((await at(asset, 320, 800))[3]).toBe(0);
    expect((await at(asset, 430, 1410))[3]).toBe(0);
  });

  it.each(['#1e285a', '#6e462d', '#ead9b2'])('keeps both %s shoes', async (fill) => {
    const { asset, layer } = await build('SHOES', fill);
    expect(layer.kind).toBe('shoes');
    expect((await at(asset, 420, 1400))[3]).toBe(255);
    expect((await at(asset, 600, 1400))[3]).toBe(255);
    expect((await at(asset, 512, 1400))[3]).toBe(0);
  });

  it('refuses a missing, shifted or replaced picture instead of guessing', async () => {
    const baseline = await flattenAvatarForInpaint(await avatar());
    const dressed = await on(worn.TOP('#111'));
    const run = async (matte: Buffer, picture = dressed) =>
      layerFromMatte(picture, matte, baseline, await avatar(), 'TOP');
    await expect(run(dressed)).rejects.toThrow('maskesi boş');
    await expect(
      run(await on(`<g transform="translate(60 0)">${worn.TOP('#ff00ff')}</g>`)),
    ).rejects.toThrow();
    await expect(run(await on(worn.TOP('#ff00ff'), '#ffffff'))).rejects.toThrow('arka planı değişmiş');
    const half = `${worn.TOP('#111')}${R(512, 500, 150, 300, '#ff00ff')}`;
    await expect(run(await on(half))).rejects.toThrow();
    await expect(layerFromMatte(dressed, dressed, baseline, await avatar(), 'GLASSES')).rejects.toThrow(
      'Gözlük',
    );
  });
});

describe('two-request provider strategy', () => {
  const reply = (image: Buffer) =>
    new Response(JSON.stringify({ data: [{ b64_json: image.toString('base64') }] }));
  const prepare = async (fetcher: typeof fetch) =>
    new OpenAIImagesProvider({ apiKey: 'synthetic-key', garmentStrategy: 'matte', fetcher }).processGarment(
      item('TOP'),
      await png(R(200, 200, 600, 700, '#1e285a')),
      { requestId: 'job-1', avatarAsset: { data: await avatar(), mimeType: 'image/png' } },
    );

  it('sends exactly a masked edit and an unmasked recolouring, and returns layer data', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply(await on(worn.TOP('#1e285a'))))
      .mockResolvedValueOnce(reply(await on(worn.TOP('#ff00ff'))));
    const result = await prepare(fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [first, second] = fetcher.mock.calls.map(([, init]) => init!.body as FormData);
    expect(first.has('mask')).toBe(true);
    expect(first.getAll('image[]')).toHaveLength(2);
    expect(second.has('mask')).toBe(false);
    expect(second.getAll('image[]')).toHaveLength(1);
    expect(second.get('background')).toBe('opaque');
    expect(String(second.get('prompt'))).toContain('Recolor ONLY the upper-body garment');
    const ids = fetcher.mock.calls.map(([, init]) => new Headers(init!.headers).get('X-Client-Request-Id'));
    expect(ids).toEqual(['job-1', 'job-1-matte']);
    expect(result.layer).toMatchObject({ kind: 'upper-body' });
    expect(await sharp(result.asset.data).metadata()).toMatchObject({ ...CANVAS, hasAlpha: true });
    expect(await sharp(result.thumbnail.data).metadata()).toMatchObject({ width: 320, height: 400 });
  }, 20000);

  it('keeps the paid first picture by separating colours when the second request fails', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(reply(await on(worn.TOP('#1e285a'))))
      .mockResolvedValueOnce(new Response('busy', { status: 500 }));
    const result = await prepare(fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(result.layer).toBeUndefined();
    expect((await at(result.asset.data, 512, 600))[3]).toBe(255);
  }, 20000);

  it('does not send the second request when the first is refused', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('no', { status: 400 }));
    await expect(prepare(fetcher)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
