import sharp from 'sharp';
import type { GarmentLayer } from '@stylim/shared';
import type { Category } from './models';
import {
  assertCompleteBottom,
  assertCompleteShoes,
  assertCompleteTop,
  AssetQualityError,
  CANVAS,
  fitShoesToFeet,
  hueAndRange,
  isSkin,
  measureBackdrop,
  rgbDistance,
  sampleSkin,
  SKIN_ZONES,
  type Rgb,
} from './asset-quality';

const { width: W, height: H } = CANVAS;
const N = W * H;
type Matte = 'magenta' | 'green';

/** The flat colour the garment is recoloured to; always far from the backdrop it stands on. */
export const matteFor = (backdrop: Rgb): Matte =>
  backdrop[1] > 120 && backdrop[0] < 90 && backdrop[2] < 150 ? 'magenta' : 'green';
export const MATTE_NAMES: Record<Matte, string> = {
  magenta: 'pure magenta (#FF00FF)',
  green: 'pure bright green (#00FF00)',
};

const decode = async (bytes: Buffer) => {
  const meta = await sharp(bytes, { limitInputPixels: false }).metadata();
  if (meta.width !== W || meta.height !== H)
    throw new AssetQualityError('Düzenlenen görselin boyutu beklenenden farklı.');
  return sharp(bytes, { limitInputPixels: N })
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw({ depth: 'uchar' })
    .toBuffer();
};
const channel = (data: Buffer) => sharp(data, { raw: { ...CANVAS, channels: 1 } });
const blurred = (data: Buffer, sigma: number) => channel(data).blur(sigma).extractChannel(0).raw().toBuffer();
async function softOutline(hard: Buffer): Promise<Buffer> {
  const soft = await channel(hard).median(7).blur(1.8).extractChannel(0).raw().toBuffer();
  const out = Buffer.alloc(N);
  for (let i = 0; i < N; i++) out[i] = Math.max(0, Math.min(255, Math.round((soft[i] - 70) * 2.3)));
  return out;
}
function components(on: (i: number) => boolean): number[][] {
  const seen = new Uint8Array(N);
  const list: number[][] = [];
  for (let start = 0; start < N; start++) {
    if (seen[start] || !on(start)) continue;
    const stack = [start];
    const found: number[] = [];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      found.push(i);
      const x = i % W;
      for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W])
        if (n >= 0 && n < N && !seen[n] && on(n)) {
          seen[n] = 1;
          stack.push(n);
        }
    }
    list.push(found);
  }
  return list.sort((a, b) => b.length - a.length);
}
async function encode(px: Buffer, alpha: Buffer): Promise<Buffer> {
  const rgba = Buffer.alloc(N * 4);
  for (let i = 0; i < N; i++) {
    px.copy(rgba, i * 4, i * 3, i * 3 + 3);
    rgba[i * 4 + 3] = alpha[i];
  }
  return sharp(rgba, { raw: { ...CANVAS, channels: 4 } })
    .png()
    .toBuffer();
}

/** Garment silhouette from the recoloured picture: the largest piece, or a pair of shoes. */
export function matteMask(matte: Buffer, colour: Matte, pieces: 1 | 2): Buffer {
  const on = (i: number) => {
    const [r, g, b] = [matte[i * 3], matte[i * 3 + 1], matte[i * 3 + 2]];
    return colour === 'magenta' ? Math.min(r, b) - g > 90 : g - Math.max(r, b) > 90;
  };
  const found = components(on);
  const mask = Buffer.alloc(N);
  found.slice(0, pieces).forEach((piece, k) => {
    if (!k || piece.length > found[0].length * 0.2) for (const i of piece) mask[i] = 255;
  });
  return mask;
}

const isSpill = (px: Buffer, i: number, backdrop: Rgb, strength: number, tolerance = 28) => {
  const key = hueAndRange(backdrop[0], backdrop[1], backdrop[2]);
  const pixel = hueAndRange(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
  const turn = Math.abs(pixel.hue - key.hue);
  return pixel.range > strength && Math.min(turn, 360 - turn) < tolerance;
};
/** Recolour edge and filled pixels from the nearest clean fabric so no backdrop colour survives. */
function cleanEdges(px: Buffer, alpha: Buffer, inner: (i: number) => boolean, filled?: Uint8Array): Buffer {
  const out = Buffer.from(px);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!alpha[i] || inner(i)) continue;
      let best = -1;
      // A filled area copies cloth from straight below, which keeps the weave direction.
      if (filled?.[i])
        for (let d = 1; d < 170 && best < 0; d++) if (y + d < H && inner(i + d * W)) best = i + d * W;
      let nearest = Infinity;
      for (let radius = 4; radius <= 64 && best < 0; radius *= 2)
        for (let dy = -radius; dy <= radius; dy++)
          for (let dx = -radius; dx <= radius; dx++) {
            const nx = x + dx,
              ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
            const n = ny * W + nx;
            const apart = dx * dx + dy * dy;
            if (apart < nearest && inner(n)) {
              nearest = apart;
              best = n;
            }
          }
      if (best >= 0) px.copy(out, i * 3, best * 3, best * 3 + 3);
    }
  return out;
}
async function innerOf(mask: Buffer, px: Buffer, backdrop: Rgb, sigma = 2) {
  const clean = Buffer.alloc(N);
  for (let i = 0; i < N; i++)
    clean[i] = mask[i] && rgbDistance(px, i * 3, backdrop) > 75 && !isSpill(px, i, backdrop, 34) ? 255 : 0;
  const eroded = await blurred(clean, sigma);
  return (i: number) => eroded[i] > 238;
}

interface Person {
  /** Pelvis and legs of the fixed avatar, without arms and hands. */
  legs: Uint8Array;
  hipLeft: number;
  hipRight: number;
  handEnd: number;
  rgba: Buffer;
}
const LOWER_TOP = 690;
async function readPerson(avatar: Buffer): Promise<Person> {
  const rgba = await sharp(avatar, { limitInputPixels: N })
    .ensureAlpha()
    .toColourspace('srgb')
    .raw()
    .toBuffer();
  const parts = components((i) => i >= LOWER_TOP * W && rgba[i * 4 + 3] > 24);
  const body = parts.find((part) => part.some((i) => i % W > 500 && i % W < 524));
  if (!body) throw new AssetQualityError('Avatarın alt bedeni bulunamadı.');
  const legs = new Uint8Array(N);
  let hipLeft: number = W,
    hipRight = 0,
    handEnd = LOWER_TOP;
  for (const i of body) legs[i] = 1;
  for (const part of parts)
    if (part !== body && part.length > 300)
      for (const i of part) handEnd = Math.max(handEnd, Math.floor(i / W));
  for (const i of body)
    if (i < Math.max(handEnd, 900) * W) {
      hipLeft = Math.min(hipLeft, i % W);
      hipRight = Math.max(hipRight, i % W);
    }
  // Hands resting on the hips cannot be told from the body by shape alone.
  if (hipRight - hipLeft > 360)
    throw new AssetQualityError('Avatarın elleri gövdeye değiyor; alt beden güvenle ayrılamadı.');
  return { legs, hipLeft, hipRight, handEnd: Math.min(980, handEnd + 2), rgba };
}

export interface MatteResult {
  asset: Buffer;
  /** Garment alone, for wardrobe thumbnails. */
  garment: Buffer;
  box: { left: number; top: number; width: number; height: number };
  layer: GarmentLayer;
}

const HEAD_LOCK = 252;
async function upperBody(px: Buffer, mask: Buffer, backdrop: Rgb, person: Person, skin: Rgb) {
  const skinAt = (i: number) => isSkin(px, i * 3, skin);
  const floor = 0.5 * Math.max(...skin);
  const alpha = Buffer.alloc(N);
  for (let i = 0; i < N; i++) {
    const d = rgbDistance(px, i * 3, backdrop);
    alpha[i] = d <= 60 ? 0 : d >= 130 ? 255 : Math.round(((d - 60) * 255) / 70);
  }
  const hem = new Int32Array(W).fill(-1);
  for (let x = 0; x < W; x++)
    for (let y = H - 1; y > 500; y--)
      if (mask[y * W + x]) {
        hem[x] = y;
        break;
      }
  const middle = [...hem.slice(470, 555)].sort((a, b) => a - b);
  const hemY = middle[middle.length >> 1];
  if (hemY < LOWER_TOP + 30 || hemY > 960)
    throw new AssetQualityError('Üst giysinin etek ucu beklenen aralıkta değil; katman güvenle ayrılamadı.');
  // Sides of the hips under the hem: shorts are not skin, hands beside them are.
  let left = 512,
    right = 512;
  for (let y = hemY + 8; y < hemY + 40; y++) {
    let l = 512,
      r = 512;
    while (l > 250 && alpha[y * W + l] > 128 && !skinAt(y * W + l)) l--;
    while (r < 774 && alpha[y * W + r] > 128 && !skinAt(y * W + r)) r++;
    left = Math.min(left, l);
    right = Math.max(right, r);
  }
  if (right - left < 160) {
    left = person.hipLeft;
    right = person.hipRight;
  }
  const inTorso = (x: number) => x > left - 2 && x < right + 2;
  const line = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    let sum = 0,
      n = 0;
    for (let q = Math.max(0, x - 7); q <= Math.min(W - 1, x + 7); q++)
      if (inTorso(q) && hem[q] >= 0 && Math.abs(hem[q] - hemY) < 60) {
        sum += hem[q];
        n++;
      }
    line[x] = Math.round(n ? sum / n : hemY);
  }
  let shortEnd = hemY + 20;
  for (let y = hemY + 20; y < 1000; y++) {
    let cloth = 0;
    for (let x = left + 25; x < left + 45; x++) if (!skinAt(y * W + x)) cloth++;
    if (cloth < 10) break;
    shortEnd = y;
  }
  const keep = new Uint8Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (alpha[i] < 8) continue;
      keep[i] = inTorso(x) ? (y <= line[x] ? 1 : 0) : mask[i] || y < 985 ? 1 : 0;
    }
  // Fingers in front of the hip: skin connected to the arm, at most 48 px inwards.
  const stack: number[] = [];
  for (let y = hemY - 10; y < Math.min(shortEnd - 9, 985); y++)
    for (const x of [left - 3, left - 2, right + 2, right + 3]) {
      const i = y * W + x;
      if (keep[i] && skinAt(i)) stack.push(i);
    }
  while (stack.length) {
    const i = stack.pop()!;
    for (const n of [i - 1, i + 1, i - W, i + W]) {
      const x = n % W,
        y = Math.floor(n / W);
      if (keep[n] || alpha[n] < 8 || mask[n] || y > shortEnd - 9 || y < hemY - 10) continue;
      if ((x > left + 48 && x < right - 48) || !skinAt(n)) continue;
      keep[n] = 1;
      stack.push(n);
    }
  }
  // Thigh skin beside the shorts belongs to the fixed legs.
  for (let y = shortEnd - 8; y < 990; y++)
    for (let x = 4; x < W - 4; x++) {
      const i = y * W + x;
      if (keep[i] && !mask[i] && (person.legs[i] || person.legs[i - 4] || person.legs[i + 4])) keep[i] = 0;
    }
  for (let y = hemY + 2; y < 990; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (keep[i] && !mask[i] && Math.max(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]) < floor) keep[i] = 0;
    }
  const shape = Buffer.alloc(N);
  components((i) => keep[i] === 1).forEach((part, k) => {
    if (!k || part.length > 1500) for (const i of part) shape[i] = alpha[i];
  });
  for (let y = hemY - 4; y < 990; y++)
    for (let x = 3; x < W - 3; x++) {
      const i = y * W + x;
      if (!shape[i] || mask[i] || (inTorso(x) && y <= line[x]) || skinAt(i)) continue;
      let near = 0;
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) {
          const n = i + dy * W + dx;
          if (shape[n] && skinAt(n)) near++;
        }
      if (near < 14) shape[i] = 0;
    }
  // Pinholes only; the gap between an arm and the body is far larger.
  for (const hole of components((i) => shape[i] < 128))
    if (hole.length < 90) for (const i of hole) shape[i] = 255;
  const soft = await blurred(shape, 0.7);
  const out = Buffer.alloc(N);
  for (let i = 0; i < N; i++)
    out[i] = shape[i] ? Math.max(0, Math.min(255, Math.round((soft[i] - 40) * 1.25))) : 0;
  // Edge colours come from just inside the outline.
  const inside = await blurred(out, 1);
  // Inner pixels keep their colour unless the backdrop shows through a closed gap under the arm.
  const leak = (i: number) => rgbDistance(px, i * 3, backdrop) <= 75 || isSpill(px, i, backdrop, 22, 45);
  const clean = cleanEdges(
    px,
    out,
    (i) => (inside[i] > 246 && !leak(i)) || (out[i] > 250 && !isSpill(px, i, backdrop, 14)),
  );
  const rgba = Buffer.alloc(N * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      // The face is always the avatar's own pixels.
      const lock = y < HEAD_LOCK ? 1 : y < HEAD_LOCK + 20 ? (HEAD_LOCK + 20 - y) / 20 : 0;
      for (let c = 0; c < 4; c++) {
        const drawn = c < 3 ? clean[i * 3 + c] : out[i];
        rgba[i * 4 + c] = Math.round(person.rgba[i * 4 + c] * lock + drawn * (1 - lock));
      }
    }
  // A curved hem is higher at the sides; parts below it may only start under that point.
  let sideHem = hemY;
  for (const x of [left + 8, left + 16, right - 16, right - 8]) sideHem = Math.min(sideHem, line[x]);
  sideHem = Math.max(hemY - 70, sideHem);
  const row = Math.max(640, sideHem - 20);
  let sideLeft = 512,
    sideRight = 512;
  while (sideLeft > 200 && mask[row * W + sideLeft - 1]) sideLeft--;
  while (sideRight < 824 && mask[row * W + sideRight + 1]) sideRight++;
  return {
    asset: await sharp(rgba, { raw: { ...CANVAS, channels: 4 } })
      .png()
      .toBuffer(),
    layer: {
      kind: 'upper-body' as const,
      hem: hemY,
      sideHem,
      left: sideLeft,
      right: sideRight,
      hipLeft: person.hipLeft,
      hipRight: person.hipRight,
      handEnd: person.handEnd,
    },
  };
}

async function trousers(px: Buffer, mask: Buffer, backdrop: Rgb, person: Person, skin: Rgb) {
  const shape = Buffer.alloc(N);
  for (let i = 0; i < N; i++)
    shape[i] = mask[i] && rgbDistance(px, i * 3, backdrop) > 75 && !isSpill(px, i, backdrop, 34) ? 255 : 0;
  const filled = new Uint8Array(N);
  let cuff = 0;
  for (const side of [-1, 1] as const) {
    const edge = new Int32Array(H).fill(-1);
    for (let y = 560; y < 1460; y++)
      for (let e = 320; e > 0; e--)
        if (shape[y * W + 512 + side * e]) {
          edge[y] = e;
          break;
        }
    let top = 560;
    while (top < 1400 && edge[top] < 60) top++;
    let bottom = 1459;
    while (bottom > top && edge[bottom] < 0) bottom--;
    cuff = Math.max(cuff, bottom);
    const fill = (x: number, y: number) => {
      const i = y * W + x;
      if (!shape[i]) {
        shape[i] = 255;
        filled[i] = 1;
      }
    };
    // A hand drawn over the hip leaves a notch; bridge it only where the picture shows skin there.
    let first = -1,
      last = -1;
    for (let y = 760; y < Math.min(bottom, 1000); y++) {
      let hand = 0;
      for (let e = 1; e <= 9; e++) if (isSkin(px, (y * W + 512 + side * (edge[y] + e)) * 3, skin)) hand++;
      if (hand < 3) continue;
      if (first < 0) first = y;
      last = y;
    }
    if (first > 0) {
      const from = Math.max(top + 8, first - 10),
        to = Math.min(bottom, last + 10);
      for (let y = from; y <= to; y++) {
        const straight = Math.round(
          edge[from] + ((edge[to] - edge[from]) * (y - from)) / Math.max(1, to - from),
        );
        const goal = Math.min(Math.max(straight, edge[y]), edge[y] + 46);
        for (let e = 60; e <= goal; e++) fill(512 + side * e, y);
      }
    }
    // A sliver of the fixed leg beside the cloth.
    const x0 = side < 0 ? 240 : 512,
      x1 = side < 0 ? 512 : 784;
    for (let y = Math.max(720, top); y < bottom - 14; y++)
      for (const step of [1, -1]) {
        let run = 0,
          touching = false;
        for (let x = step > 0 ? x0 : x1 - 1; x >= x0 && x < x1; x += step) {
          const i = y * W + x;
          if (mask[i]) {
            touching = true;
            run = 0;
          } else if (touching && person.legs[i]) {
            if (++run <= 18) fill(x, y);
          } else touching = false;
        }
      }
  }
  assertCompleteBottom(shape);
  const alpha = await softOutline(shape);
  const inner = await innerOf(mask, px, backdrop);
  return {
    asset: await encode(cleanEdges(px, alpha, inner, filled), alpha),
    layer: { kind: 'bottom' as const, cuff, long: cuff > 1200 },
  };
}

async function shoes(px: Buffer, mask: Buffer, backdrop: Rgb, baseline: Buffer) {
  assertCompleteShoes(mask);
  const inner = await innerOf(mask, px, backdrop, 1.2);
  const clean = cleanEdges(px, mask, inner);
  const fitted = fitShoesToFeet(clean, mask, baseline, measureBackdrop(baseline));
  assertCompleteShoes(fitted.alpha);
  const alpha = await softOutline(fitted.alpha);
  const cover = await blurred(fitted.alpha, 1.2);
  return {
    asset: await encode(
      cleanEdges(fitted.px, alpha, (i) => cover[i] > 238),
      alpha,
    ),
    layer: { kind: 'shoes' as const },
  };
}

/**
 * Build a layer from two pictures of the same edit: the dressed person, and that picture with only the
 * garment recoloured flat. The second one says exactly which pixels are garment, so fabric may share the
 * colour of skin, backdrop or undershirt. Anything that does not line up is refused.
 */
export async function layerFromMatte(
  dressed: Buffer,
  matte: Buffer,
  baselineImage: Buffer,
  avatar: Buffer,
  category: Category,
): Promise<MatteResult> {
  if (category === 'GLASSES') throw new AssetQualityError('Gözlük bu yöntemle hazırlanamaz.');
  const [px, flat, baseline] = await Promise.all([decode(dressed), decode(matte), decode(baselineImage)]);
  const wanted = measureBackdrop(baseline);
  const backdrop = measureBackdrop(px);
  if (rgbDistance(backdrop, 0, wanted) > 80 || rgbDistance(measureBackdrop(flat), 0, wanted) > 90)
    throw new AssetQualityError('Düzenlenen görselin arka planı değişmiş. Kıyafet güvenle ayrılamadı.');
  const mask = matteMask(flat, matteFor(wanted), category === 'SHOES' ? 2 : 1);
  let area = 0,
    off = 0;
  for (let i = 0; i < N; i++)
    if (mask[i]) {
      area++;
      if (rgbDistance(px, i * 3, backdrop) < 60) off++;
    }
  if (area < 8000) throw new AssetQualityError('Kıyafet maskesi boş; katman güvenle ayrılamadı.');
  if (off > area * 0.01) throw new AssetQualityError('Kıyafet maskesi görselle hizalı değil.');
  const skin = sampleSkin(baseline, SKIN_ZONES.TOP!, wanted);
  if (!skin) throw new AssetQualityError('Avatarın ten tonu ölçülemedi.');
  const person = await readPerson(avatar);
  if (category === 'TOP') assertCompleteTop(mask);
  const built =
    category === 'TOP'
      ? await upperBody(px, mask, backdrop, person, skin)
      : category === 'BOTTOM'
        ? await trousers(px, mask, backdrop, person, skin)
        : await shoes(px, mask, backdrop, baseline);
  let x0: number = W,
    x1 = 0,
    y0: number = H,
    y1 = 0;
  for (let i = 0; i < N; i++)
    if (mask[i]) {
      x0 = Math.min(x0, i % W);
      x1 = Math.max(x1, i % W);
      y0 = Math.min(y0, Math.floor(i / W));
      y1 = Math.max(y1, Math.floor(i / W));
    }
  const { data: finished } = await sharp(built.asset)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let leaked = 0;
  for (let o = 0; o < finished.length; o += 4)
    if (finished[o + 3] >= 128 && rgbDistance(finished, o, backdrop) <= 80) leaked++;
  if (leaked > 30) throw new AssetQualityError('Katmanda arka plan rengi kaldı; kıyafet güvenle ayrılamadı.');
  const garmentAlpha = await softOutline(mask);
  const garment =
    category === 'TOP'
      ? await encode(cleanEdges(px, garmentAlpha, await innerOf(mask, px, backdrop, 1.2)), garmentAlpha)
      : built.asset;
  return {
    asset: built.asset,
    garment,
    box: { left: x0, top: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 },
    layer: built.layer,
  };
}
