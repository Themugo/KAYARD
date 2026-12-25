import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {parseCopyHeaders,readBackup,hash} from './backup-format.mjs';
import {planManagedCompatibility, copyChecks} from './recovery-plan.mjs';

test('COPY parser supports quoted identifiers, Windows newline, escaped data and zero rows', () => {
  assert.deepEqual(parseCopyHeaders('COPY public."Car" ("a,b", plain, "quote""d") FROM stdin;\r\n1\t2\t3\r\n\\\\.\r\n\\.\r\nCOPY auth.users (id) FROM stdin;\r\n\\.\r\n'),[
    {schema:'public',table:'Car',columns:['a,b','plain','quote"d'],rows:2},
    {schema:'auth',table:'users',columns:['id'],rows:0}
  ]);
});
test('truncated, repeated or non-COPY data fails closed', () => {
  assert.throws(()=>parseCopyHeaders('COPY public.a (id) FROM stdin;\n1'));
  assert.throws(()=>parseCopyHeaders('COPY public.a (id) FROM stdin;\n\\.\nCOPY public.a (id) FROM stdin;\n\\.'));
  assert.throws(()=>parseCopyHeaders('INSERT INTO public.a VALUES (1);'));
});
test('backup manifest validates PowerShell hashes with Windows paths and rejects changed/empty files', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kayard-recovery-unit-'));
  try {
    const names=['roles.sql','schema.sql','data.sql'];
    fs.writeFileSync(path.join(dir,'CHECKSUMS.csv'),'"Algorithm","Hash","Path"\r\n'+names.map(n=>'"SHA256","'+hash(n).toUpperCase()+'","C:\\Users\\hp\\backup\\'+n+'"').join('\r\n'));
    names.forEach(n=>fs.writeFileSync(path.join(dir,n),n));
    assert.equal(readBackup(dir)['data.sql'],'data.sql');
    fs.writeFileSync(path.join(dir,'data.sql'),'changed');
    assert.throws(()=>readBackup(dir),/checksum mismatch/);
    fs.writeFileSync(path.join(dir,'data.sql'),'');
    assert.throws(()=>readBackup(dir),/empty/);
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
});
// Synthetic schema only. Hosted schema metadata belongs in the private backup folder.
const table={schema:'auth',table:'test_provider',owner:'provider_admin',rls:true,force_rls:false,kind:'r'};
const col=(column,type='text',extra={})=>({...table,column,type,identity:'',generated:'',not_null:false,default:null,...extra});
const source={
 tables:[table],
 columns:[col('id','uuid',{not_null:true}),col('method','text',{not_null:true,default:"'example'::text"}),col('audience')],
 constraints:[{...table,name:'test_provider_pkey',type:'p',definition:'PRIMARY KEY (id)'}],
 enums:[], indexes:[]
};
const local={tables:[],columns:[],constraints:[],indexes:[],enums:[]};
test('source-backed missing columns are generated rather than guessed',()=>{
  const b={...table,columns:['id','method','audience'],rows:0};
  const existing={...local,tables:[table],columns:[source.columns[0]],constraints:source.constraints};
  const p=planManagedCompatibility(source,existing,[b]);
  assert.match(p.sql,/ADD COLUMN "method" text DEFAULT 'example'::text NOT NULL/);
  assert.match(p.sql,/ADD COLUMN "audience" text;/);
  assert.equal(p.changed.length,1);
  assert(!p.sql.includes('DROP'));
});
test('managed missing tables use exact source shape, constraints and owners',()=>{
  const b={...table,columns:['id','method'],rows:0};
  const p=planManagedCompatibility(source,local,[b]);
  assert.match(p.sql,/CREATE TABLE "auth"."test_provider"/);
  assert.match(p.sql,/OWNER TO "provider_admin"/);
  assert.match(p.sql,/PRIMARY KEY \(id\)/);
  assert(!p.sql.includes('DROP'));
});
test('unknown catalog columns and incompatible local types all reported before import',()=>{
  const b={...table,columns:['made_up','other_unknown','id'],rows:0};
  assert.throws(()=>planManagedCompatibility(source,{...local,tables:[table],columns:[col('id','text')]},[b]),e=>['made_up','other_unknown','Existing managed column'].every(s=>e.message.includes(s)));
});
test('COPY expected counts and quoted SQL identifiers are generated independently of row data',()=>{
  const checks=copyChecks([{schema:'public',table:"vehicle's",columns:['id'],rows:42}]);
  assert.match(checks.preflight,/'vehicle''s'/);
  assert.match(checks.preflight,/,'vehicle''s',42/);
  assert.match(checks.verify,/Foreign-key verification failed/);
});

// Recovery clone coordination: tested on a disposable mocked PostgreSQL connection.
import { cloneRecoveredDatabase } from './clone-recovery-db.mjs';

const cloneName='kayard_auction_rehearsal_20261225123000';
function harness({sessions=[2,0],failCopy=false,remaining=[0,0],failRestore=false}={}) {
  let flag='t', probes=0, copy=false, termination=false, checks=0;
  const sql=[];
  const psql=(db,...args)=>{
    assert.equal(db,'template1');
    const cmd=args.at(-1); sql.push(cmd);
    if(cmd.startsWith('SELECT datallowconn')) return flag;
    if(cmd.startsWith('SELECT count(*)')) return (++probes<3?sessions:remaining).join('|');
    if(cmd==='ALTER DATABASE postgres WITH ALLOW_CONNECTIONS false;') { flag='f'; return ''; }
    if(cmd==='ALTER DATABASE postgres WITH ALLOW_CONNECTIONS true;') {
      if(failRestore) throw Error('restore simulated failure');
      flag='t'; return '';
    }
    if(cmd.startsWith('SELECT pg_terminate_backend')) {
      assert.equal(flag,'f'); assert.match(cmd,/usename = 'supabase_admin'/);
      assert.match(cmd,/client_addr IS NULL AND backend_type <> 'client backend'/);
      assert.match(cmd,/pg_cron scheduler/); assert.match(cmd,/pg_net/);
      termination=true; return 't\nt';
    }
    if(cmd.startsWith('CREATE DATABASE')) {
      assert.equal(flag,'f'); assert.match(cmd,/TEMPLATE postgres ALLOW_CONNECTIONS true/);
      if(failCopy) throw Error('copy simulated failure');
      copy=true; return '';
    }
    throw Error('Unexpected SQL');
  };
  return { run:()=>cloneRecoveredDatabase(psql,cloneName,()=>checks++), state:()=>({flag,copy,termination,checks,sql}) };
}
test('recognized idle extension workers are quiesced and source access restored',()=>{
  const h=harness(); h.run(); assert.equal(h.state().flag,'t');
  assert(h.state().copy); assert(h.state().termination); assert.equal(h.state().checks,3);
});
test('unexpected sessions are a stop condition before any changes',()=>{
  const h=harness({sessions:[2,1]}); assert.throws(h.run,/Unexpected or active/);
  assert.equal(h.state().flag,'t'); assert.equal(h.state().termination,false); assert.equal(h.state().copy,false);
});
test('source access restored after clone creation failure',()=>{
  const h=harness({failCopy:true}); assert.throws(h.run,/copy simulated failure/);
  assert.equal(h.state().flag,'t');
});
test('remaining background worker causes safe stop and reconnect',()=>{
  const h=harness({remaining:[1,0]}); assert.throws(h.run,/not quiescent/);
  assert.equal(h.state().flag,'t'); assert.equal(h.state().copy,false);
});
test('restore failure is explicit and includes recovery instructions',()=>{
  const h=harness({failRestore:true}); assert.throws(h.run,/Could not restore local source connection flag/);
});
test('rejects non-rehearsal database name',()=>{
  assert.throws(()=>cloneRecoveredDatabase(()=>assert.fail(),'postgres',()=>assert.fail()),/Invalid local/);
});
