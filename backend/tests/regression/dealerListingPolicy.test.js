// Listing is FREE by default; a subscription is required only when an admin turns that on. Real dealerSubscription + dealerListingPolicy
// services over an in-memory Supabase fake (mocked-persistence evidence tier).
import { describe, test, expect, beforeEach, jest } from "@jest/globals";
process.env.NODE_ENV = "test";

let subs = []; let subscriptionFails = false; let policyRow = null; let readFails = false; let upserted = null; let locked = false; let used = 0;
const chain = (resolve) => { const c = { select: () => c, eq: () => c, order: () => c, limit: () => c, maybeSingle: () => Promise.resolve(resolve("one")), then: (ok, no) => Promise.resolve(resolve("many")).then(ok, no) }; return c; };
const rpc = jest.fn();
const fakeSb = {
  rpc,
  from: (t) => {
    if (t === "dealer_subscriptions") return chain(() => ({ data: subs, error: subscriptionFails ? new Error("subscription unavailable") : null }));
    if (t === "system_settings") return {
      select: () => ({ eq: () => ({ maybeSingle: async () => (readFails ? { data: null, error: new Error("down") } : { data: policyRow, error: null }) }) }),
      upsert: async (row) => { upserted = row; policyRow = { value: row.value }; return { error: null }; },
    };
    throw new Error(`unexpected table ${t}`);
  },
};
jest.unstable_mockModule("../../utils/supabase.js", () => ({ getSupabase: () => fakeSb }));
jest.unstable_mockModule("../../db/index.js", () => ({ findById: jest.fn(async () => ({ id: "d1", role: "dealer", listingsLocked: locked })) }));
jest.unstable_mockModule("../../models/Car.js", () => ({ default: { countDocuments: jest.fn(async () => used) } }));
jest.unstable_mockModule("../../services/communicationEvents.service.js", () => ({ emitCommunication: jest.fn(), COMMUNICATION_EVENTS: {} }));
jest.unstable_mockModule("../../infrastructure/logging/index.js", () => ({ logError: jest.fn() }));

const { assertDealerCanCreateListing, getDealerEntitlement, initiateDealerUpgrade, cancelDealerSubscription, reactivateDealerSubscription } = await import("../../services/dealerSubscription.service.js");
jest.unstable_mockModule("../../services/paymentService.js", () => ({ initiatePayment: jest.fn() }));
const { checkUsageLimits } = await import("../../controllers/subscriptionController.js");
const policySvc = await import("../../services/dealerListingPolicy.service.js");

const plan = (o = {}) => ({ status: "active", plan_id: "p", plan_name: "Starter", listing_max: 2, expires_at: new Date(Date.now() + 864e5).toISOString(), features: [], ...o });
beforeEach(() => { subscriptionFails = false; subs = []; policyRow = null; readFails = false; upserted = null; locked = false; used = 0; policySvc.__setDealerListingPolicyForTests(null); });

describe("listing policy default", () => {
  test("no saved policy => subscription NOT required", async () => {
    expect((await policySvc.getDealerListingPolicy()).subscriptionRequired).toBe(false);
    expect((await policySvc.getDealerListingPolicy()).source).toBe("default");
  });
  test("a dealer with no plan can list, and the entitlement tells the UI so", async () => {
    await expect(assertDealerCanCreateListing("d1")).resolves.toBeTruthy();
    expect((await getDealerEntitlement("d1")).subscriptionRequired).toBe(false);
  });
  test("an unreadable policy cannot silently bypass a possibly-paid mode", async () => {
    readFails = true;
    expect((await policySvc.getDealerListingPolicy()).source).toBe("unavailable");
    await expect(assertDealerCanCreateListing("d1")).rejects.toMatchObject({ status: 503, code: "DEALER_LISTING_POLICY_UNAVAILABLE" });
  });
  test("malformed saved mode is not a free-mode authorization", async () => {
    policyRow = { value: { subscriptionRequired: "false" } };
    await expect(assertDealerCanCreateListing("d1")).rejects.toMatchObject({ status: 503 });
  });
  test("expired cancelled subscription cannot look usable in paid mode", async () => {
    policyRow = { value: { subscriptionRequired: true } };
    subs = [plan({ status: "cancelled", expires_at: new Date(Date.now() - 10000).toISOString() })];
    expect((await getDealerEntitlement("d1")).status).toBe("none");
    await expect(assertDealerCanCreateListing("d1")).rejects.toMatchObject({ status: 402 });
  });
  test("free mode ignores plan caps and expiry so a granted plan never makes a dealer worse off", async () => {
    subs = [plan({ listing_max: 2 })]; used = 5;
    await expect(assertDealerCanCreateListing("d1")).resolves.toBeTruthy();
  });
  test("free mode reports unlimited capacity and the usage endpoint allows listing", async () => {
    subs = [plan()]; used = 25;
    const ent = await getDealerEntitlement("d1");
    expect(ent).toMatchObject({ listingMax: 0, unlimitedListings: true, listingsRemaining: null, subscriptionRequired: false });
    const res = { json: jest.fn() };
    await checkUsageLimits({ user: { id: "d1", role: "dealer" } }, res);
    expect(res.json.mock.calls[0][0].limits.canCreateListing).toBe(true);
    locked = true;
    await checkUsageLimits({ user: { id: "d1", role: "dealer" } }, res);
    expect(res.json.mock.calls[1][0].limits.canCreateListing).toBe(false);
  });
  test("a commercial table outage does not block free inventory, but remains visible", async () => {
    subscriptionFails = true;
    await expect(assertDealerCanCreateListing("d1")).resolves.toMatchObject({ subscriptionLookupAvailable: false, subscriptionRequired: false });
    locked = true;
    await expect(assertDealerCanCreateListing("d1")).rejects.toMatchObject({ code: "LISTINGS_LOCKED" });
  });
  test("package checkout in free mode never invokes the payment provider", async () => {
    const pay = jest.fn();
    await expect(initiateDealerUpgrade({ dealerId: "d1", planId: "p", phone: "254711000000", initiatePayment: pay })).rejects.toMatchObject({ code: "DEALER_CHECKOUT_DISABLED" });
    expect(pay).not.toHaveBeenCalled();
  });
  test("the admin 'listings locked' switch still blocks in free mode", async () => {
    locked = true;
    await expect(assertDealerCanCreateListing("d1")).rejects.toMatchObject({ code: "LISTINGS_LOCKED", status: 403 });
  });
});

describe("when the admin requires a subscription", () => {
  beforeEach(() => policySvc.__setDealerListingPolicyForTests({ subscriptionRequired: true }));
  test("paid mode does not bypass an unavailable subscription store", async () => {
    subscriptionFails = true;
    await expect(assertDealerCanCreateListing("d1")).rejects.toThrow("subscription unavailable");
  });
  test("no plan => 402 SUBSCRIPTION_REQUIRED", async () => {
    await expect(assertDealerCanCreateListing("d1")).rejects.toMatchObject({ code: "SUBSCRIPTION_REQUIRED", status: 402 });
  });
  test("an admin-granted plan lets the dealer list", async () => {
    subs = [plan()];
    await expect(assertDealerCanCreateListing("d1")).resolves.toBeTruthy();
  });
  test("plan cap is enforced", async () => {
    subs = [plan({ listing_max: 2 })]; used = 2;
    await expect(assertDealerCanCreateListing("d1")).rejects.toMatchObject({ code: "LISTING_LIMIT_REACHED" });
  });
  test("expired plan is refused", async () => {
    subs = [plan({ expires_at: new Date(Date.now() - 1000).toISOString() })];
    await expect(assertDealerCanCreateListing("d1")).rejects.toMatchObject({ code: "SUBSCRIPTION_REQUIRED" });
  });
  test("locked still blocks", async () => {
    subs = [plan()]; locked = true;
    await expect(assertDealerCanCreateListing("d1")).rejects.toMatchObject({ code: "LISTINGS_LOCKED" });
  });
});

describe("persisting the setting", () => {
  test("update stores the boolean with actor + stamp, and it reads back", async () => {
    const r = await policySvc.updateDealerListingPolicy({ subscriptionRequired: true, actorId: "admin1" });
    expect(r.before.subscriptionRequired).toBe(false);
    expect(upserted.key).toBe("dealer_listing_policy");
    expect(upserted.value).toMatchObject({ subscriptionRequired: true, updatedBy: "admin1" });
    expect((await policySvc.getDealerListingPolicy()).subscriptionRequired).toBe(true);
    await policySvc.updateDealerListingPolicy({ subscriptionRequired: false, actorId: "admin1" });
    expect((await policySvc.getDealerListingPolicy()).subscriptionRequired).toBe(false);
  });
  test("production cannot activate an uncertified paid mode, but can keep free", async () => {
    process.env.NODE_ENV = "production";
    try {
      await expect(policySvc.updateDealerListingPolicy({ subscriptionRequired: true, actorId: "owner" })).rejects.toMatchObject({ code: "DEALER_PAID_MODE_NOT_CERTIFIED", status: 409 });
      expect(upserted).toBeNull();
      await expect(policySvc.updateDealerListingPolicy({ subscriptionRequired: false, actorId: "owner" })).resolves.toBeTruthy();
    } finally { process.env.NODE_ENV = "test"; }
  });
  test("an explicitly certified release record on the canonical row permits the existing toggle without a code change", async () => {
    const evidence = { approved: true, certificateReference: "disposable-certificate", transitionPolicyReference: "disposable-transition", approvedAt: new Date().toISOString(), approvedBy: "test-owner" };
    policyRow = { value: { subscriptionRequired: false, paidRelease: evidence } };
    process.env.NODE_ENV = "production";
    try {
      await expect(policySvc.updateDealerListingPolicy({ subscriptionRequired: true, actorId: "admin1" })).resolves.toBeTruthy();
      expect(upserted.value.paidRelease).toEqual(evidence);
      expect((await policySvc.getDealerListingPolicy()).subscriptionRequired).toBe(true);
    } finally { process.env.NODE_ENV = "test"; }
  });
  test("unavailable configuration cannot be overwritten", async () => {
    readFails = true;
    await expect(policySvc.updateDealerListingPolicy({ subscriptionRequired: false, actorId: "owner" })).rejects.toMatchObject({ code: "DEALER_LISTING_POLICY_UNAVAILABLE" });
    expect(upserted).toBeNull();
  });
  test.each([["yes"], [1], [undefined], [null]])("rejects a non-boolean (%p)", async (v) => {
    await expect(policySvc.updateDealerListingPolicy({ subscriptionRequired: v })).rejects.toMatchObject({ code: "DEALER_LISTING_POLICY_INVALID", status: 400 });
  });
});

describe("subscription invalid state and true outages remain distinguishable", () => {
  test.each([
    [cancelDealerSubscription, "kayard_cancel_dealer_subscription_atomic", "No active subscription to cancel"],
    [reactivateDealerSubscription, "kayard_reactivate_dealer_subscription_atomic", "No cancellable subscription is available for reactivation"],
  ])("explicit SQL state conflict returns 409; other failure remains an error", async (handler, name, message) => {
    rpc.mockResolvedValueOnce({ error: { code: "P0001", message } });
    await expect(handler("d1")).rejects.toMatchObject({ statusCode: 409, message });
    expect(rpc).toHaveBeenCalledWith(name, { p_dealer: "d1" });
    const outage = { code: "08006", message: "connection failed" };
    rpc.mockResolvedValueOnce({ error: outage });
    await expect(handler("d1")).rejects.toBe(outage);
    rpc.mockResolvedValueOnce({ data: { id: "sub" }, error: null });
    await expect(handler("d1")).resolves.toEqual({ id: "sub" });
  });
});
