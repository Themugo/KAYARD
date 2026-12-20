// ============================================================
// KAYARD.KE — operational capacity (R17, owner policy)
// VISIBILITY and CAPACITY are different facts:
//   * a verified, active business may stay publicly listed with zero eligible professionals;
//   * it must then NOT look operationally available: no bookable slots, no new booking, `acceptingAssignments:false`.
// The number comes from ONE place, the database function kayard_provider_capacity(), which mirrors the assignment gate
// (confirmed + active + available member, approved account, role performs the profession, APPROVED + UNEXPIRED profile, active branch).
// This module never recomputes it. Only a boolean (and a fixed message) is ever published, never a count or a person.
// ============================================================
import { getSupabase } from '../utils/supabase.js';
import { AppError } from '../utils/AppError.js';

export const NO_CAPACITY_CODE = 'PROVIDER_NO_CAPACITY';
export const NO_CAPACITY_MESSAGE = {
  inspection_company: 'This business has no verified inspector available right now. You can view its profile, but it cannot take new inspections yet.',
  garage_business: 'This garage has no verified mechanic available right now. You can view its profile, but it cannot take new work yet.',
};
export const noCapacityMessage = (businessType) => NO_CAPACITY_MESSAGE[businessType] || NO_CAPACITY_MESSAGE.inspection_company;

/** Map(providerId -> integer capacity). Fails CLOSED: if the database cannot answer, nobody is reported as available. */
export async function capacitiesFor(providerIds) {
  const ids = [...new Set((providerIds || []).filter(Boolean))].slice(0, 200);
  const map = new Map(ids.map((id) => [id, 0]));
  if (!ids.length) return map;
  try {
    const { data, error } = await getSupabase().rpc('kayard_provider_capacities', { p_providers: ids });
    if (error) return map;   // closed: 0 everywhere; callers show "not accepting" rather than inventing capacity
    for (const [id, n] of Object.entries(data || {})) map.set(id, Number(n) || 0);
  } catch { /* closed */ }
  return map;
}

export async function capacityFor(providerId) { return (await capacitiesFor([providerId])).get(providerId) || 0; }

/** The only public shape: a boolean and a fixed sentence. */
export const publicAvailability = (capacity, businessType) => capacity > 0
  ? { acceptingAssignments: true, message: null }
  : { acceptingAssignments: false, message: noCapacityMessage(businessType) };

export async function assertHasCapacity(provider) {
  if ((await capacityFor(provider.id)) <= 0) {
    throw new AppError(noCapacityMessage(provider.business_type), 409, { code: NO_CAPACITY_CODE });
  }
}
