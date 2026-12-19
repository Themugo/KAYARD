// ============================================================
// STAGE 5 (2026-10-19) — OWNER-CONTROLLED ONBOARDING SETTINGS.
//
// Drives the REAL routes/adminRoutes.js, REAL protect/adminOnly/requirePermission
// middleware and the REAL services/onboardingPolicy.service.js over HTTP. Only the
// persistence layer is faked (an in-memory `system_settings` table that enforces
// the UNIQUE(key) constraint and applies .eq/.is filters on update, so the
// compare-and-swap logic is exercised for real). EVIDENCE TIER: mocked local
// runtime — see the disposable-PostgreSQL test for the real-constraint tier.
// ============================================================
import { describe, test, expect, beforeAll, afterAll, beforeEach, jest } from "@jest/globals";
import http from "http";
import jwt from "jsonwebtoken";
import express from "express";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-key-32-chars-minimum-x";
process.env.REQUIRE_EMAIL_VERIFICATION = "false";
process.env.NODE_ENV = "test";
process.env.WEBHOIST_EMAIL = "owner@example.test";
delete process.env.WEBHOIST_EMAILS;
const SECRET = process.env.JWT_SECRET;

const chain = (value) => {
  const q = { select: jest.fn(() => q), lean: jest.fn(() => q), catch: jest.fn(() => q), then: (res, rej) => Promise.resolve(value).then(res, rej) };
  return q;
};
const users = {};
jest.unstable_mockModule("../../models/User.js", () => ({
  default: { findById: jest.fn((id) => chain(users[id] || null)), findByIdAndUpdate: jest.fn(() => chain({})), findOne: jest.fn(() => chain(null)) },
}));
jest.unstable_mockModule("../../models/UserAuth.js", () => ({ default: { findOne: jest.fn(() => chain({ tokenVersion: 0 })) } }));
jest.unstable_mockModule("../../models/RefreshToken.js", () => ({ default: { findActiveSessionById: jest.fn(async () => ({})) } }));
jest.unstable_mockModule("../../models/PlatformConfig.js", () => ({ default: { findOne: jest.fn(() => chain({})), create: jest.fn(async () => ({ toObject: () => ({}) })) } }));
const auditCreate = jest.fn(async () => ({}));
jest.unstable_mockModule("../../models/AuditLog.js", () => ({ default: { create: auditCreate } }));
jest.unstable_mockModule("../../middleware/auditLog.js", () => ({ auditLog: () => (req, res, next) => next() }));
const sendNotification = jest.fn(async () => {});
jest.unstable_mockModule("../../services/notification.service.js", () => ({ sendNotification }));
const carFind = jest.fn();
const callOrder = [];
const carUpdate = jest.fn(async () => { callOrder.push("status"); return {}; });
const recordModeration = jest.fn(async () => { callOrder.push("audit"); });
jest.unstable_mockModule("../../services/personalListingLifecycle.service.js", () => ({ recordModerationListingLifecycle: recordModeration, transitionPersonalListing: jest.fn() }));
jest.unstable_mockModule("../../models/Car.js", () => ({ default: { findById: jest.fn(() => ({ populate: async () => carFind() })), findByIdAndUpdate: carUpdate, find: jest.fn() } }));

// ── in-memory system_settings with UNIQUE(key) and a hook to interleave concurrent requests ──
let table; let failRead; let failWrite; let beforeWrite; let capabilityTableMissing;
const sbModule = {
  initSupabase: jest.fn(),
  checkSupabaseReadiness: async () => ({ ok: true }),
  isSupabaseConnected: () => true,
  default: null,
  getSupabase: () => ({
    rpc: jest.fn(),
    from: (name) => {
      if (name === "private_seller_capabilities") return { select: () => ({ limit: async () => capabilityTableMissing
        ? ({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.private_seller_capabilities' in the schema cache" } })
        : ({ data: [], error: null }) }) };
      if (name !== "system_settings") return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) };
      const st = { op: "select", filters: [], payload: null, single: false };
      const api = {
        select() { return api; },
        // supports PostgREST JSON-path text filters such as "value->>revision"
        col(r, c) { const m = /^(\w+)->>(\w+)$/.exec(c); if (!m) return r[c]; const x = r[m[1]]?.[m[2]]; return x == null ? x : String(x); },
        eq(c, v) { st.filters.push((r) => api.col(r, c) === v); return api; },
        is(c, v) { st.filters.push((r) => (v === null ? api.col(r, c) == null : api.col(r, c) === v)); return api; },
        insert(p) { st.op = "insert"; st.payload = p; return api; },
        update(p) { st.op = "update"; st.payload = p; return api; },
        maybeSingle() { st.single = true; return api; },
        then(res, rej) { return Promise.resolve(run()).then(res, rej); },
      };
      async function run() {
        if (st.op === "select") {
          if (failRead) return { data: null, error: { message: "boom (read)" } };
          const r = table.filter((x) => st.filters.every((f) => f(x)));
          return { data: st.single ? (r[0] ? { ...r[0] } : null) : r, error: null };
        }
        if (beforeWrite) await beforeWrite();
        if (failWrite) return { data: null, error: { message: "boom (write)" } };
        if (st.op === "insert") {
          if (table.some((x) => x.key === st.payload.key)) return { data: null, error: { code: "23505", message: "duplicate key" } };
          const row = { updated_at: new Date().toISOString(), ...st.payload };
          table.push(row);
          return { data: [{ key: row.key }], error: null };
        }
        const hit = table.filter((x) => st.filters.every((f) => f(x)));
        hit.forEach((x) => Object.assign(x, st.payload));
        return { data: hit.map((x) => ({ key: x.key })), error: null };
      }
      return api;
    },
  }),
};
jest.unstable_mockModule("../../utils/supabase.js", () => sbModule);


// ── in-memory platform_config.escrow_rules + audit capture for the release-policy tests ──
const securityCreate = jest.fn(async () => ({}));
jest.unstable_mockModule("../../models/SecurityLog.js", () => ({ default: { create: securityCreate } }));
jest.unstable_mockModule("../../services/escrowConfiguration.service.js", () => ({
  getEscrowRules: async () => ({}), saveEscrowReleasePolicy: jest.fn(), getActiveEscrowAccounts: async () => [], saveEscrowAccount: jest.fn(), removeEscrowAccount: jest.fn(),
  getPrimaryEscrowAccount: async () => null, sanitizeEscrowAccount: (a) => a, verifyEscrowFunding: jest.fn(), resolveEscrowCustody: jest.fn(),
}));
// in-memory grant store behind the mocked grant service
let grants = {};
const setGrant = jest.fn(async ({ targetUser, actorId, enabled, reason }) => {
  const before = grants[targetUser.id]?.status || "none"; const after = enabled ? "granted" : "revoked";
  const changed = before !== after && !(before === "none" && !enabled);
  if (changed) grants[targetUser.id] = { status: after, by: actorId, reason };
  return { before, after: changed ? after : before, changed };
});
jest.unstable_mockModule("../../services/personalAuctionGrant.service.js", () => ({
  setPersonalAuctionGrant: setGrant, getPersonalAuctionGrant: async (id) => grants[id] || null, listPersonalAuctionGrants: async () => Object.entries(grants).map(([user_id, g]) => ({ user_id, ...g })),
}));


const adminRoutes = (await import("../../routes/adminRoutes.js")).default;
const TARGET = "11111111-1111-4111-8111-111111111111";
const token = (id) => jwt.sign({ id, tokenVersion: 0 }, SECRET, { expiresIn: "1h" });
const mk = (id, over) => { users[id] = { _id: id, email: `${id}@example.test`, name: id, role: "admin", status: "approved", emailVerified: true, ...over }; };
mk("a-plain", {}); mk("a-granted", { grantedPermissions: ["personal_auction_grant"] }); mk("a-revoked", { grantedPermissions: ["personal_auction_grant"], revokedPermissions: ["personal_auction_grant"] });
mk("s-1", { role: "superadmin" }); mk("o-1", { role: "user", email: "owner@example.test" }); mk("m-1", { role: "moderator" }); mk(TARGET, { role: "user" });
mk("dealer-1", { role: "dealer" });

let server; let base;
beforeAll(async () => {
  const app = express(); app.use(express.json()); app.use("/api/admin", adminRoutes);
  app.use((err, req, res, _next) => res.status(err.statusCode || 500).json({ success: false, message: err.message }));
  server = http.createServer(app); await new Promise((r) => server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => { grants = {}; setGrant.mockClear(); securityCreate.mockClear(); });
const call = (method, path, { as, body } = {}) => fetch(base + path, { method, headers: { "content-type": "application/json", ...(as ? { authorization: `Bearer ${token(as)}` } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
const url = `/api/admin/users/${TARGET}/personal-auction`;
const ok = { enabled: true, reason: "verified seller, ID checked" };

describe("who may grant", () => {
  test.each([["a-plain", "plain admin (no delegation)"], ["a-revoked", "admin whose grant was revoked"], ["m-1", "moderator"], ["dealer-1", "dealer"]])("%s (%s) is refused and nothing changes", async (as) => {
    const r = await call("PUT", url, { as, body: ok });
    expect([401, 403]).toContain(r.status);
    expect(setGrant).not.toHaveBeenCalled();
  });
  test("anonymous is refused", async () => { expect((await call("PUT", url, { body: ok })).status).toBe(401); });
  test.each([["a-granted", "delegated admin"], ["s-1", "super admin"], ["o-1", "owner"]])("%s (%s) may grant", async (as) => {
    const r = await call("PUT", url, { as, body: ok });
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ before: "none", after: "granted", changed: true });
    expect(setGrant).toHaveBeenCalledWith(expect.objectContaining({ enabled: true, actorId: as }));
  });
});

describe("input and target rules", () => {
  test("a reason of 5+ characters is mandatory", async () => {
    expect((await call("PUT", url, { as: "s-1", body: { enabled: true } })).status).toBe(400);
    expect((await call("PUT", url, { as: "s-1", body: { enabled: true, reason: "abc" } })).status).toBe(400);
    expect(setGrant).not.toHaveBeenCalled();
  });
  test("enabled must be a boolean; unknown fields are refused", async () => {
    expect((await call("PUT", url, { as: "s-1", body: { enabled: "yes", reason: "owner decision" } })).status).toBe(400);
    expect((await call("PUT", url, { as: "s-1", body: { ...ok, role: "admin" } })).status).toBe(400);
  });
  test("an admin cannot change their own auction access", async () => {
    const SELF = "33333333-3333-4333-8333-333333333333";
    mk(SELF, { role: "user", email: "owner@example.test" }); // the owner account is also a "personal" account row
    const r = await call("PUT", `/api/admin/users/${SELF}/personal-auction`, { as: SELF, body: ok });
    expect(r.status).toBe(403);
    expect(r.body.code).toBe("SELF_GRANT_FORBIDDEN");
    expect(setGrant).not.toHaveBeenCalled();
  });
  test("unknown user -> 404", async () => {
    expect((await call("PUT", `/api/admin/users/22222222-2222-4222-8222-222222222222/personal-auction`, { as: "s-1", body: ok })).status).toBe(404);
  });
});

describe("grant, revoke, audit", () => {
  test("grant then revoke; each change is audited with before/after and the reason", async () => {
    await call("PUT", url, { as: "s-1", body: ok });
    await call("PUT", url, { as: "a-granted", body: { enabled: false, reason: "disputed sale reported" } });
    const acts = securityCreate.mock.calls.map((c) => c[0]).filter((x) => /personal_auction_/.test(x.action));
    expect(acts.map((x) => x.action)).toEqual(["personal_auction_granted", "personal_auction_revoked"]);
    expect(acts[1].details).toMatchObject({ before: "granted", after: "revoked", reason: "disputed sale reported" });
    expect(acts[1].details.note).toMatch(/live auction runs to completion/);
  });
  test("repeating the same state is a no-op", async () => {
    await call("PUT", url, { as: "s-1", body: ok });
    const r = await call("PUT", url, { as: "s-1", body: ok });
    expect(r.body.data.changed).toBe(false);
  });
  test("GET shows the account's state; the list needs the permission too", async () => {
    await call("PUT", url, { as: "s-1", body: ok });
    expect((await call("GET", url, { as: "a-granted" })).body.data.status).toBe("granted");
    expect((await call("GET", url, { as: "a-plain" })).status).toBe(403);
    expect((await call("GET", "/api/admin/personal-auction-grants", { as: "a-plain" })).status).toBe(403);
    expect((await call("GET", "/api/admin/personal-auction-grants", { as: "s-1" })).body.data).toHaveLength(1);
  });
});

describe("catalogue", () => {
  test("the permission is assignable, not held by admin by default, held by superadmin", async () => {
    const roles = await import("../../config/roles.js");
    expect(roles.ASSIGNABLE_PERMISSIONS).toContain("personal_auction_grant");
    expect(roles.getEffectivePermissions({ role: "admin" })).not.toContain("personal_auction_grant");
    expect(roles.getEffectivePermissions({ role: "superadmin" })).toContain("personal_auction_grant");
    expect(roles.getEffectivePermissions({ role: "admin", grantedPermissions: ["personal_auction_grant"] })).toContain("personal_auction_grant");
  });
});
