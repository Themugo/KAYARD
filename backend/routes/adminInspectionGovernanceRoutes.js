// Admin governance of the single provider network. Mounted under the existing
// admin router (global protect + adminOnly + MANAGE_INSPECTIONS permission by path
// + automatic audit log). Every decision is also written to inspection_status_history.
import express from 'express';
import { validate } from '../middleware/validate.js';
import { allowRoles } from '../middleware/auth.js';
import { requirePermission, PERMISSIONS } from '../middleware/rbac.js';
import * as c from '../inspection/controllers/governanceController.js';
import {
  adminProviderDecisionSchema, adminCredentialDecisionSchema, adminCapabilityDecisionSchema, providerFeeTermsSchema,
} from '../validation/automotiveServices.schema.js';

const router = express.Router();
// R15 SECURITY: the parent admin router admits every staff role and maps any path containing "inspection" to MANAGE_INSPECTIONS, which the
// `ghost_checker` (approved inspector) role holds. Without this gate an approved inspector could read every tenant's private provider
// record and verify/suspend/reject ANY business, credential or capability (including their own). Provider-network governance is
// administrator-only. (allowRoles lets the platform owner through, as everywhere else.)
router.use(allowRoles('admin', 'superadmin'));
router.get('/providers', c.adminList);
router.get('/providers/:id', c.adminGet);
router.post('/providers/:id/decision', validate(adminProviderDecisionSchema), c.adminProviderDecision);
// Fees: any admin may READ the terms; only holders of the delegated provider_fee_manage permission may change them.
router.get('/providers/:id/fees', c.adminGetFees);
router.put('/providers/:id/fees', requirePermission(PERMISSIONS.PROVIDER_FEE_MANAGE), validate(providerFeeTermsSchema), c.adminSetFees);
router.post('/credentials/:id/decision', validate(adminCredentialDecisionSchema), c.adminCredentialDecision);
router.post('/capabilities/:id/decision', validate(adminCapabilityDecisionSchema), c.adminCapabilityDecision);
router.post('/staff/:id/end', c.adminEndStaff);
export default router;
