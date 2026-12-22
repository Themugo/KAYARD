// DEPLOY-ORDER SAFETY: the backend calls kayard_* database functions. If it is deployed BEFORE the rename migrations reach the database,
// sign-in, session check and token refresh used to fail with a 500 ("We couldn't verify your session").
// Run only with KAYARD_CI_SKIP_MIGRATIONS="20261220120000_kayard_identifier_rename.sql 20261220130000_kayard_custody_and_asset_path_rename.sql".
import { makeUser, q, check, finish } from './lib.mjs';
const sql = (s) => { try { return q(s); } catch (e) { return 'ERR:' + String(e.stderr || e.message).split('\n')[0]; } };
const pre = Number(sql(`select count(*) from pg_proc where proname like 'kayard\\_%'`));
if (pre !== 0) { console.log('72: skipped (database already has kayard_ functions; run with the rename migrations skipped)'); process.exit(0); }
check('S0 precondition: this database still has only the old kayad_ function names', Number(sql(`select count(*) from pg_proc where proname like 'kayad\\_%'`)) > 0);
const u = await makeUser({ tag: 'p72u' });
check('S1 a person can register and sign in', !!u.id);
const me = await u.raw('/api/auth/me');
check('S2 the session check (/api/auth/me) answers 200, not 500', me.status === 200 && me.j?.user?.id === u.id, { s: me.status });
const rf = await u.raw('/api/auth/refresh', { method: 'POST', body: {} });
check('S3 token refresh answers without a 500', rf.status !== 500 && rf.status < 500, { s: rf.status });
const me2 = await u.raw('/api/auth/me');
check('S4 the session is still valid after the refresh', me2.status === 200, { s: me2.status });
finish('72_pre_rename_database_compat');
