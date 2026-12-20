// ============================================================
// KAYARD.KE — GARAGE SERVICE OPERATIONS (R16)
// service request -> garage review -> versioned estimate -> customer decision -> job card -> progress -> completion.
//
// Every state change is a SECURITY DEFINER function (migration 20261201110000) that recomputes the caller's standing, locks the job
// and writes an audit event in one transaction. This module translates HTTP input, maps GARAGE_* failures and serves READS
// that are scoped by the standing the database reports. The actor is always the verified session user.
// ============================================================
import { getSupabase } from '../utils/supabase.js';
import { AppError } from '../utils/AppError.js';
import { standingsFor, isCurrent } from '../professionals/standing.js';
import { makeDomainRpc } from '../utils/domainRpc.js';
import { getStanding } from '../inspection/services/organizationService.js';
import { logInfo } from '../utils/logger.js';

export const GARAGE_STATUS = Object.freeze({
  GARAGE_NOT_FOUND: 404, GARAGE_FORBIDDEN: 403, GARAGE_INVALID: 400, GARAGE_INVALID_ASSIGNEE: 409, GARAGE_CATEGORY_UNAVAILABLE: 409, GARAGE_NO_CAPACITY: 409,
  GARAGE_INVALID_STATE: 409, GARAGE_CONFLICT: 409, GARAGE_REASON_REQUIRED: 400, GARAGE_CHECKLIST_INCOMPLETE: 409, GARAGE_ESTIMATE_EXPIRED: 410,
});
const rpc = makeDomainRpc({ prefix: 'GARAGE', statusByCode: GARAGE_STATUS, unavailable: 'The garage service is temporarily unavailable' });
const sb = () => getSupabase();
const must = ({ data, error }, what) => { if (error) throw new AppError(`Could not load ${what}`, 500, { pgCode: error.code || 'UNKNOWN' }); return data; };

/** Roles that see every job of the garage. Mechanics and recovery operators see only jobs assigned to them. */
const ALL_JOBS_ROLES = ['owner', 'garage_admin', 'service_adviser'];
const FIELD_ROLES = ['mechanic', 'technician', 'recovery_operator'];
export const garageRoleKey = (s) => (s?.isOwner ? 'owner' : s?.accessRole || null);
export const canSeeAllJobs = (s) => ALL_JOBS_ROLES.includes(garageRoleKey(s));
export const isFieldRole = (s) => FIELD_ROLES.includes(garageRoleKey(s));

// ---------------------------------------------------------------- notifications (best effort, deduplicated by event, never block the action)
function notify(userId, title, message, link) {
  if (!userId) return;
  void (async () => {
    try {
      const { sendNotification } = await import('../services/notification.service.js');
      await sendNotification({ userId, title, message, type: 'system', link: link || '/?nav=inspections', channels: [] });
    } catch (e) { logInfo('Garage notification skipped', { reason: String(e?.message || e).slice(0, 120) }); }
  })();
}
const NOTIFY_CUSTOMER = {
  request_accepted: ['Service request accepted', 'The garage accepted your request and will send an estimate.'],
  request_declined: ['Service request declined', 'The garage could not take your request.'],
  clarification_requested: ['The garage has a question', 'Open your request to answer the garage.'],
  estimate_sent: ['Estimate ready', 'The garage sent an estimate for your approval.'],
  jobcard_opened: ['Work scheduled', 'The garage opened a job card for your vehicle.'],
  work_started: ['Work started', 'The garage has started work on your vehicle.'],
  work_completed: ['Work completed', 'The garage marked your job as completed.'],
  cancelled_by_garage: ['Service request cancelled', 'The garage cancelled your request.'],
  progress_update: ['Update from the garage', 'There is a new update on your job.'],
};
const ACTION_EVENT = { review_accept: 'request_accepted', review_decline: 'request_declined', review_clarify: 'clarification_requested', estimate_send: 'estimate_sent',
  jobcard_create: 'jobcard_opened', jobcard_start: 'work_started', jobcard_complete: 'work_completed', cancel_by_garage: 'cancelled_by_garage', post_update: 'progress_update', jobcard_update: 'progress_update' };
async function ownerOf(providerId) { try { return (await sb().from('inspection_providers').select('user_id,company_name').eq('id', providerId).maybeSingle()).data || null; } catch { return null; } }

// ---------------------------------------------------------------- customer
export async function createRequest(userId, b, headerKey) {
  const key = b.idempotencyKey || headerKey;
  if (!key || String(key).length < 8) throw new AppError('An Idempotency-Key is required', 400);
  const r = await rpc('kayard_garage_request_create', {
    p_user: userId, p_provider: b.providerId, p_category: b.category, p_title: b.title, p_description: b.description,
    p_symptoms: b.symptoms ?? null, p_car: b.carId ?? null, p_vehicle_description: b.vehicleDescription ?? null, p_idem: String(key).slice(0, 120), p_location: b.location ?? null,
  });
  if (!r.replayed) {
    const o = await ownerOf(b.providerId);
    notify(o?.user_id, 'New service request', `A customer requested "${b.title}" at ${o?.company_name || 'your garage'}.`, '/?nav=inspections');
  }
  return customerJobView(r);
}

/** The customer's view: no internal notes, no draft estimates, no internal events, no staff identities. */
function customerJobView(j) {
  return {
    id: j.id, providerId: j.provider_id, status: j.status, category: j.category_code, title: j.title, description: j.description, symptoms: j.symptoms,
    vehicleDescription: j.vehicle_description, carId: j.car_id, decisionNote: j.decision_note, quotedTotal: j.quoted_amount, scheduledAt: j.scheduled_at,
    createdAt: j.created_at, updatedAt: j.updated_at, completedAt: j.completed_at, replayed: j.replayed ?? undefined,
  };
}
const estimateView = (e, items) => ({ id: e.id, version: e.version, status: e.status, currency: e.currency, subtotal: e.subtotal, taxBps: e.tax_bps, taxAmount: e.tax_amount, total: e.total, notes: e.notes, validUntil: e.valid_until, sentAt: e.sent_at, decidedAt: e.decided_at, items: (items || []).filter((i) => i.estimate_id === e.id).sort((a, b) => a.position - b.position).map((i) => ({ kind: i.kind, description: i.description, quantity: i.quantity, unitPrice: i.unit_price, lineTotal: i.line_total })) });

async function loadEstimates(jobId, { includeDraft }) {
  let q = sb().from('garage_estimates').select('*').eq('job_id', jobId).order('version', { ascending: false });
  if (!includeDraft) q = q.neq('status', 'draft');
  const ests = must(await q, 'estimates') || [];
  if (!ests.length) return [];
  const items = must(await sb().from('garage_estimate_items').select('*').in('estimate_id', ests.map((e) => e.id)), 'estimate items') || [];
  return ests.map((e) => estimateView(e, items));
}
async function loadEvents(jobId, { internal }) {
  const rows = must(await sb().from('service_job_events').select('id,event_type,actor_id,payload,created_at').eq('job_id', jobId).order('created_at', { ascending: true }), 'events') || [];
  return rows.filter((e) => internal || e.payload?.visibility !== 'internal').map((e) => ({ id: e.id, type: e.event_type, at: e.created_at, ...(internal ? { actorId: e.actor_id } : {}), message: e.payload?.message ?? undefined, note: e.payload?.note ?? undefined, total: e.payload?.total ?? undefined, version: e.payload?.version ?? undefined, visibility: internal ? e.payload?.visibility : undefined }));
}

export async function listMyRequests(userId, { page = 1, limit = 25 } = {}) {
  const from = (page - 1) * limit;
  const rows = must(await sb().from('service_jobs').select('*').eq('requester_id', userId).not('title', 'is', null).order('created_at', { ascending: false }).range(from, from + limit - 1), 'your requests') || [];
  return { items: rows.map(customerJobView), page, limit };
}

export async function getMyRequest(userId, jobId) {
  const j = must(await sb().from('service_jobs').select('*').eq('id', jobId).eq('requester_id', userId).maybeSingle(), 'request');
  if (!j) throw new AppError('Service request not found', 404, { code: 'GARAGE_NOT_FOUND' });
  const card = must(await sb().from('garage_job_cards').select('kind,status,started_at,completed_at,completion_note').eq('job_id', jobId).maybeSingle(), 'job card');
  const prov = await ownerOf(j.provider_id);
  return { ...customerJobView(j), garageName: prov?.company_name || null, estimates: await loadEstimates(jobId, { includeDraft: false }), jobCard: card ? { kind: card.kind, status: card.status, startedAt: card.started_at, completedAt: card.completed_at, completionNote: card.completion_note } : null, timeline: await loadEvents(jobId, { internal: false }) };
}

export async function customerAct(userId, jobId, action, payload) {
  const r = await rpc('kayard_garage_job_act', { p_actor: userId, p_job: jobId, p_action: action, p_payload: payload || {} });
  const o = await ownerOf(r.job.provider_id);
  if (['cancel', 'clarify_reply', 'estimate_accept', 'estimate_reject'].includes(action)) {
    const label = { cancel: 'cancelled the request', clarify_reply: 'answered your question', estimate_accept: 'accepted your estimate', estimate_reject: 'declined your estimate' }[action];
    notify(o?.user_id, 'Customer update', `A customer ${label}.`);
  }
  return customerJobView(r.job);
}

// ---------------------------------------------------------------- garage (organization scoped; standing recomputed by requireOrgAccess)
function providerJobRow(j, card) {
  return { ...customerJobView(j), acceptedEstimateId: j.accepted_estimate_id, requesterId: undefined, reviewedAt: j.reviewed_at, jobCard: card ? { id: card.id, kind: card.kind, status: card.status, assignedStaffId: card.assigned_staff_id } : null };
}

export async function listJobs(providerId, standing, { status, page = 1, limit = 25 } = {}) {
  const from = (page - 1) * limit;
  let q = sb().from('service_jobs').select('*').eq('provider_id', providerId).not('title', 'is', null).order('created_at', { ascending: false });
  if (status) q = q.eq('status', status);
  const cardsAll = must(await sb().from('garage_job_cards').select('*').eq('provider_id', providerId), 'job cards') || [];
  const cardByJob = new Map(cardsAll.map((c) => [c.job_id, c]));
  if (canSeeAllJobs(standing)) {
    const rows = must(await q.range(from, from + limit - 1), 'jobs') || [];
    return { items: rows.map((j) => providerJobRow(j, cardByJob.get(j.id))), page, limit };
  }
  // field staff: ONLY jobs whose card is assigned to them
  if (!standing.staffId) return { items: [], page, limit };
  const mine = cardsAll.filter((c) => c.assigned_staff_id === standing.staffId).map((c) => c.job_id);
  if (!mine.length) return { items: [], page, limit };
  const rows = must(await q.in('id', mine).range(from, from + limit - 1), 'jobs') || [];
  return { items: rows.map((j) => providerJobRow(j, cardByJob.get(j.id))), page, limit };
}

export async function getJob(providerId, standing, jobId) {
  const j = must(await sb().from('service_jobs').select('*').eq('id', jobId).eq('provider_id', providerId).maybeSingle(), 'job');
  if (!j) throw new AppError('Service request not found', 404, { code: 'GARAGE_NOT_FOUND' });
  const card = must(await sb().from('garage_job_cards').select('*').eq('job_id', jobId).maybeSingle(), 'job card');
  if (!canSeeAllJobs(standing) && !(card && standing.staffId && card.assigned_staff_id === standing.staffId)) throw new AppError('Service request not found', 404, { code: 'GARAGE_NOT_FOUND' });
  const showMoney = canSeeAllJobs(standing);
  return {
    ...customerJobView(j), acceptedEstimateId: j.accepted_estimate_id,
    estimates: showMoney ? await loadEstimates(jobId, { includeDraft: true }) : [],
    jobCard: card ? { id: card.id, kind: card.kind, status: card.status, assignedStaffId: card.assigned_staff_id, symptoms: card.symptoms, workItems: card.work_items, partsUsed: card.parts_used, checklist: card.checklist, internalNotes: card.internal_notes, completionNote: card.completion_note, startedAt: card.started_at, completedAt: card.completed_at } : null,
    timeline: await loadEvents(jobId, { internal: true }),
  };
}

export async function saveEstimate(actor, jobId, b) {
  return rpc('kayard_garage_estimate_save', { p_actor: actor, p_job: jobId, p_items: b.items.map((i) => ({ kind: i.kind, description: i.description, quantity: i.quantity, unitPrice: i.unitPrice })), p_tax_bps: b.taxBps ?? 0, p_notes: b.notes ?? null, p_valid_until: b.validUntil ?? null });
}

export async function providerAct(actor, providerId, jobId, action, payload) {
  // The job must belong to the organization in the URL, otherwise a member of garage A could address a garage B job by id.
  const own = must(await sb().from('service_jobs').select('id,requester_id').eq('id', jobId).eq('provider_id', providerId).maybeSingle(), 'job');
  if (!own) throw new AppError('Service request not found', 404, { code: 'GARAGE_NOT_FOUND' });
  const r = await rpc('kayard_garage_job_act', { p_actor: actor, p_job: jobId, p_action: action, p_payload: payload || {} });
  const ev = ACTION_EVENT[action];
  if (ev && NOTIFY_CUSTOMER[ev] && !(action === 'jobcard_update' && !payload?.message)) notify(own.requester_id, ...NOTIFY_CUSTOMER[ev], '/?nav=inspections');
  // R16B: tell the assigned person (resolved server-side from the staff row the database just validated; never from a user-supplied address).
  if ((action === 'jobcard_create' || action === 'jobcard_assign') && payload?.assignedStaffId) {
    const st = must(await sb().from('inspection_staff').select('user_id').eq('id', payload.assignedStaffId).eq('provider_id', providerId).maybeSingle(), 'assignee');
    notify(st?.user_id, 'New job assigned to you', 'A service job has been assigned to you. Open your garage workspace to view it.', '/?nav=inspections');
  }
  return { job: customerJobView(r.job), previousStatus: r.previousStatus, cardId: r.cardId || null };
}

/** Staff the garage may assign to a job card of this kind: confirmed, active members with a fitting role AND (for repair work) an approved,
 *  current mechanic profile (R16B). Members who fit the role but are not verified are listed separately as `unverified` (status only,
 *  never reasons), so an adviser sees why someone is missing. The database re-checks eligibility when the assignment is made. */
export async function assignableStaff(providerId, kind) {
  const roles = kind === 'recovery' ? ['recovery_operator'] : ['mechanic', 'technician'];
  const rows = must(await sb().from('inspection_staff').select('id,user_id,access_role,first_name,last_name').eq('provider_id', providerId).eq('affiliation_status', 'confirmed').eq('is_active', true).in('access_role', roles), 'staff') || [];
  const view = (r) => ({ staffId: r.id, role: r.access_role, name: [r.first_name, r.last_name].filter(Boolean).join(' ') || null });
  if (kind === 'recovery') return { staff: rows.map(view), unverified: [] };   // recovery operators are not a verified profession
  const std = await standingsFor(rows.map((r) => r.user_id), 'mechanic');
  const staff = []; const unverified = [];
  for (const r of rows) (isCurrent(std.get(r.user_id)) ? staff : unverified).push(isCurrent(std.get(r.user_id)) ? view(r) : { ...view(r), verification: std.get(r.user_id)?.status || 'none' });
  return { staff, unverified };
}

export async function garageDashboard(providerId, standing) {
  const rows = must(await sb().from('service_jobs').select('status').eq('provider_id', providerId).not('title', 'is', null), 'dashboard') || [];
  const by = {};
  for (const r of rows) by[r.status] = (by[r.status] || 0) + 1;
  const base = { role: garageRoleKey(standing), totals: canSeeAllJobs(standing) ? by : undefined };
  if (!canSeeAllJobs(standing)) {
    const mine = (await listJobs(providerId, standing, { limit: 50 })).items;
    return { ...base, assigned: mine.length, jobs: mine };
  }
  return { ...base, awaitingReview: by.requested || 0, awaitingEstimate: by.garage_accepted || 0, awaitingCustomer: by.quoted || 0, inProgress: by.in_progress || 0, completed: by.completed || 0 };
}
