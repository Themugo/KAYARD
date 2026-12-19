// Owner switch: release the escrow as soon as the BUYER confirms receipt. Off by default; per-escrow recorded terms decide.
import { describe, test, expect, jest, beforeEach } from "@jest/globals";

const B = "11111111-1111-4111-8111-111111111111";
const S = "22222222-2222-4222-8222-222222222222";
const A = "33333333-3333-4333-8333-333333333333";
const ID = "44444444-4444-4444-8444-444444444444";

let terms = null;
const confirmVehicle = jest.fn(async () => ({ id: ID, status: "vehicle_confirmed", releaseTerms: terms }));
const autoReleaseEscrow = jest.fn(async () => ({ id: ID, status: "released" }));
const audit = jest.fn();
const doc = () => ({ _id: ID, id: ID, amount: 100, status: "funded", history: [], car: A, buyer: B, seller: S, releaseTerms: terms });
const query = () => { const q = { populate: () => q, select: () => q, then: (r, j) => Promise.resolve(doc()).then(r, j) }; return q; };

jest.unstable_mockModule("../../models/Escrow.js", () => ({ default: { findById: () => query() } }));
for (const m of ["Car", "Payment"]) jest.unstable_mockModule(`../../models/${m}.js`, () => ({ default: {} }));
jest.unstable_mockModule("../../services/communicationEvents.service.js", () => ({ emitCommunication: jest.fn(async () => {}), COMMUNICATION_EVENTS: {} }));
jest.unstable_mockModule("../../utils/securityLogger.js", () => ({ logActionFromReq: audit }));
jest.unstable_mockModule("../../utils/io.js", () => ({ getIO: () => null }));
jest.unstable_mockModule("../../services/leadService.js", () => ({ findOrCreateLeadFromEscrow: jest.fn(), updateLeadStage: jest.fn() }));
jest.unstable_mockModule("../../services/auditService.js", () => ({ logEscrowReleased: jest.fn(), logEscrowRefunded: jest.fn() }));
jest.unstable_mockModule("../../services/escrow.service.js", () => ({
  confirmVehicle, autoReleaseEscrow, deliverEscrow: jest.fn(), releaseEscrow: jest.fn(), refundEscrow: jest.fn(), disputeEscrow: jest.fn(), closeEscrow: jest.fn(),
}));
jest.unstable_mockModule("../../utils/logger.js", () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));

const { confirmVehicleHandler } = await import("../../controllers/escrowController.js");
const pure = await import("../../utils/escrowReleaseTerms.js");
const { releasesOnBuyerConfirmation } = pure;

const run = async (user) => {
  const res = { statusCode: 200, body: null, status(x) { this.statusCode = x; return this; }, json(b) { this.body = b; return this; } };
  await confirmVehicleHandler({ params: { id: ID }, user, body: {}, idempotencyKey: "k" }, res);
  return res;
};
beforeEach(() => { jest.clearAllMocks(); terms = null; });

describe("policy", () => {
  test("default is 1 day and the switch is OFF", () => {
    expect(pure.computeReleasePolicy({}, {})).toMatchObject({ releaseDays: 1, releaseOnBuyerConfirmation: false });
  });
  test.each([["true", "yes", 1, "on", null, undefined, false]].flat())("only a real boolean true switches it on (%p)", (v) => {
    expect(pure.computeReleasePolicy({ releaseOnBuyerConfirmation: v }, {}).releaseOnBuyerConfirmation).toBe(false);
  });
  test("true switches it on and is part of the policy version", () => {
    const p = pure.computeReleasePolicy({ releaseDays: 2, releaseOnBuyerConfirmation: true }, {});
    expect(p.releaseOnBuyerConfirmation).toBe(true);
    expect(p.version).toContain("on-confirm");
  });
  test("write validation: switch must be a boolean, a reason is required, empty body refused", () => {
    expect(pure.validateReleasePolicyInput({ releaseOnBuyerConfirmation: true, reason: "owner decision" }).ok).toBe(true);
    expect(pure.validateReleasePolicyInput({ releaseOnBuyerConfirmation: "yes", reason: "owner decision" }).ok).toBe(false);
    expect(pure.validateReleasePolicyInput({ releaseOnBuyerConfirmation: true }).ok).toBe(false);
    expect(pure.validateReleasePolicyInput({ reason: "owner decision" }).ok).toBe(false);
    expect(pure.validateReleasePolicyInput({ releaseDays: 1, reason: "owner decision" })).toMatchObject({ ok: true, value: { releaseDays: 1 } });
  });
  test("an escrow follows ITS OWN recorded terms; legacy escrows never release on confirmation", () => {
    expect(releasesOnBuyerConfirmation({ releaseTerms: { releaseOnBuyerConfirmation: true } })).toBe(true);
    expect(releasesOnBuyerConfirmation({ releaseTerms: { releaseOnBuyerConfirmation: false } })).toBe(false);
    expect(releasesOnBuyerConfirmation({ releaseTerms: { releaseDays: 3 } })).toBe(false);
    expect(releasesOnBuyerConfirmation({})).toBe(false);
  });
});

describe("buyer confirms receipt", () => {
  test("switch ON in the escrow's terms: buyer confirmation releases to the seller and is audited", async () => {
    terms = { releaseDays: 1, releaseOnBuyerConfirmation: true, policyVersion: "escrow-release/v1/persisted/1/on-confirm" };
    const res = await run({ id: B, role: "user" });
    expect(res.statusCode).toBe(200);
    expect(autoReleaseEscrow).toHaveBeenCalledWith(ID);
    expect(res.body.releasedOnConfirmation).toBe(true);
    expect(audit.mock.calls.map((c) => c[1])).toContain("escrow.released_on_buyer_confirmation");
  });
  test("switch OFF: confirmation only confirms; release stays with the schedule/admin", async () => {
    terms = { releaseDays: 1, releaseOnBuyerConfirmation: false };
    const res = await run({ id: B, role: "user" });
    expect(autoReleaseEscrow).not.toHaveBeenCalled();
    expect(res.body.releasedOnConfirmation).toBe(false);
  });
  test("legacy escrow without terms is never released by confirmation", async () => {
    await run({ id: B, role: "user" });
    expect(autoReleaseEscrow).not.toHaveBeenCalled();
  });
  test("an admin confirming on the buyer's behalf does NOT trigger the release", async () => {
    terms = { releaseDays: 1, releaseOnBuyerConfirmation: true };
    const res = await run({ id: A, role: "admin", effectiveRole: "admin" });
    expect(res.statusCode).toBe(200);
    expect(autoReleaseEscrow).not.toHaveBeenCalled();
  });
  test("a stranger cannot confirm", async () => {
    terms = { releaseDays: 1, releaseOnBuyerConfirmation: true };
    const res = await run({ id: "55555555-5555-4555-8555-555555555555", role: "user" });
    expect(res.statusCode).toBe(403);
    expect(confirmVehicle).not.toHaveBeenCalled();
  });
  test("if the release fails, the confirmation still stands, the failure is audited, and nothing is lost", async () => {
    terms = { releaseDays: 1, releaseOnBuyerConfirmation: true };
    autoReleaseEscrow.mockRejectedValueOnce(new Error("ledger unavailable"));
    const res = await run({ id: B, role: "user" });
    expect(res.statusCode).toBe(200);
    expect(res.body.releasedOnConfirmation).toBe(false);
    expect(audit.mock.calls.map((c) => c[1])).toContain("escrow.release_on_confirmation_failed");
  });
});
