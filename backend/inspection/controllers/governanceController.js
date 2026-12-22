// ============================================================
// KAYARD AUTOMOTIVE SERVICES - taxonomy, capability, affiliation and admin governance controllers
// ============================================================
import asyncHandler from '../../middleware/asyncHandler.js';
import { response } from '../../utils/response.js';
import { getTaxonomy } from '../config/serviceTaxonomy.js';
import { getSupabase } from '../../utils/supabase.js';
import * as gov from '../services/providerGovernanceService.js';

export const getServiceTaxonomy = asyncHandler(async (req, res) => {
  response.success(res, getTaxonomy());
});

// ---- provider-owner (requireProviderOwnership already ran) ----
export const listCapabilities = asyncHandler(async (req, res) => {
  response.success(res, { capabilities: await gov.listCapabilities(req.params.providerId) });
});
export const declareCapability = asyncHandler(async (req, res) => {
  response.created(res, await gov.declareCapability(req.user.id, req.params.providerId, req.body));
});
export const listStaff = asyncHandler(async (req, res) => {
  response.success(res, { staff: await gov.listStaff(req.params.providerId) });
});
export const inviteStaff = asyncHandler(async (req, res) => {
  response.created(res, await gov.inviteStaff(req.user.id, req.params.providerId, req.body.email, req.body.role));
});
export const confirmStaff = asyncHandler(async (req, res) => {
  response.success(res, await gov.confirmAffiliationByBusiness(req.user.id, req.params.providerId, req.params.staffId));
});
export const endStaff = asyncHandler(async (req, res) => {
  response.success(res, await gov.endAffiliation(req.user.id, req.params.staffId, { providerId: req.params.providerId }));
});

// ---- the individual (any authenticated user, acting only on their own affiliations) ----
export const requestAffiliation = asyncHandler(async (req, res) => {
  response.created(res, await gov.requestAffiliation(req.user.id, req.body.providerId, req.body.role));
});
export const myAffiliations = asyncHandler(async (req, res) => {
  response.success(res, { affiliations: await gov.listMyAffiliations(req.user.id) });
});
export const acceptAffiliation = asyncHandler(async (req, res) => {
  response.success(res, await gov.acceptAffiliation(req.user.id, req.params.staffId));
});
export const leaveAffiliation = asyncHandler(async (req, res) => {
  // A person may end their own affiliation; ownership of the row is verified here.
  const mine = await gov.listMyAffiliations(req.user.id);
  const row = mine.find((a) => String(a.id) === String(req.params.staffId));
  if (!row) return response.error(res, 'Affiliation not found', 404);
  response.success(res, await gov.endAffiliation(req.user.id, req.params.staffId));
});

// ---- admin ----
export const adminList = asyncHandler(async (req, res) => {
  response.success(res, await gov.adminListProviders({ stage: req.query.stage, page: req.query.page, limit: req.query.limit }));
});
export const adminGet = asyncHandler(async (req, res) => {
  response.success(res, await gov.adminGetProvider(req.params.id));
});
export const adminProviderDecision = asyncHandler(async (req, res) => {
  const out = await gov.adminDecideProvider(req.user.id, req.params.id, req.body);
  try { await (await import('../services/inspectionNotify.js')).notifyProviderDecision(req.params.id, req.body?.decision, req.body?.notes || req.body?.reason); } catch { /* best-effort */ }
  response.success(res, out);
});
export const adminCredentialDecision = asyncHandler(async (req, res) => {
  response.success(res, await gov.adminDecideCredential(req.user.id, req.params.id, req.body));
});
export const adminCapabilityDecision = asyncHandler(async (req, res) => {
  response.success(res, await gov.adminDecideCapability(req.user.id, req.params.id, req.body));
});
export const adminEndStaff = asyncHandler(async (req, res) => {
  response.success(res, await gov.endAffiliation(req.user.id, req.params.id));
});

// ---- the signed-in user's own business, if any ----
export const myProvider = asyncHandler(async (req, res) => {
  const { data, error } = await getSupabase()
    .from('inspection_providers')
    .select('id,company_name,trading_name,lifecycle_stage,verification_route,rejection_reason,info_requested,suspended_reason,registration_number,has_workshop,address,offers_mobile,mobile_inspection_fee,business_hours,weekend_available,same_day_available,mpesa_paybill,mpesa_account,bank_name,bank_account_name,bank_account_number,insurance_policy,insurance_expires_at')
    .eq('user_id', req.user.id)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  response.success(res, { provider: (data && data[0]) || null });
});

// ---- platform fee terms (admin sets, provider reads) ----
export const adminGetFees = asyncHandler(async (req, res) => {
  response.success(res, await (await import('../services/providerFeeService.js')).getFeeState(req.params.id));
});
export const adminSetFees = asyncHandler(async (req, res) => {
  const svc = await import('../services/providerFeeService.js');
  const out = await svc.setFeeTerms(req.params.id, req.user.id, req.body);
  try { await (await import('../../utils/securityLogger.js')).logActionFromReq(req, 'provider_fee_terms_set', { target: req.params.id, targetModel: 'InspectionProvider', details: { before: out.before, after: out.after, reason: req.body.reason } }); } catch { /* audit is best-effort here; the terms row itself records set_by and reason */ }
  const a = out.after;
  await (await import('../services/inspectionNotify.js')).notifyFeeTermsChanged(out.provider.userId, a.mode === 'per_deal' ? `The platform fee is now ${a.commissionPercent}%${a.flatFee ? ` + KES ${a.flatFee}` : ''} per paid booking.` : `Your account moved to a per-account plan of KES ${a.accountFeeMonthly} a month (recorded only, nothing is deducted yet).`, a.effectiveFrom);
  response.success(res, { ...out.after, accountFeeCollected: false });
});
export const providerGetFees = asyncHandler(async (req, res) => {
  const st = await (await import('../services/providerFeeService.js')).getFeeState(req.params.providerId);
  const strip = ({ reason, ...t }) => t;
  response.success(res, { current: strip(st.current), upcoming: st.upcoming.map(strip) });
});
