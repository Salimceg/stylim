import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { DEMO_ITEMS } from '@stylim/shared';
import {
  CANVAS,
  categoryEditMask,
  chooseInpaintBackdrop,
  extractGarmentLayer,
  flattenAvatarForInpaint,
  INPAINT_BACKDROPS,
  LAYER_REGIONS,
} from '../src/asset-quality';
import { OpenAIImagesProvider, selectGarmentStrategy } from '../src/openai-provider';
import { createProvider } from '../src/provider-config';
import type { Item } from '../src/models';

const top: Item = { ...DEMO_ITEMS.find((i) => i.category === 'TOP')!, userId: 'test-user', favorite: false };
const glasses: Item = {
  ...DEMO_ITEMS.find((i) => i.category === 'GLASSES')!,
  userId: 'test-user',
  favorite: false,
};
const svg = (content: string, background = '') =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536">${background}${content}</svg>`,
  );
// Avatar: torso plus two arms hanging inside the TOP region (x 235..789, y 310..909).
const body =
  '<rect x="410" y="122" width="204" height="1300" fill="#bc9374"/>' +
  '<rect x="330" y="400" width="60" height="520" fill="#bc9374"/>' +
  '<rect x="634" y="400" width="60" height="520" fill="#bc9374"/>';
const avatarPng = () => sharp(svg(body)).png().toBuffer();
// Dressed: a black shirt between the arms, arms kept in front, plus a stray change outside the region.
const dressedPng = () =>
  sharp(
    svg(
      '<rect x="395" y="380" width="234" height="500" fill="#111"/>' +
        '<rect x="330" y="400" width="60" height="520" fill="#bc9374"/>' +
        '<rect x="634" y="400" width="60" height="520" fill="#bc9374"/>' +
        '<rect x="20" y="20" width="80" height="80" fill="#f00"/>',
      `<rect width="1024" height="1536" fill="rgb(0,190,90)"/>${body}`,
    ),
  )
    .png()
    .toBuffer();
const alphaAt = async (png: Buffer, x: number, y: number) => {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return data[(y * info.width + x) * 4 + 3];
};

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 10, 20));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('inpainting garment strategy', () => {
  it('builds a mask that is transparent only inside the category region', async () => {
    const mask = await categoryEditMask('TOP');
    const r = LAYER_REGIONS.TOP;
    expect(await sharp(mask).metadata()).toMatchObject({ ...CANVAS, hasAlpha: true, format: 'png' });
    expect(await alphaAt(mask, r.x + 10, r.y + 10)).toBe(0);
    expect(await alphaAt(mask, r.x + r.width - 1, r.y + r.height - 1)).toBe(0);
    expect(await alphaAt(mask, 10, 10)).toBe(255);
    expect(await alphaAt(mask, r.x - 1, r.y + 10)).toBe(255);
    expect(await alphaAt(mask, r.x + 10, r.y + r.height)).toBe(255);
  });

  it('extracts only the changed garment pixels inside the region and keeps the arms transparent', async () => {
    const baseline = await flattenAvatarForInpaint(await avatarPng());
    expect((await sharp(baseline).metadata()).hasAlpha).toBe(false);
    const layer = await extractGarmentLayer(await dressedPng(), baseline, 'TOP');
    expect(await alphaAt(layer, 512, 600)).toBe(255); // shirt
    expect(await alphaAt(layer, 360, 600)).toBe(0); // left arm, unchanged
    expect(await alphaAt(layer, 664, 600)).toBe(0); // right arm, unchanged
    expect(await alphaAt(layer, 60, 60)).toBe(0); // stray change outside the region is clipped
    expect(await alphaAt(layer, 512, 1200)).toBe(0); // legs untouched
  });

  it('drops redrawn skin and revealed backdrop inside the region', async () => {
    const baseline = await flattenAvatarForInpaint(await avatarPng());
    // The model shifted an arm (backdrop now where skin was) and painted thighs over the old area.
    const dressed = await sharp(
      svg(
        '<rect x="395" y="380" width="234" height="400" fill="#111"/>' +
          '<rect x="410" y="780" width="204" height="120" fill="#c99a7a"/>' +
          '<rect x="330" y="400" width="60" height="520" fill="rgb(0,190,90)"/>' +
          '<rect x="300" y="400" width="30" height="520" fill="#a87a60"/>',
        `<rect width="1024" height="1536" fill="rgb(0,190,90)"/>${body}`,
      ),
    )
      .png()
      .toBuffer();
    const layer = await extractGarmentLayer(dressed, baseline, 'TOP');
    expect(await alphaAt(layer, 512, 600)).toBe(255); // shirt kept
    expect(await alphaAt(layer, 512, 840)).toBe(0); // redrawn thigh skin (lighter shade) dropped
    expect(await alphaAt(layer, 360, 600)).toBe(0); // revealed backdrop dropped
    expect(await alphaAt(layer, 315, 600)).toBe(0); // shifted arm skin (darker shade) dropped
  });

  it('keeps light, skin-coloured and backdrop-coloured print inside the garment opaque', async () => {
    const tank = '<rect x="410" y="400" width="204" height="380" fill="rgb(214,214,216)"/>';
    const baseline = await flattenAvatarForInpaint(
      await sharp(svg(body + tank))
        .png()
        .toBuffer(),
    );
    const colours = ['rgb(214,214,216)', 'rgb(0,190,90)', '#bc9374', '#ffffff'];
    const prints = colours
      .map((fill, k) => `<rect x="450" y="${450 + k * 80}" width="100" height="50" fill="${fill}"/>`)
      .join('');
    const dressed = await sharp(
      svg(
        `<rect x="395" y="380" width="234" height="450" fill="#111"/>${prints}` +
          '<rect x="440" y="870" width="30" height="20" fill="#5a3018"/>',
        `<rect width="1024" height="1536" fill="rgb(0,190,90)"/>${body}${tank}`,
      ),
    )
      .png()
      .toBuffer();
    const layer = await extractGarmentLayer(dressed, baseline, 'TOP');
    for (const k of colours.keys()) expect(await alphaAt(layer, 500, 475 + k * 80)).toBe(255);
    expect(await alphaAt(layer, 455, 880)).toBe(0); // detached shadowed-skin speck below the hem
  });

  const wearing = (shirt: string, extra = '', backdrop = 'rgb(0,190,90)') =>
    sharp(
      svg(
        `<rect x="395" y="380" width="234" height="450" fill="${shirt}"/>${extra}`,
        `<rect width="1024" height="1536" fill="${backdrop}"/>${body}`,
      ),
    )
      .png()
      .toBuffer();

  it.each(['#f5f5f5', 'rgb(228,228,228)', 'rgb(214,214,216)', '#be1e28', '#1e285a'])(
    'extracts a whole %s shirt to its edges without backdrop colour spill',
    async (shirt) => {
      const baseline = await flattenAvatarForInpaint(await avatarPng());
      const layer = await extractGarmentLayer(await wearing(shirt), baseline, 'TOP');
      for (const [x, y] of [
        [400, 390],
        [624, 390],
        [400, 820],
        [624, 820],
        [512, 600],
      ])
        expect(await alphaAt(layer, x, y)).toBe(255);
      expect(await alphaAt(layer, 360, 600)).toBe(0);
      const { data } = await sharp(layer).raw().toBuffer({ resolveWithObject: true });
      const edge = (820 * CANVAS.width + 395) * 4;
      const inner = (600 * CANVAS.width + 512) * 4;
      for (let c = 0; c < 3; c++) expect(Math.abs(data[edge + c] - data[inner + c])).toBeLessThan(6);
    },
  );

  it.each(['#bc9374', '#cdaf91', '#6e462d'])(
    'refuses a skin-hued %s shirt it cannot separate',
    async (shirt) => {
      const baseline = await flattenAvatarForInpaint(await avatarPng());
      await expect(extractGarmentLayer(await wearing(shirt), baseline, 'TOP')).rejects.toThrow('ten rengine');
    },
  );

  it('refuses a partly lost shirt and a replaced backdrop instead of returning a damaged layer', async () => {
    const baseline = await flattenAvatarForInpaint(await avatarPng());
    const lost = '<rect x="512" y="500" width="140" height="340" fill="rgb(0,190,90)"/>';
    await expect(extractGarmentLayer(await wearing('#111', lost), baseline, 'TOP')).rejects.toThrow('eksik');
    await expect(extractGarmentLayer(await wearing('#111', '', '#ffffff'), baseline, 'TOP')).rejects.toThrow(
      'arka planı değişmiş',
    );
  });

  describe('undergarments redrawn below a top', () => {
    const photoOf = (...fills: string[]) =>
      sharp(
        svg(
          fills
            .map((fill, k) => `<rect x="200" y="${300 + k * 300}" width="600" height="300" fill="${fill}"/>`)
            .join(''),
          '<rect width="1024" height="1536" fill="#dddddd"/>',
        ),
      )
        .png()
        .toBuffer();
    const shorts = (fill: string) =>
      `<rect x="395" y="760" width="112" height="100" fill="${fill}"/><rect x="517" y="760" width="112" height="100" fill="${fill}"/><rect x="395" y="760" width="234" height="40" fill="${fill}"/>`;
    const shirtOver = (fill: string, under: string) =>
      sharp(
        svg(
          `${under}<rect x="395" y="380" width="234" height="380" fill="${fill}"/>`,
          `<rect width="1024" height="1536" fill="rgb(0,190,90)"/>${body.replace('<rect x="410" y="122" width="204" height="1300" fill="#bc9374"/>', '<rect x="410" y="122" width="204" height="700" fill="#bc9374"/><rect x="410" y="800" width="97" height="620" fill="#bc9374"/><rect x="517" y="800" width="97" height="620" fill="#bc9374"/>')}`,
        ),
      )
        .png()
        .toBuffer();
    const extract = async (dressed: Buffer, photo: Buffer) =>
      extractGarmentLayer(dressed, await flattenAvatarForInpaint(await avatarPng()), 'TOP', photo);

    it('cuts shorts whose colour is not in the garment photo at the hem', async () => {
      const layer = await extract(await shirtOver('#f4f4f4', shorts('#111')), await photoOf('#f4f4f4'));
      expect(await alphaAt(layer, 450, 740)).toBe(255);
      expect(await alphaAt(layer, 450, 775)).toBe(0);
      expect(await alphaAt(layer, 450, 840)).toBe(0);
    });

    it('keeps a two-tone hem that the garment photo contains', async () => {
      const layer = await extract(
        await shirtOver('#f4f4f4', '<rect x="395" y="760" width="234" height="80" fill="#1e285a"/>'),
        await photoOf('#f4f4f4', '#1e285a'),
      );
      expect(await alphaAt(layer, 450, 800)).toBe(255);
    });

    it('keeps a long plain top and horizontal stripes', async () => {
      const long = await extract(
        await shirtOver('#f4f4f4', '<rect x="395" y="760" width="234" height="120" fill="#f4f4f4"/>'),
        await photoOf('#f4f4f4'),
      );
      expect(await alphaAt(long, 512, 860)).toBe(255);
      const stripes = [620, 680, 740, 800]
        .map((y) => `<rect x="395" y="${y}" width="234" height="30" fill="#be1e28"/>`)
        .join('');
      const striped = await extract(
        await shirtOver(
          '#f4f4f4',
          `<rect x="395" y="760" width="234" height="90" fill="#f4f4f4"/>${stripes}`,
        ),
        await photoOf('#f4f4f4', '#be1e28'),
      );
      expect(await alphaAt(striped, 450, 810)).toBe(255);
    });

    it('refuses same-coloured shorts it cannot tell from the shirt', async () => {
      await expect(
        extract(await shirtOver('#111111', shorts('#111111')), await photoOf('#111111')),
      ).rejects.toThrow('alt giysi');
    });
  });

  describe('trousers', () => {
    const hands =
      '<rect x="316" y="560" width="50" height="360" fill="#bc9374"/><rect x="658" y="560" width="50" height="360" fill="#bc9374"/>';
    const person =
      '<rect x="410" y="122" width="204" height="640" fill="rgb(214,214,216)"/>' +
      '<rect x="385" y="740" width="254" height="150" fill="rgb(190,190,192)"/>' +
      '<rect x="385" y="880" width="100" height="540" fill="#bc9374"/><rect x="539" y="880" width="100" height="540" fill="#bc9374"/>' +
      hands;
    const legs = (fill: string) =>
      `<rect x="378" y="740" width="268" height="150" fill="${fill}"/><rect x="378" y="880" width="115" height="500" fill="${fill}"/><rect x="531" y="880" width="115" height="500" fill="${fill}"/>`;
    const scene = (extra: string) =>
      sharp(svg(extra, `<rect width="1024" height="1536" fill="rgb(0,190,90)"/>${person}`))
        .png()
        .toBuffer();
    const photo = (fill: string) =>
      sharp(
        svg(
          `<rect x="200" y="200" width="600" height="1100" fill="${fill}"/>`,
          '<rect width="1024" height="1536" fill="#fff"/>',
        ),
      )
        .png()
        .toBuffer();
    const run = async (extra: string, fill: string) =>
      extractGarmentLayer(
        await scene(extra),
        await flattenAvatarForInpaint(await sharp(svg(person)).png().toBuffer()),
        'BOTTOM',
        await photo(fill),
      );

    it.each(['#1e285a', '#111111', '#f4f4f4'])(
      'extracts %s trousers without hands, feet or leg gap',
      async (fill) => {
        const layer = await run(legs(fill), fill);
        for (const [x, y] of [
          [430, 1100],
          [590, 1100],
          [512, 800],
          [382, 900],
        ])
          expect(await alphaAt(layer, x, y)).toBe(255);
        for (const [x, y] of [
          [340, 800],
          [512, 1100],
          [430, 1405],
          [512, 700],
        ])
          expect(await alphaAt(layer, x, y)).toBe(0);
      },
    );

    it('covers a sliver of the fixed leg in fabric colour without touching the hands', async () => {
      // The model moved the right leg 10 px inwards; the avatar's leg would show beside the trousers.
      const shifted = `${legs('#1e285a')}<rect x="629" y="880" width="30" height="500" fill="rgb(0,190,90)"/>`;
      const layer = await run(shifted, '#1e285a');
      const { data } = await sharp(layer).raw().toBuffer({ resolveWithObject: true });
      const at = (1100 * CANVAS.width + 635) * 4;
      expect(data[at + 3]).toBeGreaterThan(200);
      expect(data[at + 1]).toBeLessThan(80); // navy, not backdrop green
      expect(await alphaAt(layer, 340, 800)).toBe(0);
      expect(await alphaAt(layer, 680, 800)).toBe(0);
    });

    it('refuses a leg left widely exposed and a waistband cut by the region', async () => {
      const exposed =
        `${legs('#1e285a')}<rect x="378" y="900" width="45" height="480" fill="rgb(0,190,90)"/>` +
        '<rect x="601" y="900" width="45" height="480" fill="rgb(0,190,90)"/>';
      await expect(run(exposed, '#1e285a')).rejects.toThrow('bacaklarını örtmüyor');
      const high = `${legs('#1e285a')}<rect x="400" y="600" width="224" height="160" fill="#1e285a"/>`;
      await expect(run(high, '#1e285a')).rejects.toThrow('bel kısmı');
    });

    it('refuses skin-hued, one-legged and contaminated trousers', async () => {
      await expect(run(legs('#6e462d'), '#6e462d')).rejects.toThrow('ten rengine');
      const oneLeg = `${legs('#1e285a')}<rect x="520" y="895" width="140" height="500" fill="rgb(0,190,90)"/>`;
      await expect(run(oneLeg, '#1e285a')).rejects.toThrow('eksik');
      const shoes =
        '<rect x="378" y="1340" width="115" height="80" fill="#be1e28"/><rect x="531" y="1340" width="115" height="80" fill="#be1e28"/>';
      await expect(run(legs('#1e285a') + shoes, '#1e285a')).rejects.toThrow('başka bir parça');
    });
  });

  describe('shoes', () => {
    const legs =
      '<rect x="370" y="900" width="74" height="450" fill="#bc9374"/><rect x="579" y="900" width="74" height="450" fill="#bc9374"/>';
    const feet =
      '<rect x="340" y="1340" width="75" height="86" fill="#bc9374"/><rect x="610" y="1340" width="75" height="86" fill="#bc9374"/>';
    const person = '<rect x="410" y="122" width="204" height="800" fill="rgb(214,214,216)"/>' + legs;
    const pair = (fill: string, shift = 0) =>
      `<rect x="${332 + shift}" y="1300" width="94" height="${140 - shift}" fill="${fill}"/><rect x="${600 - shift}" y="1300" width="94" height="${140 - shift}" fill="${fill}"/>`;
    const run = async (extra: string, fill: string, second = fill) =>
      extractGarmentLayer(
        await sharp(svg(extra, `<rect width="1024" height="1536" fill="rgb(0,190,90)"/>${person}`))
          .png()
          .toBuffer(),
        await flattenAvatarForInpaint(
          await sharp(svg(person + feet))
            .png()
            .toBuffer(),
        ),
        'SHOES',
        await sharp(
          svg(
            `<rect x="200" y="400" width="600" height="600" fill="${fill}"/><rect x="200" y="1000" width="600" height="300" fill="${second}"/>`,
            '<rect width="1024" height="1536" fill="#fff"/>',
          ),
        )
          .png()
          .toBuffer(),
      );

    it.each(['#1e285a', '#111111', '#f4f4f4'])(
      'keeps both %s shoes and leaves the legs out',
      async (fill) => {
        const layer = await run(pair(fill), fill);
        expect(await alphaAt(layer, 380, 1400)).toBe(255);
        expect(await alphaAt(layer, 650, 1400)).toBe(255);
        expect(await alphaAt(layer, 400, 1260)).toBe(0);
        expect(await alphaAt(layer, 512, 1400)).toBe(0);
      },
    );

    it('covers toes left beside a shifted shoe in shoe colour, and refuses larger gaps', async () => {
      const layer = await run(pair('#1e285a', 18), '#1e285a');
      const { data } = await sharp(layer).raw().toBuffer({ resolveWithObject: true });
      const at = (1400 * CANVAS.width + 345) * 4;
      expect(data[at + 3]).toBeGreaterThan(200);
      expect(data[at + 1]).toBeLessThan(80); // navy, not backdrop green or skin
      await expect(run(pair('#1e285a', 45), '#1e285a')).rejects.toThrow('ayaklarını örtmüyor');
    });

    it('keeps a cream sole close to skin and drops the contact shadow', async () => {
      const cream = '#ead9b2';
      const soles =
        `<rect x="332" y="1400" width="94" height="40" fill="${cream}"/><rect x="600" y="1400" width="94" height="40" fill="${cream}"/>` +
        '<rect x="332" y="1440" width="94" height="14" fill="rgb(0,95,45)"/><rect x="600" y="1440" width="94" height="14" fill="rgb(0,95,45)"/>';
      const layer = await run(pair('#55535a') + soles, cream, '#55535a');
      for (const x of [340, 418, 608, 686]) expect(await alphaAt(layer, x, 1430)).toBe(255);
      expect(await alphaAt(layer, 380, 1450)).toBe(0);
    });

    it('refuses open shoes and a detached part that cleaning would lose', async () => {
      const toes =
        '<rect x="360" y="1390" width="28" height="40" fill="#bc9374"/><rect x="630" y="1390" width="28" height="40" fill="#bc9374"/>';
      await expect(run(pair('#1e285a') + toes, '#1e285a')).rejects.toThrow('açıkta bırakan');
      const loose = '<rect x="470" y="1330" width="60" height="60" fill="#1e285a"/>';
      await expect(run(pair('#1e285a') + loose, '#1e285a')).rejects.toThrow('parçası ayıklamada kayboldu');
    });

    it('refuses a single, clipped or skin-hued shoe and added socks', async () => {
      const one = '<rect x="332" y="1300" width="94" height="140" fill="#111"/>';
      await expect(run(one, '#111')).rejects.toThrow('iki teki');
      const wide =
        '<rect x="250" y="1300" width="180" height="140" fill="#111"/><rect x="596" y="1300" width="180" height="140" fill="#111"/>';
      await expect(run(wide, '#111')).rejects.toThrow('alan sınırında');
      await expect(run(pair('#6e462d'), '#6e462d')).rejects.toThrow('ten rengine');
      const socks =
        '<rect x="368" y="1245" width="78" height="60" fill="#be1e78"/><rect x="577" y="1245" width="78" height="60" fill="#be1e78"/>';
      await expect(run(socks + pair('#1e285a'), '#1e285a')).rejects.toThrow('başka bir parça');
    });
  });

  describe('tops on a body the model redrew slimmer', () => {
    const legs =
      '<rect x="385" y="880" width="100" height="540" fill="#bc9374"/><rect x="539" y="880" width="100" height="540" fill="#bc9374"/>';
    const shorts = '<rect x="372" y="760" width="280" height="140" fill="rgb(150,152,158)"/>';
    const tank = '<rect x="372" y="335" width="280" height="430" fill="rgb(190,192,198)"/>';
    const arms = (gap: number) =>
      `<rect x="${290 + gap}" y="340" width="80" height="520" fill="#bc9374"/><rect x="${654 - gap}" y="340" width="80" height="520" fill="#bc9374"/>`;
    const head = '<rect x="452" y="122" width="120" height="215" fill="#bc9374"/>';
    const neck = '<rect x="452" y="330" width="120" height="70" fill="#bc9374"/>';
    const person = head + arms(0) + tank + neck + shorts + legs;
    const shirt = (slim: number, fill: string, mark = '') =>
      `<rect x="${284 + slim}" y="${330 + slim / 2}" width="${456 - 2 * slim}" height="170" fill="${fill}"/><rect x="${366 + slim}" y="${330 + slim / 2}" width="${292 - 2 * slim}" height="460" fill="${fill}"/>${mark}`;
    const run = async (slim: number, fill: string, options: { mark?: string; photo?: string } = {}) =>
      extractGarmentLayer(
        await sharp(
          svg(
            head + arms(slim) + shorts + legs + shirt(slim, fill, options.mark),
            '<rect width="1024" height="1536" fill="rgb(0,190,90)"/>',
          ),
        )
          .png()
          .toBuffer(),
        await flattenAvatarForInpaint(await sharp(svg(person)).png().toBuffer()),
        'TOP',
        await sharp(
          svg(
            `<rect x="200" y="300" width="600" height="600" fill="${fill}"/>`,
            `<rect width="1024" height="1536" fill="${options.photo ?? '#fff'}"/>`,
          ),
        )
          .png()
          .toBuffer(),
      );

    it.each([0, 14, 24])(
      'hides shoulders, upper arms and undershirt when drawn %i px slimmer',
      async (slim) => {
        const layer = await run(slim, '#f4f4f4');
        for (const [x, y] of [
          [300, 420],
          [724, 420],
          [376, 640],
          [648, 640],
          [390, 345],
          [634, 345],
        ])
          expect(await alphaAt(layer, x, y)).toBeGreaterThan(200);
        expect(await alphaAt(layer, 320, 700)).toBe(0); // bare forearm stays uncovered
      },
    );

    it('does not move a print in the middle while fitting the sides', async () => {
      const mark = '<rect x="470" y="450" width="84" height="84" fill="#be1e28"/>';
      const { data } = await sharp(await run(24, '#f4f4f4', { mark }))
        .raw()
        .toBuffer({ resolveWithObject: true });
      const red = (x: number, y: number) => data[(y * CANVAS.width + x) * 4 + 1] < 90;
      expect([red(472, 490), red(551, 490), red(466, 490), red(558, 490)]).toEqual([
        true,
        true,
        false,
        false,
      ]);
    });

    it('accepts a sleeveless top and leaves the arms bare', async () => {
      const vest = '<rect x="364" y="330" width="296" height="460" fill="#1e285a"/>';
      const layer = await extractGarmentLayer(
        await sharp(
          svg(
            head + arms(0) + shorts + legs + vest,
            '<rect width="1024" height="1536" fill="rgb(0,190,90)"/>',
          ),
        )
          .png()
          .toBuffer(),
        await flattenAvatarForInpaint(await sharp(svg(person)).png().toBuffer()),
        'TOP',
        await sharp(
          svg(
            '<rect x="200" y="300" width="600" height="600" fill="#1e285a"/>',
            '<rect width="1024" height="1536" fill="#fff"/>',
          ),
        )
          .png()
          .toBuffer(),
      );
      expect(await alphaAt(layer, 512, 600)).toBe(255);
      expect(await alphaAt(layer, 310, 500)).toBe(0);
      expect(await alphaAt(layer, 714, 500)).toBe(0);
    });

    it('refuses a top far too narrow for the avatar', async () => {
      await expect(run(60, '#f4f4f4')).rejects.toThrow('örtmüyor');
    });

    it('keeps an undershirt-coloured top whole and cuts unchanged shorts even if their colour is in the photo', async () => {
      const layer = await run(14, 'rgb(190,192,198)', { photo: 'rgb(150,152,158)' });
      for (const [x, y] of [
        [376, 640],
        [648, 640],
        [512, 700],
      ])
        expect(await alphaAt(layer, x, y)).toBeGreaterThan(200);
      expect(await alphaAt(layer, 512, 850)).toBe(0);
    });
  });

  it('chooses a backdrop away from the garment photo colours', async () => {
    const photo = (fill: string) =>
      sharp(svg(`<rect x="200" y="300" width="600" height="900" fill="${fill}"/>`))
        .png()
        .toBuffer();
    expect(await chooseInpaintBackdrop(await photo('#111'))).toEqual(INPAINT_BACKDROPS[0]);
    expect(await chooseInpaintBackdrop(await photo('rgb(0,180,85)'))).not.toEqual(INPAINT_BACKDROPS[0]);
  });

  it('sends one opaque masked edit for TOP and returns a validated transparent layer', async () => {
    const dressed = await dressedPng();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: dressed.toString('base64') }] })));
    const provider = new OpenAIImagesProvider({
      apiKey: 'synthetic-key',
      garmentStrategy: 'inpaint',
      fetcher,
    });
    const result = await provider.processGarment(top, await avatarPng(), {
      requestId: 'inpaint-test',
      avatarAsset: { data: await avatarPng(), mimeType: 'image/png' },
    });
    expect(fetcher).toHaveBeenCalledOnce();
    const form = fetcher.mock.calls[0][1]!.body as FormData;
    expect(form.get('background')).toBe('opaque');
    expect(form.get('model')).toBe('gpt-image-2.5-sunburst');
    expect(form.getAll('image[]')).toHaveLength(2);
    const mask = form.get('mask') as File;
    expect(mask).toBeInstanceOf(Blob);
    expect(await sharp(Buffer.from(await mask.arrayBuffer())).metadata()).toMatchObject(CANVAS);
    expect(String(form.get('prompt'))).toContain('Arms and hands stay in front of the garment body');
    expect(String(form.get('prompt'))).not.toContain('synthetic-key');
    expect(await alphaAt(result.asset.data, 512, 600)).toBe(255);
    expect(await alphaAt(result.asset.data, 360, 600)).toBe(0);
    expect(await sharp(result.thumbnail.data).metadata()).toMatchObject({ width: 320, height: 400 });
  });

  it('keeps the transparent layer request for categories without inpainting support and by default', async () => {
    const frame = await sharp(svg('<rect x="420" y="225" width="184" height="40" fill="#222"/>'))
      .png()
      .toBuffer();
    const respond = () =>
      vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: frame.toString('base64') }] })));
    const avatarAsset = { data: await avatarPng(), mimeType: 'image/png' as const };
    for (const garmentStrategy of ['inpaint', undefined] as const) {
      const fetcher = respond();
      await new OpenAIImagesProvider({ apiKey: 'synthetic-key', garmentStrategy, fetcher }).processGarment(
        glasses,
        frame,
        { requestId: 'layer-test', avatarAsset },
      );
      const form = fetcher.mock.calls[0][1]!.body as FormData;
      expect(form.get('background')).toBe('transparent');
      expect(form.has('mask')).toBe(false);
    }
  });

  it('parses the strategy setting and rejects unknown values before any request', () => {
    expect(selectGarmentStrategy()).toBe('layer');
    expect(selectGarmentStrategy('inpaint')).toBe('inpaint');
    expect(() => selectGarmentStrategy('typo-secret-canary')).toThrow('OPENAI_GARMENT_STRATEGY');
    expect(() =>
      createProvider({ AI_PROVIDER: 'openai', OPENAI_API_KEY: 'k', OPENAI_GARMENT_STRATEGY: 'x' }),
    ).toThrow('OPENAI_GARMENT_STRATEGY');
    expect(() =>
      createProvider({ AI_PROVIDER: 'openai', OPENAI_API_KEY: 'k', OPENAI_GARMENT_STRATEGY: 'inpaint' }),
    ).not.toThrow();
  });
});
