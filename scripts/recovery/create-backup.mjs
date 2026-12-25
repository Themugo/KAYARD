#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { hash, parseCopyHeaders } from './backup-format.mjs';

const args = process.argv.slice(2);
if (!args.length && process.env.SUPABASE_DB_URL) args.push('--db-url-env');
const linked = args[0] === '--linked';
const direct = args[0] === '--db-url-env';
if ((!linked && !direct) || args.length > 2) {
  console.error('Usage: node scripts/recovery/create-backup.mjs --linked|--db-url-env [backup-directory]');
  process.exit(2);
}
try {
  const repo = path.resolve(import.meta.dirname, '../..');
  if (linked && fs.readFileSync(path.join(repo, 'supabase/.temp/project-ref'), 'utf8').trim() !== 'ubvgixwhfybbyjuvxboj') {
    throw Error('Linked project is not KAYARD production.');
  }
  const dbUrl = process.env.SUPABASE_DB_URL;
  if (direct) {
    if (!dbUrl) throw Error('SUPABASE_DB_URL must be set privately.');
    const url = new URL(dbUrl);
    if (url.hostname !== 'db.ubvgixwhfybbyjuvxboj.supabase.co' &&
        !(url.hostname.endsWith('.pooler.supabase.com') && decodeURIComponent(url.username).endsWith('.ubvgixwhfybbyjuvxboj'))) {
      throw Error('Database URL does not identify KAYARD production.');
    }
  }
  const out = path.resolve(args[1] ?? path.join(os.homedir(), 'KAYARD-PRODUCTION-BACKUP-' + new Date().toISOString().replace(/[:.]/g,'-')));
  const inside = path.relative(repo, out);
  if (!inside.startsWith('..') && !path.isAbsolute(inside)) throw Error('Use a backup directory outside the repository.');
  fs.mkdirSync(out, {mode: 0o700}); // refuse existing directory; never overwrite an earlier backup
  const base = linked ? ['--linked'] : ['--db-url', dbUrl];
  const files = [];
  const startedAt = new Date().toISOString();
  for (const [name, flags] of [['roles.sql',['--role-only']], ['schema.sql',[]], ['data.sql',['--data-only','--use-copy']]]) {
    const file = path.join(out, name);
    const r = spawnSync('supabase', ['db','dump', ...base, ...flags, '--file',file], {cwd: repo, encoding:'utf8', maxBuffer: 8*1024*1024});
    if (r.status !== 0) throw Error('Supabase dump failed: ' + name + '. Check CLI credentials and connection locally.');
    const bytes = fs.readFileSync(file);
    if (!bytes.length) throw Error('Empty dump: ' + name);
    if (name === 'data.sql') parseCopyHeaders(bytes.toString('utf8'));
    files.push({name,bytes:bytes.length,sha256:hash(bytes)});
    console.log('Exported', name, bytes.length, 'bytes');
  }
  fs.writeFileSync(path.join(out,'MANIFEST.json'), JSON.stringify({version:1,project:'KAYARD KE',startedAt,finishedAt:new Date().toISOString(),files,restorationVerified:false},null,2), {mode:0o600});
  console.log('Logical export saved:', out);
  console.log('NOT certified restorable until local rehearsal passes. Separate dumps may span writes; arrange a consistent recovery point.');
} catch(e) { console.error('BACKUP FAILED:', e.message); process.exitCode=1; }
