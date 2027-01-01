// Super Admin Console journey (KAYARD.KE). Over real HTTP against the disposable DB it proves:
//  - /admin/stats activeStaff counts KAYARD platform staff only (not banned; never dealer-team members, dealers or personal accounts) and equals the database;
//  - the backend (not the UI) refuses the admin APIs to personal accounts, dealers and dealer team staff, and refuses Super Admin-only staff management to an ordinary platform staff role;
//  - Personal Accounts: an admin can block and restore a unified personal account; the account keeps its records (nothing is deleted);
//  - the legacy private-seller review endpoint cannot be used to re-introduce an approval gate while the policy is open;
//  - revoking dealership membership does not delete the personal account.
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { makeUser, q, check, finish, uid, PW } from './lib.mjs';

const owner = async () => { const a = await makeUser({ tag: 'adm26', dbRole: 'superadmin' }); q(`update users set email='prev-owner-'||id||'@example.test' where email='ci-owner@example.test'`); q(`update users set email='ci-owner@example.test' where id='${a.id}'`); a.csrf = null; await a.raw('/api/v1/auth/login', { method: 'POST', body: { email: 'ci-owner@example.test', password: PW } }); a.csrf = null; return a; };
const dealerOf = (tag) => makeUser({ tag, role: 'dealer', extra: { businessName: `Console ${tag} Motors ${uid()}`, phone: '254711000' + Math.floor(100 + Math.random() * 899), location: 'Nairobi', city: 'Nairobi' } });
const STAFF = "('admin','superadmin','marketing','technical_support','hr','accounts','escrow_officer','ad_manager','moderator','ghost_checker')";

const own = await owner();
const moderator = await makeUser({ tag: 'mod26', dbRole: 'moderator' });
const personal = await makeUser({ tag: 'per26' });
const dealer = await dealerOf('dl26'); q(`update users set status='approved' where id='${dealer.id}'`); q(`update dealers set approved=true, verified_at=now(), onboarding_complete=true where "user"='${dealer.id}'`);
await dealer.raw('/api/v1/auth/login', { method: 'POST', body: { email: dealer.email, password: PW } }); dealer.csrf = null;

// dealer team member (viewer) - a dealer-controlled identity, NOT platform staff
const member = await makeUser({ tag: 'tm26' });
const inv = await dealer.raw('/api/dealer-platform/team/invite', { method: 'POST', body: { email: member.email, role: 'viewer' } });
const tok = crypto.randomBytes(32).toString('hex'); q(`update dealer_teams set invite_token_hash='${crypto.createHash('sha256').update(tok).digest('hex')}' where invite_email='${member.email}'`);
const acc = await member.raw('/api/dealer-platform/team/accept', { method: 'POST', body: { token: tok } });
check('setup: dealer invited and enrolled a team member', [200, 201].includes(inv.status) && [200, 201].includes(acc.status), [inv.status, acc.status]);

// ---- 1. activeStaff is authoritative and scoped
// /admin/stats uses a 300 s cache partitioned by effective metric permissions. Start from known-empty partitions.
const RP = process.env.REDIS_PORT || '6391';
const rc = (...a) => execFileSync('redis-cli', ['-h', '127.0.0.1', '-p', RP, ...a], { encoding: 'utf8' }).trim();
const statsKeys = () => [...new Set(rc('--scan', '--pattern', 'cache:GET:/api/admin/stats:v2:*').split('\n').filter(Boolean))].sort();
for (const k of rc('--scan', '--pattern', 'cache:GET:/api/admin/stats*').split('\n').filter(Boolean)) rc('del', k);
// The HTTP cache hook writes asynchronously; allow a bounded wait for the real Redis write.
async function waitForCache(predicate) {
  for (let i = 0; i < 40; i++) {
    if (predicate()) return true;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  return predicate();
}
const NONPURGE = "('ghost_checker','moderator','ad_manager','marketing','escrow_officer','technical_support','hr','accounts','admin','superadmin','webhoist')";
const dbCounted = () => Number(q(`select count(*) from users where email_verified or role in ${NONPURGE}`)); // totalUsers excludes unverified self-registered accounts by design
const s1 = await own.raw('/api/admin/stats');
const dbStaff = Number(q(`select count(*) from users where role in ${STAFF} and is_banned=false`));
check('1. /admin/stats returns activeStaff equal to the database count of non-banned platform staff', s1.status === 200 && s1.j?.stats?.activeStaff === dbStaff && dbStaff >= 2, [s1.status, s1.j?.stats?.activeStaff, dbStaff]);
check('1. activeStaff is not listed as unavailable when readable', !(s1.j?.unavailable || []).includes('activeStaff'), s1.j?.unavailable);
const dbAll = dbCounted();
check('1. totalUsers equals the database count of verified accounts + staff EXACTLY on a fresh cache; activeStaff is a strict subset (dealers, personal accounts and team members not counted)', s1.j.stats.totalUsers === dbAll && s1.j.stats.activeStaff < s1.j.stats.totalUsers, [s1.j.stats.activeStaff, s1.j.stats.totalUsers, dbAll]);
const ownerCacheReady = await waitForCache(() => statsKeys().length === 1);
const [ownerKey = 'missing-owner-cache-key'] = statsKeys();
const ttl0 = Number(rc('ttl', ownerKey));
check('1b. the owner stats tile is cached in exactly one permission partition with TTL at most 300 s', ownerCacheReady && statsKeys().length === 1 && ttl0 > 0 && ttl0 <= 300, ttl0);

const modBefore = await moderator.raw('/api/admin/stats');
const modStats = modBefore.j?.stats;
const restrictedMetrics = { activeStaff: 'activeStaff', totalUsers: 'totalUsers', totalRevenue: 'revenueAgg', totalEscrows: 'totalEscrows', totalCars: 'totalCars' };
check('1. ordinary platform staff can read their permitted dashboard metrics, but restricted totals are null (not outages)', modBefore.status === 200 && modBefore.j?.success === true &&
  Object.entries(restrictedMetrics).every(([field, metric]) => modStats?.[field] === null && modBefore.j?.restricted?.includes(metric) && !modBefore.j?.unavailable?.includes(metric)) &&
  typeof modStats?.pendingReviews === 'number' && typeof modStats?.activeAlerts === 'number' &&
  !modBefore.j?.restricted?.includes('pendingReviews') && !modBefore.j?.unavailable?.includes('pendingReviews'),
  [modBefore.status, modStats, modBefore.j?.restricted, modBefore.j?.unavailable]);

// Distinguish the cache partitions by observing the keys created by each real authenticated request.
const modCacheReady = await waitForCache(() => statsKeys().length === 2);
const [modKey = 'missing-moderator-cache-key'] = statsKeys().filter(k => k !== ownerKey);
const readCache = key => JSON.parse(rc('get', key) || 'null');
const cachedOwner = readCache(ownerKey);
const cachedMod = readCache(modKey);
check('1b. the moderator gets a distinct permission cache; neither partition contains the other role’s payload',
  modCacheReady && statsKeys().length === 2 && ownerKey !== modKey && Number(rc('ttl', modKey)) > 0 && Number(rc('ttl', modKey)) <= 300 &&
  cachedOwner?.stats?.activeStaff === dbStaff && cachedOwner?.stats?.totalUsers === dbAll &&
  cachedMod?.stats?.activeStaff === null && cachedMod?.stats?.totalUsers === null && cachedMod?.restricted?.includes('activeStaff'), statsKeys());
const ownerAgain = await own.raw('/api/admin/stats');
const modAgain = await moderator.raw('/api/admin/stats');
check('1b. both authenticated cache hits retain their individual access scope',
  ownerAgain.headers.get('x-cache') === 'HIT' && modAgain.headers.get('x-cache') === 'HIT' &&
  ownerAgain.j?.stats?.activeStaff === dbStaff && ownerAgain.j?.stats?.totalUsers === dbAll &&
  modAgain.j?.stats?.activeStaff === null && modAgain.j?.stats?.totalUsers === null && modAgain.j?.restricted?.includes('activeStaff'), [ownerAgain.status, modAgain.status]);

// ---- 1b. documented caching behaviour: populate -> lag within TTL -> invalidation -> expiry (eventual consistency); user-status changes show after refresh
const stale = { users: s1.j.stats.totalUsers, staff: s1.j.stats.activeStaff };
const extra = [await makeUser({ tag: 'c1' }), await makeUser({ tag: 'c2' })]; // two verified personal accounts
const tmpStaff = await makeUser({ tag: 'cs26', dbRole: 'moderator' });          // a platform staff account that will be banned below
const dbNow = dbCounted();
check('1b. precondition: the database moved ahead of the cache', dbNow === stale.users + 3, [dbNow, stale.users]);
const lag = (await own.raw('/api/admin/stats')).j.stats;
check('1b. WITHIN the TTL the cached tile is served unchanged (documented lag, exact)', lag.totalUsers === stale.users && lag.activeStaff === stale.staff, [lag.totalUsers, stale.users]);
rc('del', ownerKey);
check('1b. invalidation removes the owner partition without deleting the moderator partition', rc('exists', ownerKey) === '0' && rc('exists', modKey) === '1', statsKeys());
const fresh = (await own.raw('/api/admin/stats')).j.stats;
check('1b. after INVALIDATION (key deleted) the next request returns the exact database counts', fresh.totalUsers === dbNow && fresh.activeStaff === stale.staff + 1, [fresh.totalUsers, dbNow, fresh.activeStaff, stale.staff]);
check('1b. the refreshed owner payload is stored under the same permission partition', await waitForCache(() => readCache(ownerKey)?.stats?.activeStaff === stale.staff + 1), statsKeys());
// a user STATUS change (ban) is invisible until the cache is refreshed, then exact
q(`update users set is_banned=true where id='${tmpStaff.id}'`);
const dbStaffNow = Number(q(`select count(*) from users where role in ${STAFF} and is_banned=false`));
const stillCached = (await own.raw('/api/admin/stats')).j.stats;
check('1b. a ban does not show while the tile is cached', stillCached.activeStaff === stale.staff + 1 && dbStaffNow === stale.staff, [stillCached.activeStaff, dbStaffNow]);
rc('expire', ownerKey, '1'); await new Promise((r) => setTimeout(r, 2200));   // EXPIRY (TTL elapses) rather than deletion
check('1b. the owner cache key really expired; the moderator partition remains isolated', rc('exists', ownerKey) === '0' && rc('exists', modKey) === '1', statsKeys());
const afterExpiry = (await own.raw('/api/admin/stats')).j.stats;
check('1b. after EXPIRY the banned staff account is excluded: activeStaff === database (not-banned filter observable live) and totalUsers unchanged', afterExpiry.activeStaff === dbStaffNow && afterExpiry.totalUsers === dbNow, [afterExpiry.activeStaff, dbStaffNow]);
check('1b. the refreshed owner tile is cached again with a fresh TTL and exact database value', await waitForCache(() => Number(rc('ttl', ownerKey)) > 200 && readCache(ownerKey)?.stats?.activeStaff === dbStaffNow), rc('ttl', ownerKey));
void extra;

// ---- 2. backend refuses non-staff identities (not UI hiding)
for (const [label, who] of [['personal account', personal], ['dealer owner', dealer], ['dealer team staff', member]]) {
  const st = await who.raw('/api/admin/stats'); const us = await who.raw('/api/admin/users'); const sf = await who.raw('/api/admin/staff');
  check(`2. ${label} is refused /admin/stats, /admin/users and /admin/staff by the server`, [st.status, us.status, sf.status].every((c) => c === 401 || c === 403), [st.status, us.status, sf.status]);
}
// ---- 3. Super Admin-only staff management refused to ordinary platform staff
const sfMod = await moderator.raw('/api/admin/staff'); const permMod = await moderator.raw('/api/admin/staff/permissions/catalog');
check('3. a moderator cannot list staff or read the permission catalogue (Super Admin only)', sfMod.status === 403 && permMod.status === 403, [sfMod.status, permMod.status]);
const grant = await moderator.raw(`/api/admin/staff/${moderator.id}/permissions`, { method: 'PUT', body: { granted: ['manage_platform'], revoked: [] } });
check('3. a moderator cannot grant themselves permissions', grant.status === 403, grant.status);
const sfOwn = await own.raw('/api/admin/staff');
check('3. the Super Admin owner can list platform staff and the list contains no dealer team member or dealer', sfOwn.status === 200 && !JSON.stringify(sfOwn.j).includes(member.email) && !JSON.stringify(sfOwn.j).includes(dealer.email), sfOwn.status);

// ---- 4. dealer membership never confers platform privilege; revoking membership keeps the personal account
const roleBefore = q(`select role from users where id='${member.id}'`);
check('4. enrolling as dealer staff leaves the personal role unchanged (no platform role)', roleBefore === 'user', roleBefore);
const mid = q(`select id from dealer_teams where invite_email='${member.email}' order by created_at desc limit 1`);
const rev = await dealer.raw(`/api/dealer-platform/team/${mid}`, { method: 'DELETE', body: { reason: 'Journey: employment ended' } });
check('4. the dealer owner can remove the member', [200, 204].includes(rev.status), rev.status);
check('4. removing membership does not delete the personal account', q(`select count(*) from users where id='${member.id}'`) === '1' && q(`select role from users where id='${member.id}'`) === 'user', 'deleted?');

// ---- 5. Personal Accounts: block and restore, nothing deleted
const carsBefore = q(`select count(*) from cars where dealer_id='${personal.id}'`);
const ban = await own.raw(`/api/admin/users/${personal.id}/toggle-ban`, { method: 'POST', body: { banned: true, reason: 'Console journey' } });
check('5. admin blocks a personal account', ban.status === 200 && q(`select is_banned from users where id='${personal.id}'`) === 't', [ban.status, ban.j]);
const relog = await personal.raw('/api/v1/auth/login', { method: 'POST', body: { email: personal.email, password: PW } });
check('5. the blocked personal account cannot sign in', relog.status >= 400, relog.status);
const unb = await own.raw(`/api/admin/users/${personal.id}/toggle-ban`, { method: 'POST', body: { banned: false } });
check('5. admin restores the account', unb.status === 200 && q(`select is_banned from users where id='${personal.id}'`) === 'f', unb.status);
check('5. the account and its records are unchanged by block/restore', q(`select count(*) from users where id='${personal.id}'`) === '1' && q(`select count(*) from cars where dealer_id='${personal.id}'`) === carsBefore, 'changed');
const lst = await own.raw('/api/admin/users?role=user&limit=100');
check('5. the admin user list shows the personal account with role user', lst.status === 200 && (lst.j?.users || []).some((u) => (u.id || u._id) === personal.id && u.role === 'user'), lst.status);

await personal.raw('/api/v1/auth/login', { method: 'POST', body: { email: personal.email, password: PW } }); personal.csrf = null; // the block revoked the old session; sign in again after restore
// ---- 6. the open seller policy cannot be bypassed through the legacy review endpoint
const apply = await personal.raw('/api/private-seller-capability/apply', { method: 'POST', body: { contactPhone: '254700000001', acceptTerms: true } });
check('6. applying to sell is refused as unnecessary while selling is open (no approval gate)', apply.status === 409 && apply.j?.code === 'SELLER_APPROVAL_NOT_REQUIRED', [apply.status, apply.j?.code]);
const lApps = await own.raw('/api/private-seller-capability/admin/applications');
check('6. the Personal Accounts review list remains readable for restriction history', lApps.status === 200, lApps.status);
const lAppsMod = await personal.raw('/api/private-seller-capability/admin/applications');
check('6. a personal account cannot read the review list', [401, 403].includes(lAppsMod.status), lAppsMod.status);

finish('26_admin_console');
