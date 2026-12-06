// Unit-level guards for the core-platform changes (the HTTP behaviour is proven by tests/journeys/coreJourney.live.mjs).
import { jest } from "@jest/globals";

describe("suspended-account allowlist", () => {
  let isSuspendedAccountAllowedPath;
  beforeAll(async () => { ({ isSuspendedAccountAllowedPath } = await import("../../middleware/auth.js")); });
  const req = (method, originalUrl) => ({ method, originalUrl });
  test("a suspended account may only read its own session and log out", () => {
    expect(isSuspendedAccountAllowedPath(req("GET", "/api/v1/auth/me"))).toBe(true);
    expect(isSuspendedAccountAllowedPath(req("GET", "/api/auth/session?x=1"))).toBe(true);
    expect(isSuspendedAccountAllowedPath(req("POST", "/api/v1/auth/logout"))).toBe(true);
    expect(isSuspendedAccountAllowedPath(req("POST", "/api/v1/auth/logout-all"))).toBe(true);
  });
  test.each([["POST", "/api/cars"], ["GET", "/api/dealer/summary"], ["POST", "/api/v1/auth/me"], ["GET", "/api/v1/auth/logout"], ["PUT", "/api/v1/auth/profile"]])("%s %s is refused", (m, u) => {
    expect(isSuspendedAccountAllowedPath(req(m, u))).toBe(false);
  });
});

describe("dealer onboarding stage", () => {
  test("a pending application with an information request is reported as information_requested", async () => {
    const { deriveDealerOnboardingStage } = await import("../../services/dealerVerificationService.js");
    expect(deriveDealerOnboardingStage({ emailVerified: true, verification: { verificationStatus: "pending", infoRequestedAt: "2026-12-06T10:00:00Z" } })).toBe("information_requested");
    expect(deriveDealerOnboardingStage({ emailVerified: true, verification: { verificationStatus: "pending" } })).toBe("pending_approval");
    expect(deriveDealerOnboardingStage({ emailVerified: true, verification: null })).toBe("application_not_submitted");
    expect(deriveDealerOnboardingStage({ emailVerified: false, verification: null })).toBe("email_unverified");
  });
});
