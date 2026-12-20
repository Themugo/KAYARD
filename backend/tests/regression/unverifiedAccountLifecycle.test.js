import fs from "fs";
import path from "path";
import { jest } from "@jest/globals";
import {
  resolveTtlHours, withVerifiedOnly, verifiedAccountsFilter, NON_PURGEABLE_ROLES, PURGEABLE_ROLES, BOUNCE_EVENTS,
  runUnverifiedSweep, purgeUnverifiedAccount, markEmailBounced, listUnverifiedAccounts,
} from "../../services/unverifiedAccountLifecycle.service.js";

const root = path.resolve(process.cwd(), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const fake = (data, error = null) => { const calls = []; return { calls, rpc: async (n, a) => { calls.push([n, a]); return { data, error }; } }; };

describe("unverified account lifecycle", () => {
  test("ttl defaults to 6h and never goes below 1h", () => {
    expect(resolveTtlHours(undefined)).toBe(6);
    expect(resolveTtlHours("0")).toBe(6);
    expect(resolveTtlHours("abc")).toBe(6);
    expect(resolveTtlHours("12")).toBe(12);
    expect(resolveTtlHours("1")).toBe(1);
  });
  test("staff and public roles are disjoint and cover every role", () => {
    const all = ["user","dealer","ghost_checker","moderator","ad_manager","marketing","escrow_officer","technical_support","hr","accounts","admin","superadmin"];
    expect(NON_PURGEABLE_ROLES.filter((r) => PURGEABLE_ROLES.includes(r))).toEqual([]);
    for (const r of all) expect(PURGEABLE_ROLES.includes(r) || NON_PURGEABLE_ROLES.includes(r)).toBe(true);
    for (const r of ["admin", "superadmin", "moderator"]) expect(PURGEABLE_ROLES).not.toContain(r);
  });
  test("count filter keeps verified users and every staff account", () => {
    expect(withVerifiedOnly({ role: "dealer" })).toEqual({ role: "dealer", ...verifiedAccountsFilter() });
    expect(() => withVerifiedOnly({ $or: [] })).toThrow();
  });
  test("only hard failures count as bounces", () => {
    expect(BOUNCE_EVENTS.has("hardbounce")).toBe(true);
    expect(BOUNCE_EVENTS.has("softbounce")).toBe(false);
    expect(BOUNCE_EVENTS.has("delivered")).toBe(false);
  });
  test("sweep, purge, list and bounce call the database functions", async () => {
    const c = fake({ purged: 2, skipped: 0 });
    expect((await runUnverifiedSweep({ ttlHours: 6, client: c })).purged).toBe(2);
    expect(c.calls[0]).toEqual(["kayard_purge_expired_unverified_accounts", { p_ttl_hours: 6, p_limit: 200 }]);
    await purgeUnverifiedAccount("u1", { actorId: "a1", client: c });
    expect(c.calls[1][0]).toBe("kayard_purge_unverified_account");
    await listUnverifiedAccounts({ client: c });
    expect(await markEmailBounced("x@y.z", "hardbounce", fake(1))).toBe(1);
    expect(await markEmailBounced("", "x", c)).toBe(0);
  });
  test("a missing function surfaces as an error (route answers 503, not a fake empty list)", async () => {
    await expect(runUnverifiedSweep({ client: fake(null, { code: "PGRST202", message: "missing" }) })).rejects.toThrow("missing");
  });
  test("migration only deletes through guarded functions and is service_role only", () => {
    const m = read("supabase/migrations/20261214100000_unverified_account_lifecycle.sql");
    expect(m).toMatch(/coalesce\(email_verified,false\) = false|coalesce\(u\.email_verified,false\)/);
    expect(m).toMatch(/role NOT IN \('user','dealer'\)/);
    expect(m).toMatch(/REVOKE ALL ON FUNCTION[\s\S]*FROM PUBLIC, anon, authenticated/);
    expect(m).toMatch(/GRANT EXECUTE ON FUNCTION[\s\S]*TO service_role/);
    expect(m).not.toMatch(/DISABLE ROW LEVEL SECURITY/i);
    expect(fs.existsSync(path.join(root, "supabase/rollbacks/20261214100000_unverified_account_lifecycle.down.sql"))).toBe(true);
  });
  test("wiring: cron started, webhook marks bounces, admin counts exclude unverified", () => {
    expect(read("backend/server.js")).toMatch(/startUnverifiedAccountCron\(\)/);
    expect(read("backend/routes/communicationWebhookRoutes.js")).toMatch(/markEmailBounced/);
    const a = read("backend/routes/adminRoutes.js");
    expect(a).toMatch(/totalUsers \(unverified signups/);
    expect(a).toMatch(/"\/unverified-accounts\/:id"/);
  });
});
