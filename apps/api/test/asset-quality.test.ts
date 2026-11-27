import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  AssetQualityError,
  CANONICAL_AVATAR_BOX,
  CANVAS,
  fitAvatarToCanonical,
  validatePreparedPng,
} from '../src/asset-quality';

const top = '<rect x="400" y="400" width="230" height="370" fill="#567856"/>';
const avatar = '<rect x="390" y="125" width="244" height="1300" fill="#bc9374"/>';
const svg = (content: string) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1536">${content}</svg>`);
const png = (content: string) => sharp(svg(content)).png().toBuffer();

describe('prepared asset structural quality', () => {
  it('rejects a nearly invisible garment and avatar despite sufficient nonzero pixel coverage', async () => {
    await expect(validatePreparedPng(await png(`<g opacity="0.1">${top}</g>`), 'TOP')).rejects.toThrow(
      'çok silik',
    );
    await expect(validatePreparedPng(await png(`<g opacity="0.1">${avatar}</g>`))).rejects.toThrow(
      'çok silik',
    );
  });

  it('does not let a few opaque pixels make a faint garment valid', async () => {
    const faint = `<g opacity="0.1">${top}</g><rect x="450" y="450" width="2" height="2" fill="black"/>`;
    await expect(validatePreparedPng(await png(faint), 'TOP')).rejects.toThrow('çok silik');
  });

  it('preserves translucent lenses when the glasses have a visible frame', async () => {
    const glasses = [
      '<rect x="410" y="220" width="204" height="45" fill="#555" opacity="0.1"/>',
      '<rect x="410" y="220" width="204" height="2" fill="black"/>',
    ].join('');
    const result = await validatePreparedPng(await png(glasses), 'GLASSES');
    const { data, info } = await sharp(result.data).raw().toBuffer({ resolveWithObject: true });
    expect(data[(240 * info.width + 450) * 4 + 3]).toBe(25);
    expect(data[(220 * info.width + 450) * 4 + 3]).toBe(255);
  });

  it('rejects faint haze covering the entire avatar background', async () => {
    const haze = '<rect width="1024" height="1536" fill="white" opacity="0.09"/>';
    await expect(validatePreparedPng(await png(haze + avatar))).rejects.toThrow('arka plan');
  });

  it('allows a transparent avatar with soft antialiased edges', async () => {
    const softEdge = '<rect x="388" y="123" width="248" height="1304" fill="#bc9374" opacity="0.05"/>';
    const result = await validatePreparedPng(await png(softEdge + avatar));
    const { data } = await sharp(result.data).raw().toBuffer({ resolveWithObject: true });
    expect(data[3]).toBe(0);
    expect(data[(124 * CANVAS.width + 389) * 4 + 3]).toBeGreaterThan(0);
  });

  it('checks minimum coverage after discarding out-of-region pixels', async () => {
    // 6,290 retained pixels plus two outside would meet the old 6,292-pixel threshold.
    const marginal = [
      '<rect x="205" y="350" width="85" height="74" fill="black"/>',
      '<rect x="204" y="350" width="1" height="2" fill="black"/>',
    ].join('');
    await expect(validatePreparedPng(await png(marginal), 'TOP')).rejects.toThrow('Görsel boş');
  });

  it('normalizes grayscale alpha PNG pixels before scanning and preserves their alpha', async () => {
    const input = await sharp(svg(top)).toColourspace('b-w').png().toBuffer();
    expect((await sharp(input).metadata()).channels).toBe(2);
    const result = await validatePreparedPng(input, 'TOP');
    const { data, info } = await sharp(result.data).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(4);
    expect(data[3]).toBe(0);
    expect(data[(450 * info.width + 450) * 4 + 3]).toBe(255);
  });

  it('accepts transparent WebP and returns a canonical PNG', async () => {
    const input = await sharp(svg(top)).webp({ lossless: true }).toBuffer();
    const result = await validatePreparedPng(input, 'TOP');
    expect(result.mimeType).toBe('image/png');
    expect(await sharp(result.data).metadata()).toMatchObject({ ...CANVAS, format: 'png', hasAlpha: true });
  });

  it('rejects unsupported raster formats with a typed, useful format error', async () => {
    const input = await sharp(svg(top)).jpeg().toBuffer();
    await expect(validatePreparedPng(input, 'TOP')).rejects.toThrow(AssetQualityError);
    await expect(validatePreparedPng(input, 'TOP')).rejects.toThrow('1024 × 1536');
  });

  it('uses the canonical dimension error for oversized as well as undersized images', async () => {
    for (const width of [512, 2048]) {
      const input = await sharp(svg(top)).resize(width).png().toBuffer();
      await expect(validatePreparedPng(input, 'TOP')).rejects.toThrow('1024 × 1536');
    }
  });

  it('replaces decoder diagnostics for invalid and truncated data with a typed friendly error', async () => {
    const valid = await png(top);
    const invalidInputs = [
      Buffer.from('private provider input that is not an image'),
      valid.subarray(0, 100),
    ];
    for (const input of invalidInputs) {
      await expect(validatePreparedPng(input, 'TOP')).rejects.toThrow(AssetQualityError);
      await expect(validatePreparedPng(input, 'TOP')).rejects.toThrow(
        'Hazırlanan görsel okunamadı. Geçerli bir PNG/WebP görsel gerekli.',
      );
    }
  });

  describe('fitAvatarToCanonical', () => {
    const bbox = async (bytes: Buffer) => {
      const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let minX = info.width,
        minY = info.height,
        maxX = -1,
        maxY = -1;
      for (let y = 0; y < info.height; y++)
        for (let x = 0; x < info.width; x++)
          if (data[(y * info.width + x) * 4 + 3] > 24) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
      return { minX, maxX, minY, maxY, width: info.width, height: info.height };
    };

    it('scales an oversized, edge-touching avatar onto the canonical box so it passes validation', async () => {
      // Mirrors the first live gpt-image-2.5 output: centred, but y 31..1495 (head too close to the top).
      const oversized = await png('<rect x="273" y="31" width="478" height="1465" fill="#bc9374"/>');
      await expect(validatePreparedPng(oversized)).rejects.toThrow('canonical poza uymuyor');
      const fitted = await fitAvatarToCanonical(oversized);
      const box = await bbox(fitted);
      expect(box).toMatchObject({ width: CANVAS.width, height: CANVAS.height });
      expect(Math.abs(box.minY - CANONICAL_AVATAR_BOX.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.maxY - CANONICAL_AVATAR_BOX.bottom)).toBeLessThanOrEqual(2);
      expect(Math.abs((box.minX + box.maxX) / 2 - CANONICAL_AVATAR_BOX.centerX)).toBeLessThanOrEqual(2);
      await expect(validatePreparedPng(fitted)).resolves.toMatchObject({ mimeType: 'image/png' });
    });

    it('re-centres a small off-centre figure within the allowed scale range', async () => {
      const shifted = await png('<rect x="120" y="300" width="200" height="1100" fill="#bc9374"/>');
      const box = await bbox(await fitAvatarToCanonical(shifted));
      expect(Math.abs((box.minX + box.maxX) / 2 - CANONICAL_AVATAR_BOX.centerX)).toBeLessThanOrEqual(2);
      expect(Math.abs(box.minY - CANONICAL_AVATAR_BOX.top)).toBeLessThanOrEqual(1);
    });

    it.each([
      ['an opaque background', '<rect width="1024" height="1536" fill="#ddd"/>'],
      [
        'a tiny figure outside the safe scale range',
        '<rect x="480" y="600" width="60" height="300" fill="#000"/>',
      ],
      ['an empty canvas', ''],
    ])('leaves %s unchanged so validation still rejects it', async (_label, content) => {
      const input = await png(content);
      expect(await fitAvatarToCanonical(input)).toBe(input);
    });

    it('leaves wrong-size or unreadable input unchanged', async () => {
      const small = await sharp({
        create: { width: 512, height: 768, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      })
        .png()
        .toBuffer();
      expect(await fitAvatarToCanonical(small)).toBe(small);
      const junk = Buffer.from('not an image');
      expect(await fitAvatarToCanonical(junk)).toBe(junk);
    });
  });
});
