import { describe, test, expect } from "@jest/globals";
import { dealerInventorySyncEligibility } from "../../routes/webhookRoutes.js";

const approved = {
  dealer: { role: "dealer", status: "approved", accessState: "active", emailVerified: true, isBanned: false },
  verification: { verificationStatus: "approved" },
  dealerProfile: { approved: true, isSuspended: false },
};

describe("dealer inventory webhook approval boundary", () => {
  test("an approved, active, verified dealer may synchronize inventory", () => {
    expect(dealerInventorySyncEligibility(approved)).toEqual({ allowed: true });
  });
  test("a pending dealer cannot publish through an API key, even after submitting verification", () => {
    const result = dealerInventorySyncEligibility({ ...approved, dealer: { ...approved.dealer, status: "pending" }, verification: { verificationStatus: "pending" }, dealerProfile: { approved: false } });
    expect(result).toMatchObject({ allowed: false, status: 403, code: "DEALER_ACCOUNT_NOT_APPROVED" });
  });
  test("a stale approved verification cannot override a pending KAYARD account status", () => {
    const result = dealerInventorySyncEligibility({ ...approved, dealer: { ...approved.dealer, status: "pending" } });
    expect(result).toMatchObject({ allowed: false, code: "DEALER_ACCOUNT_NOT_APPROVED" });
  });
  test("an approved account with a pending verification cannot synchronize", () => {
    const result = dealerInventorySyncEligibility({ ...approved, verification: { verificationStatus: "pending" }, dealerProfile: { approved: false } });
    expect(result).toMatchObject({ allowed: false, code: "DEALER_VERIFICATION_REQUIRED" });
  });
  test("the approved verification decision is authoritative even if the legacy dealer.approved projection is stale", () => {
    expect(dealerInventorySyncEligibility({ ...approved, dealerProfile: { approved: false, isSuspended: false } })).toEqual({ allowed: true });
  });
  test("a legacy account without a verification row requires an explicitly approved dealer profile", () => {
    expect(dealerInventorySyncEligibility({ ...approved, verification: null, dealerProfile: { approved: true, isSuspended: false } })).toEqual({ allowed: true });
    expect(dealerInventorySyncEligibility({ ...approved, verification: null, dealerProfile: { approved: false, isSuspended: false } })).toMatchObject({ allowed: false, code: "DEALER_VERIFICATION_REQUIRED" });
  });
  test("suspended, banned, unverified or inactive accounts cannot synchronize", () => {
    for (const dealer of [
      { ...approved.dealer, accessState: "suspended" },
      { ...approved.dealer, isBanned: true },
      { ...approved.dealer, emailVerified: false },
      { ...approved.dealer, deactivatedAt: "2026-01-01T00:00:00.000Z" },
      { ...approved.dealer, deletedAt: "2026-01-01T00:00:00.000Z" },
    ]) {
      expect(dealerInventorySyncEligibility({ ...approved, dealer }).allowed).toBe(false);
    }
  });
  test("a suspended dealer profile cannot synchronize even if the user row is approved", () => {
    expect(dealerInventorySyncEligibility({ ...approved, dealerProfile: { approved: true, isSuspended: true } }))
      .toMatchObject({ allowed: false, code: "DEALER_VERIFICATION_REQUIRED" });
  });
});
