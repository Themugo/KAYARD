import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const required = [
 'supabase/migrations/20260920220000_phase22_reconciliation.sql',
 'backend/inspection/services/providerMarketplaceService.js',
 'backend/inspection/controllers/providerMarketplaceController.js',
 'backend/inspection/routes/providerMarketplaceRoutes.js',
];
const checks = [
 ['migration', required[0]],
 ['provider marketplace service', required[1]],
 ['provider marketplace controller', required[2]],
 ['provider marketplace routes', required[3]],
];
for (const [label, file] of checks) if (!fs.existsSync(path.join(root,file))) throw new Error(`FAIL ${label}: ${file}`);
const service = fs.readFileSync(path.join(root, required[1]), 'utf8');
for (const rpc of ['kayard_create_inspection_provider_application','kayard_find_nearby_inspection_providers','kayard_get_inspection_report_access','kayard_purchase_inspection_report_download','kayard_submit_inspection_review_atomic','kayard_open_inspection_dispute_atomic','kayard_add_inspection_dispute_evidence_atomic','kayard_transition_service_job_atomic','kayard_open_service_job_dispute_atomic','kayard_add_service_job_dispute_evidence_atomic','kayard_admin_resolve_service_job_dispute_atomic']) if (!service.includes(rpc)) throw new Error(`FAIL missing RPC wiring: ${rpc}`);
const routes=fs.readFileSync(path.join(root, required[3]), 'utf8');
for (const fragment of ['/providers/register','/providers/nearby','/reports/:reportId/access','/reports/:reportId/purchase','/bookings/:bookingId/disputes','/service-jobs/:jobId/disputes']) if (!routes.includes(fragment)) throw new Error(`FAIL missing route: ${fragment}`);
console.log('PHASE22_APPLICATION_RECONCILIATION_PASS');
