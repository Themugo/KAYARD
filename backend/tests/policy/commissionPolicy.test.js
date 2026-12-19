// One commission calculation for escrow creation and reconciliation; historical terms are preserved.
import { describe, test, expect, jest, beforeEach } from "@jest/globals";

let config = { dealerCommission: 8 };
const created = [];
let payments = [];
const escrowByPayment = {};
jest.unstable_mockModule("../../db/index.js", () => ({
  findOne: jest.fn(async (t, f) => (t === "platform_config" ? config : t === "escrows" ? escrowByPayment[f?.payment] || null : null)),
  findById: jest.fn(), findAll: jest.fn(async (t) => (t === "payments" ? payments : [])), create: jest.fn(async (t, d) => { created.push(d); return { id: "e1", ...d }; }), update: jest.fn(), aggregate: jest.fn(),
}));
jest.unstable_mockModule("../../services/escrowStateMachine.js", () => ({ STATES: { PENDING: "pending" }, validateTransition: jest.fn() }));
jest.unstable_mockModule("../../utils/atomicTransactions.js", () => ({ atomicTransitionEscrow: jest.fn() }));
jest.unstable_mockModule("../../services/ledgerService.js", () => ({ recordEscrowDeposit: jest.fn() }));
jest.unstable_mockModule("../../services/marketplaceFulfilment.service.js", () => ({ syncPurchaseOutcomeFromEscrow: jest.fn() }));
jest.unstable_mockModule("../../services/escrowConfiguration.service.js", () => ({ resolveEscrowCustody: async () => ({ custodianAccount: "a", fundingMethod: "bank_transfer" }), getEscrowRules: async () => ({ releaseDays: 3 }) }));
jest.unstable_mockModule("../../utils/supabase.js", () => ({ getSupabase: () => ({}), isSupabaseConnected: () => true }));
jest.unstable_mockModule("../../utils/logger.js", () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));

const pure = await import("../../utils/commission.js");
const svc = await import("../../services/commission.service.js");
const { createEscrow } = await import("../../services/escrow.service.js");
beforeEach(() => { config = { dealerCommission: 8 }; created.length = 0; });

describe("pure commission maths", () => {
  test.each([[100000, 5, 5000, 95000], [123457, 5, 6173, 117284], [1000, 0, 0, 1000], [1000, 50, 500, 500]])("amount %s at %s%%", (a, p, c, s) => {
    expect(pure.computeCommission(a, p)).toMatchObject({ commission: c, sellerAmount: s });
  });
  test.each([[-1, 5], ["x", 5], [100, 51], [100, -1], [100, "x"], [100, null]])("rejects amount %p pct %p", (a, p) => { expect(() => pure.computeCommission(a, p)).toThrow(); });
  test("commission plus seller amount always equals the amount", () => {
    for (const a of [1, 99, 1001, 123457, 999999]) for (const p of [0, 2.5, 5, 7.5, 50]) { const r = pure.computeCommission(a, p); expect(r.commission + r.sellerAmount).toBe(a); }
  });
});

describe("rate resolution", () => {
  test("a configured rate is used", () => { expect(pure.resolveCommissionPct({ dealerCommission: 8 })).toEqual({ pct: 8, source: "configured" }); });
  test("a deliberate 0% is honoured, not silently replaced by the default", () => { expect(pure.resolveCommissionPct({ dealerCommission: 0 })).toEqual({ pct: 0, source: "configured" }); });
  test.each([[{}], [{ dealerCommission: null }], [{ dealerCommission: 80 }], [{ dealerCommission: "abc" }], [null]])("unset or invalid %j falls back to the documented 5%% default", (c) => { expect(pure.resolveCommissionPct(c)).toEqual({ pct: 5, source: "default" }); });
});

describe("escrow creation and reconciliation use the same service", () => {
  test("a new escrow records commission at the current configured rate", async () => {
    await createEscrow({ amount: 100000, buyer: "b", seller: "s", car: "c" });
    expect(created[0]).toMatchObject({ commission: 8000, sellerAmount: 92000 });
  });
  test("the service result equals what escrow creation stored", async () => {
    const viaService = await svc.calculateCommissionForAmount(100000);
    await createEscrow({ amount: 100000, buyer: "b", seller: "s", car: "c" });
    expect(created[0].commission).toBe(viaService.commission);
  });
  test("a later rate change affects new escrows only; the stored commission of an existing escrow is untouched", async () => {
    await createEscrow({ amount: 100000, buyer: "b", seller: "s", car: "c" });
    const stored = { ...created[0] };
    config = { dealerCommission: 2 };
    await createEscrow({ amount: 100000, buyer: "b", seller: "s", car: "c" });
    expect(created[1].commission).toBe(2000);
    expect(stored.commission).toBe(8000);
  });
  test("if the configuration cannot be read the documented default applies rather than a crash", async () => {
    config = null;
    expect((await svc.getCommissionPolicy())).toEqual({ pct: 5, source: "default" });
  });
});

describe("reconciliation preserves historical commission terms", () => {
  test("an escrow-backed payment is judged by the commission recorded at creation, not by today's rate", async () => {
    const { reconcileCommissions } = await import("../../services/reconciliationService.js");
    config = { dealerCommission: 2 }; // rate changed after the transaction below was made at 8%
    payments = [{ id: "p-old", amount: 100000, platformFee: 8000 }];
    escrowByPayment["p-old"] = { commission: 8000 };
    const issues = [];
    await reconcileCommissions(new Date(0), new Date(), { id: "r1", addIssue: async (i) => issues.push(i) });
    expect(issues).toHaveLength(0);
  });
  test("a payment with no recorded commission is judged by the current configured rate", async () => {
    const { reconcileCommissions } = await import("../../services/reconciliationService.js");
    config = { dealerCommission: 2 };
    payments = [{ id: "p-new", amount: 100000, platformFee: 8000 }];
    const issues = [];
    await reconcileCommissions(new Date(0), new Date(), { id: "r2", addIssue: async (i) => issues.push(i) });
    expect(issues).toHaveLength(1);
    expect(issues[0].description).toMatch(/Expected 2000/);
  });
});
