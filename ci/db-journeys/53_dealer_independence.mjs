// DEALER INDEPENDENCE (permanent business requirement). KAYARD.KE approves a dealer ONCE, at onboarding. After that the dealer runs the business
// (listings, prices, inventory, staff) with no routine KAYARD.KE approval. Enforcement (suspension) and reinstatement are separate from onboarding approval.
// Real HTTP against the disposable database. Fixture dealers for the enforcement/reinstatement block are LEGACY-shaped on purpose:
// approved, with dealer_verifications.submitted_at IS NULL - the worst case for migration 20261212100000.
import crypto from 'node:crypto';
import { makeUser, q, check, finish, uid, PW, listingForm } from './lib.mjs';

const OWNER_SQL = (id) => `update users set email='prev-owner-'||id||'@example.test' where email='ci-owner@example.test' and id<>'${id}'`;
const owner = async () => { const a = await makeUser({ tag: 'own53', dbRole: 'superadmin' }); q(OWNER_SQL(a.id)); q(`update users set email='ci-owner@example.test' where id='${a.id}'`); await a.raw('/api/v1/auth/login', { method: 'POST', body: { email: 'ci-owner@example.test', password: PW } }); a.csrf = null; return a; };
const relogin = async (u) => { await u.raw('/api/v1/auth/login', { method: 'POST', body: { email: u.email, password: PW } }); u.csrf = null; return u; };
const mkDealer = (tag) => makeUser({ tag, role: 'dealer', extra: { businessName: `Indep ${tag} Motors ${uid()}`, phone: '254711000' + Math.floor(100 + Math.random() * 899), location: 'Nairobi', city: 'Nairobi' } });
const car = (d, title, status = 'available') => q(`insert into cars(title,brand,model,year,price,status,dealer_id,sold,images) values ('${title}','Mazda','CX-5',2019,3000000,'${status}','${d.id}',false,'[{"url":"https://res.example.test/a.jpg","publicId":"a"}]') returning id`).split('\n')[0];
const snap = (d) => q(`select u.status||'|'||d.approved||'|'||coalesce(v.verification_status,'none')||'|'||coalesce((select state from registration_applications r where r.user_id=u.id and r.kind='dealer' order by attempt_no desc limit 1),'none') from users u join dealers d on d."user"=u.id left join dealer_verifications v on v."user"=u.id where u.id='${d.id}'`);
const reviewRows = () => ['dealer_suspension_requests', 'registration_application_revisions'].map((t) => q(`select count(*) from ${t}`)).join('/');

// ---- 1. approval happens once, during onboarding
const OWN = await owner();
const D = await mkDealer('ind');
const ob = await D.raw('/api/dealer/onboarding', { method: 'PUT', body: { businessName: `Indep Onboarded ${uid()}`, location: 'Nairobi', bio: 'Independent dealership' } });
check('1a. dealer onboarding is accepted and the dealer starts unapproved', ob.status === 200 && q(`select approved from dealers where "user"='${D.id}'`) === 'f', ob.status);
const ap = await OWN.raw(`/api/admin/users/${D.id}/approve-dealer`, { method: 'POST', body: { reason: 'Documents verified at onboarding' } });
check('1b. KAYARD.KE approves the dealer ONCE at onboarding (200)', ap.status === 200 && q(`select approved from dealers where "user"='${D.id}'`) === 't', [ap.status, ap.j?.code]);
await relogin(D);
const afterApproval = snap(D); const reviewBefore = reviewRows();

// ---- 2. independent listing management
const created = await D.raw('/api/cars', { method: 'POST', form: listingForm('Independent listing A') });
const cid = created.j?.data?.id || created.j?.car?.id;
check('2a. approved dealer creates a listing without per-listing approval', [200, 201].includes(created.status) && !!cid, [created.status, created.j?.code]);
const cstatus = () => q(`select status from cars where id='${cid}'`);
check('2b. the listing is not parked in a KAYARD.KE review state', ['available', 'draft'].includes(cstatus()), cstatus());
const upd = await D.raw(`/api/cars/${cid}`, { method: 'PUT', body: { description: 'Edited by the dealer, no review', mileage: 41000 } });
check('2c. dealer edits the listing (200) and its status is unchanged', upd.status === 200 && ['available', 'draft'].includes(cstatus()), [upd.status, cstatus()]);

// ---- 3. pricing and inventory without routine approval
const before = cstatus();
const p1 = await D.raw(`/api/cars/${cid}`, { method: 'PUT', body: { price: 2650000 } });
const p2 = await D.raw(`/api/cars/${cid}`, { method: 'PUT', body: { price: 2499000 } });
check('3a. two price changes succeed immediately (200, 200)', p1.status === 200 && p2.status === 200 && q(`select price from cars where id='${cid}'`).startsWith('2499000'), [p1.status, p2.status]);
check('3b. a price change does not change the review/visibility state', cstatus() === before, [before, cstatus()]);
const live = car(D, 'Independent live car');
const pause = await D.raw(`/api/dealer/cars/${live}/pause`, { method: 'PATCH' });
const pub = await D.raw(`/api/dealer/cars/${live}/publish`, { method: 'PATCH' });
const sold = await D.raw(`/api/dealer/cars/${live}/mark-sold`, { method: 'PATCH', body: { buyerName: 'Walk-in buyer', salePrice: 2400000 } });
check('3c. dealer pauses, republishes and marks sold on their own authority', pause.status === 200 && pub.status === 200 && sold.status === 200, [pause.status, pub.status, sold.status]);

// ---- 4. staff and permissions within authorised boundaries
const mem = await makeUser({ tag: 'mem53' });
const inv = await D.raw('/api/dealer-platform/team/invite', { method: 'POST', body: { email: mem.email, role: 'sales_agent' } });
const tok = crypto.randomBytes(32).toString('hex');
q(`update dealer_teams set invite_token_hash='${crypto.createHash('sha256').update(tok).digest('hex')}' where invite_email='${mem.email}'`);
const acc = await mem.raw('/api/dealer-platform/team/accept', { method: 'POST', body: { token: tok } });
const tid = q(`select id from dealer_teams where invite_email='${mem.email}'`);
check('4a. dealer invites staff and the invitee accepts - no KAYARD.KE approval of staff', inv.status === 201 && acc.status === 200, [inv.status, acc.status]);
const role = await D.raw(`/api/dealer-platform/team/${tid}`, { method: 'PUT', body: { role: 'viewer' } });
check('4b. dealer changes a staff role on their own authority', role.status === 200 && q(`select role from dealer_teams where id='${tid}'`) === 'viewer', role.status);
const other = await mkDealer('oth53'); q(`update users set status='approved' where id='${other.id}'`); q(`update dealers set approved=true, verified_at=now(), onboarding_complete=true where "user"='${other.id}'`); await relogin(other);
const cross = await other.raw(`/api/dealer-platform/team/${tid}`, { method: 'PUT', body: { role: 'manager' } });
check('4c. boundary kept: another dealer cannot change this dealer\'s staff (404/403)', [403, 404].includes(cross.status), cross.status);

// ---- 5. ordinary operations never trigger renewed dealer approval
check('5a. the dealer approval state is identical after every ordinary operation', snap(D) === afterApproval, [afterApproval, snap(D)]);
check('5b. no suspension/revision/review rows were created by ordinary operations', reviewRows() === reviewBefore, [reviewBefore, reviewRows()]);
check('5c. approved dealer still reaches the workspace', (await D.raw('/api/dealer-platform/inventory?limit=5')).status === 200);

// ---- 6/7. enforcement and reinstatement are separate from onboarding approval (LEGACY-shaped dealer: NULL submitted_at)
const L = await mkDealer('leg53');
q(`update users set status='approved' where id='${L.id}'`); q(`update dealers set approved=true, verified_at=now(), onboarding_complete=true where "user"='${L.id}'`);
let vid = q(`select id from dealer_verifications where "user"='${L.id}'`);
if (!vid) { q(`insert into dealer_verifications ("user", dealer, verification_status) select '${L.id}', id, 'approved' from dealers where "user"='${L.id}'`); vid = q(`select id from dealer_verifications where "user"='${L.id}'`); } else q(`update dealer_verifications set verification_status='approved', submitted_at=NULL where id='${vid}'`);
L.vid = vid; await relogin(L);
check('6a. fixture is genuinely legacy-shaped (approved, submitted_at NULL)', q(`select (submitted_at is null)::text from dealer_verifications where id='${vid}'`) === 'true');
const ADM = await makeUser({ tag: 'adm53', dbRole: 'admin' }); const SA2 = await makeUser({ tag: 'sa253', dbRole: 'superadmin' });
const REASON = 'Repeated listing misrepresentation reported by three buyers';
const s = await ADM.raw(`/api/verification/admin/${vid}/suspend-request`, { method: 'POST', body: { reasonCategory: 'fraud_or_misrepresentation', reason: REASON, evidenceReference: 'CASE-5301' } });
const sd = await SA2.raw(`/api/verification/admin/suspension-requests/${s.j?.data?.id}/decision`, { method: 'POST', body: { decision: 'approve', reason: 'Evidence reviewed' } });
check('6b. platform enforcement can suspend for a genuine policy violation (request 201, decision 200)', s.status === 201 && sd.status === 200 && q(`select verification_status from dealer_verifications where id='${vid}'`) === 'suspended' && q(`select is_suspended::text from dealers where "user"='${L.id}'`) === 'true', [s.status, sd.status]);
const blocked = await L.raw(`/api/cars`, { method: 'POST', form: listingForm('Should be blocked while suspended') });
check('6c. a suspended dealer cannot publish new listings (enforcement is real)', [401, 403, 409].includes(blocked.status) || (blocked.status === 201 && (blocked.j?.data?.status ?? blocked.j?.car?.status) !== 'available'), blocked.status);
const rr = await ADM.raw(`/api/verification/admin/${vid}/reinstate-request`, { method: 'POST', body: { reasonCategory: 'issue_resolved', reason: 'Issue resolved: listings corrected and buyers refunded in full', evidenceReference: 'CASE-5301-R' } });
const rd = await SA2.raw(`/api/verification/admin/suspension-requests/${rr.j?.data?.id}/decision`, { method: 'POST', body: { decision: 'approve', reason: 'Resolved' } });
check('7a. reinstatement of a legacy approved dealer (submitted_at NULL) succeeds (200) - no fresh application', rr.status === 201 && rd.status === 200 && q(`select verification_status from dealer_verifications where id='${vid}'`) === 'approved', [rr.status, rd.status, rd.j?.message]);
check('7b. reinstatement created no new registration application / revision', q(`select count(*) from registration_applications where user_id='${L.id}' and kind='dealer' and attempt_no>1`) === '0' && q(`select count(*) from registration_application_revisions r join registration_applications a on a.id=r.application_id where a.user_id='${L.id}' and r.revision_no>1`) === '0');
check('7c. the reinstated dealer is active again and can manage inventory', q(`select is_suspended::text from dealers where "user"='${L.id}'`) === 'false' && (await relogin(L), (await L.raw('/api/dealer-platform/inventory?limit=5')).status === 200));
// the initial-decision guard stays: a never-submitted DRAFT application still cannot be approved
const Dr = await mkDealer('drf53'); let dv = q(`select id from dealer_verifications where "user"='${Dr.id}'`);
if (!dv) { q(`insert into dealer_verifications ("user", dealer, verification_status) select '${Dr.id}', id, 'pending' from dealers where "user"='${Dr.id}'`); }
else q(`update dealer_verifications set verification_status='pending', submitted_at=NULL where "user"='${Dr.id}'`);
const guard = await OWN.raw(`/api/admin/users/${Dr.id}/approve-dealer`, { method: 'POST', body: { reason: 'try to approve a draft' } });
check('7d. initial-approval guard unchanged: a never-submitted draft is still refused (4xx, not 500)', guard.status >= 400 && guard.status < 500, [guard.status, guard.j?.code]);

// ---- 8. isolation between dealers
const ours = car(D, 'Isolation car');
const peek = await other.raw(`/api/dealer-platform/inventory?limit=200`);
const mut = await other.raw(`/api/cars/${ours}`, { method: 'PUT', body: { price: 1 } });
const pz = await other.raw(`/api/dealer/cars/${ours}/pause`, { method: 'PATCH' });
check('8. another dealer cannot read, edit or pause this dealer\'s listing', !JSON.stringify(peek.j).includes(ours) && [403, 404].includes(mut.status) && pz.status === 404 && q(`select price from cars where id='${ours}'`).startsWith('3000000'), [mut.status, pz.status]);
finish('53_dealer_independence');
