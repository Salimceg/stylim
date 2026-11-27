import {
  CATEGORY_SELECTION_KEYS,
  isReadyItem,
  sanitizeSelection,
  type OutfitSelection,
  type WardrobeItem,
} from '@stylim/shared';

/** A temporary composition only: never writes the selected outfit, jobs, credits or assets. */
export function garmentPreviewSelection(
  itemId: string,
  selection: OutfitSelection,
  items: readonly WardrobeItem[],
  showGarment = true,
): OutfitSelection | null {
  const item = items.find((candidate) => candidate.id === itemId);
  if (!item || !isReadyItem(item)) return null;
  return {
    ...sanitizeSelection(selection, items),
    [CATEGORY_SELECTION_KEYS[item.category]]: showGarment ? item.id : null,
  };
}
