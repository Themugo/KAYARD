import type { BodyStyle } from '../types';

/**
 * Canonical vehicle body-type source.
 *
 * Classification of the places body types appear:
 *  - listing creation option   -> LISTING_BODY_TYPES_DEALER, LISTING_BODY_TYPES_PERSONAL (the value is STORED on the listing as free text)
 *  - search filter (shown)     -> GALLERY_FILTER_BODY_TYPES, HOME_SEARCH_BODY_TYPES, MOBILE_FILTER_BODY_TYPES (sent as an exact-text filter)
 *  - DB-backed category        -> API facets (searchService distinct values) used by the marketplace page; not a static list
 *  - master data               -> Admin > Configuration Center `body_type` entries (not read by any public filter today)
 *  - developer identifier      -> the `BodyStyle` type in src/types
 *
 * `id` is the stored/filter VALUE and is never changed to tidy a display name (existing listings, saved searches and the exact-text
 * backend filter depend on it). `label` is presentation only. Each view below reproduces its consumer's previous options and order exactly.
 * Known inconsistencies are deliberately preserved and reported for owner decision (see the Slice 3 section of the implementation report):
 *  - dealer listings store "Station Wagon", personal listings store "Wagon";
 *  - filters offer "Truck" (labelled Pickup / Commercial) while listings can store "Pickup".
 */
export type BodyTypeEntry = { id: string; label: string };

export const BODY_TYPES: readonly BodyTypeEntry[] = [
  { id: 'Sedan', label: 'Sedan' }, { id: 'Hatchback', label: 'Hatchback' }, { id: 'SUV', label: 'SUV' },
  { id: 'Station Wagon', label: 'Station Wagon' }, { id: 'Wagon', label: 'Station Wagon' }, { id: 'Pickup', label: 'Pickup' },
  { id: 'Van', label: 'Van' }, { id: 'Coupe', label: 'Coupe' }, { id: 'Convertible', label: 'Convertible' },
  { id: 'Minibus', label: 'Minibus' }, { id: 'Truck', label: 'Truck' }, { id: 'Other', label: 'Other' },
];
const byId = new Map(BODY_TYPES.map((b) => [b.id, b]));
const pick = (ids: string[]): BodyTypeEntry[] => ids.map((id) => {
  const e = byId.get(id);
  if (!e) throw new Error(`Unknown body type id: ${id}`);
  return e;
});
const withLabels = (rows: Array<[string, string]>): BodyTypeEntry[] => rows.map(([id, label]) => ({ ...(byId.get(id) ?? (() => { throw new Error(`Unknown body type id: ${id}`); })()), label }));

export const bodyTypeLabel = (id: string): string => byId.get(id)?.label ?? id;

/**
 * Synonym groups (same as backend/utils/bodyTypeAliases.js; a contract test keeps them identical). Stored identifiers are never rewritten:
 * "Wagon" and "Station Wagon" both exist in listings. They DISPLAY as "Station Wagon" and a filter for either matches both.
 * The pickup/truck group is defined but disabled until the owner decides the terminology (Phase B.1 decision register).
 */
export const BODY_TYPE_ALIAS_GROUPS: ReadonlyArray<{ id: string; primary: string; members: string[]; enabled: boolean }> = [
  { id: 'station-wagon', primary: 'Station Wagon', members: ['Station Wagon', 'Wagon'], enabled: true },
  { id: 'pickup-truck', primary: 'Truck', members: ['Truck', 'Pickup'], enabled: false },
];
const lc = (v: unknown) => String(v ?? '').trim().toLowerCase();
const groupOf = (v: unknown) => BODY_TYPE_ALIAS_GROUPS.find((g) => g.enabled && g.members.some((m) => lc(m) === lc(v)));
/** The single value a filter chip should send for a stored spelling (so synonyms do not appear as two chips). */
export const canonicalBodyFilterValue = (v: string): string => groupOf(v)?.primary ?? v;
/** True when a listing's stored body type satisfies a filter value (case-insensitive, synonym-aware). */
export const bodyTypeMatches = (filterValue: unknown, storedValue: unknown): boolean => {
  const g = groupOf(filterValue);
  return g ? g.members.some((m) => lc(m) === lc(storedValue)) : lc(filterValue) === lc(storedValue);
};

/** Dealer listing form options (previous LISTING_BODY_TYPES), as stored values. */
export const LISTING_BODY_TYPES_DEALER: string[] = pick(['Sedan', 'Hatchback', 'SUV', 'Station Wagon', 'Pickup', 'Van', 'Coupe', 'Convertible', 'Minibus', 'Truck']).map((b) => b.id);
/** Personal-seller listing form options (previously inlined twice), as stored values. */
export const LISTING_BODY_TYPES_PERSONAL: string[] = pick(['SUV', 'Sedan', 'Hatchback', 'Wagon', 'Coupe', 'Pickup', 'Van', 'Truck', 'Convertible', 'Other']).map((b) => b.id);
/** Gallery sidebar filter. */
export const GALLERY_FILTER_BODY_TYPES: BodyStyle[] = pick(['SUV', 'Sedan', 'Coupe', 'Truck', 'Convertible', 'Hatchback']).map((b) => b.id as BodyStyle);
/** Homepage search select: the VALUE is the stored id, the label is display only. */
export const HOME_SEARCH_BODY_TYPES: BodyTypeEntry[] = withLabels([['SUV', 'SUV / 4x4'], ['Sedan', 'Sedan / Luxury'], ['Truck', 'Pickup / Commercial'], ['Coupe', 'Coupe / Sports'], ['Hatchback', 'Hatchback']]);
/** Mobile filter drawer (the drawer prepends its own "All"). */
export const MOBILE_FILTER_BODY_TYPES: string[] = pick(['SUV', 'Sedan', 'Pickup', 'Truck', 'Hatchback', 'Coupe', 'Wagon']).map((b) => b.id);

// Compile-time guarantee: every developer-type BodyStyle value exists in the canonical list.
type CanonicalId = 'Sedan' | 'Hatchback' | 'SUV' | 'Station Wagon' | 'Wagon' | 'Pickup' | 'Van' | 'Coupe' | 'Convertible' | 'Minibus' | 'Truck' | 'Other';
export type BodyStyleIsCanonical = BodyStyle extends CanonicalId ? true : never;
