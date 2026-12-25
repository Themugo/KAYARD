#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {readBackup} from './backup-format.mjs';

const args=process.argv.slice(2);
if (args.length!==4 || args[0]!=='--backup' || args[2]!=='--linked-repo') {
  console.error('Usage: node scripts/recovery/capture-managed-catalog.mjs --backup PRIVATE_BACKUP_DIRECTORY --linked-repo KAYARD_LINKED_REPOSITORY');
  process.exit(2);
}
function extract(value) {
  if (!value || typeof value!=='object') return [];
  if (Object.hasOwn(value,'managed_catalog')) {
    const c=value.managed_catalog;
    return [typeof c==='string'?JSON.parse(c):c];
  }
  return Object.values(value).flatMap(extract);
}
try {
  const backup=path.resolve(args[1]), repo=path.resolve(args[3]);
  const relative=path.relative(repo,backup);
  if (!relative.startsWith('..')&&!path.isAbsolute(relative)) throw Error('Backup must be outside the repository.');
  readBackup(backup);
  if (fs.readFileSync(path.join(repo,'supabase/.temp/project-ref'),'utf8').trim()!=='ubvgixwhfybbyjuvxboj') throw Error('Linked project is not KAYARD production.');
  const target=path.join(backup,'managed-catalog.json');
  if (fs.existsSync(target)) throw Error('Private catalog already exists. Do not overwrite existing recovery evidence.');
  const help=spawnSync('supabase',['db','query','--help'],{cwd:repo,encoding:'utf8'});
  if (help.status!==0 || !help.stdout.includes('--read-only')) throw Error('CLI does not support read-only database queries. Use the Supabase SQL Editor with capture-managed-catalog.sql and save the managed_catalog object privately as managed-catalog.json, or update the CLI.');
  const flag=help.stdout.includes('--remote')?'--remote':'--linked';
  const r=spawnSync('supabase',['db','query',flag,'--read-only','--file',path.join(import.meta.dirname,'capture-managed-catalog.sql'),'--output','json'],{cwd:repo,encoding:'utf8',maxBuffer:32*1024*1024});
  if(r.status!==0) throw Error('Read-only source catalog query failed; check the CLI connection privately.');
  const found=extract(JSON.parse(r.stdout));
  const c=found[0];
  if(found.length!==1||c?.version!==1||!c.tables?.length||!c.columns?.length||!Array.isArray(c.constraints)||!Array.isArray(c.indexes)||!Array.isArray(c.enums)) throw Error('Unexpected catalog output; no file saved.');
  fs.writeFileSync(target,JSON.stringify(c,null,2),{flag:'wx',mode:0o600});
  console.log('Read-only source metadata captured privately. No production rows were queried or written.');
} catch(e) {console.error('CATALOG NOT CAPTURED:',e.message);process.exitCode=1;}
