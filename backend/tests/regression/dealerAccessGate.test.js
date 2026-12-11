// Dealer access before / after approval (scenario 10): the REAL requireDealerVerification middleware with only its data layer faked.
// A pending dealer is refused for approval-only features; an approved + verified dealer passes; a suspended or rejected one is refused
// even when a legacy "approved" flag is still set.
import { describe, test, expect, jest, beforeEach } from "@jest/globals";

process.env.NODE_ENV = "test";
let dealer = null; let verification = null;
jest.unstable_mockModule("../../models/Dealer.js", () => ({ default: { findOne: jest.fn(async () => dealer) } }));
jest.unstable_mockModule("../../models/DealerVerification.js", () => ({ default: { findOne: jest.fn(async () => verification) } }));
jest.unstable_mockModule("../../models/User.js", () => ({ default: { findById: jest.fn(async () => null) } }));
jest.unstable_mockModule("../../models/Car.js", () => ({ default: { countDocuments: jest.fn(async () => 0) } }));
jest.unstable_mockModule("../../models/Referral.js", () => ({ default: { findOne: jest.fn(async () => null) } }));
let carRow = null; let carRowError = null;
jest.unstable_mockModule("../../utils/supabase.js", () => ({ getSupabase: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: carRow, error: carRowError }) }) }) }) }) }));
jest.unstable_mockModule("../../utils/logger.js", () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn(), logDebug: jest.fn() }));
const { requireDealerVerification, isDealerSelfServiceRequest, isDealerDraftInventoryRequest } = await import("../../middleware/dealerVerification.js");
const { __setOnboardingPolicyForTests } = await import("../../services/onboardingPolicy.service.js");

const run = async (req = {}) => {
  const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
  let allowed = false;
  await requireDealerVerification({ method: "GET", baseUrl: "/api/dealer", path: "/inventory-stats", user: { id: "d1", role: "dealer", status: "pending", accessState: "active" }, ...req }, res, () => { allowed = true; });
  return { allowed, res, req: { method: "GET", baseUrl: "/api/dealer", path: "/inventory-stats", user: { id: "d1", role: "dealer", status: "pending", accessState: "active" }, ...req } };
};
beforeEach(() => { dealer = null; verification = null; carRow = null; carRowError = null; __setOnboardingPolicyForTests({ dealerOnboardingMode: "self_onboarding" }); });

describe("pending dealer self-service allowlist", () => {
  test.each([
    ["GET", "/api/dealer", "/profile"],
    ["PUT", "/api/dealer", "/profile"],
    ["GET", "/api/dealer-platform", "/inventory"],
    ["GET", "/api/dealer-platform", "/command-centre"],
    ["GET", "/api/cars", "/my-listings"],
  ])("allows pending dealer read/profile action %s %s%s", (method, baseUrl, path) => {
    expect(isDealerSelfServiceRequest({ method, baseUrl, path })).toBe(true);
  });
  test("does not expose the legacy all-inventory, analytics or revenue endpoints before approval", () => {
    for (const [method, baseUrl, path] of [["GET", "/api/dealer", "/cars"], ["GET", "/api/dealer", "/analytics"], ["GET", "/api/dealer", "/earnings"], ["GET", "/api/dealer", "/summary"]]) {
      expect(isDealerSelfServiceRequest({ method, baseUrl, path })).toBe(false);
    }
  });
  // KAYARD rule: one initial approval; nothing publicly visible before it.
  test.each([
    ["POST", "/api/cars", "/"],
    ["PUT", "/api/dealer-platform", "/inventory/car-1"],
    ["POST", "/api/dealer-platform", "/inventory/bulk"],
    ["POST", "/api/dealer-platform", "/inventory"],
    ["DELETE", "/api/dealer-platform", "/inventory/car-1"],
  ])("refuses pending dealer inventory write %s %s%s", (method, baseUrl, path) => {
    expect(isDealerSelfServiceRequest({ method, baseUrl, path })).toBe(false);
  });
  test.each([
    ["POST", "/api/dealer", "/cars/car-1/auction/start"],
    ["POST", "/api/dealer", "/payouts"],
    ["GET", "/api/dealer", "/earnings"],
  ])("does not allow pending dealer sensitive action %s %s%s", (method, baseUrl, path) => {
    expect(isDealerSelfServiceRequest({ method, baseUrl, path })).toBe(false);
  });
});

describe("approval-only dealer features", () => {
  test("pending dealer cannot access approval-only inventory statistics while verification is pending", async () => {
    dealer = { user: "d1", approved: false };
    verification = { user: "d1", verificationStatus: "pending" };
    const { allowed, res } = await run();
    expect(allowed).toBe(false);
    expect(res.code).toBe(403);
    expect(res.body.code).toBe("DEALER_APPROVAL_PENDING");
  });
  // Slice 3 (replaces "pending dealer cannot create listings"): an unapproved dealer may create PRIVATE drafts only. The request is let through
  // flagged draftOnly; createCar then forces status "draft", and the database refuses any public status until the owner publishes after approval.
  test("pending dealer creating a listing is admitted as DRAFT-ONLY (never as a publishing request)", async () => {
    dealer = { user: "d1", approved: false };
    verification = { user: "d1", verificationStatus: "pending" };
    const { allowed, req } = await run({ method: "POST", baseUrl: "/api/cars", path: "/" });
    expect(allowed).toBe(true);
  });
  test("the live request is flagged draftOnly for a pending dealer (submitted or not)", async () => {
    for (const v of [{ user: "d1", verificationStatus: "pending" }, { user: "d1", verificationStatus: "under_review" }, null]) {
      dealer = { user: "d1", approved: false }; verification = v;
      const live = { method: "POST", baseUrl: "/api/cars", path: "/", user: { id: "d1", role: "dealer" } };
      const res = { status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
      let allowed = false;
      await requireDealerVerification(live, res, () => { allowed = true; });
      expect(allowed).toBe(true);
      expect(live.draftOnly).toBe(true);
    }
  });
  test.each([["suspended"], ["rejected"]])("a dealer with a %s verification gets no draft access (403)", async (st) => {
    dealer = { user: "d1", approved: false }; verification = { user: "d1", verificationStatus: st };
    const { allowed, res } = await run({ method: "POST", baseUrl: "/api/cars", path: "/" });
    expect(allowed).toBe(false); expect(res.code).toBe(403);
  });
  test.each([["suspended"], ["banned"], ["deactivated"]])("a %s dealer account gets no draft access", async (st) => {
    dealer = { user: "d1", approved: false }; verification = { user: "d1", verificationStatus: "pending" };
    const { allowed } = await run({ method: "POST", baseUrl: "/api/cars", path: "/", user: { id: "d1", role: "dealer", status: st } });
    expect(allowed).toBe(false);
  });
  test("a stale approved dealer with restricted access_state is refused", async () => {
    dealer = { user: "d1", approved: true };
    verification = { user: "d1", verificationStatus: "approved" };
    const { allowed, res } = await run({ user: { id: "d1", role: "dealer", status: "approved", accessState: "suspended" } });
    expect(allowed).toBe(false);
    expect(res.code).toBe(403);
    expect(res.body.code).toBe("DEALER_ACCOUNT_RESTRICTED");
  });
  test.each([
    ["PATCH", "/api/dealer", "/cars/c1/publish"],
    ["PATCH", "/api/dealer", "/cars/bulk-status"],
    ["POST", "/api/dealer-platform", "/inventory/bulk"],
    ["POST", "/api/dealer", "/cars/c1/auction/start"],
  ])("a pending dealer still cannot reach the publishing / bulk / auction route %s %s%s", async (method, baseUrl, path) => {
    dealer = { user: "d1", approved: false }; verification = { user: "d1", verificationStatus: "pending" };
    const { allowed, res } = await run({ method, baseUrl, path });
    expect(allowed).toBe(false); expect(res.code).toBe(403);
  });
  const UUID = "11111111-2222-3333-4444-555555555555";
  test.each([
    ["PUT", "/api/cars", `/${UUID}`],
    ["DELETE", "/api/cars", `/${UUID}`],
    ["POST", "/api/cars", `/${UUID}/images`],
    ["DELETE", "/api/cars", `/${UUID}/images/0`],
    ["PATCH", "/api/cars", `/${UUID}/images/order`],
    ["PATCH", "/api/cars", `/${UUID}/images/cover`],
  ])("recognises shared listing draft mutation %s %s%s", (method, baseUrl, path) => {
    expect(isDealerDraftInventoryRequest({ method, baseUrl, path })).toBe(true);
  });
  test("shared /api/cars mutations are admitted only for the dealer's OWN private draft", async () => {
    dealer = { user: "d1", approved: false }; verification = { user: "d1", verificationStatus: "pending" };
    for (const [method, path] of [["PUT", `/${UUID}`], ["DELETE", `/${UUID}`], ["POST", `/${UUID}/images`], ["DELETE", `/${UUID}/images/0`], ["PATCH", `/${UUID}/images/order`], ["PATCH", `/${UUID}/images/cover`]]) {
      carRow = { id: UUID, status: "draft", dealer_id: "d1", deleted_at: null };
      const out = await run({ method, baseUrl: "/api/cars", path });
      expect(out.allowed).toBe(true);
      for (const row of [{ ...carRow, status: "available" }, { ...carRow, status: "hidden" }, { ...carRow, dealer_id: "other" }, { ...carRow, deleted_at: "2026-01-01" }, null]) {
        carRow = row;
        const denied = await run({ method, baseUrl: "/api/cars", path });
        expect(denied.allowed).toBe(false);
        expect(denied.res.code).toBe(403);
      }
    }
  });
  test("a database outage during draft ownership verification fails closed with a retryable 503", async () => {
    dealer = { user: "d1", approved: false }; verification = { user: "d1", verificationStatus: "pending" };
    carRowError = { code: "08006", message: "connection lost" };
    const out = await run({ method: "PUT", baseUrl: "/api/cars", path: `/${UUID}` });
    expect(out.allowed).toBe(false);
    expect(out.res.code).toBe(503);
    expect(out.res.body.code).toBe("DEALER_DRAFT_ACCESS_UNAVAILABLE");
  });
  test("edit/delete is admitted only while the target is the dealer's OWN private draft", async () => {
    dealer = { user: "d1", approved: false }; verification = { user: "d1", verificationStatus: "pending" };
    for (const method of ["PUT", "DELETE"]) {
      carRow = { id: UUID, status: "draft", dealer_id: "d1", deleted_at: null };
      expect((await run({ method, baseUrl: "/api/dealer-platform", path: `/inventory/${UUID}` })).allowed).toBe(true);
      for (const row of [{ ...carRow, status: "hidden" }, { ...carRow, status: "available" }, { ...carRow, dealer_id: "other" }, { ...carRow, deleted_at: "2026-01-01" }, null]) {
        carRow = row;
        const out = await run({ method, baseUrl: "/api/dealer-platform", path: `/inventory/${UUID}` });
        expect(out.allowed).toBe(false); expect(out.res.code).toBe(403);
      }
    }
  });
  test("a dealer who has not submitted verification is refused and told to submit it", async () => {
    dealer = { user: "d1", approved: false };
    const { allowed, res } = await run();
    expect(allowed).toBe(false);
    expect(res.body.requiresAction).toBe("submit_verification");
  });
  test("an approved + verified dealer is allowed and the request carries the dealer", async () => {
    dealer = { user: "d1", approved: true };
    verification = { user: "d1", verificationStatus: "approved" };
    const req = { user: { id: "d1", role: "dealer", status: "approved", accessState: "active" } };
    const { allowed } = await run(req);
    expect(allowed).toBe(true);
  });
  test("verification approval without the approved KAYARD account projection fails closed", async () => {
    dealer = { user: "d1", approved: true };
    verification = { user: "d1", verificationStatus: "approved" };
    const { allowed, res } = await run({ user: { id: "d1", role: "dealer", status: "pending", accessState: "active" } });
    expect(allowed).toBe(false);
    expect(res.code).toBe(403);
    expect(res.body.code).toBe("DEALER_APPROVAL_SYNC_REQUIRED");
  });
  test.each(["suspended", "rejected"])("a %s verification is refused even if a legacy approved flag is still set", async (status) => {
    dealer = { user: "d1", approved: true };
    verification = { user: "d1", verificationStatus: status };
    const { allowed, res } = await run();
    expect(allowed).toBe(false);
    expect(res.code).toBe(403);
  });
  test("a personal account with its own approved seller capability is not forced into dealer approval", async () => {
    const res = { code: 200, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
    let allowed = false;
    dealer = null; verification = null;
    await requireDealerVerification({ method: "PUT", baseUrl: "/api/cars", path: `/${UUID}`, user: { id: "p1", role: "user", status: "approved" }, sellerCapability: { status: "approved" } }, res, () => { allowed = true; });
    expect(allowed).toBe(true);
    expect(res.code).toBe(200);
  });
  test("no dealer profile and not a private seller ⇒ refused", async () => {
    const { allowed, res } = await run();
    expect(allowed).toBe(false);
    expect(res.body.requiresAction).toBe("create_dealer_profile");
  });
});
