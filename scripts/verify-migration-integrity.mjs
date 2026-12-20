#!/usr/bin/env node
import "./lib/finalSchemaView.mjs";
/**
 * KAYARD migration integrity verification.
 *
 * This deliberately verifies the current KAYARD migration chain rather than
 * relying on stale, hard-coded migration filenames from the former project.
 * It is a static source check only; a real PostgreSQL/Supabase replay and
 * hosted migration-history comparison are still required.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const migrationDir = path.join(root, 'supabase', 'migrations');
const files = fs.readdirSync(migrationDir).filter((f) => f.endsWith('.sql')).sort();
const all = files.map((name) => ({ name, sql: fs.readFileSync(path.join(migrationDir, name), 'utf8') }));
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const migration = (name) => all.find((item) => item.name === name)?.sql ?? '';
const includes = (name, tokens) => {
  const sql = migration(name);
  check(Boolean(sql), `Required migration missing: ${name}`);
  for (const token of tokens) check(sql.includes(token), `${name}: required contract missing: ${token}`);
};

check(files.length > 0, 'No active Supabase migrations found');
check(new Set(files.map((f) => f.match(/^\d+/)?.[0])).size === files.length, 'Duplicate migration timestamps detected');
check(files.every((f) => /^2026\d{10}_[A-Za-z0-9][A-Za-z0-9_-]*\.sql$/.test(f)), 'Invalid active migration filename detected');

includes('20261121160000_dealer_listing_lifecycle_and_numbers.sql', [
  'CREATE TABLE IF NOT EXISTS public.dealer_listing_counters',
  'CREATE OR REPLACE FUNCTION public.kayard_cars_assign_listing_number()',
  'uq_cars_owner_listing_number',
  'CREATE OR REPLACE FUNCTION public.kayard_dealer_listing_lifecycle_atomic',
]);
includes('20261122120000_listing_creation_idempotency.sql', [
  'creation_idempotency_key', 'creation_request_hash', 'uq_cars_owner_creation_key',
  'CREATE OR REPLACE FUNCTION public.kayard_create_dealer_listing_atomic',
]);
includes('20261209100000_gov_lifecycle_core.sql', [
  'ADD COLUMN IF NOT EXISTS access_state', 'ADD COLUMN IF NOT EXISTS deletion_state',
  'CREATE TABLE IF NOT EXISTS public.registration_applications',
  'CREATE TABLE IF NOT EXISTS public.account_status_events',
]);
includes('20261209110000_gov_backfill.sql', [
  'CREATE OR REPLACE FUNCTION public.gov_backfill_dry_run()',
  'CREATE OR REPLACE FUNCTION public.gov_backfill_apply()',
]);
includes('20261211100000_gov_backfill_never_submitted_draft.sql', [
  'CREATE OR REPLACE FUNCTION public.gov_backfill_repair_drafts_dry_run()',
  'CREATE OR REPLACE FUNCTION public.gov_backfill_repair_drafts_apply()',
  'NOT gov__dealer_has_submission(r.user_id)',
]);
includes('20261213100000_gov_slice3_private_draft_inventory.sql', [
  'CREATE OR REPLACE FUNCTION public.gov__dealer_may_publish',
  'CREATE OR REPLACE FUNCTION public.gov__cars_publish_guard()',
  'CREATE TRIGGER trg_gov_cars_publish_guard',
  'CREATE OR REPLACE FUNCTION public.gov_publish_listing',
  'GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING',
  'GOV_PUBLISH_REQUIRES_EXPLICIT_ACTION',
]);

const combined = all.map((x) => x.sql).join('\n');
for (const [label, pattern] of [
  ['cars table', /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?cars\b/i],
  ['cars draft status', /status\s+TEXT\s+DEFAULT\s+'available'\s+CHECK\s*\(status\s+IN\s*\([^)]*'draft'/i],
  ['dealer listing publish guard', /CREATE\s+TRIGGER\s+trg_gov_cars_publish_guard/i],
  ['listing idempotency unique index', /CREATE\s+UNIQUE\s+INDEX\s+IF\s+NOT\s+EXISTS\s+uq_cars_owner_creation_key/i],
]) check(pattern.test(combined), `Migration chain missing ${label} contract`);

if (failures.length) {
  console.error(`KAYARD migration integrity verification FAILED (${failures.length} issue(s))`);
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`KAYARD migration integrity verification passed (${files.length} migrations inspected).`);
console.log('Static checks only: run a clean PostgreSQL replay and compare hosted migration history before production certification.');
