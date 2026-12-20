// ============================================================
// KAYARD.KE — PROFESSIONAL VERIFICATION (inspector / mechanic) (R16)
// A person-level identity, separate from the user account, from any business and from business membership. Verification,
// expiry, suspension and revocation are decided ONLY by governance (admin / superadmin) through SECURITY DEFINER functions that
// re-check the admin role in the database. Self-declared qualifications stay `declared` until a reviewer verifies them.
// Approval does NOT by itself grant access to any business: membership is a separate, business-confirmed record.
// ============================================================
import { getSupabase } from '../utils/supabase.js';
import { AppError } from '../utils/AppError.js';
import { makeDomainRpc } from '../utils/domainRpc.js';
import { logInfo } from '../utils/logger.js';
import { professionFor } from './standing.js';

export const PROF_STATUS = Object.freeze({ PROF_NOT_FOUND: 404, PROF_FORBIDDEN: 403, PROF_INVALID: 400, PROF_INVALID_TRANSITION: 409, PROF_INCOMPLETE: 409, PROF_REASON_REQUIRED: 400, PROF_NO_VERIFIED_QUALIFICATION: 409 });
const rpc = makeDomainRpc({ prefix: 'PROF', statusByCode: PROF_STATUS, unavailable: 'The verification service is temporarily unavailable' });
const sb = () => getSupabase();
const must = ({ data, error }, what) => { if (error) throw new AppError(`Could not load ${what}`, 500, { pgCode: error.code || 'UNKNOWN' }); return data; };
const EDITABLE = ['draft', 'more_information_required', 'rejected'];   // an approved / under-review / suspended profile is frozen: changes need governance to re-open it

function notify(userId, title, message, link = '/?nav=professional') {
  if (!userId) return;
  void (async () => {
    try {
      const { sendNotification } = await import('../services/notification.service.js');
      await sendNotification({ userId, title, message, type: 'system', link, channels: [] });
    } catch (e) { logInfo('Professional notification skipped', { reason: String(e?.message || e).slice(0, 120) }); }
  })();
}

/** Best-effort, never blocking: tell reviewers there is work in the queue (recipients are looked up server-side; message carries no applicant data). */
function notifyAdmins(title, message) {
  void (async () => {
    try {
      const { data } = await sb().from('users').select('id').in('role', ['admin', 'superadmin']).eq('status', 'approved').limit(50);
      for (const u of data || []) notify(u.id, title, message);
    } catch (e) { logInfo('Professional admin notification skipped', { reason: String(e?.message || e).slice(0, 120) }); }
  })();
}

/** R16B: when verification changes whether a person may be assigned work, tell the owners of the businesses they belong to.
 *  The message names the change in standing only; the reason given to the person is never forwarded to a business. */
function notifyBusinesses(userId, profession, message) {
  void (async () => {
    try {
      const { data: memberships } = await sb().from('inspection_staff').select('provider_id,access_role').eq('user_id', userId).eq('affiliation_status', 'confirmed').eq('is_active', true);
      const ids = [...new Set((memberships || []).map((m) => m.provider_id))];
      if (!ids.length) return;
      const { data: provs } = await sb().from('inspection_providers').select('id,user_id,business_type,company_name').in('id', ids);
      for (const pr of provs || []) {
        const m = (memberships || []).find((x) => x.provider_id === pr.id);
        if (professionFor(pr.business_type, m?.access_role) === profession) notify(pr.user_id, 'Team member verification changed', message, '/?nav=inspections');
      }
    } catch (e) { logInfo('Professional business notification skipped', { reason: String(e?.message || e).slice(0, 120) }); }
  })();
}

const qualView = (q, { admin = false } = {}) => ({ id: q.id, title: q.title, issuer: q.issuer, certificateNumber: q.certificate_number, issuedOn: q.issued_on, expiresOn: q.expires_on, status: q.status, reviewNote: q.review_note, hasDocument: !!q.document_ref, ...(admin ? { documentRef: q.document_ref, reviewedBy: q.reviewed_by, reviewedAt: q.reviewed_at } : {}) });
const profileView = (p, quals, opts) => ({ id: p.id, profession: p.profession, headline: p.headline, bio: p.bio, yearsExperience: p.years_experience, specialisations: p.specialisations || [], status: p.status, submittedAt: p.submitted_at, decidedAt: p.decided_at, decisionReason: p.decision_reason, expiresAt: p.expires_at, qualifications: (quals || []).map((q) => qualView(q, opts)), ...(opts?.admin ? { userId: p.user_id } : {}) });

async function loadQuals(profileIds) {
  if (!profileIds.length) return [];
  return must(await sb().from('professional_qualifications').select('*').in('profile_id', profileIds).order('created_at', { ascending: true }), 'qualifications') || [];
}

// ---------------------------------------------------------------- the person
export async function listMine(userId) {
  const ps = must(await sb().from('professional_profiles').select('*').eq('user_id', userId), 'profiles') || [];
  const qs = await loadQuals(ps.map((p) => p.id));
  return ps.map((p) => profileView(p, qs.filter((q) => q.profile_id === p.id)));
}

async function ownProfile(userId, profession) {
  return must(await sb().from('professional_profiles').select('*').eq('user_id', userId).eq('profession', profession).maybeSingle(), 'profile');
}

export async function upsertMine(userId, profession, b) {
  let p = await ownProfile(userId, profession);
  const patch = { updated_at: new Date().toISOString() };
  if (b.headline !== undefined) patch.headline = b.headline;
  if (b.bio !== undefined) patch.bio = b.bio;
  if (b.yearsExperience !== undefined) patch.years_experience = b.yearsExperience;
  if (b.specialisations !== undefined) patch.specialisations = [...new Set(b.specialisations)];
  if (!p) {
    const { data, error } = await sb().from('professional_profiles').insert({ user_id: userId, profession, status: 'draft', ...patch }).select('*').single();
    if (error) throw new AppError('Could not create your profile', 500, { pgCode: error.code });
    p = data;
  } else {
    if (!EDITABLE.includes(p.status)) throw new AppError('This profile is under review or suspended and cannot be edited now', 409, { code: 'PROF_INVALID_TRANSITION' });
    const { data, error } = await sb().from('professional_profiles').update(patch).eq('id', p.id).eq('user_id', userId).in('status', EDITABLE).select('*').maybeSingle();
    if (error) throw new AppError('Could not update your profile', 500, { pgCode: error.code });
    if (!data) throw new AppError('This profile cannot be edited now', 409, { code: 'PROF_INVALID_TRANSITION' });
    p = data;
  }
  return profileView(p, await loadQuals([p.id]));
}

export async function addQualification(userId, profession, b) {
  const p = await ownProfile(userId, profession);
  if (!p) throw new AppError('Create your profile first', 404, { code: 'PROF_NOT_FOUND' });
  if (!EDITABLE.includes(p.status)) throw new AppError('This profile cannot be edited now', 409, { code: 'PROF_INVALID_TRANSITION' });
  const { data: n } = await sb().from('professional_qualifications').select('id', { count: 'exact', head: false }).eq('profile_id', p.id);
  if ((n || []).length >= 25) throw new AppError('You can list at most 25 qualifications', 409, { code: 'PROF_INVALID' });
  const { data, error } = await sb().from('professional_qualifications').insert({
    profile_id: p.id, title: b.title, issuer: b.issuer, certificate_number: b.certificateNumber ?? null, issued_on: b.issuedOn ?? null, expires_on: b.expiresOn ?? null, document_ref: b.documentRef ?? null, status: 'declared',
  }).select('*').single();
  if (error) throw new AppError(error.code === '23514' ? 'Check the qualification dates' : 'Could not add the qualification', error.code === '23514' ? 400 : 500, { pgCode: error.code });
  return qualView(data);
}

export async function removeQualification(userId, profession, qualificationId) {
  const p = await ownProfile(userId, profession);
  if (!p || !EDITABLE.includes(p.status)) throw new AppError('Qualification not found', 404, { code: 'PROF_NOT_FOUND' });
  const { data, error } = await sb().from('professional_qualifications').delete().eq('id', qualificationId).eq('profile_id', p.id).eq('status', 'declared').select('id');
  if (error) throw new AppError('Could not remove the qualification', 500, { pgCode: error.code });
  if (!data?.length) throw new AppError('Only a qualification that is not yet verified can be removed', 404, { code: 'PROF_NOT_FOUND' });
  return { removed: true };
}

export async function submitMine(userId, profession) {
  const p = await ownProfile(userId, profession);
  if (!p) throw new AppError('Create your profile first', 404, { code: 'PROF_NOT_FOUND' });
  const r = await rpc('kayard_professional_submit', { p_user: userId, p_profile: p.id });
  notifyAdmins(`New ${p.profession} verification submitted`, `A ${p.profession} profile is waiting in the professional verification queue.`);
  return { profileId: p.id, ...(r && typeof r === 'object' ? r : {}) };
}

// ---------------------------------------------------------------- governance (admin / superadmin; the RPC re-checks the role)
export async function adminQueue({ status, profession, page = 1, limit = 25 } = {}) {
  let q = sb().from('professional_profiles').select('*').order('submitted_at', { ascending: true, nullsFirst: false });
  q = status ? q.eq('status', status) : q.in('status', ['submitted', 'under_review', 'more_information_required']);
  if (profession) q = q.eq('profession', profession);
  const from = (page - 1) * limit;
  const ps = must(await q.range(from, from + limit - 1), 'queue') || [];
  const qs = await loadQuals(ps.map((p) => p.id));
  const users = ps.length ? (must(await sb().from('users').select('id,name,email').in('id', ps.map((p) => p.user_id)), 'users') || []) : [];
  const byId = new Map(users.map((u) => [u.id, u]));
  return { items: ps.map((p) => ({ ...profileView(p, qs.filter((x) => x.profile_id === p.id), { admin: true }), applicant: { name: byId.get(p.user_id)?.name || null, email: byId.get(p.user_id)?.email || null } })), page, limit };
}

export async function adminGet(profileId) {
  const p = must(await sb().from('professional_profiles').select('*').eq('id', profileId).maybeSingle(), 'profile');
  if (!p) throw new AppError('Profile not found', 404, { code: 'PROF_NOT_FOUND' });
  const qs = await loadQuals([p.id]);
  const ev = must(await sb().from('professional_events').select('event_type,from_status,to_status,actor_id,reason,created_at').eq('profile_id', p.id).order('created_at', { ascending: true }), 'history') || [];
  return { ...profileView(p, qs, { admin: true }), history: ev };
}

const DECISION_COPY = { start_review: 'is now under review', request_info: 'needs more information', approve: 'has been approved', reject: 'was not approved', suspend: 'has been suspended', restore: 'has been restored', revoke: 'has been revoked', expire: 'has expired' };
export async function adminDecide(adminId, profileId, decision, reason) {
  const r = await rpc('kayard_professional_decide', { p_admin: adminId, p_profile: profileId, p_decision: decision, p_reason: reason ?? null });
  const p = must(await sb().from('professional_profiles').select('user_id,profession,status').eq('id', profileId).maybeSingle(), 'profile');
  if (p) notify(p.user_id, `Professional verification: ${p.status.replace(/_/g, ' ')}`, `Your ${p.profession} profile ${DECISION_COPY[decision] || 'was updated'}.${reason && ['request_info', 'reject', 'suspend', 'revoke'].includes(decision) ? ' ' + String(reason).slice(0, 300) : ''}`.trim());
  if (p && ['suspend', 'revoke', 'expire'].includes(decision)) notifyBusinesses(p.user_id, p.profession, `A team member's ${p.profession} verification is no longer current. They cannot be assigned ${p.profession === 'mechanic' ? 'repair' : 'inspection'} work until it is restored.`);
  if (p && ['suspend', 'revoke', 'expire'].includes(decision)) {
    // R17: if the person is mid-assignment, admins are told there is active work to reassign. Best-effort; the gate already blocks execution.
    void adminAssignmentsNeedingAttention().then((r) => { if (r.items.some((i) => i.userId === p.user_id)) notifyAdmins('Active work needs reassigning', 'A professional who is no longer verified still has active assignments. Review "assignments needing attention".'); }).catch(() => {});
  }
  if (p && ['approve', 'restore'].includes(decision)) notifyBusinesses(p.user_id, p.profession, `A team member's ${p.profession} verification is approved. They can now be assigned ${p.profession === 'mechanic' ? 'repair' : 'inspection'} work.`);
  return r;
}

export async function adminDecideQualification(adminId, qualificationId, decision, note) {
  return rpc('kayard_professional_qualification_decide', { p_admin: adminId, p_qualification: qualificationId, p_decision: decision, p_note: note ?? null });
}

/** R17: active work whose assignee has lost eligibility (suspended / revoked / expired / no profile). Read-only; history is never rewritten. */
export async function adminAssignmentsNeedingAttention() {
  const { data, error } = await getSupabase().rpc('kayard_assignments_needing_attention');
  if (error) throw new AppError('Could not load assignments needing attention', 503, { code: 'PROF_UNAVAILABLE' });
  return { items: (data || []).map((r) => ({ kind: r.kind, workId: r.work_id, providerId: r.provider_id, staffId: r.staff_id, userId: r.user_id, profession: r.profession, workStatus: r.work_status, profileStatus: r.profile_status, profileExpiresAt: r.profile_expires_at, reason: r.reason })), total: (data || []).length };
}
