import asyncHandler from '../../middleware/asyncHandler.js';
import { response } from '../../utils/response.js';
import providerMarketplaceService from '../services/providerMarketplaceService.js';

export const registerProvider = asyncHandler(async (req, res) => response.created(res, await providerMarketplaceService.registerProvider(req.user.id, req.body)));
export const nearbyProviders = asyncHandler(async (req, res) => response.success(res, await providerMarketplaceService.nearbyProviders({
  latitude: Number(req.query.lat), longitude: Number(req.query.lon), serviceType: req.query.serviceType, radiusKm: Number(req.query.radiusKm || 50),
})));
export const reportAccess = asyncHandler(async (req, res) => response.success(res, await providerMarketplaceService.getReportAccess(req.params.reportId, req.user.id)));
export const purchaseReport = asyncHandler(async (req, res) => response.success(res, await providerMarketplaceService.purchaseReport(req.params.reportId, req.user.id, req.body.paymentReference)));
export const openInspectionDispute = asyncHandler(async (req, res) => response.created(res, await providerMarketplaceService.openInspectionDispute(req.params.bookingId, req.user.id, req.body.type, req.body.description)));
export const addInspectionEvidence = asyncHandler(async (req, res) => response.created(res, await providerMarketplaceService.addInspectionDisputeEvidence(req.params.disputeId, req.user.id, req.body.type, req.body.evidence)));
export const transitionServiceJob = asyncHandler(async (req, res) => response.success(res, await providerMarketplaceService.transitionServiceJob(req.params.jobId, req.user.id, req.body.status, req.body.reason)));
export const openServiceJobDispute = asyncHandler(async (req, res) => response.created(res, await providerMarketplaceService.openServiceJobDispute(req.params.jobId, req.user.id, req.body.type, req.body.description)));
export const addServiceJobEvidence = asyncHandler(async (req, res) => response.created(res, await providerMarketplaceService.addServiceJobDisputeEvidence(req.params.disputeId, req.user.id, req.body.type, req.body.evidence)));
export const resolveServiceJobDispute = asyncHandler(async (req, res) => response.success(res, await providerMarketplaceService.adminResolveServiceJobDispute(req.user.id, req.params.requestId, req.body.decision, req.body.reason)));
export const resolveInspectionDispute = asyncHandler(async (req, res) => response.success(res, await providerMarketplaceService.adminResolveInspectionDispute(req.user.id, req.params.requestId, req.body.decision, req.body.refundAmount, req.body.reason)));
