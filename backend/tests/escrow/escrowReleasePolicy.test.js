// Owner decision 1: one escrow release policy, resolved identically by every consumer; terms recorded per escrow.
import { describe, test, expect, jest, beforeEach } from "@jest/globals";

let rules = { enabled: true, fundingMethods: ["bank_transfer"], releaseDays: 10, minimumAmount: 0, maximumAmount: null };
jest.unstable_mockModule("../../services/escrowConfiguration.service.js", () => ({
  getEscrowRules: async () => ({ ...rules }), getPrimaryEscrowAccount: async () => ({ id: "a" }), sanitizeEscrowAccount: (a) => a, verifyEscrowFunding: jest.fn(),
  resolveEscrowCustody: async () => ({ custodianAccount: "acct-1", fundingMethod: "bank_transfer" }),
}));
jest.unstable_mockModule("../../middleware/auth.js", () => ({ protect: (r, s, n) => n(), adminOnly: (r, s, n) => n() }));
const fns = (names) => Object.fromEntries(names.map((n) => [n, jest.fn()]));
jest.unstable_mockModule("../../controllers/escrowController.js", () => fns(["getAllEscrows", "getUserEscrows", "getEscrowById", "getEscrowState", "releaseEscrow", "refundEscrow", "confirmVehicleHandler", "confirmDelivery", "requestRelease", "disputeEscrow", "closeEscrowHandler", "completeEscrowRefund"]));
jest.unstable_mockModule("../../controllers/escrowOperationsController.js", () => fns(["getEscrowOperationsDashboard", "getEscrowOperationsCase", "runEscrowReconciliation", "runEscrowAnomalyScan", "initiateEscrowPayout"]));
jest.unstable_mockModule("../../middleware/idempotency.js", () => ({ idempotencyCheck: (r, s, n) => n() }));
jest.unstable_mockModule("../../middleware/rateLimiter.js", () => ({ createLimiter: (r, s, n) => n() }));
const store = {};
const created = [];
jest.unstable_mockModule("../../db/index.js", () => ({
  findById: jest.fn(async (t, id) => store[id] || null), findAll: jest.fn(async () => Object.values(store)), findOne: jest.fn(async () => ({ id: "x", title: "Car" })),
  create: jest.fn(async (t, d) => { created.push({ t, d }); return { id: "new", ...d }; }), update: jest.fn(async () => ({})),
}));
jest.unstable_mockModule("../../services/escrowStateMachine.js", () => ({ STATES: { PENDING: "pending", FUNDED: "funded", VEHICLE_CONFIRMED: "vehicle_confirmed", DELIVERED: "delivered" }, validateTransition: jest.fn() }));
jest.unstable_mockModule("../../utils/atomicTransactions.js", () => ({ atomicTransitionEscrow: jest.fn(), atomicVerifyEscrowFunding: jest.fn() }));
jest.unstable_mockModule("../../services/ledgerService.js", () => ({ recordEscrowDeposit: jest.fn() }));
jest.unstable_mockModule("../../services/marketplaceFulfilment.service.js", () => ({ syncPurchaseOutcomeFromEscrow: jest.fn() }));
jest.unstable_mockModule("../../utils/logger.js", () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));

const pure = await import("../../utils/escrowReleaseTerms.js");
const svc = await import("../../services/escrowReleasePolicy.service.js");
const { default: router } = await import("../../routes/escrowRoutes.js");
const { createEscrow } = await import("../../services/escrow.service.js");

const layer = (p) => router.stack.find((l) => l.route?.path === p && l.route.methods.get);
const run = async (path, req = {}) => { const res = { body: null, set() { return this; }, json(b) { this.body = b; return this; }, status() { return this; } }; const stack = layer(path).route.stack; await stack[stack.length - 1].handle(req, res, (e) => { if (e) throw e; }); await new Promise((r) => setTimeout(r, 5)); return res.body; };

beforeEach(() => { rules = { enabled: true, fundingMethods: ["bank_transfer"], releaseDays: 10, minimumAmount: 0, maximumAmount: null }; created.length = 0; delete process.env.ESCROW_AUTO_RELEASE_DAYS; for (const k of Object.keys(store)) delete store[k]; });

describe("computeReleasePolicy authority order", () => {
  test("persisted policy beats the environment", () => {
    expect(pure.computeReleasePolicy({ releaseDays: 10 }, { ESCROW_AUTO_RELEASE_DAYS: "7" })).toMatchObject({ releaseDays: 10, source: "persisted", requiresOwnerConfirmation: false });
  });
  test("environment is a fallback only when nothing valid is persisted", () => {
    expect(pure.computeReleasePolicy({}, { ESCROW_AUTO_RELEASE_DAYS: "7" })).toMatchObject({ releaseDays: 7, source: "environment", requiresOwnerConfirmation: true });
  });
  test("with neither, the evidence value (3) applies and is flagged for owner confirmation", () => {
    expect(pure.computeReleasePolicy({}, {})).toMatchObject({ releaseDays: 1, source: "default", requiresOwnerConfirmation: true });
  });
  test.each([0, 91, 2.5, "abc", -4, NaN])("invalid persisted value %p is ignored and flagged, never used", (bad) => {
    const p = pure.computeReleasePolicy({ releaseDays: bad }, { ESCROW_AUTO_RELEASE_DAYS: "7" });
    expect(p.releaseDays).toBe(7);
    expect(p.persistedInvalid).toBe(true);
    expect(p.requiresOwnerConfirmation).toBe(true);
  });
  test.each(["0", "400", "x"])("invalid environment value %p is ignored", (bad) => {
    expect(pure.computeReleasePolicy({}, { ESCROW_AUTO_RELEASE_DAYS: bad }).source).toBe("default");
  });
});

describe("every consumer resolves the same effective policy", () => {
  test.each([[{ releaseDays: 10 }, undefined], [{ releaseDays: 4 }, "7"], [{}, "7"], [{}, undefined]])("rules %j env %s", async (r, env) => {
    rules = { ...rules, ...r }; if (!("releaseDays" in r)) delete rules.releaseDays;
    if (env) process.env.ESCROW_AUTO_RELEASE_DAYS = env;
    const expected = (await svc.resolveEscrowReleasePolicy()).releaseDays;
    expect((await run("/program")).data.releaseDays).toBe(expected);
    store.e1 = { id: "e1", buyer: "11111111-1111-4111-8111-111111111111", seller: "22222222-2222-4222-8222-222222222222", status: "pending", amount: 1 }; // legacy escrow without terms
    const fi = await run("/:id/funding-instructions", { params: { id: "e1" }, user: { id: "11111111-1111-4111-8111-111111111111", role: "user" } });
    expect(fi.data.rules.releaseDays).toBe(expected);
    expect((await svc.buildReleaseTerms()).releaseDays).toBe(expected);
    expect(await svc.releaseDaysForEscrow({})).toBe(expected);
    const due = pure.escrowDueAt({ fundedAt: "2026-01-01T00:00:00Z" }, expected);
    expect(due.toISOString()).toBe(new Date(Date.UTC(2026, 0, 1 + expected)).toISOString());
  });
});

describe("terms are recorded per escrow and never rewritten", () => {
  test("createEscrow stores the policy version and days in force at creation", async () => {
    await createEscrow({ amount: 1000, buyer: "b", seller: "s", car: "c" });
    expect(created[0].d.releaseTerms).toMatchObject({ releaseDays: 10, source: "persisted", policyVersion: "escrow-release/v1/persisted/10" });
  });
  test("a later policy change does not affect an escrow that already has terms", async () => {
    await createEscrow({ amount: 1000, buyer: "b", seller: "s", car: "c" });
    const terms = created[0].d.releaseTerms;
    rules.releaseDays = 30;
    expect(await svc.releaseDaysForEscrow({ releaseTerms: terms })).toBe(10);
    expect(pure.escrowDueAt({ releaseTerms: terms, fundedAt: "2026-01-01T00:00:00Z" }, 30).toISOString()).toBe("2026-01-11T00:00:00.000Z");
  });
  test("the eligibility timestamp recorded at funding always wins", () => {
    expect(pure.escrowDueAt({ autoReleaseEligibleAt: "2026-02-02T00:00:00Z", releaseTerms: { releaseDays: 1 }, fundedAt: "2026-01-01T00:00:00Z" }, 90).toISOString()).toBe("2026-02-02T00:00:00.000Z");
  });
  test("a new escrow records the CURRENT policy after a change", async () => {
    rules.releaseDays = 30;
    await createEscrow({ amount: 1000, buyer: "b", seller: "s", car: "c" });
    expect(created[0].d.releaseTerms.releaseDays).toBe(30);
  });
});

describe("buyer/seller escrow view shows the escrow's own recorded terms", () => {
  test("funding instructions use the terms recorded on the escrow, not the current policy", async () => {
    store.e2 = { id: "e2", buyer: "11111111-1111-4111-8111-111111111111", seller: "22222222-2222-4222-8222-222222222222", status: "pending", amount: 1, releaseTerms: { releaseDays: 5 } };
    rules.releaseDays = 30;
    const fi = await run("/:id/funding-instructions", { params: { id: "e2" }, user: { id: "11111111-1111-4111-8111-111111111111", role: "user" } });
    expect(fi.data.rules.releaseDays).toBe(5);
    expect((await run("/program")).data.releaseDays).toBe(30);
  });
});

describe("input validation", () => {
  test.each([[{ releaseDays: 5, reason: "owner approved" }, true], [{ releaseDays: 0, reason: "owner approved" }, false], [{ releaseDays: 5 }, false], [{ releaseDays: "5", reason: "owner approved" }, false], [{ releaseDays: 5, reason: "owner approved", x: 1 }, false], [null, false], [[], false]])("%j -> %s", (input, ok) => {
    expect(pure.validateReleasePolicyInput(input).ok).toBe(ok);
  });
});
