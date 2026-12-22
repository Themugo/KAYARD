import { getSupabase } from '../../utils/supabase.js';
import { AppError } from '../../utils/AppError.js';
import { normalizeBusinessType } from '../config/businessModels.js';

const rpc = async (name, args, message) => {
  const { data, error } = await getSupabase().rpc(name, args);
  if (!error) return data;

  // Keep database failures observable at the HTTP boundary. Postgres/Supabase
  // codes are mapped to the semantic class the browser can act on; unknown
  // infrastructure failures remain 500 so they are not disguised as client
  // conflicts.
  const code = String(error.code || '').toUpperCase();
  let status = 500;
  if (code === '42501') status = 403; // insufficient_privilege
  else if (code === 'PGRST116') status = 404; // no rows / resource absent
  else if (code === '23505') status = 409; // unique violation / idempotency conflict
  else if (code === '23503' || code === '23514' || code.startsWith('22')) status = 400; // FK/check/data errors
  else if (code === 'P0001') status = 409; // domain invariant raised by canonical RPC

  throw new AppError(status >= 500 ? message : (error.message || message), status, { rpc: name, code: code || 'UNKNOWN' });
};

export class ProviderMarketplaceService {
  async registerProvider(userId, profile) {
    // The live registration endpoint. Only the two canonical business models are accepted; legacy individual_* values map onto them.
    const model = normalizeBusinessType(profile?.businessType);
    const serviceTerms = { ...(profile?.serviceTerms && typeof profile.serviceTerms === 'object' ? profile.serviceTerms : {}), ...(model.legacy ? { requestedLegacyType: model.legacy } : {}) };
    return rpc('kayard_create_inspection_provider_application', { p_user_id: userId, p_profile: { ...profile, businessType: model.type, serviceTerms } }, 'Provider registration failed');
  }

  async nearbyProviders({ latitude, longitude, serviceType, radiusKm = 50 }) {
    return rpc('kayard_find_nearby_inspection_providers', {
      p_lat: latitude, p_lon: longitude, p_service_type: serviceType || null, p_radius_km: radiusKm,
    }, 'Nearby provider search failed');
  }

  async getReportAccess(reportId, buyerId) {
    return rpc('kayard_get_inspection_report_access', { p_report_id: reportId, p_buyer_id: buyerId }, 'Report access check failed');
  }

  async purchaseReport(reportId, buyerId, paymentReference) {
    return rpc('kayard_purchase_inspection_report_download', {
      p_report_id: reportId, p_buyer_id: buyerId, p_payment_reference: paymentReference,
    }, 'Report purchase failed');
  }

  async submitReview(bookingId, reviewerId, rating, comment) {
    return rpc('kayard_submit_inspection_review_atomic', {
      p_booking_id: bookingId, p_reviewer_id: reviewerId, p_rating: rating, p_comment: comment || null,
    }, 'Review submission failed');
  }

  async openInspectionDispute(bookingId, actorId, type, description) {
    const out = await rpc('kayard_open_inspection_dispute_atomic', {
      p_booking_id: bookingId, p_actor_id: actorId, p_type: type, p_description: description,
    }, 'Inspection dispute creation failed');
    try { await (await import('./inspectionNotify.js')).notifyDisputeOpened(bookingId, actorId); } catch { /* best-effort */ }
    return out;
  }

  async addInspectionDisputeEvidence(disputeId, actorId, type, evidence) {
    return rpc('kayard_add_inspection_dispute_evidence_atomic', {
      p_dispute_id: disputeId, p_actor_id: actorId, p_type: type, p_evidence: evidence || {},
    }, 'Dispute evidence submission failed');
  }

  async openServiceJobDispute(jobId, actorId, type, description) {
    return rpc('kayard_open_service_job_dispute_atomic', {
      p_job_id: jobId, p_actor_id: actorId, p_type: type, p_description: description,
    }, 'Service-job dispute creation failed');
  }

  async addServiceJobDisputeEvidence(disputeId, actorId, type, evidence) {
    return rpc('kayard_add_service_job_dispute_evidence_atomic', {
      p_dispute_id: disputeId, p_actor_id: actorId, p_type: type, p_evidence: evidence || {},
    }, 'Service-job dispute evidence submission failed');
  }

  async transitionServiceJob(jobId, actorId, nextStatus, reason) {
    return rpc('kayard_transition_service_job_atomic', {
      p_job_id: jobId, p_actor_id: actorId, p_next_status: nextStatus, p_reason: reason || null,
    }, 'Service-job transition failed');
  }

  async adminResolveServiceJobDispute(actorId, requestId, decision, reason) {
    return rpc('kayard_admin_resolve_service_job_dispute_atomic', {
      p_actor_id: actorId, p_request_id: requestId, p_decision: decision, p_reason: reason || null,
    }, 'Service-job dispute resolution failed');
  }

  async adminResolveInspectionDispute(actorId, requestId, decision, refundAmount, reason) {
    return rpc('kayard_admin_resolve_inspection_dispute_atomic', {
      p_actor_id: actorId, p_request_id: requestId, p_decision: decision,
      p_refund_amount: refundAmount ?? null, p_reason: reason || null,
    }, 'Inspection dispute resolution failed');
  }
}

export default new ProviderMarketplaceService();
