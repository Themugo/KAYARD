export type InventoryGridColumns = 1 | 2 | 3 | 4 | 5;

/**
 * Columns actually rendered for the result area's width. Mirrors the CSS
 * container queries in index.css (.kayard-inventory-grid):
 *   <320 -> 1, <760 -> 2, <940 -> 3, <1280 -> at most 4, >=1280 -> requested.
 * Phone-class screens (viewport < 768px): two compact cards per row when the result area is >= 390px (one below).
 * Mirrors the final container queries in homepage-classic-teal.css.
 */
export const PHONE_LAYOUT_MAX_VIEWPORT = 767;

export function getEffectiveGridColumns(
  requested: 3 | 4 | 5,
  containerWidth: number,
  phoneLayout = false,
): InventoryGridColumns {
  // Phone-class screens (<768px viewport): two compact cards per row once the result area is >= 390px, else one.
  if (phoneLayout) return containerWidth > 0 && containerWidth < 390 ? 1 : 2;
  if (!(containerWidth > 0)) return requested; // not measured yet (SSR/first paint)
  if (containerWidth < 320) return 1;
  if (containerWidth < 760) return 2;
  if (containerWidth < 940) return 3;
  if (containerWidth < 1280) return requested === 3 ? 3 : 4;
  return requested;
}

/** Column choices that can really be rendered at this width (never offers an unusable layout). */
export function getAvailableGridColumns(containerWidth: number, phoneLayout = false): Array<3 | 4 | 5> {
  if (phoneLayout) return [];
  if (!(containerWidth > 0)) return [3, 4, 5];
  if (containerWidth < 760) return [];
  if (containerWidth < 940) return [3];
  if (containerWidth < 1280) return [3, 4];
  return [3, 4, 5];
}

export interface InventoryFilterRangeValues {
  minPrice: number;
  maxPrice: number;
  minYear: number;
  maxYear: number;
}

export function validateInventoryFilterRanges(values: InventoryFilterRangeValues): string | null {
  if (values.minPrice > values.maxPrice) {
    return 'Minimum price cannot be greater than maximum price.';
  }
  if (values.minYear > 0 && values.maxYear > 0 && values.minYear > values.maxYear) {
    return 'From year cannot be later than the To year.';
  }
  return null;
}
