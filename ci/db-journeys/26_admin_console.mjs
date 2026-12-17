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
// /admin/stats is cached (CACHE_TTL.STATS = 300 s, ONE shared key). Start from a known-empty cache so every figure below is exact, not "<= database".
const RP = process.env.REDIS_PORT || '6391';
const rc = (...a) => execFileSync('redis-cli', ['-h', '127.0.0.1', '-p', RP, ...a], { encoding: 'utf8' }).trim();
const statsKey = () => rc('--scan', '--pattern', 'cache:GET:/api/admin/stats*').split('\n').filter(Boolean)[0];
for (const k of rc('--scan', '--pattern', 'cache:GET:/api/admin/stats*').split('\n').filter(Boolean)) rc('del', k);
const NONPURGE = "('ghost_checker','moderator','ad_manager','marketing','escrow_officer','technical_support','hr','accounts','admin','superadmin','webhoist')";
const dbCounted = () => Number(q(`select count(*) from users where email_verified or role in ${NONPURGE}`)); // totalUsers excludes unverified self-registered accounts by design
const s1 = await own.raw('/api/admin/stats');
const dbStaff = Number(q(`select count(*) from users where role in ${STAFF} and is_banned=false`));
check('1. /admin/stats returns activeStaff equal to the database count of non-banned platform staff', s1.status === 200 && s1.j?.stats?.activeStaff === dbStaff && dbStaff >= 2, [s1.status, s1.j?.stats?.activeStaff, dbStaff]);
check('1. activeStaff is not listed as unavailable when readable', !(s1.j?.unavailable || []).includes('activeStaff'), s1.j?.unavailable);
const dbAll = dbCounted();
check('1. totalUsers equals the database count of verified accounts + staff EXACTLY on a fresh cache; activeStaff is a strict subset (dealers, personal accounts and team members not counted)', s1.j.stats.totalUsers === dbAll && s1.j.stats.activeStaff < s1.j.stats.totalUsers, [s1.j.stats.activeStaff, s1.j.stats.totalUsers, dbAll]);
const modBefore = (await moderator.raw('/api/admin/stats')).j?.stats?.activeStaff; 
check('1. ordinary platform staff can read the dashboard stats (any-staff gate)', typeof modBefore === 'number', modBefore);

// ---- 1b. documented caching behaviour: populate -> lag within TTL -> invalidation -> expiry (eventual consistency); user-status changes show after refresh
const ttl0 = Number(rc('ttl', statsKey()));
check('1b. the stats tile is cached under ONE shared key with a TTL of at most 300 s', !!statsKey() && ttl0 > 0 && ttl0 <= 300, ttl0);
const stale = { users: s1.j.stats.totalUsers, staff: s1.j.stats.activeStaff };
const extra = [await makeUser({ tag: 'c1' }), await makeUser({ tag: 'c2' })]; // two verified personal accounts
const tmpStaff = await makeUser({ tag: 'cs26', dbRole: 'moderator' });          // a platform staff account that will be banned below
const dbNow = dbCounted();
check('1b. precondition: the database moved ahead of the cache', dbNow === stale.users + 3, [dbNow, stale.users]);
const lag = (await own.raw('/api/admin/stats')).j.stats;
check('1b. WITHIN the TTL the cached tile is served unchanged (documented lag, exact)', lag.totalUsers === stale.users && lag.activeStaff === stale.staff, [lag.totalUsers, stale.users]);
rc('del', statsKey());
const fresh = (await own.raw('/api/admin/stats')).j.stats;
check('1b. after INVALIDATION (key deleted) the next request returns the exact database counts', fresh.totalUsers === dbNow && fresh.activeStaff === stale.staff + 1, [fresh.totalUsers, dbNow, fresh.activeStaff, stale.staff]);
// a user STATUS change (ban) is invisible until the cache is refreshed, then exact
q(`update users set is_banned=true where id='${tmpStaff.id}'`);
const dbStaffNow = Number(q(`select count(*) from users where role in ${STAFF} and is_banned=false`));
const stillCached = (await own.raw('/api/admin/stats')).j.stats;
check('1b. a ban does not show while the tile is cached', stillCached.activeStaff === stale.staff + 1 && dbStaffNow === stale.staff, [stillCached.activeStaff, dbStaffNow]);
rc('expire', statsKey(), '1'); await new Promise((r) => setTimeout(r, 2200));   // EXPIRY (TTL elapses) rather than deletion
check('1b. the cache key really expired', rc('--scan', '--pattern', 'cache:GET:/api/admin/stats*') === '', rc('--scan', '--pattern', 'cache:GET:/api/admin/stats*'));
const afterExpiry = (await own.raw('/api/admin/stats')).j.stats;
check('1b. after EXPIRY the banned staff account is excluded: activeStaff === database (not-banned filter observable live) and totalUsers unchanged', afterExpiry.activeStaff === dbStaffNow && afterExpiry.totalUsers === dbNow, [afterExpiry.activeStaff, dbStaffNow]);
check('1b. the refreshed tile is cached again with a fresh TTL', Number(rc('ttl', statsKey())) > 200, rc('ttl', statsKey()));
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
