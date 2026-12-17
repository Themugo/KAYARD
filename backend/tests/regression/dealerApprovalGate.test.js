import { describe, test, expect } from "@jest/globals";
import { isDealerApprovedForOperations, buildPendingDealerCommandCentre, getDealerApprovalProjection } from "../../services/dealerApprovalGate.service.js";

const approved = {
  user: { role: "dealer", status: "approved", accessState: "active" },
  verification: { verificationStatus: "approved" },
  dealer: { approved: true },
};

describe("dealer operational approval projection", () => {
  test("requires an approved account, active access and approved verification", () => {
    expect(isDealerApprovedForOperations(approved)).toBe(true);
    expect(isDealerApprovedForOperations({ ...approved, user: { ...approved.user, status: "pending" } })).toBe(false);
    expect(isDealerApprovedForOperations({ ...approved, user: { ...approved.user, accessState: "suspended" } })).toBe(false);
    expect(isDealerApprovedForOperations({ ...approved, dealer: { ...approved.dealer, isSuspended: true } })).toBe(false);
    expect(isDealerApprovedForOperations({ user: { role: "dealer", status: "approved", access_state: "active", is_banned: false }, verification: { verification_status: "approved" }, dealer: { approved: true, is_suspended: false } })).toBe(true);
    // fail closed: a dealers row with no approval flag at all does not unlock operations
    expect(isDealerApprovedForOperations({ user: { role: "dealer", status: "approved", access_state: "active", is_banned: false }, verification: { verification_status: "approved" }, dealer: { is_suspended: false } })).toBe(false);
    expect(isDealerApprovedForOperations({ ...approved, verification: { verificationStatus: "pending" } })).toBe(false);
    expect(isDealerApprovedForOperations({ ...approved, dealer: { ...approved.dealer, approved: false } })).toBe(false);
    expect(isDealerApprovedForOperations({ ...approved, progressiveAccess: true })).toBe(false);
  });
  test("legacy approval without a verification row requires the dealer profile approval flag", () => {
    expect(isDealerApprovedForOperations({ user: approved.user, verification: null, dealer: { approved: true } })).toBe(true);
    expect(isDealerApprovedForOperations({ user: approved.user, verification: null, dealer: { approved: false } })).toBe(false);
  });
  test.each(["user", "broker", "individual_seller"]) ("%s is not subjected to dealer approval projection or dealer-only gating", (role) => {
    expect(isDealerApprovedForOperations({ user: { role, status: "pending" } })).toBe(true);
    expect(getDealerApprovalProjection({ user: { role, status: "pending" } })).toEqual({});
  });
  test("client approval projection does not trust a stale users.status=approved flag", () => {
    expect(getDealerApprovalProjection({ user: approved.user, dealer: { approved: false }, verification: null })).toMatchObject({ dealerApprovalStatus: "pending", dealerVerificationStatus: "not_submitted", dealerCanPublish: false });
    expect(getDealerApprovalProjection(approved)).toMatchObject({ dealerApprovalStatus: "approved", dealerVerificationStatus: "approved", dealerCanPublish: true });
    expect(getDealerApprovalProjection({ ...approved, verification: { verificationStatus: "rejected" } })).toMatchObject({ dealerApprovalStatus: "rejected", dealerCanPublish: false });
    expect(getDealerApprovalProjection({ ...approved, dealer: { approved: false } })).toMatchObject({ dealerApprovalStatus: "pending", dealerCanPublish: false });
    expect(getDealerApprovalProjection({ ...approved, user: { ...approved.user, accessState: "suspended" } })).toMatchObject({ dealerApprovalStatus: "restricted", dealerCanPublish: false });
  });
  test("pending command centre exposes only a real private-draft count", () => {
    const data = buildPendingDealerCommandCentre({ draftCount: 3, days: 7, owner: false });
    expect(data.listings).toEqual({ total: 3, active: 0, pendingApproval: 0, draft: 3, sold: 0, hidden: 0, reserved: 0 });
    expect(data.leads).toBeNull();
    expect(data.financial).toBeNull();
    expect(data.auctions).toBeNull();
    expect(data.team).toBeNull();
    expect(data.access.owner).toBe(false);
    expect(data.onboarding).toMatchObject({ status: "pending_review", canPublish: false, privateDraftCount: 3 });
  });
});
