import { describe, test, expect, beforeAll, afterAll, jest } from "@jest/globals";
import express from "express";
import http from "http";
process.env.NODE_ENV = "test";
const authState = { user: null };
jest.unstable_mockModule("../../middleware/auth.js", () => ({
  allowRoles: (...roles) => (req, res, next) => (authState.user && roles.includes(authState.user.role) ? next() : res.status(403).json({ success: false })),
}));
jest.unstable_mockModule("../../services/adminGovernance.service.js", () => ({ listBusinesses: jest.fn(), getBusiness: jest.fn(), governanceOverview: jest.fn(), privilegedAccounts: jest.fn(), governanceAudit: jest.fn(), securitySignals: jest.fn() }));
const onboarding = await import("../../services/onboardingPolicy.service.js");
const { POLICY_REGISTRY, POLICY_STATUS } = await import("../../services/policyRegistry.service.js");
const router = (await import("../../routes/adminGovernanceRoutes.js")).default;

let server, base;
beforeAll(async () => {
  onboarding.__setOnboardingPolicyForTests({});
  const app = express(); app.use("/", router);
  server = http.createServer(app); await new Promise((r) => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));
const get = async (role) => { authState.user = role ? { role } : null; const r = await fetch(`${base}/policies/enforcement-status`); return { status: r.status, body: await r.json().catch(() => ({})) }; };

describe("policy registry", () => {
  test("keys are unique and statuses come from the fixed vocabulary", () => {
    const keys = POLICY_REGISTRY.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const p of POLICY_REGISTRY) expect(Object.values(POLICY_STATUS)).toContain(p.status);
  });
  test("nothing is marked enforced without naming where it is enforced", () => {
    for (const p of POLICY_REGISTRY.filter((x) => x.status === POLICY_STATUS.ACTIVE)) expect(p.enforcedBy.length).toBeGreaterThan(0);
  });
  test("unavailable/unenforced policies never claim an enforcer", () => {
    for (const p of POLICY_REGISTRY.filter((x) => [POLICY_STATUS.UNAVAILABLE, POLICY_STATUS.NOT_ENFORCED].includes(x.status))) expect(p.enforcedBy).toEqual([]);
  });
  test("superadmin gets the projection with live onboarding values", async () => {
    const r = await get("superadmin");
    expect(r.status).toBe(200);
    expect(r.body.live.onboarding.values.dealerOnboardingMode).toBeDefined();
    expect(r.body.counts.active_enforced).toBeGreaterThan(0);
  });
  test.each(["admin", "dealer", "user", null])("role %s is denied", async (role) => {
    expect((await get(role)).status).toBe(403);
  });
});
