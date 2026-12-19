// Owner decision 2: dealer_application_review and dealer_application_approve are separate, individually assigned permissions.
// Drives the REAL routes/verificationRoutes.js with the REAL protect middleware and REAL decision-authority middleware over HTTP.
// Only persistence (User/Session models) and the controller side effects are faked.
import { describe, test, expect, beforeAll, afterAll, beforeEach, jest } from "@jest/globals";
import http from "http";
import jwt from "jsonwebtoken";
import express from "express";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-key-32-chars-minimum-x";
process.env.NODE_ENV = "test";
process.env.WEBHOIST_EMAIL = "owner@example.test";
delete process.env.WEBHOIST_EMAILS;
const SECRET = process.env.JWT_SECRET;

const chain = (value) => { const q = { select: jest.fn(() => q), lean: jest.fn(() => q), catch: jest.fn(() => q), then: (res, rej) => Promise.resolve(value).then(res, rej) }; return q; };
const users = {};
jest.unstable_mockModule("../../models/User.js", () => ({ default: { findById: jest.fn((id) => chain(users[id] || null)), findByIdAndUpdate: jest.fn(() => chain({})), findOne: jest.fn(() => chain(null)) } }));
jest.unstable_mockModule("../../models/UserAuth.js", () => ({ default: { findOne: jest.fn(() => chain({ tokenVersion: 0 })) } }));
jest.unstable_mockModule("../../models/RefreshToken.js", () => ({ default: { findActiveSessionById: jest.fn(async () => ({})) } }));
const securityCreate = jest.fn(async () => ({}));
jest.unstable_mockModule("../../models/SecurityLog.js", () => ({ default: { create: securityCreate } }));
jest.unstable_mockModule("../../models/AuditLog.js", () => ({ default: { create: jest.fn(async () => ({})) } }));
jest.unstable_mockModule("../../middleware/idempotency.js", () => ({ idempotencyCheck: (r, s, n) => n() }));
jest.unstable_mockModule("../../db/index.js", () => ({ findById: jest.fn(async () => ({ id: "v1", verificationStatus: "pending" })), findOne: jest.fn(async () => null), findAll: jest.fn(async () => []), create: jest.fn(async () => ({})), update: jest.fn(async () => ({})), remove: jest.fn(async () => ({})) }));
jest.unstable_mockModule("../../services/dealerSuspensionRequest.service.js", () => ({ submitRequest: jest.fn(), listRequests: jest.fn(), cancelRequest: jest.fn(), decideRequest: jest.fn() }));
const effects = { approve: jest.fn(), reject: jest.fn(), requestInfo: jest.fn(), list: jest.fn(), get: jest.fn() };
const ok = (fn) => async (req, res) => { fn(req.user.id); res.json({ success: true }); };
jest.unstable_mockModule("../../controllers/verificationController.js", () => ({
  submitVerification: jest.fn(), getVerificationStatus: jest.fn(), requestPhoneVerification: jest.fn(), verifyOTP: jest.fn(), applyVerificationTransition: jest.fn(),
  getAllVerifications: ok(effects.list), getVerificationById: ok(effects.get),
  approveVerification: ok(effects.approve), rejectVerification: ok(effects.reject), requestMoreInformation: ok(effects.requestInfo),
  suspendDealer: jest.fn(), reinstateDealer: jest.fn(), SUSPEND_MESSAGE: "", REINSTATE_MESSAGE: "",
}));

const onboarding = await import("../../services/onboardingPolicy.service.js");
const roles = await import("../../config/roles.js");
let router;
try { router = (await import("../../routes/verificationRoutes.js")).default; } catch (e) { throw e; }

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mk = (n, role, extra = {}) => { users[U(n)] = { _id: U(n), id: U(n), email: `${role}${n}@example.test`, name: `${role}${n}`, role, status: "approved", emailVerified: true, grantedPermissions: [], revokedPermissions: [], ...extra }; return U(n); };
const ids = {
  owner: mk(1, "user", { email: "owner@example.test" }),
  admin: mk(2, "admin"),
  adminReview: mk(3, "admin", { grantedPermissions: [roles.PERM.DEALER_APPLICATION_REVIEW] }),
  adminApprove: mk(4, "admin", { grantedPermissions: [roles.PERM.DEALER_APPLICATION_APPROVE] }),
  adminBoth: mk(5, "admin", { grantedPermissions: [roles.PERM.DEALER_APPLICATION_REVIEW, roles.PERM.DEALER_APPLICATION_APPROVE] }),
  moderator: mk(6, "moderator"),
  moderatorApprove: mk(7, "moderator", { grantedPermissions: [roles.PERM.DEALER_APPLICATION_APPROVE] }),
  superadmin: mk(8, "superadmin"),
  dealer: mk(9, "dealer"),
  user: mk(10, "user"),
  adminApproveUnverified: mk(11, "admin", { emailVerified: false, grantedPermissions: [roles.PERM.DEALER_APPLICATION_APPROVE] }),
  adminRevoked: mk(12, "admin", { grantedPermissions: [roles.PERM.DEALER_APPLICATION_APPROVE], revokedPermissions: [roles.PERM.DEALER_APPLICATION_APPROVE] }),
};
const token = (id) => jwt.sign({ id, tokenVersion: 0 }, SECRET, { expiresIn: "1h" });
let server; let base;
beforeAll(async () => {
  const app = express(); app.use(express.json()); app.use("/api/verification", router);
  app.use((err, req, res, _n) => res.status(err.statusCode || 500).json({ success: false, message: err.message }));
  server = http.createServer(app); await new Promise((r) => server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => { Object.values(effects).forEach((f) => f.mockClear()); securityCreate.mockClear(); onboarding.invalidateOnboardingPolicyCache(); onboarding.__setOnboardingPolicyForTests({}); });

const call = (who, action) => {
  const t = who ? { authorization: `Bearer ${token(ids[who])}` } : {};
  const url = (p) => `${base}/api/verification${p}`;
  const post = (p, body) => fetch(url(p), { method: "POST", headers: { "content-type": "application/json", ...t }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
  const get = (p) => fetch(url(p), { headers: t }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
  const V = U(500);
  return { approve: () => post(`/admin/${V}/approve`, { adminNotes: "documents verified" }), reject: () => post(`/admin/${V}/reject`, { rejectionReason: "documents do not match the business" }),
    requestInfo: () => post(`/admin/${V}/request-info`, { message: "please upload your licence" }), list: () => get("/admin/all"), get: () => get(`/admin/${V}`) }[action]();
};
const REVIEW = ["requestInfo", "list", "get"]; const DECIDE = ["approve", "reject"];

describe("nobody holds either permission by default", () => {
  test.each(["admin", "moderator", "superadmin", "dealer", "user"])("%s with no grant is denied every review and decision route", async (who) => {
    for (const a of [...REVIEW, ...DECIDE]) expect([401, 403]).toContain((await call(who, a)).status);
    expect(Object.values(effects).every((f) => f.mock.calls.length === 0)).toBe(true);
  });
  test("no role carries either permission by default, and superadmin never holds them implicitly", () => {
    for (const perms of Object.values(roles.ROLE_PERMISSIONS)) {
      expect(perms).not.toContain(roles.PERM.DEALER_APPLICATION_REVIEW);
      expect(perms).not.toContain(roles.PERM.DEALER_APPLICATION_APPROVE);
    }
    expect(roles.getEffectivePermissions({ role: "superadmin" })).not.toContain(roles.PERM.DEALER_APPLICATION_APPROVE);
    expect(roles.getEffectivePermissions({ role: "superadmin" })).not.toContain(roles.PERM.DEALER_APPLICATION_REVIEW);
  });
  test("unauthenticated requests are refused", async () => { expect((await call(null, "approve")).status).toBe(401); });
});

describe("the platform owner retains ultimate authority", () => {
  test.each([...REVIEW, ...DECIDE])("owner may %s", async (a) => { expect((await call("owner", a)).status).toBe(200); });
  test("owner authority needs a verified email", async () => {
    users[ids.owner].emailVerified = false;
    expect([401, 403]).toContain((await call("owner", "approve")).status);
    users[ids.owner].emailVerified = true;
  });
});

describe("review and approval are independent", () => {
  test.each(REVIEW)("review holder may %s", async (a) => { expect((await call("adminReview", a)).status).toBe(200); });
  test.each(DECIDE)("review holder may NOT %s", async (a) => { expect((await call("adminReview", a)).status).toBe(403); expect(effects[a].mock.calls).toHaveLength(0); });
  test.each(DECIDE)("approve holder may %s", async (a) => { expect((await call("adminApprove", a)).status).toBe(200); });
  test.each(REVIEW)("approve holder does NOT gain review (%s)", async (a) => { expect((await call("adminApprove", a)).status).toBe(403); });
  test.each([...REVIEW, ...DECIDE])("a holder of both may %s", async (a) => { expect((await call("adminBoth", a)).status).toBe(200); });
  test("a moderator is denied until explicitly granted; with the grant they may decide but not review", async () => {
    expect((await call("moderator", "approve")).status).toBe(403);
    expect((await call("moderatorApprove", "approve")).status).toBe(200);
    expect((await call("moderatorApprove", "list")).status).toBe(403);
  });
  test("the delegation grants no other authority (no listing, user or finance control)", () => {
    const eff = roles.getEffectivePermissions({ role: "admin", grantedPermissions: [roles.PERM.DEALER_APPLICATION_REVIEW, roles.PERM.DEALER_APPLICATION_APPROVE], revokedPermissions: [] });
    expect(eff.filter((p) => !roles.DELEGATED_ONLY_PERMISSIONS.includes(p))).toEqual(roles.getEffectivePermissions({ role: "admin", grantedPermissions: [], revokedPermissions: [] }));
  });
});

describe("revocation and fail-closed behaviour", () => {
  test("revocation takes effect on the very next request", async () => {
    expect((await call("adminApprove", "approve")).status).toBe(200);
    users[ids.adminApprove].grantedPermissions = [];
    expect((await call("adminApprove", "approve")).status).toBe(403);
    users[ids.adminApprove].grantedPermissions = [roles.PERM.DEALER_APPLICATION_APPROVE];
  });
  test("a per-user revoke overrides the grant", async () => { expect((await call("adminRevoked", "approve")).status).toBe(403); });
  test("a delegate with an unverified email is denied", async () => { expect([401, 403]).toContain((await call("adminApproveUnverified", "approve")).status); });
  test("when the policy store cannot be trusted, only the owner may decide", async () => {
    onboarding.__setOnboardingPolicyForTests({}, "unavailable");
    expect((await call("adminApprove", "approve")).status).toBe(403);
    expect((await call("owner", "approve")).status).toBe(200);
  });
  test("the old dealerDecisionAuthority=admins setting no longer lets every admin approve", async () => {
    onboarding.__setOnboardingPolicyForTests({ dealerDecisionAuthority: "admins" });
    expect((await call("admin", "approve")).status).toBe(403);
    expect((await call("superadmin", "approve")).status).toBe(403);
  });
});

describe("decisions are recorded with a reason", () => {
  test("approving without a reason is refused before any effect", async () => {
    const r = await fetch(`${base}/api/verification/admin/${U(500)}/approve`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token(ids.adminApprove)}` }, body: JSON.stringify({}) });
    expect(r.status).toBe(400);
    expect(effects.approve).not.toHaveBeenCalled();
  });
  test("rejecting without a specific reason is refused", async () => {
    const r = await fetch(`${base}/api/verification/admin/${U(500)}/reject`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token(ids.adminApprove)}` }, body: JSON.stringify({ rejectionReason: "no" }) });
    expect(r.status).toBe(400);
    expect(effects.reject).not.toHaveBeenCalled();
  });
  test("an approval is audited with the actor, action, target and reason", async () => {
    await call("adminApprove", "approve");
    const rec = securityCreate.mock.calls.map((c) => c[0]).find((x) => x.action === "verification_approve");
    expect(rec).toMatchObject({ actor: ids.adminApprove, targetModel: "DealerVerification" });
    expect(rec.details.adminNotes).toBe("documents verified");
  });
});

describe("the permissions are assignable only through the owner-controlled catalogue", () => {
  test("both are in the assignable catalogue with labels, and FULL_ACCESS is still not", () => {
    for (const p of [roles.PERM.DEALER_APPLICATION_REVIEW, roles.PERM.DEALER_APPLICATION_APPROVE]) {
      expect(roles.ASSIGNABLE_PERMISSIONS).toContain(p);
      expect(roles.PERM_LABELS[p].label).toBeTruthy();
    }
    expect(roles.ASSIGNABLE_PERMISSIONS).not.toContain(roles.PERM.FULL_ACCESS);
  });
});
