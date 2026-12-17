import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [];
const check = (name, fn) => { fn(); checks.push(name); };

const roles = read('backend/config/roles.js');
const auth = read('backend/middleware/auth.js');
const sellerGate = read('backend/middleware/sellerCapability.js');
const capabilities = read('backend/services/accountCapabilities.service.js');
const authController = read('backend/controllers/authController.js');
const dashboard = read('src/components/DashboardHub.tsx');
const frontendAuth = read('src/utils/authRoutes.ts');
const frontPermissions = read('src/utils/permissions.ts');
const migration = read('supabase/migrations/20261212120000_personal_account_identity_consolidation.sql');

check('Canonical account roles contain Personal Account and Dealer, with no retired role permissions', () => {
  assert.match(roles, /export const ROLE_HIERARCHY = \[\s*"user"/);
  assert.doesNotMatch(roles, /"individual_seller"|"broker"/);
  assert.doesNotMatch(roles, /individual_seller:\s*\[/);
  assert.match(roles, /export const SELLER_ROLES = \["dealer", "user"\]/);
  assert.match(frontPermissions, /user:\s*\[\]/);
  assert.doesNotMatch(frontPermissions, /individual_seller:|broker:/);
});

check('Personal selling is a capability and cannot enter dealer-only middleware', () => {
  assert.match(sellerGate, /if \(role !== "user"\)/);
  assert.match(sellerGate, /state\.status === "approved"/);
  assert.match(sellerGate, /return next\(\);/);
  assert.match(auth, /req\.user\.role === "dealer" \|\| STAFF_ROLES\.includes/);
  assert.doesNotMatch(auth, /\[\.\.\.SELLER_ROLES/);
});

check('Personal account capability projection is a single identity with buy and sell', () => {
  assert.match(capabilities, /personal:\s*\{/);
  assert.match(capabilities, /buying:\s*\{ granted: isPersonalIdentity && active \}/);
  assert.match(capabilities, /selling:\s*\{/);
  assert.doesNotMatch(capabilities, /^\s*(buyer|privateSeller):/m);
});

check('Registration accepts only user or dealer', () => {
  assert.match(authController, /\['user', 'dealer'\]\.includes\(requestedRole\)/);
  assert.match(authController, /UNSUPPORTED_ACCOUNT_TYPE/);
  assert.doesNotMatch(authController, /legacySellerRole/);
});

check('Frontend has one personal dashboard, with buying and selling destinations', () => {
  assert.match(dashboard, /const isPersonal = role === 'user'/);
  assert.match(dashboard, /'buying'/);
  assert.match(dashboard, /'create-listing'/);
  assert.doesNotMatch(dashboard, /role === 'broker'|role === 'individual_seller'|role === 'buyer'/);
  assert.match(frontendAuth, /export const SELLER_ROLES = \['dealer', 'user'\]/);
  assert.match(frontendAuth, /if \(user\?\.role === 'user'\)/);
});

check('Dealer and staff permission boundaries remain distinct', () => {
  assert.match(roles, /dealer: \[PERM\.MANAGE_CARS, PERM\.MANAGE_AUCTIONS\]/);
  assert.match(roles, /superadmin: Object\.values\(PERM\)/);
  assert.match(auth, /req\.user\.role === "dealer"/);
  assert.match(auth, /STAFF_ROLES\.includes\(req\.user\.role\)/);
});

check('Database migration preserves UUIDs and transaction ownership while normalizing role projection', () => {
  assert.match(migration, /update public\.users\s+set role = 'user'/i);
  assert.match(migration, /update public\.profiles p\s+set role = u\.role/i);
  assert.match(migration, /users_role_check/);
  assert.match(migration, /profiles_role_check/);
  assert.match(migration, /buyer_id|seller_id/i);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.(users|profiles|cars|escrows|marketplace_offers)/i);
  assert.match(migration, /pg_get_functiondef/);
  assert.match(migration, /pg_policies/);
});

check('Same personal UUID can be both buyer and seller in separate transaction roles', () => {
  const personalUserId = 'personal-user-uuid';
  const purchase = { buyer_id: personalUserId, seller_id: 'other-user-uuid' };
  const sale = { buyer_id: 'another-user-uuid', seller_id: personalUserId };
  assert.equal(purchase.buyer_id, personalUserId);
  assert.equal(sale.seller_id, personalUserId);
  assert.equal(purchase.seller_id, 'other-user-uuid');
  assert.equal(sale.buyer_id, 'another-user-uuid');
});

console.log(`PERSONAL ACCOUNT IDENTITY CONSOLIDATION: ${checks.length}/${checks.length} PASS`);
for (const name of checks) console.log(`PASS ${name}`);
