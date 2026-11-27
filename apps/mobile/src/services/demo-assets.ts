import type { ImageSourcePropType } from 'react-native';
import {
  DEMO_ITEMS,
  DEMO_MODELS,
  type DemoModelId,
  type WardrobeCategory,
  type WardrobeItem,
} from '@stylim/shared';
import { MODEL_LAYERS, type ModelLayerId } from './demo-model-layers';

// Literal requires let Metro package every layer for offline native/web use. The tiny
// factories defer loading until rendering and keep provenance checks testable in Node.
const layers = {
  'top-ivory': () => require('../../assets/demo-realistic/top-ivory.webp') as ImageSourcePropType,
  'top-black': () => require('../../assets/demo-realistic/top-black.webp') as ImageSourcePropType,
  'top-sage': () => require('../../assets/demo-realistic/top-sage.webp') as ImageSourcePropType,
  'top-blue': () => require('../../assets/demo-realistic/top-blue.webp') as ImageSourcePropType,
  'top-stone': () => require('../../assets/demo-realistic/top-stone.webp') as ImageSourcePropType,
  'top-white': () => require('../../assets/demo-realistic/top-white.webp') as ImageSourcePropType,
  'bottom-black-jeans': () =>
    require('../../assets/demo-realistic/bottom-black-jeans.webp') as ImageSourcePropType,
  'shoes-cream-runner': () =>
    require('../../assets/demo-realistic/shoes-cream-runner.webp') as ImageSourcePropType,
  'bottom-charcoal': () => require('../../assets/demo-realistic/bottom-charcoal.webp') as ImageSourcePropType,
  'bottom-sand': () => require('../../assets/demo-realistic/bottom-sand.webp') as ImageSourcePropType,
  'bottom-denim': () => require('../../assets/demo-realistic/bottom-denim.webp') as ImageSourcePropType,
  'bottom-olive': () => require('../../assets/demo-realistic/bottom-olive.webp') as ImageSourcePropType,
  'bottom-shorts': () => require('../../assets/demo-realistic/bottom-shorts.webp') as ImageSourcePropType,
  'shoes-court': () => require('../../assets/demo-realistic/shoes-court.webp') as ImageSourcePropType,
  'shoes-loafer': () => require('../../assets/demo-realistic/shoes-loafer.webp') as ImageSourcePropType,
  'shoes-boots': () => require('../../assets/demo-realistic/shoes-boots.webp') as ImageSourcePropType,
  'glasses-dark': () => require('../../assets/demo-realistic/glasses-dark.webp') as ImageSourcePropType,
  'glasses-round': () => require('../../assets/demo-realistic/glasses-round.webp') as ImageSourcePropType,
} as const;
export type DemoCatalogId = keyof typeof layers;
export type DemoAssetId = DemoCatalogId | ModelLayerId;
const localSources = new Map<DemoAssetId, ImageSourcePropType>();
export function bundledDemoEntries(): [DemoAssetId, ImageSourcePropType][] {
  return [
    ...Object.entries({ ...layers, ...MODEL_LAYERS }).map(
      ([id, load]) => [id as DemoAssetId, load()] as [DemoAssetId, ImageSourcePropType],
    ),
  ];
}
export function cacheDemoSource(id: DemoAssetId, source: ImageSourcePropType): void {
  localSources.set(id, source);
}
export const DEMO_THUMBNAIL_CROPS: Record<
  WardrobeCategory,
  { x: number; y: number; width: number; height: number }
> = {
  TOP: { x: 260, y: 320, width: 510, height: 560 },
  BOTTOM: { x: 320, y: 730, width: 390, height: 710 },
  SHOES: { x: 320, y: 1300, width: 390, height: 210 },
  GLASSES: { x: 410, y: 160, width: 205, height: 160 },
};

/** A display name or item ID is never sufficient to replace a user's prepared photo. */
export function demoCatalogId(item: WardrobeItem): DemoCatalogId | null {
  if (item.processingStatus !== 'READY' || !item.preparationKey?.startsWith('demo-v1:')) return null;
  const id = item.preparationKey.slice('demo-v1:'.length);
  if (!Object.prototype.hasOwnProperty.call(layers, id)) return null;
  const catalog = DEMO_ITEMS.find((candidate) => candidate.id === id);
  return catalog?.category === item.category ? (id as DemoCatalogId) : null;
}
export function demoItemSource(item: WardrobeItem): ImageSourcePropType | null {
  const id = demoCatalogId(item);
  return id ? (localSources.get(id) ?? layers[id]()) : null;
}
/** Undefined is the Welcome/demo default. Other avatar URIs stay untouched. */
export function demoModelId(baseAsset?: string): DemoModelId | null {
  if (baseAsset === undefined) return 'model-1';
  return DEMO_MODELS.find((model) => model.assetUrl === baseAsset)?.id ?? null;
}
export function isDemoAvatarAsset(baseAsset?: string): boolean {
  return demoModelId(baseAsset) !== null;
}
function modelSource(id: string): ImageSourcePropType | null {
  if (!Object.prototype.hasOwnProperty.call(MODEL_LAYERS, id)) return null;
  const layer = id as ModelLayerId;
  return localSources.get(layer) ?? MODEL_LAYERS[layer]();
}
export function demoModelPortrait(model: DemoModelId): ImageSourcePropType | null {
  return modelSource(`${model}/base`);
}
/**
 * Pictures prepared for one bundled person. A top is drawn with the arms that wear it, so it replaces the
 * upper body; the face and legs stay the same pixels. Trousers hide their waist under a top, and shoes hide
 * their collar under long trousers. Pieces outside the bundled catalog return null and keep their own layer.
 */
export function demoModelLayers(
  baseAsset: string | undefined,
  items: readonly WardrobeItem[],
): { base: ImageSourcePropType; pieces: Map<string, ImageSourcePropType> } | null {
  const model = demoModelId(baseAsset);
  if (!model) return null;
  const worn = new Map(items.map((item) => [item.category, demoCatalogId(item)]));
  const top = worn.get('TOP');
  const bottom = worn.get('BOTTOM');
  const base = modelSource(`${model}/${top ? 'legs-top' : 'base'}`);
  if (!base) return null;
  const pieces = new Map<string, ImageSourcePropType>();
  for (const item of items) {
    const id = demoCatalogId(item);
    if (!id) continue;
    const variant =
      item.category === 'BOTTOM' && !top
        ? `${id}-waist`
        : item.category === 'SHOES' && bottom && bottom !== 'bottom-shorts'
          ? `${id}-low`
          : id;
    const source = modelSource(`${model}/${variant}`);
    if (source) pieces.set(item.id, source);
  }
  return { base, pieces };
}
