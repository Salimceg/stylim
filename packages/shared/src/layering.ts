import type { GarmentLayer, WardrobeItem } from './models';

export interface LayerPlan {
  /** SVG path of the visible part of the avatar picture; null draws all of it. */
  base: string | null;
  /** SVG path of the visible part per item; an absent item is drawn completely. */
  clips: Map<string, string>;
  /** Pieces prepared for another avatar: drawing them would show that person. */
  hidden: Set<string>;
}
const W = 1024;
const H = 1536;
const clamp = (value: number, low: number, high: number) =>
  Number.isFinite(value) ? Math.max(low, Math.min(high, Math.round(value))) : low;
const box = (x0: number, y0: number, x1: number, y1: number) => `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
type Upper = Extract<GarmentLayer, { kind: 'upper-body' }>;

/** Parts below a top: hidden beside the cloth, widening smoothly to the hips under the hem. */
function belowHem(top: Upper, hips?: { left: number; right: number; until: number }): string {
  const hem = clamp(top.hem, 600, 1000);
  const side = clamp(top.sideHem, hem - 70, hem);
  const left = clamp(top.left, 200, 500);
  const right = clamp(top.right, 524, 824);
  const l = hips ? Math.max(left + 2, hips.left) : left + 2;
  const r = hips ? Math.min(right - 2, hips.right) : right - 2;
  const outerLeft = hips ? hips.left : 0;
  const outerRight = hips ? hips.right : W;
  const wideLeft = Math.max(outerLeft, left - 76);
  const wideRight = Math.min(outerRight, right + 76);
  const start = side - 26;
  const wide = side + 44;
  const end = hips ? Math.max(wide, hips.until) : H;
  const taper =
    `M${l} ${start}H${r}V${side - 4}Q${r} ${side + 14} ${wideRight} ${wide}H${outerRight}V${end}` +
    `H${outerLeft}V${wide}H${wideLeft}Q${l} ${side + 14} ${l} ${side - 4}Z`;
  return hips && end < H ? `${taper}${box(0, end - 1, W, H)}` : taper;
}

/** Pure geometry for the renderer; older pieces without layer data keep their complete picture. */
export function planLayers(items: readonly WardrobeItem[], avatarId?: string): LayerPlan {
  const hidden = new Set(
    items
      .filter((item) => item.layer?.avatarId && avatarId && item.layer.avatarId !== avatarId)
      .map((item) => item.id),
  );
  const worn = items.filter((item) => !hidden.has(item.id));
  const of = <K extends GarmentLayer['kind']>(kind: K) =>
    worn.find((item) => item.layer?.kind === kind)?.layer as Extract<GarmentLayer, { kind: K }> | undefined;
  const top = of('upper-body');
  const bottom = of('bottom');
  const clips = new Map<string, string>();
  for (const item of worn) {
    if (item.category === 'BOTTOM' && top) clips.set(item.id, belowHem(top));
    if (item.category === 'SHOES' && bottom?.long)
      clips.set(item.id, box(0, clamp(bottom.cuff, 1200, 1480) - 90, W, H));
  }
  const base = top
    ? belowHem(top, {
        left: clamp(top.hipLeft, 200, 500),
        right: clamp(top.hipRight, 524, 824),
        until: clamp(top.handEnd, 700, 1000),
      })
    : null;
  return { base, clips, hidden };
}
