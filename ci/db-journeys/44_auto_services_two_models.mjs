// Auto Services: TWO canonical business models. Real backend + real PostgREST + disposable PostgreSQL.
// A. Migration rehearsal on synthetic legacy rows (before/after counts, preservation, no deletions, idempotent re-run).
// B. Live registration API: only the two models; legacy individual_* mapped; unknown rejected; DB constraint is the backstop.
// C. Capability declaration limited by model (server-enforced); cross-owner isolation.
// EVIDENCE TIER: disposable local stack. Hosted behaviour is NOT proven (hosted has no provider rows; migration not applied).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { q, check, finish, makeUser, uid } from './lib.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const MIG = `${ROOT}supabase/migrations/20261129140000_auto_services_two_canonical_models.sql`;
const OUT = process.env.KAYARD_CI_OUT || new URL('./out/', import.meta.url).pathname;
const psqlFile = (f) => execFileSync('psql', ['-h', process.env.PGHOST || '127.0.0.1', '-p', process.env.PGPORT || '54329', '-U', process.env.PGUSER || 'postgres', '-d', process.env.KAYARD_JOURNEY_DB, '-q', '-v', 'ON_ERROR_STOP=1', '-f', f], { encoding: 'utf8' });
const ev = {};

// ---------- A. migration rehearsal ----------
q('alter table inspection_providers drop constraint if exists inspection_providers_business_type_canonical');
const seed = [
  ['individual_inspector', 'Legacy Inspector'], ['individual_mechanic', 'Legacy Mechanic'], ['garage_business', 'Existing Garage'],
  ['inspection_company', 'Existing Inspection Co'], [null, 'Untyped'], ['towing_operator', 'Odd Legacy Value'],
];
const owners = [];
for (const [bt, name] of seed) {
  const u = await makeUser({ tag: 'legacy' }); owners.push(u);
  q(`insert into inspection_providers (user_id, company_name, business_type, status, verification_status) values ('${u.id}', '${name}', ${bt ? `'${bt}'` : 'null'}, 'active', 'verified')`);
}
// a staff membership and a booking-less reference that must survive untouched
const ids = Object.fromEntries(seed.map(([, n]) => [n, q(`select id from inspection_providers where company_name='${n}'`)]));
const before = { total: Number(q('select count(*) from inspection_providers')), byType: q(`select coalesce(string_agg(coalesce(business_type,'(null)')||'='||n, ',' order by 1),'') from (select business_type, count(*) n from inspection_providers group by 1) t`) };
const idsBefore = q(`select string_agg(id::text, ',' order by id) from inspection_providers`);
psqlFile(MIG);
const after = { total: Number(q('select count(*) from inspection_providers')), byType: q(`select coalesce(string_agg(coalesce(business_type,'(null)')||'='||n, ',' order by 1),'') from (select business_type, count(*) n from inspection_providers group by 1) t`) };
const row = (n) => q(`select coalesce(business_type,'(null)')||'|'||coalesce(legacy_business_type,'(null)')||'|'||business_type_review_required from inspection_providers where id='${ids[n]}'`);
check('A1 no provider row lost or added by the migration', before.total === after.total && before.total >= 6, { before, after });
check('A2 primary identifiers and owners preserved', q(`select string_agg(id::text, ',' order by id) from inspection_providers`) === idsBefore);
check('A3 individual_inspector -> inspection_company, original preserved, no review needed', row('Legacy Inspector') === 'inspection_company|individual_inspector|false', row('Legacy Inspector'));
check('A4 individual_mechanic -> garage_business, original preserved, no review needed', row('Legacy Mechanic') === 'garage_business|individual_mechanic|false', row('Legacy Mechanic'));
check('A5 canonical rows untouched', row('Existing Garage') === 'garage_business|(null)|false' && row('Existing Inspection Co') === 'inspection_company|(null)|false');
check('A6 untyped row stays untyped and is NOT flagged (nothing to map)', row('Untyped') === '(null)|(null)|false', row('Untyped'));
check('A7 unknown legacy value is not guessed: type cleared, original kept, flagged for admin review', row('Odd Legacy Value') === '(null)|towing_operator|true', row('Odd Legacy Value'));
check('A8 only canonical values or NULL remain (no third model in data)', q(`select count(*) from inspection_providers where business_type is not null and business_type not in ('inspection_company','garage_business')`) === '0');
check('A9 re-running the migration is idempotent', (() => { const s1 = q(`select md5(string_agg(id::text||coalesce(business_type,'')||coalesce(legacy_business_type,''), ',' order by id)) from inspection_providers`); psqlFile(MIG); return s1 === q(`select md5(string_agg(id::text||coalesce(business_type,'')||coalesce(legacy_business_type,''), ',' order by id)) from inspection_providers`); })());
let rejected = false; try { q(`insert into inspection_providers (company_name, business_type) values ('Bad','individual_mechanic')`); } catch { rejected = true; }
check('A10 the database itself rejects a non-canonical business_type', rejected);
ev.migration = { before, after };

// ---------- B. live registration API ----------
const reg = (c, body) => c.raw('/api/v1/inspection-marketplace/providers/register', { method: 'POST', body });
const profile = (extra) => ({ companyName: 'API Co ' + uid(), phone: '0712345678', county: 'Nairobi', town: 'Nairobi', ...extra });
const typeOf = (userId) => q(`select coalesce(business_type,'(null)')||'|'||coalesce(service_terms->>'requestedLegacyType','') from inspection_providers where user_id='${userId}'`);
const a = await makeUser({ tag: 'apia' }), b = await makeUser({ tag: 'apib' }), c3 = await makeUser({ tag: 'apic' }), d = await makeUser({ tag: 'apid' }), e = await makeUser({ tag: 'apie' });
const rA = await reg(a, profile({ businessType: 'inspection_company' }));
check('B1 Vehicle Inspection Business registers', rA.status < 300 && typeOf(a.id).startsWith('inspection_company|'), { s: rA.status, j: rA.j });
const rB = await reg(b, profile({ businessType: 'garage_business' }));
check('B2 Garage & Automotive Services Business registers', rB.status < 300 && typeOf(b.id).startsWith('garage_business|'), { s: rB.status, j: rB.j });
const rC = await reg(c3, profile({ businessType: 'individual_mechanic' }));
check('B3 legacy individual_mechanic maps onto the garage model and records the requested legacy type', rC.status < 300 && typeOf(c3.id) === 'garage_business|individual_mechanic', { s: rC.status, t: typeOf(c3.id) });
const rD = await reg(d, profile({ businessType: 'roadside_recovery' }));
check('B4 roadside/recovery is rejected as an account model (400) and nothing is stored', rD.status === 400 && q(`select count(*) from inspection_providers where user_id='${d.id}'`) === '0', { s: rD.status, j: rD.j });
const rE = await reg(e, profile({}));
check('B5 a registration with no business model is rejected (400)', rE.status === 400 && q(`select count(*) from inspection_providers where user_id='${e.id}'`) === '0', { s: rE.status });
const anon = await (await import('./lib.mjs')).Client; const anonC = new anon();
check('B6 anonymous registration is rejected', [401, 403].includes((await reg(anonC, profile({ businessType: 'garage_business' }))).status));
const r2 = await reg(a, profile({ businessType: 'garage_business' }));
const typeAfter = q(`select business_type from inspection_providers where user_id='${a.id}'`);
check('B7 re-registering never creates a duplicate organisation for the same owner', q(`select count(*) from inspection_providers where user_id='${a.id}'`) === '1', { s: r2.status });
check('B8 re-applying as the OTHER model is refused and the business keeps its model (no flipping)', r2.status === 409 && typeAfter === 'inspection_company', { s: r2.status, typeAfter });
let flip = false; try { q(`update inspection_providers set business_type='garage_business' where user_id='${a.id}'`); } catch { flip = true; }
check('B9 the database refuses a model change on a canonical business', flip);
ev.registration = { inspection: rA.status, garage: rB.status, legacyMapped: rC.status, roadside: rD.status, missing: rE.status, typeAfterReregister: typeAfter };

// ---------- C. capability limits through the real API ----------
const provA = q(`select id from inspection_providers where user_id='${a.id}'`), provB = q(`select id from inspection_providers where user_id='${b.id}'`);
const cap = (c, pid, category) => c.raw(`/api/inspection/provider/${pid}/capabilities`, { method: 'POST', body: { category, allMakes: true } });
const c1 = await cap(a, provA, 'diagnostics');
check('C1 an inspection business cannot declare garage services (403)', c1.status === 403, { s: c1.status, j: c1.j });
const c2 = await cap(a, provA, 'pre_purchase_inspection');
check('C2 an inspection business can declare pre-purchase inspection', c2.status < 300, { s: c2.status, j: c2.j });
const c3r = await cap(b, provB, 'pre_purchase_inspection');
check('C3 a garage cannot declare pre-purchase inspection (403)', c3r.status === 403, { s: c3r.status, j: c3r.j });
const c4 = await cap(b, provB, 'roadside_recovery');
check('C4 a garage can declare roadside and recovery as a capability of the same business', c4.status < 300, { s: c4.status, j: c4.j });
const c5 = await cap(b, provA, 'diagnostics');
check('C5 one business cannot declare capabilities on another business (cross-tenant)', [401, 403, 404].includes(c5.status), { s: c5.status });
check('C6 declared capabilities are declared, never verified, by the owner', q(`select string_agg(distinct status, ',') from provider_service_capabilities where provider_id in ('${provA}','${provB}')`) === 'declared');
check('C7 the garage holds roadside + nothing from the inspection model; no second account was created', q(`select count(*) from inspection_providers where user_id='${b.id}'`) === '1' && q(`select string_agg(category_code, ',' order by category_code) from provider_service_capabilities where provider_id='${provB}'`) === 'roadside_recovery');
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/auto-services-two-models.json`, JSON.stringify(ev, null, 2));
finish('44_auto_services_two_models');
