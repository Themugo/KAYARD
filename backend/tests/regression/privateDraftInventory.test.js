// Governance Slice 3 — publishing a private draft (service logic with injected dependencies) and the approval-never-publishes invariants.
import { describe, test, expect, jest } from "@jest/globals";
import fs from "node:fs";

let rpcImpl = async () => ({ data: { changed: true, status: "available" }, error: null });
const BASE = { id: "c1", dealer_id: "d1", status: "draft", deleted_at: null, brand: "Toyota", model: "Axio", year: 2016, price: 900000, images: [{ url: "https://x/a.jpg" }] };
let carRow = { ...BASE };
const calls = [];
jest.unstable_mockModule("../../utils/supabase.js", () => ({
  getSupabase: () => ({
    rpc: (name, args) => { calls.push(["rpc", name]); return rpcImpl(name, args); },
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: carRow, error: null }) }) }) }) }),
  }),
}));
const { publishDealerDraft, setDealerListingVisibility, mapLifecycleError } = await import("../../services/dealerListingSale.service.js");

const deps = (over = {}) => ({
  assertCanCreate: jest.fn(async () => { calls.push(["gate"]); return { subscriptionRequired: false }; }),
  rpc: jest.fn(async (n, a) => { calls.push(["rpc", n]); return rpcImpl(n, a); }),
  incrementListingCount: jest.fn(async () => { calls.push(["bump"]); }),
  ...over,
});
const reset = () => { calls.length = 0; rpcImpl = async () => ({ data: { changed: true, status: "available" }, error: null }); };

describe("publishDealerDraft", () => {
  test("plan capacity is checked BEFORE the database publish, and the free-plan counter moves only AFTER a real change", async () => {
    reset(); const d = deps();
    const out = await publishDealerDraft({ dealerId: "d1", carId: "c1" }, d);
    expect(calls.map((c) => c[0])).toEqual(["gate", "rpc", "bump"]);
    expect(d.rpc).toHaveBeenCalledWith("gov_publish_listing", { p_owner: "d1", p_car: "c1", p_correlation: null });
    expect(out).toMatchObject({ status: "available", previousStatus: "draft", draftPublished: true, changed: true, label: "Active" });
  });
  test("a plan refusal (402) is surfaced and nothing is published", async () => {
    reset(); const d = deps({ assertCanCreate: jest.fn(async () => { throw Object.assign(new Error("An active dealer subscription is required to list vehicles."), { code: "SUBSCRIPTION_REQUIRED", status: 402 }); }) });
    await expect(publishDealerDraft({ dealerId: "d1", carId: "c1" }, d)).rejects.toMatchObject({ status: 402, code: "SUBSCRIPTION_REQUIRED", expose: true });
    expect(d.rpc).not.toHaveBeenCalled();
  });
  test("a repeat (changed=false) does not move the counter again", async () => {
    reset(); rpcImpl = async () => ({ data: { changed: false, status: "available" }, error: null }); const d = deps();
    const out = await publishDealerDraft({ dealerId: "d1", carId: "c1" }, d);
    expect(out.changed).toBe(false); expect(d.incrementListingCount).not.toHaveBeenCalled();
  });
  test("a subscription-plan dealer's counter is never touched (capacity is counted from the cars themselves)", async () => {
    reset(); const d = deps({ assertCanCreate: jest.fn(async () => ({ subscriptionRequired: true })) });
    await publishDealerDraft({ dealerId: "d1", carId: "c1" }, d);
    expect(d.incrementListingCount).not.toHaveBeenCalled();
  });
  test("a counter failure never undoes a publication", async () => {
    reset(); const d = deps({ incrementListingCount: jest.fn(async () => { throw new Error("boom"); }) });
    await expect(publishDealerDraft({ dealerId: "d1", carId: "c1" }, d)).resolves.toMatchObject({ status: "available" });
  });
  test.each([
    ["GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING: x", 403, "DEALER_NOT_APPROVED_FOR_PUBLISHING"],
    ["GOV_PUBLISH_REQUIRES_EXPLICIT_ACTION: x", 409, "DRAFT_REQUIRES_PUBLISH_ACTION"],
    ["GOV_NOT_LISTING_OWNER: x", 403, "NOT_LISTING_OWNER"],
    ["GOV_LISTING_NOT_FOUND", 404, "CAR_NOT_FOUND"],
    ["GOV_INVALID_TRANSITION: only a draft can be published (current status: sold)", 409, "LISTING_NOT_ELIGIBLE_TO_PUBLISH"],
    ["GOV_LISTING_INCOMPLETE: missing price, images", 422, "LISTING_INCOMPLETE"],
  ])("database refusal %s maps to %i %s", async (message, status, code) => {
    reset(); rpcImpl = async () => ({ data: null, error: { message } });
    await expect(publishDealerDraft({ dealerId: "d1", carId: "c1" }, deps())).rejects.toMatchObject({ status, code, expose: true });
  });
  test("an incomplete draft reports WHICH details are missing", async () => {
    reset(); rpcImpl = async () => ({ data: null, error: { message: "GOV_LISTING_INCOMPLETE: missing price, images" } });
    await expect(publishDealerDraft({ dealerId: "d1", carId: "c1" }, deps())).rejects.toMatchObject({ missing: ["price", "images"] });
  });
  test("mapLifecycleError also recognises the guard errors raised by a direct status write", () => {
    expect(mapLifecycleError({ message: "GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING: this dealership may keep private drafts" })).toMatchObject({ status: 403, code: "DEALER_NOT_APPROVED_FOR_PUBLISHING" });
    expect(mapLifecycleError({ message: "GOV_DRAFT_CANNOT_BE_PROMOTED_OR_AUCTIONED: x" })).toMatchObject({ status: 409 });
  });
});

describe("setDealerListingVisibility routes drafts through gov_publish_listing", () => {
  test("a draft is published by gov_publish_listing, never by the generic lifecycle RPC", async () => {
    reset(); carRow = { ...BASE, status: "draft" };
    jest.unstable_mockModule("../../services/dealerSubscription.service.js", () => ({ assertDealerCanCreateListing: async () => ({ subscriptionRequired: true }) }));
    const out = await setDealerListingVisibility({ dealerId: "d1", carId: "c1", action: "publish" });
    expect(out.draftPublished).toBe(true);
    expect(calls.filter((c) => c[0] === "rpc").map((c) => c[1])).toEqual(["gov_publish_listing"]);
  });
  test("an incomplete draft is refused before any RPC (422 LISTING_INCOMPLETE)", async () => {
    reset(); carRow = { ...BASE, status: "draft", images: [] };
    await expect(setDealerListingVisibility({ dealerId: "d1", carId: "c1", action: "publish" })).rejects.toMatchObject({ status: 422, code: "LISTING_INCOMPLETE" });
    expect(calls.some((c) => c[0] === "rpc")).toBe(false);
  });
  test("a HIDDEN (paused) listing is still republished by the existing lifecycle RPC", async () => {
    reset(); carRow = { ...BASE, status: "hidden" };
    await setDealerListingVisibility({ dealerId: "d1", carId: "c1", action: "publish" }).catch(() => {});
    expect(calls.filter((c) => c[0] === "rpc").map((c) => c[1])).toEqual(["kayard_dealer_listing_lifecycle_atomic"]);
  });
});

describe("approval never publishes drafts (source invariants)", () => {
  const approval = fs.readFileSync(new URL("../../services/dealerApproval.service.js", import.meta.url), "utf8");
  test("the only automatic release on approval touches status 'pending' (held legacy listings), never 'draft'", () => {
    const m = /releaseHeldListings: async[\s\S]*?return \(data \|\| \[\]\)\.length;/.exec(approval)[0];
    expect(m).toMatch(/\.eq\("status", "pending"\)/);
    expect(m).not.toMatch(/draft/);
  });
  const car = fs.readFileSync(new URL("../../controllers/carController.js", import.meta.url), "utf8");
  test("createCar forces status draft in draft mode and spends no plan capacity on it", () => {
    expect(car).toMatch(/const draftMode = isDealer && \(req\.draftOnly === true/);
    expect(car).toMatch(/if \(draftMode\) \{ body\.status = "draft"/);
    expect(car).toMatch(/if \(draftMode\) \{\s*freeDealerListing = true;[\s\S]*?shouldIncrementListingCount = false;/);
  });
  test("click and favourite counters are behind requirePublicListing", () => {
    const routes = fs.readFileSync(new URL("../../routes/carRoutes.js", import.meta.url), "utf8");
    for (const name of ["click", "favorite"]) expect(routes).toMatch(new RegExp(`"/:id/${name}",\\s+optionalAuth,\\s+createLimiter,\\s+validateObjectId,\\s+requirePublicListing`));
  });
});
