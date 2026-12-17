// ============================================================
// KAYARD.KE — GARAGE SERVICE OPERATIONS ROUTES, mounted at /api/garage (R16)
//
//   Customer (any signed-in user; only their OWN requests are ever readable):
//     POST   /requests                         create a service request (Idempotency-Key)
//     GET    /requests/mine                    list own requests
//     GET    /requests/:jobId                  own request: estimates sent to me, public timeline (never internal notes)
//     POST   /requests/:jobId/actions/:action  cancel | clarify_reply | estimate_accept | estimate_reject
//   Garage (organization scoped; standing recomputed from the database on every call; strangers get a uniform 404):
//     GET    /provider/:providerId/dashboard
//     GET    /provider/:providerId/jobs        ?status=  (mechanics / recovery operators see ONLY jobs assigned to them)
//     GET    /provider/:providerId/jobs/:jobId
//     GET    /provider/:providerId/staff/assignable?kind=repair|recovery
//     PUT    /provider/:providerId/jobs/:jobId/estimate     save the draft estimate (totals computed by the database, decimal-safe)
//     POST   /provider/:providerId/jobs/:jobId/actions/:action
// ============================================================
import express from 'express';
import asyncHandler from '../middleware/asyncHandler.js';
import { response } from '../utils/response.js';
import { requireAuth } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../utils/AppError.js';
import { getSupabase } from '../utils/supabase.js';
import requireOrgAccess, { requireUuidParams } from '../inspection/middleware/requireOrgAccess.js';
import * as garage from './garageService.js';
import { requestCreateSchema, customerActionSchema, estimateSaveSchema, providerActionSchema, jobListQuerySchema, CUSTOMER_ACTIONS, PROVIDER_ACTIONS } from '../validation/garageOperations.schema.js';

const router = express.Router();
const actor = (req) => req.user.id;
const parseQuery = (schema) => (req, res, next) => {
  const r = schema.safeParse(req.query);
  if (!r.success) return next(new AppError('Invalid query: ' + Object.keys(r.error.flatten().fieldErrors).join(', '), 400));
  req.parsedQuery = r.data;
  return next();
};
const idemHeader = (req) => (typeof req.get === 'function' ? req.get('idempotency-key') || req.get('x-idempotency-key') : undefined);

// ---------------------------------------------------------------- customer
router.post('/requests', requireAuth, csrfProtection, validate(requestCreateSchema), asyncHandler(async (req, res) => {
  const job = await garage.createRequest(actor(req), req.body, idemHeader(req));
  return job.replayed ? response.success(res, job) : response.created(res, job);
}));
router.get('/requests/mine', requireAuth, parseQuery(jobListQuerySchema), asyncHandler(async (req, res) => {
  response.success(res, await garage.listMyRequests(actor(req), req.parsedQuery));
}));
router.get('/requests/:jobId', requireAuth, requireUuidParams('jobId'), asyncHandler(async (req, res) => {
  response.success(res, await garage.getMyRequest(actor(req), req.params.jobId));
}));
router.post('/requests/:jobId/actions/:action', requireAuth, csrfProtection, requireUuidParams('jobId'), validate(customerActionSchema), asyncHandler(async (req, res) => {
  if (!CUSTOMER_ACTIONS.includes(req.params.action)) throw new AppError('Not found', 404);
  response.success(res, await garage.customerAct(actor(req), req.params.jobId, req.params.action, req.body));
}));

// ---------------------------------------------------------------- garage
// The organization must actually be a GARAGE business: an inspection-company owner or inspector has standing in their own business but
// no garage operations exist there (uniform 404, so the route does not disclose what the business is).
const requireGarage = asyncHandler(async (req, res, next) => {
  const { data } = await getSupabase().from('inspection_providers').select('business_type').eq('id', req.org.providerId).maybeSingle();
  if (data?.business_type !== 'garage_business') throw new AppError('Organization not found', 404);
  next();
});
const guard = (cap) => [requireAuth, requireOrgAccess(cap), requireGarage];
router.get('/provider/:providerId/dashboard', ...guard('garage.read'), asyncHandler(async (req, res) => {
  response.success(res, await garage.garageDashboard(req.org.providerId, req.org.standing));
}));
router.get('/provider/:providerId/jobs', ...guard('garage.read'), parseQuery(jobListQuerySchema), asyncHandler(async (req, res) => {
  response.success(res, await garage.listJobs(req.org.providerId, req.org.standing, req.parsedQuery));
}));
router.get('/provider/:providerId/staff/assignable', ...guard('garage.review'), asyncHandler(async (req, res) => {
  response.success(res, await garage.assignableStaff(req.org.providerId, req.query.kind === 'recovery' ? 'recovery' : 'repair'));
}));
router.get('/provider/:providerId/jobs/:jobId', ...guard('garage.read'), requireUuidParams('jobId'), asyncHandler(async (req, res) => {
  response.success(res, await garage.getJob(req.org.providerId, req.org.standing, req.params.jobId));
}));
router.put('/provider/:providerId/jobs/:jobId/estimate', ...guard('garage.review'), csrfProtection, requireUuidParams('jobId'), validate(estimateSaveSchema), asyncHandler(async (req, res) => {
  // the job must belong to THIS organization (URL), not merely be a job the caller could name
  await garage.getJob(req.org.providerId, req.org.standing, req.params.jobId);
  response.success(res, await garage.saveEstimate(actor(req), req.params.jobId, req.body));
}));
router.post('/provider/:providerId/jobs/:jobId/actions/:action', ...guard('garage.read'), csrfProtection, requireUuidParams('jobId'), validate(providerActionSchema), asyncHandler(async (req, res) => {
  if (!PROVIDER_ACTIONS.includes(req.params.action)) throw new AppError('Not found', 404);
  response.success(res, await garage.providerAct(actor(req), req.org.providerId, req.params.jobId, req.params.action, req.body));
}));

export default router;
