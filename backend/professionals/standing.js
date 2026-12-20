// ============================================================
// KAYARD.KE — professional standing (R16B, owner decision 1)
// ONE definition of "may this person be assigned / act as an inspector or mechanic?":
//   an APPROVED profile of that profession whose expires_at is empty or still in the future.
// pending / draft / submitted / under_review / more_information_required / rejected / suspended / revoked / expired => NOT eligible.
// There is no legacy-role fallback. Mirrors the SQL helper public.kayard_professional_valid(user, profession), which is the
// authoritative gate inside the database functions; this module is the application-layer pre-check and the source of UI status.
// ============================================================
import { getSupabase } from '../utils/supabase.js';
import { AppError } from '../utils/AppError.js';

export const PROFESSIONS = Object.freeze(['inspector', 'mechanic']);
export const NOT_VERIFIED_CODE = 'PROF_NOT_VERIFIED';

export const isCurrent = (p, now = new Date()) => !!p && p.status === 'approved' && !(p.expires_at && new Date(p.expires_at) <= now);

/** Safe, minimal view for team lists and the person's own banner: status + eligibility only (never reasons, documents or notes). */
export const standingView = (profession, p) => ({ profession, status: p ? p.status : 'none', eligible: isCurrent(p) });

export async function standingFor(userId, profession) {
  if (!userId) return null;
  const { data, error } = await getSupabase().from('professional_profiles').select('status,expires_at').eq('user_id', userId).eq('profession', profession).maybeSingle();
  if (error) throw new AppError('Could not check professional verification', 503, { code: 'PROF_UNAVAILABLE' });
  return data || null;
}

export async function hasValidProfessional(userId, profession) { return isCurrent(await standingFor(userId, profession)); }

/** Bulk lookup: Map(userId -> profile row) for one profession. */
export async function standingsFor(userIds, profession) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  const map = new Map();
  if (!ids.length) return map;
  const { data, error } = await getSupabase().from('professional_profiles').select('user_id,status,expires_at').eq('profession', profession).in('user_id', ids);
  if (error) throw new AppError('Could not check professional verification', 503, { code: 'PROF_UNAVAILABLE' });
  for (const r of data || []) map.set(r.user_id, r);
  return map;
}

/** Which profession does a membership role perform in this kind of business? null = not a verified profession. */
export function professionFor(businessType, accessRole) {
  if (businessType === 'garage_business') return ['mechanic', 'technician'].includes(accessRole) ? 'mechanic' : null;
  return ['inspector', 'technician'].includes(accessRole) ? 'inspector' : null;
}

export async function assertValidProfessional(userId, profession, message) {
  if (!(await hasValidProfessional(userId, profession))) {
    throw new AppError(message || `An approved, current ${profession} profile is required`, 409, { code: NOT_VERIFIED_CODE });
  }
}
