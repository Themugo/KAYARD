// Body-type SYNONYM groups. Identifiers stored on listings are never rewritten ("Wagon" and "Station Wagon" both exist in live data);
// instead a filter for one member also matches the others, so search results are consistent without a data migration.
// Keep identical to BODY_TYPE_ALIAS_GROUPS in src/config/vehicleBodyTypes.ts (a contract test enforces it).
// enabled:false groups are DEFINED but not applied: they await an owner decision (see the Phase B.1 decision register).
export const BODY_TYPE_ALIAS_GROUPS = Object.freeze([
  { id: "station-wagon", primary: "Station Wagon", members: ["Station Wagon", "Wagon"], enabled: true },
  { id: "pickup-truck", primary: "Truck", members: ["Truck", "Pickup"], enabled: false },
]);

const norm = (v) => String(v ?? "").trim().toLowerCase();

/** All stored spellings that a filter value should match (the value itself when it has no enabled alias group). */
export function expandBodyTypeFilter(value) {
  const v = String(value ?? "").trim();
  if (!v) return [];
  const g = BODY_TYPE_ALIAS_GROUPS.find((x) => x.enabled && x.members.some((m) => norm(m) === norm(v)));
  return g ? [...g.members] : [v];
}

export const bodyTypeMatches = (filterValue, storedValue) => {
  const s = norm(storedValue);
  return expandBodyTypeFilter(filterValue).some((m) => norm(m) === s);
};

/**
 * Query condition for the Mongo-compat layer. NOTE: that layer translates $regex into a plain ILIKE '%term%' and does not understand
 * alternation, so a synonym group is expressed as $in over the known spellings (stored values come from fixed selects, so exact
 * spellings plus lower/upper case variants cover them). Values without a synonym group keep the previous exact-text behaviour (null here).
 */
export const bodyTypeInCondition = (value) => {
  const members = expandBodyTypeFilter(value);
  if (members.length < 2) return null;
  return { $in: [...new Set(members.flatMap((m) => [m, m.toLowerCase(), m.toUpperCase()]))] };
};
