import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { BODY_TYPE_ALIAS_GROUPS, bodyTypeMatches, canonicalBodyFilterValue, BODY_TYPES, LISTING_BODY_TYPES_DEALER, LISTING_BODY_TYPES_PERSONAL, GALLERY_FILTER_BODY_TYPES, HOME_SEARCH_BODY_TYPES, MOBILE_FILTER_BODY_TYPES, bodyTypeLabel } from '../../config/vehicleBodyTypes';
// @ts-ignore backend ESM helper (plain JS) shares the same synonym groups
import { BODY_TYPE_ALIAS_GROUPS as BACKEND_GROUPS, expandBodyTypeFilter, bodyTypeMatches as backendMatches, bodyTypeInCondition } from '../../../backend/utils/bodyTypeAliases.js';
import { LISTING_BODY_TYPES } from '../../pages/dealer/dashboard/DealerListingForm';

const ids = new Set(BODY_TYPES.map((b) => b.id));
describe('canonical vehicle body types', () => {
  it('ids are unique and every view is a subset of the canonical list', () => {
    expect(ids.size).toBe(BODY_TYPES.length);
    for (const v of [LISTING_BODY_TYPES_DEALER, LISTING_BODY_TYPES_PERSONAL, GALLERY_FILTER_BODY_TYPES, MOBILE_FILTER_BODY_TYPES, HOME_SEARCH_BODY_TYPES.map((b) => b.id)]) for (const id of v) expect(ids.has(id)).toBe(true);
  });
  it('every consumer keeps EXACTLY its previous stored/filter values and order (no identifier changes)', () => {
    expect(LISTING_BODY_TYPES_DEALER).toEqual(['Sedan', 'Hatchback', 'SUV', 'Station Wagon', 'Pickup', 'Van', 'Coupe', 'Convertible', 'Minibus', 'Truck']);
    expect(LISTING_BODY_TYPES).toEqual(LISTING_BODY_TYPES_DEALER);
    expect(LISTING_BODY_TYPES_PERSONAL).toEqual(['SUV', 'Sedan', 'Hatchback', 'Wagon', 'Coupe', 'Pickup', 'Van', 'Truck', 'Convertible', 'Other']);
    expect(GALLERY_FILTER_BODY_TYPES).toEqual(['SUV', 'Sedan', 'Coupe', 'Truck', 'Convertible', 'Hatchback']);
    expect(MOBILE_FILTER_BODY_TYPES).toEqual(['SUV', 'Sedan', 'Pickup', 'Truck', 'Hatchback', 'Coupe', 'Wagon']);
    expect(HOME_SEARCH_BODY_TYPES.map((b) => [b.id, b.label])).toEqual([['SUV', 'SUV / 4x4'], ['Sedan', 'Sedan / Luxury'], ['Truck', 'Pickup / Commercial'], ['Coupe', 'Coupe / Sports'], ['Hatchback', 'Hatchback']]);
  });
  it('display labels never replace identifiers', () => {
    expect(bodyTypeLabel('Truck')).toBe('Truck');
    expect(HOME_SEARCH_BODY_TYPES.find((b) => b.label.startsWith('Pickup'))?.id).toBe('Truck');
  });
  it('consumers no longer carry their own hardcoded body-type arrays', () => {
    const root = process.cwd();
    for (const f of ['src/components/gallery/FilterSidebar.tsx', 'src/components/mobile/MobileFilterDrawer.jsx', 'src/components/home/GlobalSearchSection.tsx', 'src/pages/dealer/dashboard/DealerListingForm.tsx', 'src/features/PrivateSellerPlatform/pages/PrivateSellerPlatform.tsx', 'src/features/PrivateSellerPlatform/pages/PersonalSellingModule.tsx']) {
      const src = fs.readFileSync(path.join(root, f), 'utf8');
      expect(src, f).toContain('vehicleBodyTypes');
      expect(src, f).not.toMatch(/\['SUV',\s*'Sedan'|<option value="Hatchback"|'Station Wagon', 'Pickup'/);
    }
  });
  it('synonyms: Wagon and Station Wagon display as one label and match each other; stored identifiers are unchanged', () => {
    expect(bodyTypeLabel('Wagon')).toBe('Station Wagon');
    expect(bodyTypeLabel('Station Wagon')).toBe('Station Wagon');
    expect(LISTING_BODY_TYPES_PERSONAL).toContain('Wagon');
    expect(LISTING_BODY_TYPES_DEALER).toContain('Station Wagon');
    expect(canonicalBodyFilterValue('Wagon')).toBe('Station Wagon');
    for (const [f, s] of [['Wagon', 'Station Wagon'], ['Station Wagon', 'Wagon'], ['wagon', 'WAGON'], ['Station Wagon', 'Station Wagon']]) expect(bodyTypeMatches(f, s)).toBe(true);
    expect(bodyTypeMatches('Wagon', 'SUV')).toBe(false);
  });
  it('Truck and Pickup are NOT merged (owner decision pending): the group is defined but disabled', () => {
    expect(BODY_TYPE_ALIAS_GROUPS.find((g) => g.id === 'pickup-truck')?.enabled).toBe(false);
    expect(bodyTypeMatches('Truck', 'Pickup')).toBe(false);
    expect(canonicalBodyFilterValue('Pickup')).toBe('Pickup');
  });
  it('frontend and backend synonym groups are identical and the backend expands filters the same way', () => {
    expect(JSON.parse(JSON.stringify(BACKEND_GROUPS))).toEqual(JSON.parse(JSON.stringify(BODY_TYPE_ALIAS_GROUPS)));
    expect(expandBodyTypeFilter('Wagon').sort()).toEqual(['Station Wagon', 'Wagon']);
    expect(expandBodyTypeFilter('Truck')).toEqual(['Truck']);
    expect(backendMatches('Station Wagon', 'wagon')).toBe(true);
    expect(bodyTypeInCondition('Wagon').$in).toEqual(expect.arrayContaining(['Wagon', 'Station Wagon']));
    expect(bodyTypeInCondition('SUV')).toBeNull(); // no synonym group: the existing exact-text filter is kept
  });
});
