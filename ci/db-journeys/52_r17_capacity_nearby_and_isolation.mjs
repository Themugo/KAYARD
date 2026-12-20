// R17: (1) operational CAPACITY is separate from public VISIBILITY and comes from one database function;
//      (2) the previously hosted-only kayard_find_nearby_inspection_providers is reproducible, bounded, business-only and service_role-only;
//      (3) eligibility lifecycle matrix (14 cases) + after-assignment handling (history kept, execution blocked, admin sees it, reassignment works);
//      (4) tenant isolation across Inspection A/B, Garage A/B, Dealer A/B at the SQL level (the same functions the API calls).
// EVIDENCE TIER: disposable local PostgreSQL. Not the restored-hosted-copy rehearsal.
import { q, check, finish, uid } from './lib.mjs';

const t = uid();
const mkUser = (tag, role = 'user') => q(`insert into users (name,email,status,role,email_verified) values ('R17 ${tag}','r17-${tag}-${t}@example.test','approved','${role}',true) returning id`);
const err = (sql) => { try { q(sql); return ''; } catch (e) { return String(e.stderr || e.message); } };
const mkBiz = (tag, type, o = {}) => {
  const owner = mkUser(tag + '-owner');
  const id = q(`insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage,latitude,longitude,service_radius_km,town,county) values ('R17 ${tag} ${t}','${owner}',${type === null ? 'null' : `'${type}'`},'${o.status || 'active'}','${o.ver || 'verified'}','${o.life || 'ACTIVE'}',${o.lat ?? -1.2864},${o.lon ?? 36.8172},50,'Nairobi','Nairobi') returning id`);
  return { owner, id };
};
const mkMember = (biz, tag, accessRole, o = {}) => {
  const u = mkUser(tag);
  const sid = q(`insert into inspection_staff (provider_id,user_id,role,access_role,affiliation_status,is_active,is_available) values ('${biz.id}','${u}','${accessRole === 'mechanic' ? 'workshop_technician' : 'senior_inspector'}','${accessRole}','${o.aff || 'confirmed'}',${o.active ?? true},${o.avail ?? true}) returning id`);
  return { u, sid };
};
const setProfile = (u, profession, status, exp = 'null') => q(`insert into professional_profiles (user_id, profession, status, expires_at) values ('${u}','${profession}','${status}',${exp}) on conflict (user_id, profession) do update set status=excluded.status, expires_at=excluded.expires_at`);
const cap = (biz) => Number(q(`select kayard_provider_capacity('${biz.id}')`));
const customer = mkUser('cust');
const booking = (biz) => q(`insert into inspection_bookings (booking_reference, provider_id, customer_id, status, payment_status) values ('R17-${uid()}','${biz.id}','${customer}','booked','fully_paid') returning id`);
const assign = (biz, b, s) => err(`select kayard_org_booking_assign('${biz.owner}','${b}','${s}')`);

// ================= 1. capacity: the lifecycle matrix =================
const A = mkBiz('insA', 'inspection_company'), B = mkBiz('insB', 'inspection_company');
const GA = mkBiz('garA', 'garage_business', { lat: -1.30, lon: 36.82 }), GB = mkBiz('garB', 'garage_business', { lat: -1.31, lon: 36.83 });
check('C0 a business with NO members has capacity 0 (and is still a verified, ACTIVE business)', cap(A) === 0 && q(`select verification_status||lifecycle_stage from inspection_providers where id='${A.id}'`) === 'verifiedACTIVE');
const m = {};
const cases = [
  ['none', 'no professional profile', null], ['draft', 'draft profile', 'draft'], ['pending', 'pending verification (submitted)', 'submitted'], ['review', 'under review', 'under_review'],
  ['rejected', 'rejected profile', 'rejected'], ['expired', 'expired status', 'expired'], ['suspended', 'suspended profile', 'suspended'], ['revoked', 'revoked profile', 'revoked'],
];
for (const [k, label, st] of cases) {
  m[k] = mkMember(A, 'a-' + k, 'inspector'); if (st) setProfile(m[k].u, 'inspector', st);
  check(`L-${k} ${label}: counts for 0 capacity and cannot be assigned`, cap(A) === 0 && /ORG_PROFESSIONAL_NOT_VERIFIED/.test(assign(A, booking(A), m[k].sid)));
}
m.past = mkMember(A, 'a-past', 'inspector'); setProfile(m.past.u, 'inspector', 'approved', `now() - interval '1 day'`);
check('L-past approved but EXPIRED (expires_at passed): capacity 0, not assignable', cap(A) === 0 && /ORG_PROFESSIONAL_NOT_VERIFIED/.test(assign(A, booking(A), m.past.sid)));
m.ok = mkMember(A, 'a-ok', 'inspector'); setProfile(m.ok.u, 'inspector', 'approved', `now() + interval '1 year'`);
check('L-approved an approved, unexpired inspector => capacity 1 and assignable', cap(A) === 1 && assign(A, booking(A), m.ok.sid) === '');
setProfile(m.ok.u, 'inspector', 'suspended');
check('L-suspend suspending the profile removes the capacity again', cap(A) === 0);
setProfile(m.ok.u, 'inspector', 'approved', 'null');
check('L-reapprove re-approval restores capacity (history is one profile row + append-only events, not a new identity)', cap(A) === 1 && q(`select count(*) from professional_profiles where user_id='${m.ok.u}' and profession='inspector'`) === '1');
// profile owner mismatch: member X has no profile of their own; a profile belonging to someone else grants nothing
const other = mkUser('profile-holder'); setProfile(other, 'inspector', 'approved');
m.mismatch = mkMember(A, 'a-mismatch', 'inspector');
check('L-owner a profile belonging to a DIFFERENT person never makes this member eligible', cap(A) === 1 && /ORG_PROFESSIONAL_NOT_VERIFIED/.test(assign(A, booking(A), m.mismatch.sid)));
// membership state
m.ended = mkMember(A, 'a-ended', 'inspector', { aff: 'ended' }); setProfile(m.ended.u, 'inspector', 'approved');
m.unavail = mkMember(A, 'a-unavail', 'inspector', { avail: false }); setProfile(m.unavail.u, 'inspector', 'approved');
m.inactive = mkMember(A, 'a-inactive', 'inspector', { active: false }); setProfile(m.inactive.u, 'inspector', 'approved');
check('L-membership ended / unavailable / inactive members are not capacity', cap(A) === 1);
check('L-membership-assign ...and the database refuses to assign them', [m.ended, m.unavail, m.inactive].every((x) => /ORG_INVALID_INSPECTOR/.test(assign(A, booking(A), x.sid))));
const banned = mkMember(A, 'a-banned', 'inspector'); setProfile(banned.u, 'inspector', 'approved'); q(`update users set is_banned=true where id='${banned.u}'`);
check('L-banned a banned account is not capacity', cap(A) === 1);
// business model / profession mismatch
const mechInIns = mkMember(A, 'a-wrongprof', 'inspector'); setProfile(mechInIns.u, 'mechanic', 'approved');
check('L-profession an approved MECHANIC profile does not make an inspection-business member capacity', cap(A) === 1 && /ORG_PROFESSIONAL_NOT_VERIFIED/.test(assign(A, booking(A), mechInIns.sid)));
const gMech = mkMember(GA, 'g-mech', 'mechanic'); const gInsp = mkMember(GA, 'g-insp-profile', 'technician'); setProfile(gInsp.u, 'inspector', 'approved');
check('L-model garage: no capacity until a mechanic has an approved profile; an inspector profile does not count', cap(GA) === 0);
setProfile(gMech.u, 'mechanic', 'approved');
check('L-model garage: an approved mechanic gives the garage capacity 1', cap(GA) === 1);
const gAdviser = mkMember(GA, 'g-adviser', 'service_adviser'); setProfile(gAdviser.u, 'mechanic', 'approved');
check('L-role a service adviser / non-performing role is never capacity even with a mechanic profile', cap(GA) === 1);
// business suspended
q(`update inspection_providers set status='suspended' where id='${A.id}'`);
check('L-business a SUSPENDED business refuses assignment (ORG_PROVIDER_NOT_ACTIVE) and is not in nearby results', /ORG_PROVIDER_NOT_ACTIVE/.test(assign(A, booking(A), m.ok.sid)) && !JSON.parse(q(`select kayard_find_nearby_inspection_providers(-1.2864,36.8172,null,50)`)).some((r) => r.id === A.id));
q(`update inspection_providers set status='active' where id='${A.id}'`);
check('L-bulk the bulk function returns exactly the single-provider numbers', (() => { const o = JSON.parse(q(`select kayard_provider_capacities(array['${A.id}','${GA.id}','${B.id}']::uuid[])`)); return o[A.id] === cap(A) && o[GA.id] === cap(GA) && o[B.id] === 0; })());

// ================= 2. nearby function =================
const rows = () => JSON.parse(q(`select kayard_find_nearby_inspection_providers(-1.2864,36.8172,null,50)`));
const ids = new Set(rows().map((r) => r.id));
check('N1 eligible inspection AND garage businesses are returned (zero-capacity ones included, flagged)', ids.has(A.id) && ids.has(GA.id) && ids.has(B.id) && rows().find((r) => r.id === B.id).accepting_assignments === false && rows().find((r) => r.id === A.id).accepting_assignments === true);
const bad = [
  ['unverified', mkBiz('unver', 'inspection_company', { ver: 'unverified' })], ['pending', mkBiz('pend', 'garage_business', { status: 'pending', life: 'UNDER_REVIEW' })],
  ['suspended', mkBiz('susp', 'inspection_company', { status: 'suspended', life: 'SUSPENDED' })], ['closed (INACTIVE)', mkBiz('closed', 'garage_business', { status: 'inactive', life: 'INACTIVE' })],
  ['VERIFIED-not-ACTIVE', mkBiz('vna', 'inspection_company', { life: 'VERIFIED' })],
];
const unclass = mkBiz('unclass', null);
bad.push(['unclassified (business_type NULL)', unclass]);
check('N2b a non-canonical model (dealer / individual_mechanic) cannot even be stored, and a canonical model cannot be flipped (database guards)', /business_type|check constraint/i.test(err(`insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage) values ('R17 dealer ${t}','${mkUser('dealer-owner')}','dealer','active','verified','ACTIVE')`)) && /cannot change its business model/.test(err(`update inspection_providers set business_type='garage_business' where id='${A.id}'`)));
const now = new Set(rows().map((r) => r.id));
for (const [label, b] of bad) check(`N2 ${label}: never returned`, !now.has(b.id));
check('N3 the result is an allow-listed business shape: no user, staff, credential or application field', rows().every((r) => Object.keys(r).every((k) => ['id','company_name','trading_name','business_type','verification_status','average_rating','reviews_count','starting_price','mobile_inspection_fee','offers_mobile','has_workshop','service_radius_km','town','county','latitude','longitude','distance_km','accepting_assignments'].includes(k))));
check('N4 no private staff identifier appears anywhere in the payload', !JSON.stringify(rows()).includes(m.ok.u) && !JSON.stringify(rows()).includes(A.owner));
check('N5 invalid coordinates are rejected (22023)', /22023|invalid coordinates/.test(err(`select kayard_find_nearby_inspection_providers(95,0,null,50)`)) && /invalid coordinates/.test(err(`select kayard_find_nearby_inspection_providers(0,200,null,50)`)) && /invalid coordinates/.test(err(`select kayard_find_nearby_inspection_providers(null,0,null,50)`)));
check('N6 radius is bounded: absurd, zero, negative or null radius does not throw and never widens past the 200 km clamp / provider radius', (() => { try { for (const r of ['1e9', '0', '-5', 'null']) JSON.parse(q(`select kayard_find_nearby_inspection_providers(-1.2864,36.8172,null,${r})`)); const far = mkBiz('far', 'garage_business', { lat: -4.05, lon: 39.67 }); return !JSON.parse(q(`select kayard_find_nearby_inspection_providers(-1.2864,36.8172,null,1e9)`)).some((r) => r.id === far.id); } catch { return false; } })());
check('N7 result size is capped at 100', JSON.parse(q(`select kayard_find_nearby_inspection_providers(-1.2864,36.8172,null,200)`)).length <= 100);
check('N8 service-type filter works and is parameterised (an injection string matches nothing, errors nothing)', JSON.parse(q(`select kayard_find_nearby_inspection_providers(-1.2864,36.8172,'x'' or ''1''=''1',50)`)).length === 0);
const priv = q(`select string_agg(r.rolname||':'||has_function_privilege(r.rolname, p.oid, 'execute')::text, ',' order by r.rolname) from pg_proc p, pg_roles r where r.rolname in ('anon','authenticated','service_role') and p.proname in ('kayard_find_nearby_inspection_providers','kayard_provider_capacity','kayard_provider_capacities','kayard_assignments_needing_attention')`);
check('N9 only service_role can execute any R17 function (anon/authenticated cannot call them directly)', !/anon:true|authenticated:true/.test(priv) && /service_role:true/.test(priv));
check('N10 the function is SECURITY DEFINER with a fixed search_path', q(`select prosecdef::text||coalesce(proconfig::text,'') from pg_proc where proname='kayard_find_nearby_inspection_providers'`).includes('search_path=public, pg_temp'));

// ================= 3. after assignment: history kept, execution blocked, admin sees it, reassign works =================
const second = mkMember(A, 'a-second', 'inspector'); setProfile(second.u, 'inspector', 'approved');
const bk = booking(A);
check('P1 assign a valid inspector', assign(A, bk, m.ok.sid) === '' && q(`select assigned_staff_id from inspection_bookings where id='${bk}'`) === m.ok.sid);
check('P2 while valid they can execute', JSON.parse(q(`select kayard_org_booking_access('${bk}','${m.ok.u}')`)).can_execute === true);
setProfile(m.ok.u, 'inspector', 'revoked');
const acc = JSON.parse(q(`select kayard_org_booking_access('${bk}','${m.ok.u}')`));
check('P3 after revocation the assignment HISTORY is intact (booking still names them), they can still SEE it but can no longer EXECUTE', q(`select assigned_staff_id from inspection_bookings where id='${bk}'`) === m.ok.sid && acc.can_view === true && acc.can_execute === false);
const att = () => JSON.parse(q(`select coalesce(jsonb_agg(to_jsonb(x)),'[]') from kayard_assignments_needing_attention() x`));
check('P4 admin visibility: the affected booking is listed with the reason (revoked); nothing was deleted or rewritten', att().some((r) => r.work_id === bk && r.reason === 'revoked' && r.profession === 'inspector' && r.kind === 'inspection_booking'));
check('P5 the business can reassign to an eligible inspector; the item leaves the attention list', assign(A, bk, second.sid) === '' && !att().some((r) => r.work_id === bk));
setProfile(second.u, 'inspector', 'approved', `now() - interval '1 second'`);
check('P6 an assignee whose profile EXPIRES afterwards is reported with reason expired', att().some((r) => r.work_id === bk && r.reason === 'expired'));
q(`update inspection_staff set affiliation_status='ended' where id='${second.sid}'`);
check('P7 membership revoked: immediate loss of access to the assigned booking', q(`select kayard_org_booking_access('${bk}','${second.u}') is null`) === 't');

// ================= 4. tenant isolation (SQL level) =================
const bkA = booking(A), bkB = booking(B);
const bMember = mkMember(B, 'b-insp', 'inspector'); setProfile(bMember.u, 'inspector', 'approved');
const aMember = mkMember(A, 'a-insp2', 'inspector'); setProfile(aMember.u, 'inspector', 'approved');
check('T1 owner of A cannot see or manage B\'s booking, and vice versa', q(`select (kayard_org_booking_access('${bkB}','${A.owner}') is null)::text || (kayard_org_booking_access('${bkA}','${B.owner}') is null)::text`) === 'truetrue');
check('T2 owner of A cannot assign B\'s (fully eligible) inspector to A\'s booking', /ORG_INVALID_INSPECTOR/.test(assign(A, bkA, bMember.sid)));
check('T3 owner of A cannot assign A\'s eligible inspector to B\'s booking', /ORG_NOT_FOUND/.test(assign(A, bkB, aMember.sid)));
check('T4 an eligible inspector of B has no access to A\'s bookings; A\'s inspector none to B\'s', q(`select (kayard_org_booking_access('${bkA}','${bMember.u}') is null)::text || (kayard_org_booking_access('${bkB}','${aMember.u}') is null)::text`) === 'truetrue');
const dA = mkUser('dealerA', 'dealer'), dB = mkUser('dealerB', 'dealer');
check('T5 dealers (A and B) have no organization context in any inspection or garage business', q(`select count(*) from (select kayard_org_context(p.id, d.u) c from inspection_providers p, (values ('${dA}'::uuid),('${dB}'::uuid)) d(u) where p.id in ('${A.id}','${B.id}','${GA.id}','${GB.id}')) z where c is not null`) === '0');
check('T6 dealers cannot reach any inspection booking', q(`select (kayard_org_booking_access('${bkA}','${dA}') is null)::text || (kayard_org_booking_access('${bkB}','${dB}') is null)::text`) === 'truetrue');
// garage A vs B
const cust = mkUser('garage-cust'); q(`insert into provider_service_capabilities (provider_id, category_code, status) values ('${GA.id}','mechanical_repair','verified'),('${GB.id}','mechanical_repair','verified')`);
const req = (biz, key) => err(`select kayard_garage_request_create('${cust}','${biz.id}','mechanical_repair','Brake noise','Squeal when braking',null,null,'Test car','${key}-${uid()}',null)`);
check('G1 a garage WITH an eligible mechanic accepts a repair request', req(GA, 'idemkey1') === '');
check('G2 a garage with ZERO eligible mechanics stays visible but refuses repair work (GARAGE_NO_CAPACITY)', /GARAGE_NO_CAPACITY/.test(req(GB, 'idemkey2')) && JSON.parse(q(`select kayard_find_nearby_inspection_providers(-1.31,36.83,null,5)`)).some((r) => r.id === GB.id && r.accepting_assignments === false));
const jobA = q(`select id from service_jobs where provider_id='${GA.id}' limit 1`);
const jobAct = (biz, job, action) => err(`select kayard_garage_job_act('${biz.owner}','${job}','${action}','{}'::jsonb)`);
check('G3 owner of garage B cannot act on garage A\'s job (uniform not-found, no existence leak)', /GARAGE_NOT_FOUND/.test(jobAct(GB, jobA, 'accept')));
check('G4 a replayed idempotent request is still returned for a garage that later lost capacity', (() => { const key = 'replay-' + uid(); const r1 = err(`select kayard_garage_request_create('${cust}','${GA.id}','mechanical_repair','Replay job','Replay description',null,null,'car','${key}',null)`); setProfile(gMech.u, 'mechanic', 'suspended'); const r2 = err(`select kayard_garage_request_create('${cust}','${GA.id}','mechanical_repair','Replay job','Replay description',null,null,'car','${key}',null)`); setProfile(gMech.u, 'mechanic', 'approved'); return r1 === '' && r2 === ''; })());
check('G5 service-category mismatch is refused (an unverified category is GARAGE_CATEGORY_UNAVAILABLE)', /GARAGE_CATEGORY_UNAVAILABLE/.test(err(`select kayard_garage_request_create('${cust}','${GA.id}','body_work','Dent','Large dent here',null,null,'car','k-${uid()}-abc',null)`)));
check('G6 a customer cannot request from a business they own or work for (GARAGE_FORBIDDEN)', /GARAGE_FORBIDDEN/.test(err(`select kayard_garage_request_create('${GA.owner}','${GA.id}','mechanical_repair','Own job','Own description',null,null,'car','k-${uid()}-own',null)`)));

// ================= 5. no bypass through direct database mutation =================
const okInsp = mkMember(A, 'd-ok', 'inspector'); setProfile(okInsp.u, 'inspector', 'approved');
const noProf = mkMember(A, 'd-noprof', 'inspector'); const fin = mkMember(A, 'd-fin', 'finance'); setProfile(fin.u, 'inspector', 'approved');
const bd = booking(A);
check('D1 DIRECT update of assigned_staff_id to an unverified inspector is refused by the database', /ORG_PROFESSIONAL_NOT_VERIFIED/.test(err(`update inspection_bookings set assigned_staff_id='${noProf.sid}' where id='${bd}'`)));
check('D2 ...to a member whose role does not inspect (finance), even with an approved profile', /ORG_INVALID_INSPECTOR/.test(err(`update inspection_bookings set assigned_staff_id='${fin.sid}' where id='${bd}'`)));
check('D3 ...to a member of ANOTHER business', /ORG_INVALID_INSPECTOR/.test(err(`update inspection_bookings set assigned_staff_id='${bMember.sid}' where id='${bd}'`)));
check('D4 a direct INSERT of a booking that already names an unverified assignee is refused', /ORG_PROFESSIONAL_NOT_VERIFIED/.test(err(`insert into inspection_bookings (booking_reference, provider_id, customer_id, status, payment_status, assigned_staff_id) values ('R17-${uid()}','${A.id}','${customer}','booked','fully_paid','${noProf.sid}')`)));
check('D5 a direct update to an ELIGIBLE inspector is allowed (the guard blocks only ineligible assignees)', err(`update inspection_bookings set assigned_staff_id='${okInsp.sid}' where id='${bd}'`) === '');
setProfile(okInsp.u, 'inspector', 'suspended');
check('D6 after the assignee is suspended, unrelated updates to the booking still work (history is never blocked or rewritten)', err(`update inspection_bookings set customer_notes='note' where id='${bd}'`) === '' && q(`select assigned_staff_id from inspection_bookings where id='${bd}'`) === okInsp.sid);
check('D7 ...but they cannot be (re)assigned by direct update', /ORG_PROFESSIONAL_NOT_VERIFIED/.test(err(`update inspection_bookings set assigned_staff_id=null where id='${bd}'; update inspection_bookings set assigned_staff_id='${okInsp.sid}' where id='${bd}'`)));
// garage job cards: direct mutation
const gm2 = mkMember(GA, 'g-mech2', 'mechanic'); const gnoprof = mkMember(GA, 'g-noprof', 'mechanic'); setProfile(gm2.u, 'mechanic', 'approved');
const jobId = q(`select id from service_jobs where provider_id='${GA.id}' limit 1`);
const card = q(`insert into garage_job_cards (job_id, provider_id) values ('${jobId}','${GA.id}') returning id`);
check('D8 garage: direct update of a job card to a mechanic WITHOUT an approved profile is refused (GARAGE_INVALID_ASSIGNEE)', /GARAGE_INVALID_ASSIGNEE/.test(err(`update garage_job_cards set assigned_staff_id='${gnoprof.sid}' where id='${card}'`)));
check('D9 garage: ...to a service adviser (non-performing role) is refused; to an approved mechanic is allowed', /GARAGE_INVALID_ASSIGNEE/.test(err(`update garage_job_cards set assigned_staff_id='${gAdviser.sid}' where id='${card}'`)) && err(`update garage_job_cards set assigned_staff_id='${gm2.sid}' where id='${card}'`) === '');

finish('r17-capacity-nearby-isolation');
