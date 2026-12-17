// ============================================================
// KAYARD.KE AUTO SERVICES - the TWO canonical business account models.
//
// Single source of truth for registration, validation, capability limits and the
// legacy mapping. A service category or a staff title is NOT an account model.
//
//   inspection_company  -> "Vehicle Inspection Business"
//   garage_business     -> "Garage & Automotive Services Business"
//
// Legacy values that existed in earlier releases (`individual_inspector`,
// `individual_mechanic`) are never accepted as a NEW model. They are mapped
// explicitly (compatibility only) and the original value is preserved in
// `inspection_providers.legacy_business_type` by the 20261129140000 migration.
// ============================================================
import { AppError } from '../../utils/AppError.js';

export const CANONICAL_BUSINESS_MODELS = Object.freeze([
  Object.freeze({
    code: 'inspection_company', label: 'Vehicle Inspection Business',
    allowedCategories: Object.freeze(['pre_purchase_inspection']),
  }),
  Object.freeze({
    code: 'garage_business', label: 'Garage & Automotive Services Business',
    // Everything a garage may do EXCEPT pre-purchase inspection: that is the inspection model's certified service.
    allowedCategories: Object.freeze([
      'diagnostics', 'engine_mechanical', 'transmission_drivetrain', 'electrical_electronics', 'hybrid_ev',
      'body_collision_paint', 'brakes_steering_suspension', 'cooling_hvac', 'tyres_wheels_alignment',
      'roadside_recovery', 'other_specialty',
    ]),
  }),
]);

export const CANONICAL_BUSINESS_CODES = Object.freeze(CANONICAL_BUSINESS_MODELS.map((m) => m.code));

/** Compatibility ONLY. Maps old values onto a canonical model; never creates a new account type. */
export const LEGACY_BUSINESS_TYPE_MAP = Object.freeze({
  individual_inspector: 'inspection_company',
  individual_mechanic: 'garage_business',
});

export const isCanonicalBusinessType = (v) => CANONICAL_BUSINESS_CODES.includes(v);
export const getBusinessModel = (code) => CANONICAL_BUSINESS_MODELS.find((m) => m.code === code) || null;

/**
 * Normalise a requested business type for a NEW or UPDATED registration.
 * Returns { type, legacy }. Throws 400 for anything that is not canonical or a mapped legacy value.
 */
export function normalizeBusinessType(input) {
  const raw = typeof input === 'string' ? input.trim() : '';
  if (isCanonicalBusinessType(raw)) return { type: raw, legacy: null };
  if (Object.prototype.hasOwnProperty.call(LEGACY_BUSINESS_TYPE_MAP, raw)) return { type: LEGACY_BUSINESS_TYPE_MAP[raw], legacy: raw };
  throw new AppError('Choose Vehicle Inspection Business or Garage & Automotive Services Business', 400);
}

/** May a business of this model declare this service category? Unclassified legacy rows are not restricted here (they are queued for review). */
export function modelAllowsCategory(businessType, category) {
  const model = getBusinessModel(businessType);
  if (!model) return true;
  return model.allowedCategories.includes(category);
}
