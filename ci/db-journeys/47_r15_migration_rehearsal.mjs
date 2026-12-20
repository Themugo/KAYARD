// R15 migration rehearsal on synthetic legacy rows (disposable DB): 20261129150000_inspector_application_providers_classified.sql
// EVIDENCE TIER: disposable local. Not a hosted/restored-copy rehearsal.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { q, check, finish, makeUser } from './lib.mjs';
const ROOT = new URL('../../', import.meta.url).pathname;
const MIG = `${ROOT}supabase/migrations/20261129150000_inspector_application_providers_classified.sql`;
const OUT = process.env.KAYARD_CI_OUT || new URL('./out/', import.meta.url).pathname;
const psqlFile = (f) => execFileSync('psql', ['-h', process.env.PGHOST || '127.0.0.1', '-p', process.env.PGPORT || '54329', '-U', process.env.PGUSER || 'postgres', '-d', process.env.KAYARD_JOURNEY_DB, '-q', '-v', 'ON_ERROR_STOP=1', '-f', f], { encoding: 'utf8' });
const mk = async (tag, bt, status = 'active', app = null) => {
  const u = await makeUser({ tag });
  q(`insert into inspection_providers (user_id, company_name, business_type, status, verification_status, lifecycle_stage) values ('${u.id}','${tag}',${bt ? `'${bt}'` : 'null'},'${status}','verified','ACTIVE')`);
  if (app) q(`insert into inspector_applications (user_id, full_name, email, phone, id_number, location, status) values ('${u.id}','${tag}','${u.email}','0712345678','ID${tag}','Nairobi','${app}')`);
  return q(`select id from inspection_providers where user_id='${u.id}'`);
};
const withApp = await mk('r15mapped', null, 'active', 'approved');
const pendingApp = await mk('r15pendingapp', null, 'active', 'pending');
const noEvidence = await mk('r15noevidence', null, 'active');
const inactiveNull = await mk('r15inactive', null, 'suspended');
const canonicalGarage = await mk('r15garage', 'garage_business', 'active', 'approved');
const row = (id) => q(`select coalesce(business_type,'(null)')||'|'||coalesce(legacy_business_type,'(null)')||'|'||business_type_review_required from inspection_providers where id='${id}'`);
const before = q('select count(*) from inspection_providers'); const idsBefore = q(`select md5(string_agg(id::text, ',' order by id)) from inspection_providers`);
const appsBefore = q(`select md5(string_agg(id::text||status, ',' order by id)) from inspector_applications`);
psqlFile(MIG);
check('M1 no provider or application row lost, ids and application statuses identical', q('select count(*) from inspection_providers') === before && q(`select md5(string_agg(id::text, ',' order by id)) from inspection_providers`) === idsBefore && q(`select md5(string_agg(id::text||status, ',' order by id)) from inspector_applications`) === appsBefore);
check('M2 evidence-backed row (approved application) -> inspection_company, marker kept, no review flag', row(withApp) === 'inspection_company|inspector_application|false', row(withApp));
check('M3 a PENDING application is not evidence: not mapped, flagged for review', row(pendingApp) === '(null)|(null)|true', row(pendingApp));
check('M4 a live NULL row with no evidence is NOT guessed: flagged for review', row(noEvidence) === '(null)|(null)|true', row(noEvidence));
check('M5 an inactive NULL row is left alone (not live, not flagged)', row(inactiveNull) === '(null)|(null)|false', row(inactiveNull));
check('M6 an already-canonical business is untouched even with an approved application', row(canonicalGarage) === 'garage_business|(null)|false', row(canonicalGarage));
const h = () => q(`select md5(string_agg(id::text||coalesce(business_type,'')||coalesce(legacy_business_type,'')||business_type_review_required::text, ',' order by id)) from inspection_providers`);
const s1 = h(); psqlFile(MIG);
check('M7 re-running is idempotent', h() === s1);
let blocked = false; try { q(`update inspection_providers set business_type='garage_business' where id='${withApp}'`); } catch { blocked = true; }
check('M8 after mapping, the model lock still prevents flipping the model', blocked);
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/r15-migration-rehearsal.json`, JSON.stringify({ rows: { withApp: row(withApp), pendingApp: row(pendingApp), noEvidence: row(noEvidence), inactiveNull: row(inactiveNull), canonicalGarage: row(canonicalGarage) } }, null, 2));
finish('47_r15_migration_rehearsal');
