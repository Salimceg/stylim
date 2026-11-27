import sharp from 'sharp';
import type { Category } from './models';
import type { PreparedAsset } from './providers';

export const CANVAS = { width: 1024, height: 1536 } as const;
/** Canonical MVP pose. New poses must version these regions with their avatar. */
export const LAYER_REGIONS: Record<Category, { x: number; y: number; width: number; height: number }> = {
  // Starts at y 310 so collars and shoulder seams of worn tops are not clipped (was 350).
  TOP: { x: 205, y: 310, width: 614, height: 600 },
  // Room for a high waistband and wide legs (was x 300, y 660, 424 x 760).
  BOTTOM: { x: 270, y: 600, width: 484, height: 860 },
  // Wider than the bare feet (x 338..685) so a shoe is not clipped (was x 330, y 1260, 364 x 225).
  SHOES: { x: 290, y: 1240, width: 444, height: 260 },
  GLASSES: { x: 400, y: 205, width: 224, height: 90 },
};
export class AssetQualityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AssetQualityError';
  }
}

/** Structural pixel checks only; passing does not prove identity, shape or garment fit. */
export async function validatePreparedPng(bytes: Buffer, category?: Category): Promise<PreparedAsset> {
  try {
    return await validateDecodedPng(bytes, category);
  } catch (error) {
    if (error instanceof AssetQualityError) throw error;
    // Decoder diagnostics can contain input details and are not useful in the preparation UI.
    throw new AssetQualityError('Hazırlanan görsel okunamadı. Geçerli bir PNG/WebP görsel gerekli.');
  }
}

async function validateDecodedPng(bytes: Buffer, category?: Category): Promise<PreparedAsset> {
  if (bytes.length > 12 * 1024 * 1024 || bytes.length < 16)
    throw new AssetQualityError('Hazırlanan görsel boyutu geçersiz.');
  // Read header dimensions before decoding, so oversized canvases get the same useful size error.
  const meta = await sharp(bytes, { limitInputPixels: false }).metadata();
  if (
    !['png', 'webp'].includes(meta.format ?? '') ||
    !meta.hasAlpha ||
    (meta.pages ?? 1) !== 1 ||
    meta.width !== CANVAS.width ||
    meta.height !== CANVAS.height
  )
    throw new AssetQualityError('Hazırlanan katman 1024 × 1536 ve şeffaf PNG/WebP olmalı.');
  const { data, info } = await sharp(bytes, { limitInputPixels: CANVAS.width * CANVAS.height })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw({ depth: 'uchar' })
    .toBuffer({ resolveWithObject: true });
  let visible = 0,
    retained = 0,
    solid = 0,
    transparent = 0,
    outside = 0,
    minX = info.width,
    minY = info.height,
    maxX = 0,
    maxY = 0;
  const region = category ? LAYER_REGIONS[category] : undefined;
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++) {
      const offset = (y * info.width + x) * 4 + 3;
      const allowed =
        !region ||
        (x >= region.x && x < region.x + region.width && y >= region.y && y < region.y + region.height);
      if (data[offset] > 24) {
        visible++;
        if (!allowed) outside++;
      }
      // Even faint anti-aliasing may never repaint the protected face/body outside this category.
      if (!allowed) data[offset] = 0;
      if (data[offset] === 0) transparent++;
      if (data[offset] >= 128) solid++;
      if (data[offset] > 24) {
        retained++;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  const pixels = info.width * info.height;
  const minimumVisible = Math.ceil(pixels * (category === 'GLASSES' ? 0.0005 : 0.004));
  if (region && outside > visible * 0.005)
    throw new AssetQualityError('Kıyafet kendi kategori alanı dışına taşıyor. Hizalama kontrolü başarısız.');
  if (retained < minimumVisible || retained / pixels > 0.65)
    throw new AssetQualityError('Görsel boş veya şeffaf arka plan içermiyor.');
  // Clear lenses may dominate glasses, but their frame must still have visible support.
  // Other categories reuse the existing minimum area at a meaningful opacity.
  const minimumSolid = category === 'GLASSES' ? Math.ceil(minimumVisible / 4) : minimumVisible;
  if (solid < minimumSolid)
    throw new AssetQualityError('Hazırlanan görsel çok silik. Görünür bir avatar veya kıyafet gerekli.');
  // 30% exact transparency leaves a 5% margin for antialiased edges below the 65% coverage limit.
  // Counting only alpha > 24 would accept a faint rectangular haze across the entire avatar canvas.
  if (!category && transparent / pixels < 0.3)
    throw new AssetQualityError('Avatarın arka planı tamamen kaldırılmamış. Şeffaf arka plan gerekli.');
  if (
    !category &&
    (maxY - minY < 1100 ||
      maxX - minX < 200 ||
      minY < 40 ||
      maxY > 1500 ||
      Math.abs((minX + maxX) / 2 - 512) > 70)
  )
    throw new AssetQualityError('Avatar tam vücut ve ortalanmış canonical poza uymuyor.');
  return { data: await sharp(data, { raw: info }).png().toBuffer(), mimeType: 'image/png' };
}

/** Bounding box (alpha > 24) of the canonical base avatar; layer regions are anchored to it. */
export const CANONICAL_AVATAR_BOX = { top: 122, bottom: 1426, centerX: 512 } as const;
const AVATAR_FIT_SCALE = { min: 0.7, max: 1.3 } as const;

/**
 * Image models draw the person at a slightly different size each time. Scale and centre a transparent
 * avatar to the canonical figure height so garment layers line up. Free, local and deterministic.
 * Anything unusual (wrong canvas, no alpha, opaque background, extreme scale) is returned unchanged
 * so validatePreparedPng still rejects it; this never hides a bad result.
 */
export async function fitAvatarToCanonical(bytes: Buffer): Promise<Buffer> {
  try {
    const meta = await sharp(bytes, { limitInputPixels: false }).metadata();
    if (!meta.hasAlpha || meta.width !== CANVAS.width || meta.height !== CANVAS.height) return bytes;
    const { data, info } = await sharp(bytes, { limitInputPixels: CANVAS.width * CANVAS.height })
      .ensureAlpha()
      .raw({ depth: 'uchar' })
      .toBuffer({ resolveWithObject: true });
    let minX = info.width,
      minY = info.height,
      maxX = -1,
      maxY = -1,
      transparent = 0;
    for (let y = 0; y < info.height; y++)
      for (let x = 0; x < info.width; x++) {
        const alpha = data[(y * info.width + x) * 4 + 3];
        if (alpha === 0) transparent++;
        if (alpha > 24) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
    if (maxY < 0 || transparent / (info.width * info.height) < 0.3) return bytes;
    const box = { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
    const targetHeight = CANONICAL_AVATAR_BOX.bottom - CANONICAL_AVATAR_BOX.top + 1;
    let scale = targetHeight / box.height;
    if (scale < AVATAR_FIT_SCALE.min || scale > AVATAR_FIT_SCALE.max) return bytes;
    const maxWidth = CANVAS.width - 16;
    if (box.width * scale > maxWidth) scale = maxWidth / box.width;
    const width = Math.max(1, Math.round(box.width * scale));
    const height = Math.max(1, Math.round(box.height * scale));
    const figure = await sharp(data, { raw: info })
      .extract(box)
      .resize(width, height, { fit: 'fill' })
      .png()
      .toBuffer();
    const left = Math.min(
      CANVAS.width - width,
      Math.max(0, Math.round(CANONICAL_AVATAR_BOX.centerX - width / 2)),
    );
    return await sharp({
      create: { ...CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([{ input: figure, left, top: CANONICAL_AVATAR_BOX.top }])
      .png()
      .toBuffer();
  } catch {
    return bytes; // validatePreparedPng reports unreadable output with its own safe message.
  }
}

export type Rgb = readonly [number, number, number];
/** Saturated backdrops for inpainting; the one farthest from the garment photo's colours is used. */
export const INPAINT_BACKDROPS: readonly Rgb[] = [
  [0, 190, 90],
  [215, 0, 190],
  [0, 110, 235],
];
export const rgbDistance = (px: ArrayLike<number>, o: number, ref: Rgb) =>
  Math.hypot(px[o] - ref[0], px[o + 1] - ref[1], px[o + 2] - ref[2]);

/** Deterministic and local: pick the backdrop that the fewest garment-photo pixels come close to. */
export async function chooseInpaintBackdrop(garmentPhoto: Buffer): Promise<Rgb> {
  const px = await sharp(garmentPhoto, { limitInputPixels: 25_000_000 })
    .rotate()
    .resize(96, 96, { fit: 'inside' })
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw({ depth: 'uchar' })
    .toBuffer();
  const near = INPAINT_BACKDROPS.map((backdrop) => {
    let count = 0;
    for (let o = 0; o < px.length; o += 3) if (rgbDistance(px, o, backdrop) < 130) count++;
    return count;
  });
  return INPAINT_BACKDROPS[near.indexOf(Math.min(...near))];
}

/** Opaque avatar on a plain backdrop: image 1 of an inpainting request and the diff baseline. */
export async function flattenAvatarForInpaint(
  avatar: Buffer,
  backdrop: Rgb = INPAINT_BACKDROPS[0],
): Promise<Buffer> {
  return sharp(await rasterizeAsset({ data: avatar, mimeType: 'image/png' }))
    .flatten({ background: { r: backdrop[0], g: backdrop[1], b: backdrop[2] } })
    .png()
    .toBuffer();
}

/** Backdrop colour of an encoded canvas picture. */
export async function backdropOf(image: Buffer): Promise<Rgb> {
  return measureBackdrop(
    await sharp(image, { limitInputPixels: CANVAS.width * CANVAS.height })
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .removeAlpha()
      .raw({ depth: 'uchar' })
      .toBuffer(),
  );
}

/** Inpainting mask: opaque everywhere, fully transparent (= edit here) inside the category region. */
export async function categoryEditMask(category: Category): Promise<Buffer> {
  const r = LAYER_REGIONS[category];
  const hole = await sharp({
    create: { width: r.width, height: r.height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } },
  })
    .png()
    .toBuffer();
  return sharp({ create: { ...CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } })
    .composite([{ input: hole, left: r.x, top: r.y, blend: 'dest-out' }])
    .png()
    .toBuffer();
}

const DIFF_SOFT = 22;
// A saturated backdrop tolerates rendering drift; a grey one must match closely to spare grey fabric.
const backdropTolerance = (c: Rgb) => (Math.max(...c) - Math.min(...c) > 100 ? 80 : 20);
const median = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
/** The model may redraw the backdrop slightly differently, so measure it at the canvas edges. */
export function measureBackdrop(px: Buffer): Rgb {
  const channels: number[][] = [[], [], []];
  for (let y = 0; y < CANVAS.height; y += 8)
    for (const x of [4, 12, 20, CANVAS.width - 21, CANVAS.width - 13, CANVAS.width - 5])
      for (let c = 0; c < 3; c++) channels[c].push(px[(y * CANVAS.width + x) * 3 + c]);
  return [median(channels[0]), median(channels[1]), median(channels[2])];
}
type Zone = readonly [x0: number, x1: number, y0: number, y1: number];
/** Chest for a top, thighs for trousers. */
const FABRIC_ZONES: Partial<Record<Category, readonly Zone[]>> = {
  TOP: [[420, 604, 420, 800]],
  BOTTOM: [
    [390, 480, 800, 1000],
    [544, 634, 800, 1000],
  ],
  SHOES: [
    [350, 412, 1380, 1416],
    [616, 676, 1380, 1416],
  ],
};
/** Where skin stays visible: legs below a top, calves above shoes (trousers use the avatar's own legs). */
export const SKIN_ZONES: Partial<Record<Category, readonly Zone[]>> = {
  TOP: [[300, 724, 950, 1150]],
  SHOES: [
    [380, 436, 1130, 1230],
    [588, 644, 1130, 1230],
  ],
};
/** Most common colour in the zones, so a large print does not stand in for the fabric. */
function measureFabric(px: Buffer, zones: readonly Zone[]): Rgb {
  const bins = new Map<number, { n: number; sum: [number, number, number] }>();
  for (const [x0, x1, y0, y1] of zones)
    for (let y = y0; y < y1; y += 2)
      for (let x = x0; x < x1; x += 2) {
        const o = (y * CANVAS.width + x) * 3;
        const key = ((px[o] >> 5) << 6) | ((px[o + 1] >> 5) << 3) | (px[o + 2] >> 5);
        const bin = bins.get(key) ?? { n: 0, sum: [0, 0, 0] };
        bin.n++;
        for (let c = 0; c < 3; c++) bin.sum[c] += px[o + c];
        bins.set(key, bin);
      }
  const top = [...bins.values()].reduce((a, b) => (b.n > a.n ? b : a));
  return [top.sum[0] / top.n, top.sum[1] / top.n, top.sum[2] / top.n];
}
// Skin test on hue: shadowed skin is darker and more saturated but keeps its hue.
const SKIN_HUE_TOLERANCE = 14;
export const hueAndRange = (r: number, g: number, b: number) => {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (!range) return { hue: 0, range, max };
  const raw = max === r ? (g - b) / range : max === g ? 2 + (b - r) / range : 4 + (r - g) / range;
  return { hue: (raw * 60 + 360) % 360, range, max };
};
export const isSkin = (px: ArrayLike<number>, o: number, ref: Rgb) => {
  const pixel = hueAndRange(px[o], px[o + 1], px[o + 2]);
  const skin = hueAndRange(ref[0], ref[1], ref[2]);
  // Near-neutral pixels (black fabric, white print) have no reliable hue and are never skin.
  if (pixel.range < 14 || pixel.range / pixel.max < 0.5 * (skin.range / skin.max)) return false;
  const turn = Math.abs(pixel.hue - skin.hue);
  return Math.min(turn, 360 - turn) <= SKIN_HUE_TOLERANCE;
};

/**
 * Colour differences alone punch holes wherever print matches the avatar, backdrop or skin. Fill areas
 * enclosed by the garment, then keep only the largest solid piece so detached skin specks disappear.
 */
function solidGarmentMask(alpha: Buffer, pieces: 1 | 2 = 1): Buffer {
  const { width, height } = CANVAS;
  const size = width * height;
  const flood = (seeds: number[], open: (i: number) => boolean, seen: Uint8Array) => {
    const stack = seeds.filter((i) => !seen[i] && open(i));
    for (const i of stack) seen[i] = 1;
    const found: number[] = [];
    while (stack.length) {
      const i = stack.pop()!;
      found.push(i);
      const x = i % width;
      for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width])
        if (n >= 0 && n < size && !seen[n] && open(n)) {
          seen[n] = 1;
          stack.push(n);
        }
    }
    return found;
  };
  const solid = new Uint8Array(size);
  for (let i = 0; i < size; i++) solid[i] = alpha[i] >= 40 ? 1 : 0;
  // Everything not reachable from the canvas corner through transparent pixels is inside the garment.
  const outside = new Uint8Array(size);
  flood([0], (i) => !solid[i], outside);
  const filled = Buffer.from(alpha);
  for (let i = 0; i < size; i++) if (!solid[i] && !outside[i]) filled[i] = 255;
  // Opening (erode, then grow back) cuts thin bridges between the garment and leftover specks.
  const radius = 5;
  const box = (source: Uint8Array) => {
    const sums = new Uint32Array((width + 1) * (height + 1));
    for (let y = 0; y < height; y++)
      for (let x = 0, row = 0; x < width; x++) {
        row += source[y * width + x];
        sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row;
      }
    return (x: number, y: number) => {
      const x0 = Math.max(0, x - radius),
        y0 = Math.max(0, y - radius),
        x1 = Math.min(width, x + radius + 1),
        y1 = Math.min(height, y + radius + 1);
      const at = (cx: number, cy: number) => sums[cy * (width + 1) + cx];
      return at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0);
    };
  };
  const body = new Uint8Array(size);
  for (let i = 0; i < size; i++) body[i] = filled[i] >= 40 ? 1 : 0;
  const bodySum = box(body);
  const eroded = new Uint8Array(size);
  const full = (2 * radius + 1) ** 2;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) eroded[y * width + x] = bodySum(x, y) === full ? 1 : 0;
  const seen = new Uint8Array(size);
  const found: number[][] = [];
  for (let i = 0; i < size; i++)
    if (eroded[i] && !seen[i]) {
      const piece = flood([i], (n) => eroded[n] === 1, seen);
      found.push(piece);
    }
  const core = new Uint8Array(size);
  found.sort((a, b) => b.length - a.length);
  // A pair of shoes is two pieces; a second piece far smaller than the first is only a speck.
  for (const [k, piece] of found.slice(0, pieces).entries())
    if (!k || piece.length >= found[0].length * 0.25) for (const i of piece) core[i] = 1;
  const coreSum = box(core);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (!coreSum(x, y)) filled[y * width + x] = 0;
  // Fabric is opaque: only the outer two pixels keep a soft edge, the inside never shows the avatar through.
  const opaque = new Uint8Array(size);
  for (let i = 0; i < size; i++) opaque[i] = filled[i] >= 40 ? 1 : 0;
  for (let y = 2; y < height - 2; y++)
    for (let x = 2; x < width - 2; x++) {
      let inside = true;
      for (let dy = -2; dy <= 2 && inside; dy++)
        for (let dx = -2; dx <= 2 && inside; dx++) inside = opaque[(y + dy) * width + x + dx] === 1;
      if (inside) filled[y * width + x] = 255;
    }
  return filled;
}

/** Median skin colour in the edited picture itself, so it shares the edit's lighting. */
export function sampleSkin(px: Buffer, zones: readonly Zone[], backdrop: Rgb): Rgb | undefined {
  const channels: number[][] = [[], [], []];
  for (const [x0, x1, y0, y1] of zones)
    for (let y = y0; y < y1; y += 2)
      for (let x = x0; x < x1; x += 2) {
        const o = (y * CANVAS.width + x) * 3;
        if (rgbDistance(px, o, backdrop) <= backdropTolerance(backdrop)) continue;
        for (let c = 0; c < 3; c++) channels[c].push(px[o + c]);
      }
  if (channels[0].length < 500) return undefined;
  return [median(channels[0]), median(channels[1]), median(channels[2])];
}

/**
 * Pixels near the outline blend with the backdrop, and filled ones never showed fabric. Recolour them from
 * the nearest true fabric pixel. Print away from the outline is left exactly as the model drew it.
 */
function despillEdge(px: Buffer, alpha: Buffer, filled: Buffer, backdrop: Rgb): Buffer {
  const { width, height } = CANVAS;
  const key = hueAndRange(backdrop[0], backdrop[1], backdrop[2]);
  const spilled = (i: number) => {
    if (rgbDistance(px, i * 3, backdrop) <= backdropTolerance(backdrop)) return true;
    if (key.range <= 100) return false; // a grey backdrop leaves no hue to recognise
    const pixel = hueAndRange(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
    const turn = Math.abs(pixel.hue - key.hue);
    return pixel.range > 12 && Math.min(turn, 360 - turn) < 28;
  };
  const band = 6;
  // Distance to the outline (or to a filled pixel), capped at the band: two city-block passes.
  const distance = new Uint8Array(width * height);
  for (let i = 0; i < distance.length; i++) distance[i] = alpha[i] >= 250 && !filled[i] ? 255 : 0;
  for (let y = 1; y < height; y++)
    for (let x = 1; x < width; x++) {
      const i = y * width + x;
      distance[i] = Math.min(distance[i], distance[i - 1] + 1, distance[i - width] + 1);
    }
  for (let y = height - 2; y >= 0; y--)
    for (let x = width - 2; x >= 0; x--) {
      const i = y * width + x;
      distance[i] = Math.min(distance[i], distance[i + 1] + 1, distance[i + width] + 1);
    }
  const isSource = (i: number) => distance[i] > band || (distance[i] > 2 && !spilled(i));
  const out = Buffer.from(px);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!alpha[i] || isSource(i)) continue;
      let best = -1,
        bestDistance = Infinity;
      for (let radius = 4; radius <= 32 && best < 0; radius *= 2)
        for (let dy = -radius; dy <= radius; dy++)
          for (let dx = -radius; dx <= radius; dx++) {
            const nx = x + dx,
              ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const n = ny * width + nx;
            const apart = dx * dx + dy * dy;
            if (apart < bestDistance && isSource(n)) {
              best = n;
              bestDistance = apart;
            }
          }
      if (best >= 0) px.copy(out, i * 3, best * 3, best * 3 + 3);
    }
  return out;
}

/** Round off the stair-steps of a thresholded outline without moving it. */
async function smoothOutline(alpha: Buffer): Promise<Buffer> {
  const binary = Buffer.alloc(alpha.length);
  for (let i = 0; i < alpha.length; i++) binary[i] = alpha[i] >= 128 ? 255 : 0;
  const soft = await sharp(binary, { raw: { ...CANVAS, channels: 1 } })
    .median(7)
    .blur(2.2)
    .extractChannel(0)
    .raw()
    .toBuffer();
  const out = Buffer.alloc(alpha.length);
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round((soft[i] - 78) * 2.55)));
  return out;
}

const LEG_COVER = 16;
/**
 * The model may redraw a leg slightly narrower or shifted, leaving the fixed avatar's leg beside the
 * trousers. Widen the trousers over such slivers (despillEdge colours them from nearby fabric); refuse
 * when more than a sliver stays exposed. Hands are not touched: backdrop separates them from the leg.
 */
function coverExposedLegs(alpha: Buffer, before: Buffer, after: Buffer, wanted: Rgb, skin?: Rgb): Buffer {
  const { width, height } = CANVAS;
  const isBody = (i: number) => rgbDistance(before, i * 3, wanted) > backdropTolerance(wanted);
  // Where the edit still shows skin (hand, ankle) the avatar may show it too.
  const gone = (i: number) => !skin || !isSkin(after, i * 3, skin);
  const out = Buffer.from(alpha);
  let exposed = 0,
    total = 0;
  for (const [x0, x1] of [
    [300, 512],
    [512, 724],
  ]) {
    let bottom = -1;
    for (let y = height - 1; y >= 0 && bottom < 0; y--) {
      let on = 0;
      for (let x = x0; x < x1; x++) if (alpha[y * width + x] >= 128) on++;
      if (on > 20) bottom = y;
    }
    for (let y = 760; y < bottom - 20; y++)
      for (const step of [1, -1]) {
        let run = 0,
          touching = false;
        for (let x = step > 0 ? x0 : x1 - 1; x >= x0 && x < x1; x += step) {
          const i = y * width + x;
          if (alpha[i] >= 128) {
            touching = true;
            run = 0;
          } else if (touching && isBody(i) && gone(i)) {
            if (++run <= LEG_COVER) out[i] = 255;
            else exposed++;
          } else touching = false;
        }
      }
  }
  for (let i = 0; i < alpha.length; i++) if (alpha[i] >= 128) total++;
  if (exposed > total * 0.005)
    throw new AssetQualityError('Alt giysi avatarın bacaklarını örtmüyor; katman güvenle ayrılamadı.');
  return out;
}

/** Backdrop, including the model's contact shadow on it (same hue, darker). */
function isBackdropLike(px: Buffer, i: number, backdrop: Rgb): boolean {
  if (rgbDistance(px, i * 3, backdrop) <= backdropTolerance(backdrop)) return true;
  const key = hueAndRange(backdrop[0], backdrop[1], backdrop[2]);
  if (key.range <= 100) return false;
  const pixel = hueAndRange(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
  const turn = Math.abs(pixel.hue - key.hue);
  return pixel.range > 30 && pixel.range / pixel.max > 0.4 && Math.min(turn, 360 - turn) < 22;
}

/**
 * Shoes are keyed against the backdrop instead of the bare feet: a cream sole is close to skin in colour.
 * Only skin connected to the leg at the top of the region is removed; whatever else the model drew on the
 * backdrop down there is shoe.
 */
function shoeMask(px: Buffer, backdrop: Rgb, skin: Rgb | undefined): { mask: Buffer; drawn: Buffer } {
  const { width } = CANVAS;
  const r = LAYER_REGIONS.SHOES;
  const tone = skin && hueAndRange(skin[0], skin[1], skin[2]);
  const strongSkin = (i: number) => {
    if (!skin || !tone || !isSkin(px, i * 3, skin)) return false;
    const pixel = hueAndRange(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]);
    return pixel.range / pixel.max >= 0.7 * (tone.range / tone.max);
  };
  const drawn = Buffer.alloc(CANVAS.width * CANVAS.height);
  for (let y = r.y; y < r.y + r.height; y++)
    for (let x = r.x; x < r.x + r.width; x++)
      if (!isBackdropLike(px, y * width + x, backdrop)) drawn[y * width + x] = 255;
  const leg = new Uint8Array(drawn.length);
  const stack: number[] = [];
  const visit = (i: number) => {
    if (drawn[i] && !leg[i] && strongSkin(i)) {
      leg[i] = 1;
      stack.push(i);
    }
  };
  for (let x = r.x; x < r.x + r.width; x++) for (let y = r.y; y < r.y + 4; y++) visit(y * width + x);
  while (stack.length) {
    const i = stack.pop()!;
    for (const n of [i - 1, i + 1, i - width, i + width]) visit(n);
  }
  let total = 0,
    bare = 0;
  for (let i = 0; i < drawn.length; i++) {
    if (leg[i]) drawn[i] = 0;
    if (!drawn[i]) continue;
    total++;
    if (strongSkin(i)) bare++;
  }
  if (total && bare > total * 0.06)
    throw new AssetQualityError('Ayağı açıkta bırakan ayakkabı güvenle ayrılamadı.');
  return { mask: Buffer.from(drawn), drawn };
}

/** Everything the model drew as shoe must survive cleaning and smoothing. */
function assertShoesKept(alpha: Buffer, drawn: Buffer): void {
  let total = 0,
    lost = 0;
  for (let i = 1300 * CANVAS.width; i < drawn.length; i++) {
    if (!drawn[i]) continue;
    total++;
    if (alpha[i] < 100) lost++;
  }
  if (!total || lost > total * 0.04)
    throw new AssetQualityError('Ayakkabının bir parçası ayıklamada kayboldu; katman güvenle ayrılamadı.');
}

const FOOT_STRETCH = 18;
const FOREFOOT_Y = 1380; // the instep above may stay visible in low shoes
/**
 * The fixed avatar is barefoot and the model may draw the feet a few pixels off, so toes would show around
 * the sole. Stretch each shoe slightly (its top stays in place) until it hides the forefoot; painting the
 * toes over instead would leave a toe-shaped sole. Refuse when a small stretch is not enough.
 */
export function fitShoesToFeet(
  px: Buffer,
  alpha: Buffer,
  before: Buffer,
  wanted: Rgb,
): { px: Buffer; alpha: Buffer } {
  const { width, height } = CANVAS;
  const isBody = (i: number) => rgbDistance(before, i * 3, wanted) > backdropTolerance(wanted);
  const outPx = Buffer.from(px);
  const outAlpha = Buffer.alloc(alpha.length);
  for (const [x0, x1] of [
    [0, 512],
    [512, width],
  ]) {
    const foot: number[] = [];
    let l: number = width,
      r = -1,
      t: number = height,
      b = -1;
    for (let y = 0; y < height; y++)
      for (let x = x0; x < x1; x++) {
        const i = y * width + x;
        if (y >= FOREFOOT_Y && isBody(i)) foot.push(i);
        if (alpha[i] < 128) continue;
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
      }
    const place = (left: number, right: number, down: number, write: boolean) => {
      const nl = l - left,
        nr = r + right,
        nb = b + down;
      const source = (x: number, y: number) => ({
        x: l + ((x - nl) * (r - l)) / (nr - nl),
        y: t + ((y - t) * (b - t)) / (nb - t),
      });
      if (!write) {
        let exposed = 0;
        for (const i of foot) {
          const x = i % width;
          const at = source(x, (i - x) / width);
          const sx = Math.round(at.x),
            sy = Math.round(at.y);
          if (sx < l || sx > r || sy < t || sy > b || alpha[sy * width + sx] < 128) exposed++;
        }
        return exposed;
      }
      for (let y = t; y <= nb; y++)
        for (let x = nl; x <= nr; x++) {
          const at = source(x, y);
          const n = Math.round(at.y) * width + Math.round(at.x);
          outAlpha[y * width + x] = alpha[n];
          const fx = Math.floor(at.x),
            fy = Math.floor(at.y),
            ax = at.x - fx,
            ay = at.y - fy,
            o = (fy * width + fx) * 3;
          for (let c = 0; c < 3; c++)
            outPx[(y * width + x) * 3 + c] = Math.round(
              (px[o + c] * (1 - ax) + px[o + 3 + c] * ax) * (1 - ay) +
                (px[o + width * 3 + c] * (1 - ax) + px[o + width * 3 + 3 + c] * ax) * ay,
            );
        }
      return 0;
    };
    // Smallest total stretch that hides the forefoot (a few antialiased toe pixels may remain).
    let best: [number, number, number] | undefined;
    for (let down = 0; down <= FOOT_STRETCH; down++)
      for (let left = 0; left <= FOOT_STRETCH; left += 2)
        for (let right = 0; right <= FOOT_STRETCH; right += 2) {
          if (best && left + right + down >= best[0] + best[1] + best[2]) continue;
          if (place(left, right, down, false) <= foot.length * 0.003) best = [left, right, down];
        }
    if (!best)
      throw new AssetQualityError('Ayakkabı avatarın ayaklarını örtmüyor; katman güvenle ayrılamadı.');
    place(...best, true);
  }
  return { px: outPx, alpha: outAlpha };
}

/** Structural completeness for SHOES: one similar, unclipped shoe on each side. */
export function assertCompleteShoes(alpha: Buffer): void {
  const { width } = CANVAS;
  const r = LAYER_REGIONS.SHOES;
  const area = [0, 0];
  let border = 0;
  for (let y = r.y; y < r.y + r.height; y++)
    for (let x = r.x; x < r.x + r.width; x++) {
      if (alpha[y * width + x] < 128) continue;
      area[x < 512 ? 0 : 1]++;
      if (x < r.x + 3 || x >= r.x + r.width - 3 || y >= r.y + r.height - 3) border++;
    }
  if (Math.min(...area) < 3000 || Math.min(...area) / Math.max(...area) < 0.6)
    throw new AssetQualityError('Ayakkabının iki teki de eksiksiz ayrılamadı; katman güvenle ayrılamadı.');
  if (border > 30) throw new AssetQualityError('Ayakkabı alan sınırında kesildi; katman güvenle ayrılamadı.');
}

/** Structural completeness for BOTTOM: solid, symmetric, and starting at the waist. Skirts pass too. */
export function assertCompleteBottom(alpha: Buffer): void {
  const { width, height } = CANVAS;
  let top: number = height,
    bottom = -1,
    both = 0,
    either = 0,
    span = 0,
    covered = 0;
  for (let y = 0; y < height; y++)
    for (const [x0, x1] of [
      [300, 512],
      [512, 724],
    ]) {
      let first = -1,
        last = -1,
        on = 0;
      for (let x = x0; x < x1; x++)
        if (alpha[y * width + x] >= 128) {
          if (first < 0) first = x;
          last = x;
          on++;
        }
      if (first < 0) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      span += last - first + 1;
      covered += on;
    }
  for (let y = 0; y < height; y++)
    for (let x = 512; x < width; x++) {
      const right = alpha[y * width + x] >= 128;
      const left = alpha[y * width + (1023 - x)] >= 128;
      if (right && left) both++;
      if (right || left) either++;
    }
  const region = LAYER_REGIONS.BOTTOM;
  let clipped = 0;
  for (let x = region.x; x < region.x + region.width; x++)
    if (alpha[(region.y + 2) * width + x] >= 128) clipped++;
  if (clipped > 40)
    throw new AssetQualityError('Alt giysinin bel kısmı alan sınırında kesildi; katman güvenle ayrılamadı.');
  if (top > 800 || bottom - top < 120 || covered / span < 0.95 || both / either < 0.8)
    throw new AssetQualityError(
      'Alt giysi katmanı eksik ayrıldı. Kıyafet rengi ten veya arka planla karışıyor olabilir.',
    );
}

/** A redrawn shirt or added shoes show up as a sizeable colour the garment photo does not contain. */
async function assertOnlyGarmentColours(px: Buffer, alpha: Buffer, photo: Buffer): Promise<void> {
  const bins = new Map<number, { n: number; sum: [number, number, number] }>();
  let total = 0;
  for (let i = 0; i < alpha.length; i++) {
    if (alpha[i] < 250) continue;
    total++;
    const o = i * 3;
    const key = ((px[o] >> 5) << 6) | ((px[o + 1] >> 5) << 3) | (px[o + 2] >> 5);
    const bin = bins.get(key) ?? { n: 0, sum: [0, 0, 0] };
    bin.n++;
    for (let c = 0; c < 3; c++) bin.sum[c] += px[o + c];
    bins.set(key, bin);
  }
  for (const { n, sum } of bins.values())
    if (n / total >= 0.02 && (await photoColourShare(photo, [sum[0] / n, sum[1] / n, sum[2] / n])) < 0.003)
      throw new AssetQualityError('Kıyafet katmanına başka bir parça karışmış; katman güvenle ayrılamadı.');
}

type Extent = { left: number; right: number };
/** Rows where this side of a top has a sleeve, as the row of its outermost point; -1 when sleeveless. */
function sleeveEnd(
  rows: (Extent | undefined)[],
  tank: (Extent | undefined)[],
  side: 'left' | 'right',
): number {
  const reach = (row: Extent | undefined) => (row ? (side === 'left' ? 512 - row.left : row.right - 512) : 0);
  const reaches = rows.slice(0, 650).map(reach);
  const far = Math.max(...reaches);
  // A straight sleeve keeps its width, so take the lowest row that still reaches (almost) as far.
  let end = -1;
  for (const [y, value] of reaches.entries()) if (value > 0 && value >= far - 4) end = y;
  // Without an undershirt to compare with, a sleeve cannot be told from a wide body.
  return end >= 0 && tank[end] && far > reach(tank[end]) + 25 ? end : -1;
}

/** Body, undergarment and garment extents per row, in avatar coordinates. */
function bodyRows(alpha: Buffer, before: Buffer, wanted: Rgb, skin: Rgb | undefined) {
  const { width, height } = CANVAS;
  const isBody = (i: number) => rgbDistance(before, i * 3, wanted) > backdropTolerance(wanted);
  const isCloth = (i: number) => isBody(i) && !(skin && isSkin(before, i * 3, skin));
  const body: (Extent | undefined)[] = [],
    tank: (Extent | undefined)[] = [],
    garment: (Extent | undefined)[] = [];
  for (let y = 0; y < height; y++) {
    let b: Extent | undefined, g: Extent | undefined;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (isBody(i)) b = { left: b?.left ?? x, right: x };
      if (alpha[i] >= 128) g = { left: g?.left ?? x, right: x };
    }
    // The undergarment is the cloth run around the centre line; a few skin-like pixels may interrupt it.
    const reach = (step: number) => {
      let last = -1,
        miss = 0;
      for (let x = 512; x >= 0 && x < width && miss < 5; x += step)
        if (isCloth(y * width + x)) {
          last = x;
          miss = 0;
        } else miss++;
      return last;
    };
    const left = reach(-1),
      right = reach(1);
    body.push(b);
    garment.push(g);
    tank.push(left >= 0 && right >= 0 ? { left, right } : undefined);
  }
  return { body, tank, garment, isBody, isCloth };
}

/** Pixels of undergarment, shoulder or upper arm that a top should hide but does not. */
function exposedUnderTop(alpha: Buffer, before: Buffer, wanted: Rgb, skin: Rgb | undefined): number {
  const { width } = CANVAS;
  const { body, tank, garment, isBody, isCloth } = bodyRows(alpha, before, wanted, skin);
  const top = garment.findIndex((row) => row);
  if (top < 0) return Infinity;
  let hem = top;
  for (let y = top; y < garment.length; y++) if (alpha[y * width + 512] >= 128) hem = y;
  const ends = { left: sleeveEnd(garment, tank, 'left'), right: sleeveEnd(garment, tank, 'right') };
  let exposed = 0;
  for (let y = top; y < hem - 8; y++)
    for (let x = 200; x < 824; x++) {
      const i = y * width + x;
      if (alpha[i] >= 128 || !isBody(i)) continue;
      const row = garment[y];
      if (!row) continue;
      const side = x < 512 ? 'left' : 'right';
      const outside = x < 512 ? x < row.left : x > row.right;
      // Arms have a thin dark outline that is not skin-coloured; an undershirt is thicker than that.
      const strap =
        Math.abs(x - 512) < 170 &&
        [-3, -2, -1, 0, 1, 2, 3].every((dx) => isCloth(i + dx) && alpha[i + dx] < 128);
      // Neck opening: skin near the centre line above the collar is meant to show.
      const sleeve = outside && y <= ends[side] - 6 && y > top + 45 && body[y] !== undefined;
      if (strap || sleeve) exposed++;
    }
  return exposed;
}

function assertTopCovers(alpha: Buffer, before: Buffer, wanted: Rgb, skin: Rgb | undefined): void {
  let area = 0;
  for (let i = 0; i < alpha.length; i++) if (alpha[i] >= 128) area++;
  if (exposedUnderTop(alpha, before, wanted, skin) > area * 0.002)
    throw new AssetQualityError(
      'Üst giysi avatarın omuzlarını veya atletini örtmüyor; katman güvenle ayrılamadı.',
    );
}

const TOP_STRETCH = 34;
/**
 * The model may redraw the person slimmer, so the worn top is narrower than the fixed avatar. Pull only the
 * outer part of the sleeves, sides and shoulders outwards; the middle, where prints are, is not moved.
 */
export function fitTopToBody(
  px: Buffer,
  alpha: Buffer,
  before: Buffer,
  wanted: Rgb,
  skin: Rgb | undefined,
): { px: Buffer; alpha: Buffer } {
  const { width, height } = CANVAS;
  const cap = (v: number) => Math.max(0, Math.min(TOP_STRETCH, v));
  const smooth = (v: number[], radius: number) => {
    const peak = v.map((_, i) => Math.max(...v.slice(Math.max(0, i - radius), i + radius + 1)));
    return peak.map((_, i) => {
      const part = peak.slice(Math.max(0, i - radius), i + radius + 1);
      return part.reduce((a, b) => a + b, 0) / part.length;
    });
  };
  const sample = (
    from: { px: Buffer; alpha: Buffer },
    to: { px: Buffer; alpha: Buffer },
    dest: number,
    x: number,
    y: number,
  ) => {
    const fx = Math.max(0, Math.min(width - 2, Math.floor(x))),
      fy = Math.max(0, Math.min(height - 2, Math.floor(y)));
    const ax = Math.max(0, Math.min(1, x - fx)),
      ay = Math.max(0, Math.min(1, y - fy));
    to.alpha[dest] = from.alpha[Math.round(fy + ay) * width + Math.round(fx + ax)];
    const o = (fy * width + fx) * 3;
    for (let c = 0; c < 3; c++)
      to.px[dest * 3 + c] = Math.round(
        (from.px[o + c] * (1 - ax) + from.px[o + 3 + c] * ax) * (1 - ay) +
          (from.px[o + width * 3 + c] * (1 - ax) + from.px[o + width * 3 + 3 + c] * ax) * ay,
      );
  };
  // Shoulders: raise each column outside the neck to the avatar's shoulder line.
  const first = bodyRows(alpha, before, wanted, skin);
  const tops = new Array<number>(width).fill(-1);
  const lift = new Array<number>(width).fill(0);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < 700 && tops[x] < 0; y++) if (alpha[y * width + x] >= 128) tops[x] = y;
    if (tops[x] < 0 || Math.abs(x - 512) < 85) continue;
    let shoulder = -1;
    for (let y = 250; y < tops[x] && shoulder < 0; y++) if (first.isBody(y * width + x)) shoulder = y;
    if (shoulder >= 0) lift[x] = cap(tops[x] - shoulder + 3);
  }
  for (let k = 0; k < 40; k++) {
    // Fade out towards the neck instead of tearing the collar.
    if (tops[427 + k] >= 0) lift[427 + k] = lift[426] * (1 - k / 40);
    if (tops[597 - k] >= 0) lift[597 - k] = lift[598] * (1 - k / 40);
  }
  const raise = smooth(lift, 6);
  const depth = 140;
  const raised = { px: Buffer.from(px), alpha: Buffer.from(alpha) };
  const source = { px, alpha };
  for (let x = 0; x < width; x++) {
    const t = tops[x],
      up = Math.min(raise[x], depth / 2);
    if (t < 0 || up < 0.5) continue;
    for (let y = Math.max(0, Math.floor(t - up)); y < t + depth; y++) {
      const from = (y + up * (1 + t / depth)) / (1 + up / depth);
      sample(source, raised, y * width + x, x, Math.max(t, from));
    }
  }
  // Sleeves and sides: move each row's outer part to the arm (sleeve rows) or undergarment (below).
  const rows = bodyRows(raised.alpha, before, wanted, skin);
  const top = rows.garment.findIndex((row) => row);
  let hem = top;
  for (let y = Math.max(0, top); y < height; y++) if (raised.alpha[y * width + 512] >= 128) hem = y;
  const out = { px: Buffer.from(raised.px), alpha: Buffer.from(raised.alpha) };
  for (const side of ['left', 'right'] as const) {
    const end = sleeveEnd(rows.garment, rows.tank, side);
    const reach = (row: Extent | undefined) =>
      row ? (side === 'left' ? 512 - row.left : row.right - 512) : 0;
    // The sleeve opening slants back below its outermost point; it keeps the pull of that point.
    let sleeveBottom = end;
    while (
      end >= 0 &&
      sleeveBottom < hem &&
      reach(rows.garment[sleeveBottom + 1]) > reach(rows.tank[sleeveBottom + 1]) + 25
    )
      sleeveBottom++;
    // Rounded hem corners are not a narrow body: measure above them and carry that pull down.
    const last = Math.max(0, hem - 40);
    const need: number[] = new Array<number>(height).fill(0);
    for (let y = Math.max(0, top + 30); y <= last; y++) {
      const row = rows.garment[y];
      const goal = y <= end ? rows.body[y] : rows.tank[y];
      if (!row || !goal || (y > end && y <= sleeveBottom)) continue;
      need[y] = cap(side === 'left' ? row.left - goal.left + 3 : goal.right - row.right + 3);
    }
    const sleeve = smooth(need.slice(0, end + 1), 10);
    const torso = smooth(need.slice(sleeveBottom + 1, last + 1), 10);
    const pull: number[] = [
      ...sleeve,
      ...new Array<number>(Math.max(0, sleeveBottom - end)).fill(sleeve.at(-1) ?? 0),
      ...torso,
    ];
    while (pull.length < height) pull.push(torso.at(-1) ?? 0);
    for (let y = Math.max(0, top); y <= hem + 12 && y < height; y++) {
      const row = rows.garment[y];
      const by = pull[y];
      if (!row || by < 0.5) continue;
      const edge = side === 'left' ? row.left : row.right;
      const room = side === 'left' ? 440 - edge : edge - 584;
      const span = Math.max(2.2 * by, Math.min(90, room));
      for (let k = Math.floor(-by); k <= span; k++) {
        // k: distance inwards from the old edge at the destination; s: the same at the source.
        const s = Math.max(0, (k + by) / (1 + by / span));
        const x = side === 'left' ? edge + k : edge - k;
        const from = side === 'left' ? edge + s : edge - s;
        if (x >= 0 && x < width) sample(raised, out, y * width + x, from, y);
      }
    }
  }
  return out;
}

/** Share of garment-photo pixels close to a colour. */
async function photoColourShare(photo: Buffer, colour: Rgb): Promise<number> {
  const px = await sharp(photo, { limitInputPixels: 25_000_000 })
    .rotate()
    .resize(192, 192, { fit: 'inside' })
    .flatten({ background: '#ffffff' })
    .toColourspace('srgb')
    .removeAlpha()
    .raw({ depth: 'uchar' })
    .toBuffer();
  let near = 0;
  for (let o = 0; o < px.length; o += 3) if (rgbDistance(px, o, colour) < 70) near++;
  return near / (px.length / 3);
}

/**
 * While editing a top the model may redraw the shorts below it. Cut them off at the hem, but only when a
 * clear edge separates a colour the garment photo does not contain (a two-tone hem must survive).
 */
async function removeBelowHem(px: Buffer, alpha: Buffer, before: Buffer, photo: Buffer): Promise<Buffer> {
  const { width, height } = CANVAS;
  const from = 600;
  let bottom = -1;
  for (let y = height - 1; y >= 0 && bottom < 0; y--)
    for (let x = 440; x < 584; x++)
      if (alpha[y * width + x] >= 128) {
        bottom = y;
        break;
      }
  const mean = (x: number, y0: number): [number, number, number] => {
    const sum: [number, number, number] = [0, 0, 0];
    for (let y = y0; y < y0 + 6; y++) for (let c = 0; c < 3; c++) sum[c] += px[(y * width + x) * 3 + c] / 6;
    return sum;
  };
  const edge = (x: number, y: number) => rgbDistance(mean(x, y - 8), 0, mean(x, y + 2));
  let hem = -1,
    strongest = 0;
  for (let y = from; y < bottom - 12; y++) {
    let sum = 0,
      strong = 0,
      columns = 0;
    for (let x = 440; x < 584; x += 2) {
      if (alpha[y * width + x] < 128) continue;
      const value = edge(x, y);
      columns++;
      sum += value;
      if (value >= 35) strong++;
    }
    if (columns < 50 || strong / columns < 0.7) continue;
    if (sum / columns > strongest) {
      strongest = sum / columns;
      hem = y;
    }
  }
  if (hem < 0 || strongest < 40) return alpha;
  const channels: number[][] = [[], [], []];
  for (let y = hem + 10; y <= bottom; y++)
    for (let x = 300; x < 724; x += 2)
      if (alpha[y * width + x] >= 250)
        for (let c = 0; c < 3; c++) channels[c].push(px[(y * width + x) * 3 + c]);
  if (channels[0].length < 100) return alpha;
  const below: Rgb = [median(channels[0]), median(channels[1]), median(channels[2])];
  // Shorts the model left as they were are not part of the top, whatever colours the photo contains.
  let same = 0,
    seen = 0;
  for (let y = hem + 10; y <= bottom; y++)
    for (let x = 400; x < 624; x++) {
      const i = y * width + x;
      if (alpha[i] < 250) continue;
      seen++;
      if (rgbDistance(px, i * 3, [before[i * 3], before[i * 3 + 1], before[i * 3 + 2]]) <= 40) same++;
    }
  const unchanged = seen > 0 && same / seen >= 0.6;
  if (!unchanged && (await photoColourShare(photo, below)) >= 0.003) return alpha;
  // Follow a curved hem column by column, smoothed so a fold cannot leave a tooth.
  const line: number[] = [];
  for (let x = 0; x < width; x++) {
    let best = -1,
      value = 35;
    for (let y = hem - 25; y <= Math.min(bottom - 3, hem + 25); y++) {
      if (alpha[y * width + x] < 128) continue;
      const e = edge(x, y);
      if (e > value) {
        value = e;
        best = y;
      }
    }
    line.push(best);
  }
  const out = Buffer.from(alpha);
  for (let x = 0; x < width; x++) {
    let reach = 15;
    let near: number[] = [];
    while (near.length < 8 && reach < width) {
      near = line.slice(Math.max(0, x - reach), x + reach + 1).filter((y) => y >= 0);
      reach *= 2;
    }
    const cut = near.length ? median(near) : hem;
    for (let y = cut; y < height; y++) out[y * width + x] = 0;
  }
  return out;
}

/** A top ends in one piece; a gap between two legs means shorts or trousers are still in the layer. */
function assertNoLegs(alpha: Buffer): void {
  const { width, height } = CANVAS;
  let rows = 0; // a ragged hem can open for a few rows; legs stay apart
  for (let y = 600; y < height; y++) {
    let left = 0,
      right = 0,
      gap = 0;
    for (let x = 380; x < 644; x++) {
      const on = alpha[y * width + x] >= 128;
      if (x < 490 && on) left++;
      else if (x >= 534 && on) right++;
      else if (x >= 490 && x < 534 && !on) gap++;
    }
    rows = left >= 30 && right >= 30 && gap >= 5 ? rows + 1 : 0;
    if (rows >= 10)
      throw new AssetQualityError('Üst giysi katmanına alt giysi karışmış; katman güvenle ayrılamadı.');
  }
}

/** Structural completeness for TOP: a torso without gaps and a roughly symmetric outline. */
export function assertCompleteTop(alpha: Uint8Array | Buffer): void {
  const { width, height } = CANVAS;
  let top: number = height,
    bottom = -1;
  for (let y = 0; y < height; y++)
    if (alpha[y * width + 512] >= 128) {
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  let torso = 0,
    covered = 0,
    both = 0,
    either = 0;
  for (let y = top; y <= bottom; y++)
    for (let x = 440; x < 584; x++) {
      torso++;
      if (alpha[y * width + x] >= 128) covered++;
    }
  for (let y = 0; y < height; y++)
    for (let x = 512; x < width; x++) {
      const right = alpha[y * width + x] >= 128;
      const left = alpha[y * width + (1023 - x)] >= 128;
      if (right && left) both++;
      if (right || left) either++;
    }
  if (bottom - top < 150 || covered / torso < 0.97 || both / either < 0.8)
    throw new AssetQualityError(
      'Kıyafet katmanı eksik ayrıldı. Bu kıyafet rengi ten veya arka planla karışıyor olabilir.',
    );
}
const DIFF_FULL = 60;

/**
 * Turn a dressed avatar (same canvas, opaque) back into a reusable transparent garment layer: keep only
 * pixels inside the category region that differ from the undressed baseline. Arms and hands the model
 * kept unchanged stay transparent, so they show through when the layer is placed on the avatar.
 * Limitation: a garment whose OUTLINE matches the avatar, backdrop or skin colour can lose its edge;
 * only enclosed areas are restored. The result still goes through validatePreparedPng.
 */
export async function extractGarmentLayer(
  dressed: Buffer,
  baseline: Buffer,
  category: Category,
  garmentPhoto?: Buffer,
): Promise<Buffer> {
  const decode = (bytes: Buffer) =>
    sharp(bytes, { limitInputPixels: CANVAS.width * CANVAS.height })
      .resize(CANVAS.width, CANVAS.height, { fit: 'fill' })
      .flatten({ background: '#ffffff' })
      .toColourspace('srgb')
      .removeAlpha()
      .raw({ depth: 'uchar' })
      .toBuffer();
  const [after, before] = await Promise.all([decode(dressed), decode(baseline)]);
  const r = LAYER_REGIONS[category];
  const backdrop = measureBackdrop(after);
  const wanted = measureBackdrop(before);
  if (rgbDistance(backdrop, 0, wanted) > 80)
    throw new AssetQualityError('Düzenlenen görselin arka planı değişmiş. Kıyafet güvenle ayrılamadı.');
  const skinZones = SKIN_ZONES[category];
  const fabricZones = FABRIC_ZONES[category];
  const avatarSkin = sampleSkin(before, SKIN_ZONES.TOP!, wanted);
  // Arms hang at a different distance on every body, so trousers take the tone from the avatar's bare legs.
  const skin = category === 'BOTTOM' ? avatarSkin : skinZones && sampleSkin(after, skinZones, backdrop);
  // Skin is removed by hue, so a fabric sharing the skin hue would be removed with it: refuse it.
  if (skin && fabricZones && isSkin(measureFabric(after, fabricZones), 0, skin))
    throw new AssetQualityError('Kıyafet rengi ten rengine çok yakın; katman güvenle ayrılamadı.');
  const keyed = category === 'SHOES' ? shoeMask(after, backdrop, skin) : undefined;
  const mask = keyed?.mask ?? Buffer.alloc(CANVAS.width * CANVAS.height);
  for (let y = r.y; !keyed && y < r.y + r.height; y++)
    for (let x = r.x; x < r.x + r.width; x++) {
      const i = y * CANVAS.width + x;
      const o = i * 3;
      // Background revealed where the model moved an arm is not garment.
      if (rgbDistance(after, o, backdrop) <= backdropTolerance(backdrop)) continue;
      // Skin the model redrew (shifted arms, thighs where shorts were erased) is not garment either.
      if (skin && isSkin(after, o, skin)) continue;
      // Inside a top everything that is neither backdrop nor skin is fabric, even if it matches the avatar's
      // undershirt in colour; unchanged shorts below it are cut at the hem afterwards.
      if (category === 'TOP') {
        mask[i] = isBackdropLike(after, i, backdrop) ? 0 : 255;
        continue;
      }
      const diff = Math.max(
        Math.abs(after[o] - before[o]),
        Math.abs(after[o + 1] - before[o + 1]),
        Math.abs(after[o + 2] - before[o + 2]),
      );
      mask[i] =
        diff <= DIFF_SOFT
          ? 0
          : diff >= DIFF_FULL
            ? 255
            : Math.round(((diff - DIFF_SOFT) * 255) / (DIFF_FULL - DIFF_SOFT));
    }
  // Close pinholes and drop isolated specks, then soften the edge slightly.
  const cleaned = await sharp(mask, { raw: { ...CANVAS, channels: 1 } })
    .median(5)
    .blur(0.8)
    .extractChannel(0)
    .raw()
    .toBuffer();
  const clipped = Buffer.alloc(mask.length);
  for (let y = r.y; y < r.y + r.height; y++)
    for (let x = r.x; x < r.x + r.width; x++) clipped[y * CANVAS.width + x] = cleaned[y * CANVAS.width + x];
  let solid = solidGarmentMask(clipped, category === 'SHOES' ? 2 : 1);
  if (category === 'TOP') {
    if (garmentPhoto) solid = await removeBelowHem(after, solid, before, garmentPhoto);
    assertNoLegs(solid);
    assertCompleteTop(solid);
  }
  const filled = Buffer.alloc(mask.length);
  let picture: Buffer = after;
  if (category === 'TOP') {
    const fitted = fitTopToBody(after, solid, before, wanted, avatarSkin);
    solid = fitted.alpha;
    picture = fitted.px;
    assertTopCovers(solid, before, wanted, avatarSkin);
  }
  if (category === 'BOTTOM') {
    const uncovered = solid;
    solid = coverExposedLegs(uncovered, before, after, wanted, skin);
    for (let i = 0; i < filled.length; i++) filled[i] = solid[i] >= 128 && uncovered[i] < 128 ? 1 : 0;
    assertCompleteBottom(solid);
    // Filled pixels still hold the backdrop here, so judge only what the model drew.
    if (garmentPhoto) await assertOnlyGarmentColours(after, uncovered, garmentPhoto);
  }
  if (category === 'SHOES') {
    const uncovered = solid;
    assertCompleteShoes(uncovered);
    if (keyed) assertShoesKept(await smoothOutline(uncovered), keyed.drawn);
    if (garmentPhoto) await assertOnlyGarmentColours(after, uncovered, garmentPhoto);
    const fitted = fitShoesToFeet(after, uncovered, before, wanted);
    solid = fitted.alpha;
    assertCompleteShoes(solid); // a stretch must not run into the region border
    picture = fitted.px;
  }
  const outline = await smoothOutline(solid);
  const colour = despillEdge(picture, outline, filled, backdrop);
  const rgba = Buffer.alloc(CANVAS.width * CANVAS.height * 4);
  for (let i = 0; i < mask.length; i++) {
    const x = i % CANVAS.width;
    const y = (i - x) / CANVAS.width;
    const inside = x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
    const alpha = inside && outline[i] >= 40 ? outline[i] : 0;
    rgba[i * 4] = colour[i * 3];
    rgba[i * 4 + 1] = colour[i * 3 + 1];
    rgba[i * 4 + 2] = colour[i * 3 + 2];
    rgba[i * 4 + 3] = alpha;
  }
  return sharp(rgba, { raw: { ...CANVAS, channels: 4 } })
    .png()
    .toBuffer();
}

export async function rasterizeAsset(asset: PreparedAsset): Promise<Buffer> {
  return sharp(asset.data, { limitInputPixels: 25_000_000 })
    .resize(CANVAS.width, CANVAS.height, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

export async function layerThumbnail(asset: PreparedAsset, category: Category): Promise<PreparedAsset> {
  const region = LAYER_REGIONS[category];
  const data = await sharp(asset.data)
    .extract({ left: region.x, top: region.y, width: region.width, height: region.height })
    .resize(320, 400, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  return { data, mimeType: 'image/png' };
}
