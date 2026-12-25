#!/usr/bin/env node
// LOCAL ONLY: clone the restored database; never apply to postgres or a hosted project.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { cloneRecoveredDatabase } from './clone-recovery-db.mjs';

const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== '--container' || !/^supabase_db_KAYARD-RESTORE-TEST-\d{8}$/.test(args[1])) {
  console.error('Usage: node scripts/recovery/rehearse-auction-reconciliation.mjs --container supabase_db_KAYARD-RESTORE-TEST-YYYYMMDD');
  process.exit(2);
}
const container = args[1];
const stamp = new Date().toISOString().replace(/\D/g,'').slice(0,14);
const clone = 'kayard_auction_rehearsal_'+stamp;
const dir = path.dirname(fileURLToPath(import.meta.url));
const log = path.join(os.homedir(), 'KAYARD-AUCTION-REHEARSAL-'+stamp+'.log');
fs.writeFileSync(log,'Private local auction reconciliation rehearsal\n',{flag:'wx',mode:0o600});
let target;
function docker(a) {
  const r = spawnSync('docker',a,{encoding:'utf8',maxBuffer:32*1024*1024});
  // SQL errors can contain sensitive details: keep private output locally.
  fs.appendFileSync(log,(r.stdout??'')+(r.stderr??'')+'\n');
  if (r.status !== 0) throw Error('Local command failed. Review the final error in the private log; share only the sanitized error message.');
  return r.stdout.trim();
}
function isolate() {
  const r=spawnSync('docker',['inspect',target??container],{encoding:'utf8'});
  if(r.status!==0) throw Error('Recovery container not running.');
  const i=JSON.parse(r.stdout)[0];
  if(!i.State.Running||i.Name!=='/'+container||Object.keys(i.NetworkSettings.Networks??{}).length!==0||
      !/^(?:public\.ecr\.aws\/supabase|supabase)\/postgres:17\./.test(i.Config.Image))
    throw Error('Expected the disconnected Supabase 17 recovery container.');
  target=i.Id;
  if(docker(['exec',target,'ls','/sys/class/net'])!=='lo') throw Error('Container is not isolated.');
}
const psql=(db,...a)=>docker(['exec',target,'psql','-X','-w','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1',...a]);
const ident=s=>'"'+s.replaceAll('"','""')+'"';
const quote=s=>"'"+s.replaceAll("'","''")+"'";
function contract(db) {
  const sql = "SELECT coalesce(json_agg(json_build_object('name',c.relname,'columns',(SELECT json_agg(a.attname ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)) ORDER BY c.relname),'[]') FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relispartition;";
  return JSON.parse(psql(db,'-qAt','-c',sql));
}
function fingerprint(db,tables) {
  // Compare every pre-existing public table by the original column set. Hashes stay private.
  // Only the two additive configuration seed tables may gain rows; their existing rows are checked separately.
  const queries = tables.map(t=>{
    const cols=t.columns.map(ident).join(',');
    return "SELECT "+quote(t.name)+" AS name,count(*) AS rows,md5(coalesce(string_agg(md5(to_jsonb(t)::text),'' ORDER BY md5(to_jsonb(t)::text)),'')) AS hash FROM (SELECT "+cols+" FROM public."+ident(t.name)+") t";
  });
  // Windows has a short process-command-line limit. Bounded batches also avoid
  // a single very wide UNION plan on real production-sized schemas.
  const results=[];
  for(let i=0;i<queries.length;i+=12) {
    results.push(...JSON.parse(psql(db,'-qAt','-c',"SELECT json_agg(r ORDER BY name) FROM ("+queries.slice(i,i+12).join(' UNION ALL ')+") r;")));
  }
  return results.sort((a,b)=>a.name.localeCompare(b.name));
}
function getSeedRows(db,table,cols) {
  // Local-only comparison of row hashes on stable business keys; do not emit row content.
  const c=cols.map(ident).join(',');
  const key=table==='ledger_accounts'?'code::text':"event_type||':'||channel";
  return JSON.parse(psql(db,'-qAt','-c',"SELECT coalesce(json_object_agg(k,h),'{}') FROM (SELECT "+key+" k,md5(to_jsonb(t)::text) h FROM (SELECT "+c+" FROM public."+ident(table)+")t) a;"));
}
try {
  isolate();
  if(psql('postgres','-qAt','-c',"SELECT current_user='supabase_admin' AND (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) AND to_regclass('public.users') IS NOT NULL AND to_regclass('public.cars') IS NOT NULL;")!=='t')
    throw Error('Not the restored data-bearing recovery database.');
  console.log('Isolated recovery container confirmed.');
  const before=contract('postgres');
  if(before.length<100) throw Error('Unexpectedly incomplete restored public schema.');
  // Known local Supabase extension workers are quiesced only during the copy.
  // Other sessions are an explicit stop condition, and no database is deleted.
  cloneRecoveredDatabase(psql,clone,isolate,console.log);
  console.log('Created separate local rehearsal database:',clone);
  const tables=before.filter(t=>!['ledger_accounts','communication_event_controls'].includes(t.name));
  const original=fingerprint(clone,tables);
  const seedTables=before.filter(t=>['ledger_accounts','communication_event_controls'].includes(t.name));
  const seeds=Object.fromEntries(seedTables.map(t=>[t.name,getSeedRows(clone,t.name,t.columns)]));
  isolate();
  const remote='/tmp/kayard-auction-reconcile-'+stamp+'.sql';
  docker(['cp',path.join(dir,'auction-reconciliation-rehearsal.sql'),target+':'+remote]);
  psql(clone,'-f',remote);
  const after=fingerprint(clone,tables);
  const changed=original.filter((r,i)=>r.name!==after[i]?.name||r.rows!==after[i]?.rows||r.hash!==after[i]?.hash).map(r=>r.name);
  for(const t of seedTables){
    const cur=getSeedRows(clone,t.name,t.columns);
    if(Object.entries(seeds[t.name]).some(([k,h])=>cur[k]!==h)) changed.push(t.name);
  }
  if(changed.length) throw Error('Existing row content changed in rehearsal: '+changed.join(', ')+'; STOP for review. Original database is untouched.');
  console.log('Existing public table rows preserved:',tables.length,'; existing seed records preserved.');
  const probe='/tmp/kayard-auction-probe-'+stamp+'.sql';
  docker(['cp',path.join(dir,'check-auction-prerequisites.sql'),target+':'+probe]);
  const result=psql(clone,'-f',probe);
  if(!result.includes('checked=160; missing=0')||!result.includes('PRESENCE PASS ONLY')) throw Error('Auction prerequisite verification failed.');
  const sourceAfter=fingerprint('postgres',tables);
  if(original.some((r,i)=>r.rows!==sourceAfter[i]?.rows||r.hash!==sourceAfter[i]?.hash)) throw Error('Original restored database changed unexpectedly.');
  console.log('LOCAL RECONCILIATION REHEARSAL PASSED: 160/160 prerequisites; original restored database preserved.');
  console.log('Keep both databases disconnected. Production writes, live payments and application acceptance are NOT certified by this rehearsal.');
} catch(e) {
  console.error('RECONCILIATION NOT CERTIFIED:',e.message);
  process.exitCode=1;
} finally {
  console.log('Private log:',log);
  console.log('Rehearsal database (if created):',clone);
}
