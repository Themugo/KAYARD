/** Canonical listing image limits shared by route enforcement and owner inventory projections. */
export const MAX_LISTING_IMAGES_CEILING = 20;
export const MAX_LISTING_IMAGES_PER_REQUEST = 10;
// Vehicle photos only; preserve the separate general-purpose upload limits.
export const MAX_LISTING_IMAGE_BYTES = 10 * 1024 * 1024;

/**
 * Pure: does a listing's photo count break the admin-configured cap?
 * Existing listings above a LOWERED cap keep their photos (never trimmed); they just cannot grow.
 * @returns {null | { max:number, message:string }}
 */
export function imageCapViolation({ max, incomingTotal, existingCount = 0 }) {
  const total = Number(incomingTotal);
  if (!Number.isFinite(total) || total <= max) return null;
  if (total <= existingCount) return null; // not growing: a shrink or same-size edit of an already-over-cap listing is allowed
  return { max, message: `Maximum ${max} images allowed per listing. This change would leave ${total}.` };
}
