import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const controller = read('backend/controllers/dealerPlatformController.js');
// Leads Centre superseded the old serviceUpdateLeadStage controller call.
const leadCentre = read('backend/services/dealerLeadsCentre.service.js');
const leadMigration = read('supabase/migrations/20261226010000_dealer_leads_centre.sql');
const checks = [
  ['dealer controller exists', fs.existsSync(path.join(root, 'backend/controllers/dealerPlatformController.js'))],
  ['dealer routes exist', fs.existsSync(path.join(root, 'backend/routes/dealerPlatformRoutes.js'))],
  ['inventory reads dealer scope', controller.includes('loadInventoryPage(Car, { dealerId: req.user.id') && read('backend/services/dealerInventoryQuery.js').includes('dealer: dealerId')],
  ['listing mutations use canonical car controller', controller.includes('return createCar(req, res)') && controller.includes('return updateCar(req, res)') && controller.includes('return deleteCar(req, res)')],
  ['lead updates persist through canonical lead service', controller.includes('editDealerLead(req.user.id, req.params.leadId') &&
    leadCentre.includes('rpc("kayard_dealer_lead_edit",{p_dealer:dealer,p_lead:lead,p_actor:actor,p_expected_revision:expectedRevision,p_patch:patch})') &&
    leadMigration.includes('where id=p_lead and dealer=p_dealer for update') &&
    leadMigration.includes('v.lead_revision is distinct from p_expected_revision') &&
    leadMigration.includes('kayard_transition_lead_atomic(p_lead,target,p_actor)') &&
    leadMigration.includes('insert into lead_activities') &&
    leadMigration.includes('from public,anon,authenticated')],
  ['CRM notes persist through canonical lead activity service', controller.includes('export async function addLeadNote') && controller.includes('serviceAddLeadActivity(lead.id, "note"')],
  ['CRM tasks persist through canonical lead activity service', controller.includes('export async function createTask') && controller.includes('serviceAddLeadActivity(lead.id, "task"')],
  ['marketing campaigns persist in canonical table', controller.includes('create("marketing_campaigns"') && controller.includes('findAll("marketing_campaigns"')],
  ['dealer team operations persist in canonical table', controller.includes('findAll("dealer_teams"') && controller.includes('create("dealer_teams"') && controller.includes('update("dealer_teams"')],
  ['subscription entitlement is canonical', controller.includes('getDealerEntitlement')],
  ['finance surface is explicitly routed or delegated', /router\.get\("\/finance",\s*protect,\s*dealerBusinessOnly/.test(read('backend/routes/dealerPlatformRoutes.js'))],
  ['AI recommendations are evidence-backed', controller.includes('source: "dealer_operational_records"') && controller.includes('evidence: { listingIds') && controller.includes('evidence: { leadIds')],
  ['reputation reads persisted reviews', controller.includes('listDealerReviews')],
  ['dealer settings uses dealer profile API', read('src/pages/dealer/dashboard/DealerSettingsPanel.tsx').includes('dealerApi.getDealerProfile') && read('src/pages/dealer/dashboard/DealerSettingsPanel.tsx').includes('dealerApi.updateDealerProfile')],
  ['dealer routes require dealer role', read('backend/routes/dealerPlatformRoutes.js').includes('dealerWorkspaceAccess(') && read('backend/routes/dealerPlatformRoutes.js').includes('dealerBusinessOnly') && read('backend/middleware/dealerWorkspace.js').includes('dealer.role !== "dealer"')],
];
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed++;
}
console.log(`\nDealer Operations Initiative: ${checks.length - failed}/${checks.length} PASS`);
if (failed) process.exit(1);
