/**
 * One canonical projection check for dealer operational access. The admin decision and KAYARD account status must agree;
 * legacy approved dealers without a DealerVerification row are accepted only when the Dealer profile is explicitly approved.
 */
export function isDealerApprovedForOperations({ user, verification, dealer, progressiveAccess = false } = {}) {
  if (String(user?.role || "").toLowerCase() !== "dealer") return true;
  if (String(user?.status || "").toLowerCase() !== "approved") return false;
  if (String(user?.accessState || user?.access_state || "active").toLowerCase() !== "active") return false;
  if (["banned", "deactivated", "deleted"].includes(String(user?.status || "").toLowerCase()) || user?.isBanned === true || user?.is_banned === true || user?.deactivatedAt || user?.deactivated_at || user?.deletedAt || user?.deleted_at) return false;
  if (progressiveAccess === true || !dealer || dealer.isSuspended === true || dealer.is_suspended === true) return false;
  // Both persisted approval decisions must agree when a verification row exists.
  // This prevents a stale/partial approval record from unlocking business operations.
  if (verification) {
    return dealer.approved === true &&
      String(verification.verificationStatus || verification.verification_status || "").toLowerCase() === "approved";
  }
  return dealer.approved === true;
}

export function buildPendingDealerCommandCentre({ draftCount = 0, days = 30, owner = true } = {}) {
  const count = Number.isFinite(Number(draftCount)) ? Math.max(0, Math.trunc(Number(draftCount))) : 0;
  const periodDays = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;
  return {
    access: { owner: owner === true },
    period: { days: periodDays },
    listings: { total: count, active: 0, pendingApproval: 0, draft: count, sold: 0, hidden: 0, reserved: 0 },
    leads: null,
    financial: null,
    auctions: null,
    team: null,
    attention: [],
    topPerformers: [],
    recentActivity: [],
    onboarding: { status: "pending_review", canPublish: false, privateDraftCount: count },
    generatedAt: new Date().toISOString(),
  };
}


/** Safe client projection used by /auth/me and login responses. This is display state only; APIs still re-check the database. */
export function getDealerApprovalProjection({ user, verification, dealer } = {}) {
  if (String(user?.role || "").toLowerCase() !== "dealer") return {};
  const verificationStatus = String(verification?.verificationStatus || verification?.verification_status || "not_submitted").toLowerCase();
  const accessState = String(user?.accessState || user?.access_state || "active").toLowerCase();
  let dealerApprovalStatus = "pending";
  if (accessState !== "active" || ["banned", "deactivated", "deleted"].includes(String(user?.status || "").toLowerCase()) || user?.isBanned === true || user?.is_banned === true || user?.deactivatedAt || user?.deactivated_at || user?.deletedAt || user?.deleted_at) {
    dealerApprovalStatus = "restricted";
  } else if (dealer?.isSuspended === true || dealer?.is_suspended === true || verificationStatus === "suspended" || user?.status === "suspended") {
    dealerApprovalStatus = "suspended";
  } else if (verificationStatus === "rejected" || user?.status === "rejected") {
    dealerApprovalStatus = "rejected";
  } else if (isDealerApprovedForOperations({ user, verification, dealer })) {
    dealerApprovalStatus = "approved";
  }
  return {
    dealerApprovalStatus,
    dealerVerificationStatus: verificationStatus,
    dealerCanPublish: dealerApprovalStatus === "approved",
  };
}
