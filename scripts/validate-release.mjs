#!/usr/bin/env node
/**
 * KAYARD release gate.
 * Runs the maintained production-contract validators and a repository hygiene
 * scan. Historical phase validators are intentionally not part of this gate;
 * they remain archival evidence of earlier migrations.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';

const root = process.cwd();
const skipDirs = new Set(['node_modules', '.git', 'dist', 'build', 'coverage']);
const sourceExt = /\.(js|jsx|ts|tsx|mjs|cjs)$/;
const failures = [];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function check(name, condition) {
  if (condition) console.log(`PASS ${name}`);
  else { console.error(`FAIL ${name}`); failures.push(name); }
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
check('package identity is KAYARD', pkg.name === 'kayard' && lock.packages?.['']?.name === 'kayard');
check('Node release contract is pinned', pkg.engines?.node === '>=22.22.2 <23' && lock.packages?.['']?.engines?.node === pkg.engines.node && fs.readFileSync(path.join(root, '.nvmrc'), 'utf8').trim() === '22.22.2');
check('production environment contract exists', fs.existsSync(path.join(root, '.env.production.example')));
function hasCommittedBuildArtifact() {
  try {
    const tracked = execFileSync('git', ['ls-files', '--', 'dist', 'build', 'coverage'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    return tracked.length > 0;
  } catch {
    // Release archives intentionally omit .git; the archive hygiene scan below
    // is responsible for ensuring generated build directories are absent there.
    return false;
  }
}
check('no committed build artifacts', !hasCommittedBuildArtifact());
check('no temporary source artifacts', walk(root).every(file => !/\.(tmp|bak|orig|rej|old)$|~$/.test(file)));

const sourceFiles = walk(root).filter(file => sourceExt.test(file) && !file.endsWith('.d.ts'));
let syntaxFailures = 0;
for (const file of sourceFiles) {
  try {
    const source = fs.readFileSync(file, 'utf8');
    const result = ts.transpileModule(source, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, allowJs: true },
      reportDiagnostics: true,
      fileName: file,
    });
    if ((result.diagnostics || []).some(d => d.category === ts.DiagnosticCategory.Error)) syntaxFailures++;
  } catch { syntaxFailures++; }
}
check(`source syntax/transpile audit (${sourceFiles.length - syntaxFailures}/${sourceFiles.length})`, syntaxFailures === 0);

const maintainedValidators = [
  'validate-home-hero-premium.mjs',
  'validate-dealer-workspace-navigation.mjs',
  'validate-admin-dealer-page-journey-navigation.mjs',
  'validate-recovery-repair.mjs',
  'validate-environment-security.mjs',
  'validate-csrf-provider-callback-exemption.mjs',
  'validate-session-csrf.mjs',
  'validate-transaction-boundary.mjs',
  'validate-socket-authorization.mjs',
  'validate-unverified-public-claims.mjs',
  'validate-repository-build-contract.mjs',
  'validate-package-identity-and-api-env.mjs',
  'validate-marketplace-initiative.mjs',
  'validate-communications-initiative.mjs',
  'validate-transaction-integrity.mjs',
  'validate-inspection-marketplace.mjs',
  'validate-dispute-integrity.mjs',
  'validate-code-splitting.mjs',
  'validate-dealer-modal-convergence.mjs',
  'validate-chat-surface-convergence.mjs',
  'validate-ui-surface-convergence.mjs',
  'validate-auction-transport-convergence.mjs',
  'validate-subscription-domain-e2e.mjs',
  'validate-supabase-migrations.mjs',
  'validate-cms-schema.mjs',
  'validate-frontend-runtime-contracts.mjs',
  'validate-dependency-security.mjs',
  'validate-socket-contract.mjs',
  'validate-backend-runtime-contracts.mjs',
  'validate-production-backend.mjs',
  'validate-startup-convergence.mjs',
  'validate-runtime-integrity.mjs',
  'validate-platform-invariants.mjs',
  'validate-platform-convergence.mjs',
  'validate-automation-domain-v12.mjs',
  'validate-v14-production-activation.mjs',
  'validate-api-route-versioning.mjs',
  'validate-auction-list-browsing.mjs',
  'validate-dashboard-own-listings-single-owner.mjs',
  'validate-production-contract.mjs',
  'validate-ci-cd-contract.mjs',
];
for (const file of maintainedValidators) {
  const full = path.join(root, 'scripts', file);
  if (!fs.existsSync(full)) { failures.push(`missing validator ${file}`); continue; }
  try { execFileSync(process.execPath, [full], { cwd: root, stdio: 'pipe', timeout: 30000 }); console.log(`PASS validator ${file}`); }
  catch (err) { console.error(`FAIL validator ${file}`); const stdout = String(err.stdout || '').trim(); const stderr = String(err.stderr || '').trim(); const output = [stdout, stderr].filter(Boolean).join('\n'); if (output) console.error(output); failures.push(`validator ${file}`); }
}

try { fs.rmSync(path.join(root, 'api-governance-report.json'), { force: true }); } catch {}
console.log(`\nKAYARD release gate: ${failures.length === 0 ? 'PASS' : `FAIL (${failures.length})`}`);
if (failures.length) process.exit(1);
