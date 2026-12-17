import fs from 'node:fs';
import assert from 'node:assert/strict';
import { getDealerApprovalProjection, isDealerApprovedForOperations } from '../backend/services/dealerApprovalGate.service.js';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const auth = read('backend/controllers/authController.js');
const ui = read('src/pages/dealer/dashboard/DealerDashboard.tsx');
const api = read('src/services/dealerPlatformApi.js');
const routes = read('backend/routes/dealerPlatformRoutes.js');
const groups = ['overview','inventory','leads','customers','auctions','banking','inspections','escrow','finance','team','analytics','reputation','marketing','settings'];
assert.match(ui, /pipeline: 'leads'/, 'pipeline must stay reachable as a Leads view');
for (const id of groups) assert.match(ui, new RegExp(`id: ['"]${id}['"]`), `missing navigation section ${id}`);
assert.match(auth, /from\("dealers"\)\.select\("approved,is_suspended"\)/);
assert.match(auth, /from\("dealer_verifications"\)\.select\("verification_status"\)/);
assert.match(auth, /dealerApprovalStatus: "unavailable", dealerVerificationStatus: "unavailable", dealerCanPublish: false/);
assert.match(auth, /dealerApprovalProjectionAvailable: true/);
assert.match(ui, /resolveDealerApprovalStatus\(user\?\.dealerApprovalStatus, commandCentre\)/);
const resolver = read('src/pages/dealer/dashboard/dealerApprovalResolution.ts');
assert.match(resolver, /projected \|\| 'unavailable'/);
assert.match(resolver, /pending_review/);
assert.match(ui, /dealerApprovalUnavailable/);
assert.match(ui, /dealerApprovalStatus === 'pending'/);
for (const path of ['/leads','/customers','/auctions','/finance','/inspections','/team','/reputation','/marketing','/analytics']) {
  assert.ok(api.includes(`/dealer-platform${path}`), `API client missing ${path}`);
  assert.ok(routes.includes(path), `route module missing ${path}`);
}
const approved = { user:{role:'dealer',status:'approved',accessState:'active'}, dealer:{approved:true,is_suspended:false}, verification:{verification_status:'approved'} };
assert.deepEqual(getDealerApprovalProjection(approved), {dealerApprovalStatus:'approved',dealerVerificationStatus:'approved',dealerCanPublish:true});
assert.equal(isDealerApprovedForOperations(approved), true);
for (const state of [
  { ...approved, user:{...approved.user,status:'pending'} },
  { ...approved, user:{...approved.user,accessState:'suspended'} },
  { ...approved, dealer:{...approved.dealer,approved:false} },
  { ...approved, dealer:{...approved.dealer,is_suspended:true} },
  { ...approved, verification:{verification_status:'pending'} },
  { ...approved, verification:{verification_status:'rejected'} },
]) assert.equal(isDealerApprovedForOperations(state), false);
for (const role of ['broker','user','individual_seller']) {
  const user = {role,status:'pending'};
  assert.deepEqual(getDealerApprovalProjection({user}), {});
  assert.equal(isDealerApprovedForOperations({user}), true);
}
assert.match(ui, /PENDING_DEALER_ALLOWED_SECTIONS = new Set\(\['overview', 'inventory', 'settings'\]\)/);
console.log('PASS canonical Supabase auth projection and explicit unavailable state');
console.log('PASS approved dealer projection and full 15-section navigation');
console.log('PASS pending/rejected/suspended approval-gate regression matrix');
console.log('PASS broker, personal user and legacy individual_seller isolation');
console.log('PASS existing dealer API client and route module coverage');
console.log('DEALER AUTH / NAVIGATION CONVERGENCE: 5/5 PASS');
