// Read-only check that the database has everything the create-listing path touches. Every probe is a zero-row SELECT of ONE column (or a
// function called with arguments it rejects before touching a table), so it never changes data and it names exactly what is missing.
// A listing save that fails with Postgres 42703 ("column does not exist") means one of these is absent on the hosted database.
// Fix = apply the named migration (owner-approved, in order). See docs/database-remediation/LISTING-CREATION-AND-PUBLISHING-ROOT-CAUSE.md.

const MISSING_CODES = new Set(["PGRST202", "42883", "42703", "PGRST204", "42P01", "PGRST205"]);
const isMissing = (err) => !!err && (MISSING_CODES.has(String(err.code)) || /could not find|does not exist|schema cache/i.test(String(err.message || "")));

// table, column, migration that introduces it (verified against a full local replay: tests/regression/listingPathReadiness.test.js)
export const REQUIRED_COLUMNS = [
  ["cars", "creation_idempotency_key", "20261122120000_listing_creation_idempotency.sql"],
  ["cars", "creation_request_hash", "20261122120000_listing_creation_idempotency.sql"],
  ["cars", "listing_number", "20261121160000_dealer_listing_lifecycle_and_numbers.sql"],
  ["cars", "sold_at", "20261121160000_dealer_listing_lifecycle_and_numbers.sql"],
  ["users", "access_state", "20261209100000_gov_lifecycle_core.sql"],
  ["users", "deletion_state", "20261209100000_gov_lifecycle_core.sql"],
  ["users", "email_verified", "(baseline)"],
  ["users", "trial_started_at", "(baseline)"],
  ["users", "package_listing_max", "(baseline)"],
];
export const REQUIRED_FUNCTIONS = [
  ["gov__dealer_may_publish", { p_user: "00000000-0000-0000-0000-000000000000" }, "20261213100000_gov_slice3_private_draft_inventory.sql"],
  ["kayard_create_dealer_listing_atomic", { p_dealer_id: null, p_listing: {}, p_idempotency_key: "", p_request_hash: null }, "20261122120000_listing_creation_idempotency.sql"],
];

async function defaultClient() { const { getSupabase } = await import("../utils/supabase.js"); return getSupabase(); }

export async function checkListingPathReadiness(client) {
  let sb;
  try { sb = client || (await defaultClient()); } catch { return { ready: false, unknown: true, checks: [], message: "The database could not be reached, so readiness is unknown." }; }
  const checks = [];
  for (const [table, column, migration] of REQUIRED_COLUMNS) {
    try {
      const { error } = await sb.from(table).select(column).limit(0);
      if (!error) checks.push({ id: `${table}.${column}`, ok: true });
      else if (isMissing(error)) checks.push({ id: `${table}.${column}`, ok: false, reason: "missing", migration });
      else checks.push({ id: `${table}.${column}`, ok: null, reason: "unknown", detail: String(error.message || "").slice(0, 120) });
    } catch (e) { checks.push({ id: `${table}.${column}`, ok: null, reason: "unknown", detail: String(e?.message || e).slice(0, 120) }); }
  }
  for (const [fn, args, migration] of REQUIRED_FUNCTIONS) {
    try {
      // Only the known pre-write validation rejection proves that the create RPC is callable. Other errors are not readiness.
      const { error } = await sb.rpc(fn, args);
      if (error && isMissing(error) && /could not find the function|42883|PGRST202|function .* does not exist/i.test(`${error.code} ${error.message}`)) checks.push({ id: `function ${fn}`, ok: false, reason: "missing", migration });
      else if ((!error && fn === "gov__dealer_may_publish") || (fn === "kayard_create_dealer_listing_atomic" && error?.code === "P0001" && error.message === "Dealer listing identity is incomplete")) checks.push({ id: `function ${fn}`, ok: true });
      else checks.push({ id: `function ${fn}`, ok: null, reason: "unknown", detail: error ? String(error.message || "").slice(0, 120) : "Unexpected successful response from create guard" });
    } catch (e) { checks.push({ id: `function ${fn}`, ok: null, reason: "unknown", detail: String(e?.message || e).slice(0, 120) }); }
  }
  const missing = checks.filter((c) => c.ok === false);
  const unknown = checks.filter((c) => c.ok === null);
  return {
    ready: missing.length === 0 && unknown.length === 0,
    checks,
    missing: missing.map((c) => ({ id: c.id, migration: c.migration })),
    migrationsToReview: [...new Set(missing.map((c) => c.migration))],
    message: missing.length ? "The database is behind the application: listing saves will fail until the listed migrations are applied (owner-approved, in order)." : unknown.length ? "Some checks could not be completed." : "The listing path schema is present.",
  };
}
