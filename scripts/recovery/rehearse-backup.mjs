#!/usr/bin/env node
// LOCAL RECOVERY ONLY. No connection URL, remote SQL, migrations, application processes or production writes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseCopyHeaders, readBackup } from './backup-format.mjs';
import { planManagedCompatibility, copyChecks } from './recovery-plan.mjs';

const args=process.argv.slice(2);
const valid=args.length===4 && args[0]==='--backup' && args[2]==='--container';
if (!valid || !/^supabase_db_KAYARD-RESTORE-TEST-\d{8}$/.test(args[3]??'')) {
  console.error('Usage: node scripts/recovery/rehearse-backup.mjs --backup LOCAL_BACKUP_PATH --container supabase_db_KAYARD-RESTORE-TEST-YYYYMMDD');
  process.exit(2);
}
const backup=path.resolve(args[1]), container=args[3];
const log=path.join(backup,'restore-rehearsal-'+new Date().toISOString().replace(/[:.]/g,'-')+'.log');
let temp, remote, target, stage='backup integrity';
function docker(a, capture=false) {
  const r=spawnSync('docker',a,{encoding:'utf8',maxBuffer:32*1024*1024});
  if (r.status!==0) {
    fs.appendFileSync(log,(r.stdout??'')+(r.stderr??'')+'\n');
    throw Error('Command failed during '+stage+'. Review the private local log; do not share raw records.');
  }
  if (!capture) fs.appendFileSync(log,(r.stdout??'')+(r.stderr??'')+'\n');
  return r.stdout.trim();
}
const psql=(...a)=>docker(['exec',target,'psql','-X','-w','-U','supabase_admin','-d','postgres','--set=ON_ERROR_STOP=1',...a],true);
function isolated() {
  const [info]=JSON.parse(docker(['inspect',target??container],true));
  if (!info.State.Running || info.Name!=='/'+container ||
      !/^public\.ecr\.aws\/supabase\/postgres:17\.|^supabase\/postgres:17\./.test(info.Config.Image) ||
      Object.keys(info.NetworkSettings.Networks??{}).length!==0) throw Error('Expected a running, disconnected Supabase 17 recovery container. Stop before loading data.');
  target=info.Id;
  if (docker(['exec',target,'ls','/sys/class/net'],true)!=='lo') throw Error('Recovery container has a network interface other than loopback.');
}
const catalogQuery=`
SET search_path=pg_catalog;
SELECT json_build_object(
'tables',(SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname)),'[]') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('auth','storage') AND c.relkind IN ('r','p')),
'columns',(SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,'column',a.attname,'type',format_type(a.atttypid,a.atttypmod),'identity',a.attidentity,'generated',a.attgenerated)),'[]') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_attribute a ON a.attrelid=c.oid WHERE n.nspname IN ('auth','storage') AND c.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped),
'constraints',(SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,'name',k.conname)),'[]') FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('auth','storage')),
'indexes',(SELECT coalesce(json_agg(json_build_object('schema',n.nspname,'table',c.relname,'name',idx.relname)),'[]') FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid JOIN pg_class idx ON idx.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('auth','storage')),
'enums',(SELECT coalesce(json_agg(t),'[]') FROM (SELECT n.nspname AS schema,typ.typname AS name,array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels FROM pg_enum e JOIN pg_type typ ON typ.oid=e.enumtypid JOIN pg_namespace n ON n.oid=typ.typnamespace WHERE n.nspname IN ('auth','storage') GROUP BY n.nspname,typ.typname) t)
);`;
try {
  const files=readBackup(backup);
  const copies=parseCopyHeaders(files['data.sql']);
  fs.writeFileSync(log,'Private local recovery rehearsal\n',{mode:0o600,flag:'wx'});
  console.log('Backup checksums valid; COPY targets:',copies.length,'records:',copies.reduce((n,x)=>n+x.rows,0));
  stage='isolation and empty target checks';
  isolated();
  if (psql('-qAt','-c',"SELECT current_user='supabase_admin' AND (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AND current_setting('server_version_num')::int BETWEEN 170000 AND 179999 AND to_regclass('public.users') IS NULL AND to_regclass('public.cars') IS NULL;")!=='t') throw Error('Not a fresh PostgreSQL 17 recovery database with the expected local admin role.');
  const local=JSON.parse(psql('-qAt','-c',catalogQuery));
  const snapshot=JSON.parse(fs.readFileSync(path.join(backup,'managed-catalog.json'),'utf8'));
  if (snapshot.version!==1 || !snapshot.tables?.length || !snapshot.columns?.length || !Array.isArray(snapshot.constraints) || !Array.isArray(snapshot.indexes) || !Array.isArray(snapshot.enums)) throw Error('Private source catalog is missing or invalid. Capture it from the source before rehearsal.');
  stage='managed compatibility planning';
  const plan=planManagedCompatibility(snapshot,local,copies);
  console.log('Managed tables requiring additive local compatibility:',plan.changed.length);
  fs.appendFileSync(log,'Managed compatibility targets: '+plan.changed.join(', ')+'\n');
  // PostgreSQL cannot use a newly added enum value until its transaction commits.
  // Only add source-backed enum labels here, before any backup data is copied.
  stage='local enum compatibility';
  for (const sql of plan.enumAdditions) psql('-q','-c',sql);
  isolated();
  stage='preparing isolated restoration';
  temp=fs.mkdtempSync(path.join(os.tmpdir(),'kayard-rehearsal-'));
  remote='/tmp/'+path.basename(temp);
  docker(['exec',target,'mkdir','-m','700',remote]);
  const filtered=files['roles.sql'].split(/\r?\n/).map(l=>/^\s*ALTER\s+ROLE\s+"?supabase_admin"?\s+.*;\s*$/i.test(l)?'-- Preserve existing Supabase-managed superuser.':l).join('\n');
  const checks=copyChecks(copies);
  const data={...files,'roles.restore.sql':filtered,'compatibility.sql':plan.sql,'preflight.sql':checks.preflight,'verify.sql':checks.verify};
  delete data['roles.sql'];
  for (const [name,contents] of Object.entries(data)) {
    const f=path.join(temp,name); fs.writeFileSync(f,contents,{mode:0o600});
    docker(['cp',f,target+':'+remote+'/'+name]);
  }
  isolated();
  stage='transactional schema, data and integrity rehearsal';
  const privileges=['TABLES','SEQUENCES','FUNCTIONS'].map(x=>'ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON '+x+' FROM anon, authenticated, service_role;').join('\n');
  const file=n=>'--file='+remote+'/'+n;
  docker(['exec',target,'psql','-X','-w','-U','supabase_admin','-d','postgres','--single-transaction','--set=ON_ERROR_STOP=1',
    file('roles.restore.sql'),'--command=SET ROLE postgres;','--command='+privileges,file('schema.sql'),
    '--command=RESET ROLE;',file('compatibility.sql'),file('preflight.sql'),
    '--command=SET session_replication_role = replica;',file('data.sql'),
    '--command=RESET ROLE; SET session_replication_role = origin;',file('verify.sql')]);
  console.log('LOCAL SQL RESTORE PASSED: all COPY row counts and restored-table foreign keys verified.');
  console.log('Keep the container disconnected. Managed runtime parity, storage objects, external assets and application acceptance still require separate verification.');
} catch(e) {
  console.error('RESTORE NOT CERTIFIED ('+stage+'): '+e.message);
  if (fs.existsSync(log)) console.error('Private log:',log);
  process.exitCode=1;
} finally {
  if (remote && target) {
    try { docker(['exec',target,'rm','-rf',remote]); } catch { console.error('Remove only the temporary recovery directory locally:',remote); }
  }
  if (temp) fs.rmSync(temp,{recursive:true,force:true});
}
