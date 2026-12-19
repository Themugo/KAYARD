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
let escrowRulesStore = { enabled: true, releaseDays: 3, fundingMethods: ["bank_transfer"], minimumAmount: 0, maximumAmount: null };
const saveEscrowReleasePolicy = jest.fn(async (c) => { escrowRulesStore = { ...escrowRulesStore, ...(c.releaseDays !== undefined ? { releaseDays: c.releaseDays } : {}), ...(c.releaseOnBuyerConfirmation !== undefined ? { releaseOnBuyerConfirmation: c.releaseOnBuyerConfirmation } : {}) }; return escrowRulesStore; });
jest.unstable_mockModule("../../services/escrowConfiguration.service.js", () => ({
  getEscrowRules: async () => ({ ...escrowRulesStore }), saveEscrowReleasePolicy,
  getActiveEscrowAccounts: async () => [], saveEscrowAccount: jest.fn(), removeEscrowAccount: jest.fn(),
  getPrimaryEscrowAccount: async () => null, sanitizeEscrowAccount: (a) => a, verifyEscrowFunding: jest.fn(), resolveEscrowCustody: jest.fn(),
}));

const svc = await import("../../services/onboardingPolicy.service.js");
const adminRoutes = (await import("../../routes/adminRoutes.js")).default;
const { mayDecide, INITIAL_DEFAULTS, RESTRICTIVE } = svc;

const ROLES = ["user", "individual_seller", "dealer", "ghost_checker", "moderator", "marketing", "hr", "accounts", "admin", "superadmin", "owner"];
const token = (id) => jwt.sign({ id, tokenVersion: 0 }, SECRET, { expiresIn: "1h" });
ROLES.forEach((role) => {
  users[`u-${role}`] = { _id: `u-${role}`, email: role === "owner" ? "owner@example.test" : `${role}@example.test`, name: role, role: role === "owner" ? "user" : role, status: "approved", emailVerified: true };
});

let server; let base;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes);
  app.use((err, req, res, _next) => res.status(err.statusCode || 500).json({ success: false, message: err.message }));
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));

const call = (method, path, { role, body } = {}) =>
  fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(role ? { authorization: `Bearer ${token(`u-${role}`)}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));


beforeEach(() => { escrowRulesStore = { enabled: true, releaseDays: 3, fundingMethods: ["bank_transfer"], minimumAmount: 0, maximumAmount: null }; saveEscrowReleasePolicy.mockClear(); auditCreate.mockClear(); securityCreate.mockClear(); });

describe("PUT /api/admin/escrow/release-policy", () => {
  const url = "/api/admin/escrow/release-policy";
  test("unauthenticated is refused", async () => { expect((await call("PUT", url, { body: { releaseDays: 5, reason: "owner decision" } })).status).toBe(401); });
  test.each(["user", "dealer", "moderator", "marketing", "hr"])("role %s cannot change it and nothing is saved", async (role) => {
    const r = await call("PUT", url, { role, body: { releaseDays: 5, reason: "owner decision" } });
    expect([401, 403]).toContain(r.status);
    expect(saveEscrowReleasePolicy).not.toHaveBeenCalled();
  });
  test.each([[0], [91], [2.5], ["7"], [null], [-1], [NaN]])("invalid value %p is rejected, not coerced", async (v) => {
    const r = await call("PUT", url, { role: "superadmin", body: { releaseDays: v, reason: "owner decision" } });
    expect([400, 403]).toContain(r.status);
    expect(saveEscrowReleasePolicy).not.toHaveBeenCalled();
  });
  test("a reason is mandatory and unknown fields are refused", async () => {
    expect([400, 403]).toContain((await call("PUT", url, { role: "superadmin", body: { releaseDays: 5 } })).status);
    expect([400, 403]).toContain((await call("PUT", url, { role: "superadmin", body: { releaseDays: 5, reason: "owner decision", rules: {} } })).status);
    expect(saveEscrowReleasePolicy).not.toHaveBeenCalled();
  });
  test("an authorised change persists, is audited with before/after, and is reflected by the shared resolver", async () => {
    const r = await call("PUT", url, { role: "superadmin", body: { releaseDays: 10, reason: "owner confirmed 10 days" } });
    expect(r.status).toBe(200);
    expect(saveEscrowReleasePolicy).toHaveBeenCalledWith(expect.objectContaining({ releaseDays: 10 }));
    expect(r.body.data).toMatchObject({ releaseDays: 10, source: "persisted" });
    const rec = securityCreate.mock.calls.map((c) => c[0]).find((x) => x.action === "escrow_release_policy_changed");
    expect(rec).toBeTruthy();
    const details = rec.details;
    expect(details.before.releaseDays).toBe(3);
    expect(details.after.releaseDays).toBe(10);
    expect(details.reason).toBe("owner confirmed 10 days");
    expect(details.appliesTo).toMatch(/new escrows only/);
  });

  test("the owner can switch release-on-buyer-confirmation on: persisted, audited before/after, other rules untouched", async () => {
    const r = await call("PUT", url, { role: "superadmin", body: { releaseOnBuyerConfirmation: true, reason: "owner decision: release when buyer confirms" } });
    expect(r.status).toBe(200);
    expect(saveEscrowReleasePolicy).toHaveBeenCalledWith(expect.objectContaining({ releaseOnBuyerConfirmation: true }));
    expect(r.body.data).toMatchObject({ releaseOnBuyerConfirmation: true, releaseDays: 3 });
    const rec = securityCreate.mock.calls.map((c) => c[0]).find((x) => x.action === "escrow_release_policy_changed");
    expect(rec.details.before.releaseOnBuyerConfirmation).toBe(false);
    expect(rec.details.after.releaseOnBuyerConfirmation).toBe(true);
  });
  test("a non-boolean switch value is refused and nothing is saved", async () => {
    const r = await call("PUT", url, { role: "superadmin", body: { releaseOnBuyerConfirmation: "yes", reason: "owner decision" } });
    expect(r.status).toBe(400);
    expect(saveEscrowReleasePolicy).not.toHaveBeenCalled();
  });
});
