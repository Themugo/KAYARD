// R16B (owner decision 1): inspector and mechanic assignment/execution requires an APPROVED, UNEXPIRED professional profile, enforced IN THE DATABASE
// (kayard_org_booking_assign, kayard_org_booking_access, kayard__garage_assignable). Pending professionals may join a business with restricted access.
// EVIDENCE TIER: disposable local PostgreSQL. SQL-level: it calls the same functions the API calls, so no layer can be bypassed.
import { q, check, finish, uid } from './lib.mjs';

const t = uid();
const mkUser = (tag, role = 'user') => q(`insert into users (name,email,status,role,email_verified) values ('R16B ${tag}','r16b-${tag}-${t}@example.test','approved','${role}',true) returning id`);
const err = (sql) => { try { q(sql); return ''; } catch (e) { return String(e.stderr || e.message); } };

const admin = mkUser('admin', 'admin');
const owner = mkUser('owner');
const provider = q(`insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage) values ('R16B Inspect ${t}','${owner}','inspection_company','active','verified','ACTIVE') returning id`);
const customer = mkUser('cust');
const member = (u, accessRole = 'inspector', prov = provider, title = 'senior_inspector') => q(`insert into inspection_staff (provider_id,user_id,role,access_role,affiliation_status,is_active,is_available) values ('${prov}','${u}','${title}','${accessRole}','confirmed',true,true) returning id`);
const booking = (prov = provider) => q(`insert into inspection_bookings (booking_reference, provider_id, customer_id, status, payment_status) values ('R16B-${uid()}','${prov}','${customer}','booked','fully_paid') returning id`);
const setProfile = (u, profession, status, exp = 'null') => {
  q(`insert into professional_profiles (user_id, profession, status, expires_at) values ('${u}','${profession}','${status}',${exp}) on conflict (user_id, profession) do update set status=excluded.status, expires_at=excluded.expires_at`);
};
const assign = (b, s) => err(`select kayard_org_booking_assign('${owner}','${b}','${s}')`);

// ---------------- inspectors ----------------
const legacy = mkUser('legacy', 'ghost_checker');
const sLegacy = member(legacy);
check('I1 a legacy ghost_checker with NO professional profile cannot be assigned an inspection', /ORG_PROFESSIONAL_NOT_VERIFIED/.test(assign(booking(), sLegacy)));
check('I1b ...but the membership itself exists (they joined with restricted access) and sees nothing they are not assigned', q(`select count(*) from inspection_staff where id='${sLegacy}' and affiliation_status='confirmed'`) === '1' && q(`select count(*) from kayard_org_context('${provider}','${legacy}')`) === '1');

for (const status of ['draft', 'submitted', 'under_review', 'more_information_required', 'rejected', 'suspended', 'revoked', 'expired']) {
  const u = mkUser('ins-' + status, status === 'suspended' ? 'ghost_checker' : 'user');   // a suspended profile must deny even WITH the legacy role
  const s = member(u); setProfile(u, 'inspector', status);
  check(`I2 inspector with a ${status} profile cannot be assigned`, /ORG_PROFESSIONAL_NOT_VERIFIED/.test(assign(booking(), s)));
}
const uPast = mkUser('ins-past'); const sPast = member(uPast); setProfile(uPast, 'inspector', 'approved', `now() - interval '1 day'`);
check('I3 an approved profile whose expiry has passed cannot be assigned', /ORG_PROFESSIONAL_NOT_VERIFIED/.test(assign(booking(), sPast)));
const uMech = mkUser('ins-wrongprof'); const sMech = member(uMech); setProfile(uMech, 'mechanic', 'approved');
check('I3b an approved MECHANIC profile does not qualify a person for inspection work', /ORG_PROFESSIONAL_NOT_VERIFIED/.test(assign(booking(), sMech)));

const good = mkUser('ins-good'); const sGood = member(good); setProfile(good, 'inspector', 'approved', `now() + interval '1 year'`);
const b1 = booking();
check('I4 an approved, unexpired inspector (plain user account) is assigned', assign(b1, sGood) === '' && q(`select status from inspection_bookings where id='${b1}'`) === 'inspector_assigned');
const acc = () => q(`select (kayard_org_booking_access('${b1}','${good}')->>'can_view') || '/' || (kayard_org_booking_access('${b1}','${good}')->>'can_execute')`);
check('I5 the assigned inspector can view and execute while approved', acc() === 'true/true', acc());
setProfile(good, 'inspector', 'suspended');
check('I6 suspension keeps the booking VISIBLE but blocks EXECUTION immediately', acc() === 'true/false', acc());
setProfile(good, 'inspector', 'approved', `now() + interval '1 year'`);
check('I7 restoring the profile restores execution', acc() === 'true/true', acc());
setProfile(good, 'inspector', 'approved', `now() - interval '1 minute'`);
check('I8 expiry (clock passing expires_at) blocks execution without any status change', acc() === 'true/false', acc());
setProfile(good, 'inspector', 'revoked');
check('I9 revocation blocks execution', acc() === 'true/false', acc());
check('I10 a blocked inspector cannot be RE-assigned to another booking', /ORG_PROFESSIONAL_NOT_VERIFIED/.test(assign(booking(), sGood)));
check('I11 the approved-profile requirement leaves business owners unchanged: the owner still manages bookings', q(`select (kayard_org_booking_access('${b1}','${owner}')->>'can_manage')`) === 'true');

// ---------------- mechanics (garage) ----------------
const gOwner = mkUser('gowner');
const garage = q(`insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage) values ('R16B Garage ${t}','${gOwner}','garage_business','active','verified','ACTIVE') returning id`);
const gm = (tag, status, role = 'mechanic', exp = 'null') => { const u = mkUser(tag); const s = member(u, role, garage, 'workshop_technician'); if (status) setProfile(u, 'mechanic', status, exp); return { u, s }; };
const assignable = (s, kind = 'repair') => q(`select kayard__garage_assignable('${s}','${garage}','${kind}')`) === 't';
check('M1 a mechanic with no profile is not assignable to repair work', !assignable(gm('m-none', null).s));
for (const status of ['draft', 'submitted', 'under_review', 'more_information_required', 'rejected', 'suspended', 'revoked', 'expired']) check(`M2 a mechanic with a ${status} profile is not assignable`, !assignable(gm('m-' + status, status).s));
check('M3 an approved mechanic whose expiry has passed is not assignable', !assignable(gm('m-past', 'approved', 'mechanic', `now() - interval '1 day'`).s));
check('M4 an approved, current mechanic IS assignable (role mechanic and role technician)', assignable(gm('m-ok', 'approved').s) && assignable(gm('m-ok2', 'approved', 'technician').s));
check('M5 an approved INSPECTOR profile does not qualify a person for repair work', (() => { const u = mkUser('m-wrong'); const s = member(u, 'mechanic', garage, 'workshop_technician'); setProfile(u, 'inspector', 'approved'); return !assignable(s); })());
check('M6 recovery operators are not a verified profession: assignable to recovery work without a profile', assignable(gm('rec', null, 'recovery_operator').s, 'recovery'));

// ---------------- legacy application approval records a governed profile ----------------
const ghost = mkUser('app', 'user'); const app = q(`insert into inspector_applications (user_id, full_name, email, phone, id_number, location, status) values ('${ghost}','App ${t}','app-${t}@example.test','0712345678','12345678','Nairobi','approved') returning id`);
const grant = () => q(`select kayard_professional_grant_from_application('${admin}','${ghost}','${app}')::text`);
check('G1 approving a legacy inspector application records an APPROVED inspector profile linked to the application, with an audit event', grant().includes('"granted": true') && q(`select status||'|'||(legacy_application_id='${app}')::text from professional_profiles where user_id='${ghost}' and profession='inspector'`) === 'approved|true' && q(`select count(*) from professional_events e join professional_profiles p on p.id=e.profile_id where p.user_id='${ghost}' and e.event_type='approve_with_application'`) === '1');
check('G2 it is idempotent (no second profile or duplicate event)', grant().includes('"granted": true') && q(`select count(*) from professional_profiles where user_id='${ghost}'`) === '1' && q(`select count(*) from professional_events e join professional_profiles p on p.id=e.profile_id where p.user_id='${ghost}'`) === '1');
setProfile(ghost, 'inspector', 'suspended');
check('G3 an application approval NEVER resurrects a suspended profile', grant().includes('"granted": false') && q(`select status from professional_profiles where user_id='${ghost}'`) === 'suspended');
check('G4 only an admin can call it', /PROF_FORBIDDEN/.test(err(`select kayard_professional_grant_from_application('${owner}','${ghost}','${app}')`)));

finish('r16b-professional-assignment-gate');
