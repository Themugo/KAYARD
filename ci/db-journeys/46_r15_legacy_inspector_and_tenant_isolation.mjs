// R15: (L) legacy inspector-application reconciliation and (T) six-tenant isolation matrix, against the REAL backend, REAL PostgREST
// and a disposable PostgreSQL. Tenants: Dealer A/B, Inspection Business A/B, Garage A/B, each with an owner and a staff member.
// EVIDENCE TIER: disposable local stack. Hosted behaviour is NOT proven. Evidence: out/r15-tenant-isolation.json
import fs from 'node:fs';
import { q, check, finish, makeUser, Client, uid, PW } from './lib.mjs';

const OUT = process.env.KAYARD_CI_OUT || new URL('./out/', import.meta.url).pathname;
const ev = { legacy: {}, tenants: {} };
const denied = (r) => [401, 403, 404].includes(r.status);

// ---------- tenants ----------
const mkDealer = async (tag) => {
  const d = await makeUser({ tag, role: 'dealer', extra: { businessName: `R15 ${tag} Motors ${uid()}`, phone: '254711000' + Math.floor(100 + Math.random() * 899), location: 'Nairobi', city: 'Nairobi' } });
  q(`update users set status='approved' where id='${d.id}'`);
  q(`update dealers set approved=true, verified_at=now(), onboarding_complete=true where "user"='${d.id}'`);
  await d.raw('/api/v1/auth/login', { method: 'POST', body: { email: d.email, password: PW } }); d.csrf = null;
  return d;
};
const mkBiz = async (tag, model) => {
  const o = await makeUser({ tag });
  const r = await o.raw('/api/v1/inspection-marketplace/providers/register', { method: 'POST', body: { companyName: `R15 ${tag} ${uid()}`, phone: '0712345678', county: 'Nairobi', town: 'Nairobi', businessType: model } });
  if (r.status >= 300) throw new Error(`register ${tag} failed ${r.status} ${JSON.stringify(r.j)}`);
  const id = q(`select id from inspection_providers where user_id='${o.id}'`);
  q(`update inspection_providers set status='active', verification_status='verified', lifecycle_stage='ACTIVE', verified_at=now() where id='${id}'`);
  const s = await makeUser({ tag: tag + 'st' });
  q(`insert into inspection_staff (provider_id, user_id, role, access_role, affiliation_status, is_active, is_available) values ('${id}','${s.id}','junior_inspector','inspector','confirmed',true,true)`);
  return { o, s, id, model };
};
const admin = await makeUser({ tag: 'r15admin', dbRole: 'admin' });
const dA = await mkDealer('r15da'), dB = await mkDealer('r15db');
const iA = await mkBiz('r15ia', 'inspection_company'), iB = await mkBiz('r15ib', 'inspection_company');
const gA = await mkBiz('r15ga', 'garage_business'), gB = await mkBiz('r15gb', 'garage_business');
check('S0 six tenants exist with the right canonical models', iA.model === 'inspection_company' && gA.model === 'garage_business' && q(`select count(*) from inspection_providers where id in ('${iA.id}','${iB.id}','${gA.id}','${gB.id}') and business_type in ('inspection_company','garage_business')`) === '4');

// ---------- L: legacy inspector application ----------
const appBody = (name) => ({ fullName: name, email: 'ignored@example.test', phone: '0712345678', idNumber: 'ID' + uid(), location: 'Nairobi', yearsOfExperience: 5, specialties: ['pre_purchase_inspection'], certifications: ['IMI Level 3'] });
const ind = await makeUser({ tag: 'r15ind' });
const apply = await ind.raw('/api/inspector-applications/apply', { method: 'POST', body: appBody('Ind Inspector') });
const appId = apply.j?.application?.id || apply.j?.application?._id;
check('L1 a signed-in person applies as THEIR OWN account (email bound to the account, not the form)', apply.status === 201 && q(`select user_id||'|'||email from inspector_applications where id='${appId}'`) === `${ind.id}|${ind.email}`, { s: apply.status, j: apply.j });
const again = await ind.raw('/api/inspector-applications/apply', { method: 'POST', body: appBody('Ind Inspector') });
check('L2 a second pending application is refused', again.status === 400);
check('L3 a non-admin cannot list, read or approve applications', denied(await ind.raw('/api/inspector-applications')) && denied(await ind.raw(`/api/inspector-applications/${appId}`)) && denied(await ind.raw(`/api/inspector-applications/${appId}/approve`, { method: 'POST', body: {} })) && denied(await iA.s.raw(`/api/inspector-applications/${appId}/approve`, { method: 'POST', body: {} })));
const mine = await ind.raw('/api/inspector-applications/my');
check('L4 /my returns only the caller\'s own applications', mine.status === 200 && (mine.j.applications || []).length === 1 && (mine.j.applications || []).every((a) => String(a.user || a.user_id) === ind.id));
check('L5 approval does not happen on its own: the application is pending and the user is not a business yet', q(`select status from inspector_applications where id='${appId}'`) === 'pending' && q(`select count(*) from inspection_providers where user_id='${ind.id}'`) === '0');
const ap = await admin.raw(`/api/inspector-applications/${appId}/approve`, { method: 'POST', body: { reviewNotes: 'R15 journey' } });
check('L6 an administrator approves; ONE identity remains (no second account)', ap.status === 200 && q(`select count(*) from users where email='${ind.email}'`) === '1', { s: ap.status, j: ap.j });
check('L7 approval creates an explicitly classified one-person Vehicle Inspection Business (not an unclassified third model)', q(`select business_type from inspection_providers where user_id='${ind.id}'`) === 'inspection_company');
check('L8 the approved capability is pre-purchase inspection only', q(`select string_agg(category_code||':'||status, ',') from provider_service_capabilities where provider_id=(select id from inspection_providers where user_id='${ind.id}')`) === 'pre_purchase_inspection:verified');
check('L9 legacy contract preserved: the inspector keeps the legacy role used for assignments', q(`select role from users where id='${ind.id}'`) === 'ghost_checker');
check('L9b (R16B) approving the application also records an APPROVED inspector professional profile linked to it, with an audit event, so the person can be assigned under the stricter rule', q(`select p.status||'|'||(p.legacy_application_id is not null)::text from professional_profiles p where p.user_id='${ind.id}' and p.profession='inspector'`) === 'approved|true' && Number(q(`select count(*) from professional_events e join professional_profiles p on p.id=e.profile_id where p.user_id='${ind.id}' and e.event_type='approve_with_application'`)) === 1);
const pub = await new Client().raw('/api/inspector-applications/active');
const pubItems = pub.j?.inspectors || [];
check('L10 public inspector list: includes the inspection business, excludes garages, exposes no user id/email/phone', pub.status === 200 && pubItems.some((i) => i.businessModel?.code === 'inspection_company') && !pubItems.some((i) => /R15 r15ga|R15 r15gb/.test(i.companyName || '')) && !JSON.stringify(pub.j).match(new RegExp(`${ind.id}|@example\\.test|0712345678`)), { n: pubItems.length });
// conflict: a garage owner cannot be converted by an inspector approval
const gApp = await gA.o.raw('/api/inspector-applications/apply', { method: 'POST', body: appBody('Garage Owner') });
const gAppId = gApp.j?.application?.id || gApp.j?.application?._id;
const gAp = await admin.raw(`/api/inspector-applications/${gAppId}/approve`, { method: 'POST', body: {} });
check('L11 approving an inspector application onto a GARAGE owner is refused (409) and nothing is mutated', gAp.status === 409 && gAp.j?.code === 'INSPECTOR_BUSINESS_MODEL_CONFLICT' && q(`select role from users where id='${gA.o.id}'`) === 'user' && q(`select business_type from inspection_providers where id='${gA.id}'`) === 'garage_business' && q(`select status from inspector_applications where id='${gAppId}'`) === 'pending', { s: gAp.status, j: gAp.j });
// credential history across employers (person-level record = the application + role; membership is separate)
q(`insert into inspection_staff (provider_id, user_id, role, access_role, affiliation_status, is_active, is_available) values ('${iA.id}','${ind.id}','senior_inspector','inspector','confirmed',true,true)`);
q(`update inspection_staff set is_active=false, affiliation_status='ended' where provider_id='${iA.id}' and user_id='${ind.id}'`);
q(`insert into inspection_staff (provider_id, user_id, role, access_role, affiliation_status, is_active, is_available) values ('${iB.id}','${ind.id}','senior_inspector','inspector','confirmed',true,true)`);
check('L12 changing employer keeps the professional credential record (application, reviewer, role) and both memberships are auditable', q(`select status||'|'||(reviewed_by is not null) from inspector_applications where id='${appId}'`) === 'approved|true' && q(`select role from users where id='${ind.id}'`) === 'ghost_checker' && q(`select count(*) from inspection_staff where user_id='${ind.id}'`) === '2' && q(`select count(*) from inspection_staff where user_id='${ind.id}' and is_active`) === '1');
check('L13 business verification does not verify its employee; employee approval does not verify another business', q(`select role from users where id='${iA.s.id}'`) === 'user' && q(`select count(*) from inspector_applications where user_id='${iA.s.id}' and status='approved'`) === '0' && q(`select verification_status from inspection_providers where id='${iB.id}'`) === 'verified' && q(`select count(*) from inspection_providers where user_id='${iA.s.id}'`) === '0');
const inspectorApprovedBiz = q(`select id from inspection_providers where user_id='${ind.id}'`);
ev.legacy = { applicationId: appId, approvedBusiness: inspectorApprovedBiz, garageConflict: gAp.status };

// ---------- T: tenant isolation (direct API) ----------
const P = (id, suffix) => `/api/inspection/provider/${id}/${suffix}`;
const probes = (id) => [['GET', P(id, 'capabilities')], ['GET', P(id, 'staff')], ['GET', P(id, 'dashboard')], ['GET', P(id, 'bookings')], ['POST', P(id, 'capabilities'), { category: id === iA.id || id === iB.id ? 'pre_purchase_inspection' : 'diagnostics', allMakes: true }], ['POST', P(id, 'staff'), { email: 'x@example.test', title: 'junior_inspector' }]];
const cross = async (label, actor, targetBiz) => {
  const bad = [];
  for (const [m, path, body] of probes(targetBiz.id)) { const r = await actor.raw(path, { method: m, body }); if (!denied(r)) bad.push(`${m} ${path.split('/').slice(-1)[0]}=${r.status}`); }
  check(`T ${label} cannot reach another tenant's profile, services, staff, dashboard or bookings`, bad.length === 0, bad);
};
await cross('Inspection B owner → Inspection A', iB.o, iA);
await cross('Inspection A owner → Inspection B', iA.o, iB);
await cross('Garage B owner → Garage A', gB.o, gA);
await cross('Garage A owner → Inspection A', gA.o, iA);
await cross('Inspection A owner → Garage A', iA.o, gA);
await cross('Dealer A owner → Inspection A', dA, iA);
await cross('Dealer B owner → Garage A', dB, gA);
await cross('Inspection A STAFF → Inspection B', iA.s, iB);
await cross('Garage A STAFF → Garage B', gA.s, gB);
await cross('Inspection A STAFF → Inspection A owner-only controls (staff cannot manage staff/services)', iA.s, iA);
// own-tenant positive control
const own = await iA.o.raw(P(iA.id, 'capabilities'));
check('T own-tenant control: an owner CAN read their own services', own.status === 200, own.status);
// dealer surface vs business owners
const dealerSurface = ['/api/dealer-platform/inventory', '/api/dealer-platform/team'];
const bizOnDealer = [];
for (const [n, u] of [['inspection owner', iA.o], ['garage owner', gA.o], ['inspection staff', iA.s], ['garage staff', gA.s]]) for (const p of dealerSurface) { const r = await u.raw(p); if (r.status === 200) bizOnDealer.push(`${n} ${p}`); }
check('T garage/inspection owners and staff do not inherit dealer permissions', bizOnDealer.length === 0, bizOnDealer);
const dealerOwn = await dA.raw('/api/dealer-platform/inventory');
check('T dealer owner control: a dealer CAN read their own inventory', dealerOwn.status === 200, dealerOwn.status);
// admin-only surfaces
const adminPaths = ['/api/admin/inspection-governance/providers', `/api/admin/inspection-governance/providers/${iA.id}`];
const nonAdmin = [];
for (const [n, u] of [['inspection owner', iA.o], ['garage owner', gA.o], ['staff', iA.s], ['dealer', dA], ['applicant', ind]]) for (const p of adminPaths) { const r = await u.raw(p); if (!denied(r)) nonAdmin.push(`${n} ${p.split('/').slice(-1)[0]}=${r.status}`); }
check('T admin-only provider governance is closed to every tenant role', nonAdmin.length === 0, nonAdmin);
const selfVerify = await gA.o.raw(`/api/admin/inspection-governance/providers/${gA.id}/decision`, { method: 'POST', body: { decision: 'verify' } });
check('T an owner cannot change their own (or any) verification status', denied(selfVerify), selfVerify.status);
const apprDecision = await ind.raw(`/api/admin/inspection-governance/providers/${gA.id}/decision`, { method: 'POST', body: { decision: 'suspend', reason: 'competitor' } });
const apprCap = await ind.raw(`/api/admin/inspection-governance/providers/${iB.id}`);
check('T an APPROVED inspector (legacy ghost_checker role) cannot verify, suspend or even read other businesses through admin governance', denied(apprDecision) && denied(apprCap) && q(`select status from inspection_providers where id='${gA.id}'`) === 'active', { d: apprDecision.status, g: apprCap.status });
const adminList = await admin.raw('/api/admin/inspection-governance/providers');
check('T admin control: an administrator CAN read the provider queue', adminList.status === 200, adminList.status);
// notifications
for (const [name, u] of [['iA', iA.o], ['iB', iB.o], ['gA', gA.o]]) q(`insert into notifications (user_id, title, message, type) values ('${u.id}','R15 private ${name}','only for ${name}','system')`);
const nB = await iB.o.raw('/api/v1/notifications'); const nBtxt = JSON.stringify(nB.j);
const nA = await iA.o.raw('/api/v1/notifications'); const nAtxt = JSON.stringify(nA.j);
check('T notifications: each tenant reads only their own', nB.status === 200 && nBtxt.includes('R15 private iB') && !/R15 private (iA|gA)/.test(nBtxt) && nA.status === 200 && nAtxt.includes('R15 private iA') && !/R15 private (iB|gA)/.test(nAtxt), { b: nB.status, a: nA.status });
// public data allowlist and eligibility
q(`update inspection_providers set status='suspended', lifecycle_stage='SUSPENDED' where id='${gB.id}'`);
q(`update inspection_providers set verification_status='unverified', lifecycle_stage='UNDER_REVIEW' where id='${iB.id}'`);
const publicList = await new Client().raw('/api/inspection/providers');
const items = publicList.j?.data?.providers || publicList.j?.data || publicList.j?.providers || [];
const txt = JSON.stringify(publicList.j);
check('T public discovery: suspended and unverified businesses are absent; active ones present with a single canonical model', publicList.status === 200 && !txt.includes(iB.id) && !txt.includes(gB.id) && txt.includes(iA.id) && txt.includes(gA.id), { n: items.length });
check('T public discovery: no owner id, email, phone or registration data', !new RegExp(`${iA.o.id}|${gA.o.id}|@example\\.test|"user_id"|"email"|"phone"|registration_number|tax_id`).test(txt));
const models = (Array.isArray(items) ? items : []).map((p) => p.businessModel?.code).filter(Boolean);
check('T public discovery: every classified item has exactly one model', models.every((m) => ['inspection_company', 'garage_business'].includes(m)));
const onlyGarage = await new Client().raw('/api/inspection/providers?businessType=garage_business'); const gtxt = JSON.stringify(onlyGarage.j);
check('T public discovery filter: garage-only returns the garage and not the inspection business', onlyGarage.status === 200 && gtxt.includes(gA.id) && !gtxt.includes(iA.id));
const onlyInsp = await new Client().raw('/api/inspection/providers?businessType=inspection_company'); const itxt = JSON.stringify(onlyInsp.j);
check('T public discovery filter: inspection-only returns the inspection business and not the garage', onlyInsp.status === 200 && itxt.includes(iA.id) && !itxt.includes(gA.id));
// membership revocation is immediate
q(`update inspection_staff set is_active=false, affiliation_status='ended' where provider_id='${gA.id}' and user_id='${gA.s.id}'`);
const memBefore = await iB.s.raw('/api/inspection/org/me/memberships');
const memAfterRevoke = await gA.s.raw('/api/inspection/org/me/memberships');
check('T membership revocation: an active member sees their membership; a revoked member does not (route is real, status 200)', memBefore.status === 200 && /"isActive":true/.test(JSON.stringify(memBefore.j)) && memAfterRevoke.status === 200 && !/"isActive":true/.test(JSON.stringify(memAfterRevoke.j)), { b: memBefore.status, a: memAfterRevoke.status, aj: JSON.stringify(memAfterRevoke.j).slice(0, 200) });

// ---------- N: business-lifecycle notifications reach only the right identity (in-app) ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const notes = (userId) => q(`select coalesce(string_agg(title, ' | ' order by created_at),'') from notifications where user_id='${userId}' and title not like 'R15 private%'`);
// new pending business -> admin asks for information
const nb = await makeUser({ tag: 'r15nb' });
await nb.raw('/api/v1/inspection-marketplace/providers/register', { method: 'POST', body: { companyName: 'R15 NB ' + uid(), phone: '0712345678', businessType: 'garage_business' } });
const nbId = q(`select id from inspection_providers where user_id='${nb.id}'`);
const dec = await admin.raw(`/api/admin/inspection-governance/providers/${nbId}/decision`, { method: 'POST', body: { decision: 'request_info', reason: 'Please upload your licence' } });
await sleep(1500);
check('N1 provider review decision notifies the business owner (and only the owner)', dec.status === 200 && /Business review: waiting for more information/.test(notes(nb.id)) && !/Business review/.test(notes(iA.o.id)) && !/Business review/.test(notes(gB.o.id)), { s: dec.status, j: dec.j, n: notes(nb.id) });
// capability decision
await iA.o.raw(P(iA.id, 'capabilities'), { method: 'POST', body: { category: 'pre_purchase_inspection', allMakes: true } });
const capId = q(`select id from provider_service_capabilities where provider_id='${iA.id}' and category_code='pre_purchase_inspection' limit 1`);
const capDec = capId ? await admin.raw(`/api/admin/inspection-governance/capabilities/${capId}/decision`, { method: 'POST', body: { decision: 'verify', notes: 'sighted' } }) : { status: 0 };
await sleep(1500);
check('N2 service verification notifies the owning business only', capDec.status === 200 && /Service verified/.test(notes(iA.o.id)) && !/Service verified/.test(notes(iB.o.id)) && !/Service verified/.test(notes(gA.o.id)), { s: capDec.status, j: capDec.j, n: notes(iA.o.id) });
// staff invitation / revocation
const invitee = await makeUser({ tag: 'r15inv' });
const inv = await iA.o.raw(P(iA.id, 'staff'), { method: 'POST', body: { email: invitee.email, role: 'junior_inspector' } });
await sleep(1500);
check('N3 a staff invitation notifies the invited person only', inv.status < 300 && /Invitation to join a business/.test(notes(invitee.id)) && !/Invitation to join/.test(notes(iB.o.id)) && !/Invitation to join/.test(notes(iA.o.id)), { s: inv.status, j: inv.j });
const staffId = q(`select id from inspection_staff where provider_id='${iA.id}' and user_id='${iA.s.id}'`);
const end = await iA.o.raw(P(iA.id, `staff/${staffId}/end`), { method: 'POST', body: {} });
await sleep(1500);
check('N4 ending a membership notifies the affected member only, and says their own record is unchanged', end.status < 300 && /Your membership ended/.test(notes(iA.s.id)) && !/Your membership ended/.test(notes(iB.s.id)), { s: end.status, j: end.j });
check('N5 no notification text names another tenant\'s business', !new RegExp('R15 r15ib|R15 r15gb').test(notes(iA.o.id) + notes(iA.s.id) + notes(invitee.id)));

// acceptance reaches the owner only; a confirmation reaches the person only
const invStaffId = q(`select id from inspection_staff where provider_id='${iA.id}' and user_id='${invitee.id}' order by created_at desc limit 1`);
const acc = await invitee.raw(`/api/inspection/affiliations/${invStaffId}/accept`, { method: 'POST', body: {} });
await sleep(1500);
check('N6 invitation acceptance notifies the business owner only', acc.status < 300 && /Invitation accepted/.test(notes(iA.o.id)) && !/Invitation accepted/.test(notes(iB.o.id)) && !/Invitation accepted/.test(notes(invitee.id)), { s: acc.status, j: acc.j });
const asker = await makeUser({ tag: 'r15ask' });
const askReq = await asker.raw('/api/inspection/affiliations', { method: 'POST', body: { providerId: iA.id, role: 'junior_inspector' } });
const askStaffId = q(`select id from inspection_staff where provider_id='${iA.id}' and user_id='${asker.id}' order by created_at desc limit 1`);
const conf = askStaffId ? await iA.o.raw(P(iA.id, `staff/${askStaffId}/confirm`), { method: 'POST', body: {} }) : { status: 0 };
await sleep(1500);
check('N7 business confirmation notifies the requesting person only', askReq.status < 300 && conf.status < 300 && /Membership confirmed/.test(notes(asker.id)) && !/Membership confirmed/.test(notes(iA.o.id)) && !/Membership confirmed/.test(notes(iB.o.id)), { rs: askReq.status, rj: askReq.j, cs: conf.status, cj: conf.j });
ev.tenants = { admin: adminList.status, notificationsA: nA.status, publicStatus: publicList.status };
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/r15-tenant-isolation.json`, JSON.stringify(ev, null, 2));
finish('46_r15_legacy_inspector_and_tenant_isolation');
