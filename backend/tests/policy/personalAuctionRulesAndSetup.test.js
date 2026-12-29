// Personal-account auctions (owner decision 2026-12-18): per-account grant, platform-fixed rules; dealers keep per-unit rules.
import { describe, test, expect, jest, beforeEach } from "@jest/globals";

// in-memory tables behind the db layer
let tables;
const match = (row, f) => Object.entries(f || {}).every(([k, v]) => row[k] === v);
jest.unstable_mockModule("../../db/index.js", () => ({
  findOne: jest.fn(async (t, f) => (tables[t] || []).find((r) => match(r, f)) || null),
  findById: jest.fn(async (t, id) => (tables[t] || []).find((r) => String(r.id) === String(id)) || null),
  findAll: jest.fn(async (t, o) => (tables[t] || []).filter((r) => match(r, o?.filters))),
  create: jest.fn(async (t, d) => { const row = { id: `${t}-${(tables[t] = tables[t] || []).length + 1}`, ...d }; tables[t].push(row); return row; }),
  update: jest.fn(async (t, id, d) => { const row = tables[t].find((r) => r.id === id); Object.assign(row, d); return row; }),
}));
jest.unstable_mockModule("../../utils/securityLogger.js", () => ({ logActionFromReq: jest.fn(async () => {}) }));
let eligible = true;
jest.unstable_mockModule("../../services/privateSellerAuctionEligibility.service.js", () => ({
  assertPrivateSellerAuctionEligible: jest.fn(async () => { if (!eligible) throw Object.assign(new Error("blocked"), { status: 409, code: "PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE" }); }),
}));

const rules = await import("../../utils/personalAuctionRules.js");
const grant = await import("../../services/personalAuctionGrant.service.js");
const setupSvc = await import("../../services/auctionSetup.service.js");
const contract = await import("../../services/auctionSetup.contract.js");
const policy = await import("../../services/auctionPlatformPolicy.service.js");

const U = "11111111-1111-4111-8111-111111111111";   // personal account
const D = "44444444-4444-4444-8444-444444444444";   // dealer
const goodCar = (id, owner) => ({ id, dealer: owner, status: "available", auctionStatus: "none", bidsCount: 0, vin: "V", registration_number: "KDA", logbook_verified: true, inspection_status: "passed", images: [1, 2, 3, 4, 5, 6], title: "t", description: "d", location_city: "Nairobi" });
const day = 86400000;
const window = () => ({ startsAt: new Date(Date.now() + 2 * day).toISOString(), endsAt: new Date(Date.now() + 5 * day).toISOString() });
const personalInput = (o = {}) => ({ startingBid: 800000, reservePrice: 900000, ...window(), collectionLocation: "Nairobi CBD", termsAccepted: true, ...o });
beforeEach(() => { eligible = true; tables = { users: [{ id: U, role: "user", status: "approved", emailVerified: true }, { id: D, role: "dealer", status: "approved" }], system_settings: [{ key: "personal_auction_selling_policy", value: { enabled: true } }], personal_auction_grants: [], auction_setups: [], cars: [goodCar("car-u", U), goodCar("car-d1", D), goodCar("car-d2", D)] }; });

describe("fixed rules for personal accounts", () => {
  test("seller may only set price, reserve, dates, collection place and terms", () => {
    expect(rules.validatePersonalAuctionInput(personalInput()).ok).toBe(true);
    for (const f of ["bidIncrement", "commitment", "antiSnipe", "settlement", "reserveMode", "paymentDeadlineHours", "defaultRules"]) {
      const r = rules.validatePersonalAuctionInput({ ...personalInput(), [f]: 1 });
      expect(r.ok).toBe(false); expect(r.errors[0]).toMatch(/fixed by KAYARD\.KE/);
    }
  });
  test("the built config carries the platform rules and passes the same validators dealers use", async () => {
    const c = rules.buildPersonalAuctionConfig(personalInput());
    expect(c).toMatchObject({ bidIncrement: 5000, antiSnipe: true, reserveMode: "hard", commitment: { required: true, recipient: "platform", type: "percent" }, settlement: { mode: "escrow", paymentMethod: "bank" } });
    const norm = contract.normalizeAuctionSetup(c);
    expect(contract.validateConfig(norm, { ownerRole: "user" })).toEqual([]);
    expect(policy.enforceAuctionPlatformPolicy(norm, policy.DEFAULT_AUCTION_PLATFORM_POLICY)).toEqual([]);
  });
  test("no reserve -> reserveMode none; the commitment never goes to the seller", () => {
    const c = rules.buildPersonalAuctionConfig(personalInput({ reservePrice: undefined }));
    expect(c.reserveMode).toBe("none"); expect(c.commitment.recipient).toBe("platform"); expect(c.commitment.recipientAccount).toBe("");
  });
  test("owner overrides in the platform policy are honoured", () => {
    expect(rules.buildPersonalAuctionConfig(personalInput(), { bidIncrement: 10000 }).bidIncrement).toBe(10000);
  });
});

describe("grant service", () => {
  test("nobody has a grant by default; assert refuses with a clear code", async () => {
    expect(await grant.hasPersonalAuctionGrant(U)).toBe(false);
    await expect(grant.assertPersonalAuctionGranted(U)).rejects.toMatchObject({ status: 403, code: "PERSONAL_AUCTION_NOT_GRANTED" });
  });
  test.each([false, "true", null, undefined])("global setting %s blocks an otherwise granted account", async (enabled) => {
    tables.system_settings[0].value = { enabled };
    await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "a", enabled: true, reason: "ID verified" });
    await expect(grant.assertPersonalAuctionGranted(U)).rejects.toMatchObject({ status: 403, code: "PERSONAL_AUCTION_SELLING_DISABLED" });
    expect(await grant.hasPersonalAuctionGrant(U)).toBe(true);
  });
  test("an existing grant does not override restricted account standing", async () => {
    await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "a", enabled: true, reason: "ID verified" });
    tables.users[0].access_state = "suspended";
    await expect(grant.assertPersonalAuctionGranted(U)).rejects.toMatchObject({ code: "ACCOUNT_NOT_ELIGIBLE" });
  });
  test("grant -> allowed; revoke -> refused again; history keeps who/when/why", async () => {
    await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "admin-1", enabled: true, reason: "ID verified" });
    await expect(grant.assertPersonalAuctionGranted(U)).resolves.toBeUndefined();
    await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "admin-2", enabled: false, reason: "complaint received" });
    await expect(grant.assertPersonalAuctionGranted(U)).rejects.toMatchObject({ code: "PERSONAL_AUCTION_NOT_GRANTED" });
    const row = tables.personal_auction_grants[0];
    expect(row.history.map((h) => [h.status, h.by, h.reason])).toEqual([["granted", "admin-1", "ID verified"], ["revoked", "admin-2", "complaint received"]]);
  });
  test("repeat is idempotent; revoking someone who never had a grant writes nothing", async () => {
    await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "a", enabled: true, reason: "ID verified" });
    expect((await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "a", enabled: true, reason: "again again" })).changed).toBe(false);
    tables.personal_auction_grants = [];
    expect((await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "a", enabled: false, reason: "never had" })).changed).toBe(false);
    expect(tables.personal_auction_grants).toHaveLength(0);
  });
  test("only personal accounts can hold it; a suspended account cannot be granted", async () => {
    await expect(grant.setPersonalAuctionGrant({ targetUser: tables.users[1], actorId: "a", enabled: true, reason: "dealer?" })).rejects.toMatchObject({ code: "NOT_A_PERSONAL_ACCOUNT" });
    await expect(grant.setPersonalAuctionGrant({ targetUser: { ...tables.users[0], status: "suspended" }, actorId: "a", enabled: true, reason: "suspended" })).rejects.toMatchObject({ code: "ACCOUNT_NOT_ELIGIBLE" });
  });
  test("fail closed: an unreadable store is a 503, never 'granted'", async () => {
    const db = await import("../../db/index.js");
    db.findOne.mockRejectedValueOnce(new Error("db down"));
    await expect(grant.assertPersonalAuctionGranted(U)).rejects.toMatchObject({ status: 503, code: "PERSONAL_AUCTION_GRANT_UNAVAILABLE" });
  });
  test("a malformed id is never granted", async () => { expect(await grant.hasPersonalAuctionGrant("../x")).toBe(false); });
});

describe("setup service enforces the grant for personal owners only", () => {
  const save = (carId, userId, config) => setupSvc.saveAuctionSetup({ carId, userId, body: { config }, req: {} });
  test("personal account WITHOUT a grant cannot save or publish a setup", async () => {
    await expect(save("car-u", U, rules.buildPersonalAuctionConfig(personalInput()))).rejects.toMatchObject({ status: 403, code: "PERSONAL_AUCTION_NOT_GRANTED" });
    await expect(setupSvc.publishAuctionSetup({ carId: "car-u", userId: U, req: {} })).rejects.toMatchObject({ code: "PERSONAL_AUCTION_NOT_GRANTED" });
    expect(tables.auction_setups).toHaveLength(0);
  });
  test("WITH a grant the setup is saved ready, then publishes only through the per-vehicle safety gate", async () => {
    await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "a", enabled: true, reason: "ID verified" });
    const saved = await save("car-u", U, rules.buildPersonalAuctionConfig(personalInput()));
    expect(saved.setup.publication_status).toBe("ready");
    eligible = false; // second lock: proposal/inspection/custody gate
    await expect(setupSvc.publishAuctionSetup({ carId: "car-u", userId: U, req: {} })).rejects.toMatchObject({ code: "PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE" });
    eligible = true;
    const pub = await setupSvc.publishAuctionSetup({ carId: "car-u", userId: U, req: {} });
    expect(pub.setup.publication_status).toBe("published");
  });
  test("revoking the grant stops a NOT-yet-published setup from publishing", async () => {
    await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "a", enabled: true, reason: "ID verified" });
    await save("car-u", U, rules.buildPersonalAuctionConfig(personalInput()));
    await grant.setPersonalAuctionGrant({ targetUser: tables.users[0], actorId: "a", enabled: false, reason: "complaint received" });
    await expect(setupSvc.publishAuctionSetup({ carId: "car-u", userId: U, req: {} })).rejects.toMatchObject({ code: "PERSONAL_AUCTION_NOT_GRANTED" });
  });
});

describe("dealers: per-unit auctions and rules, no grant needed", () => {
  const dealerCfg = (o) => contract.normalizeAuctionSetup({ startingBid: 1500000, bidIncrement: 20000, ...window(), termsAccepted: true, winnerFulfilment: { collectionLocation: "Yard, Thika Rd" }, commitment: { required: true, type: "fixed", amount: 50000 }, ...o });
  test("each vehicle keeps its OWN setup (reserve, increment, commitment) and saving one never touches another", async () => {
    await setupSvc.saveAuctionSetup({ carId: "car-d1", userId: D, body: { config: dealerCfg({ reservePrice: 1800000, reserveMode: "hard", bidIncrement: 25000 }) }, req: {} });
    await setupSvc.saveAuctionSetup({ carId: "car-d2", userId: D, body: { config: dealerCfg({ bidIncrement: 10000, commitment: { required: false } }) }, req: {} });
    const [a, b] = tables.auction_setups;
    expect(a.car_id).toBe("car-d1"); expect(b.car_id).toBe("car-d2");
    expect(a.config.bidIncrement).toBe(25000); expect(b.config.bidIncrement).toBe(10000);
    expect(a.config.reservePrice).toBe(1800000); expect(b.config.reservePrice).toBeNull();
    expect(a.config.commitment.required).toBe(true); expect(b.config.commitment.required).toBe(false);
    await setupSvc.saveAuctionSetup({ carId: "car-d1", userId: D, body: { config: dealerCfg({ bidIncrement: 30000 }) }, req: {} });
    expect(tables.auction_setups.find((s) => s.car_id === "car-d2").config.bidIncrement).toBe(10000);
    expect(tables.auction_setups).toHaveLength(2);
  });
  test("a dealer needs no personal-account grant", async () => {
    await expect(setupSvc.saveAuctionSetup({ carId: "car-d1", userId: D, body: { config: dealerCfg({}) }, req: {} })).resolves.toMatchObject({ setup: { publication_status: "ready" } });
  });
  test("a dealer cannot set up another dealer's vehicle", async () => {
    tables.cars.push(goodCar("car-x", "other-dealer"));
    await expect(setupSvc.saveAuctionSetup({ carId: "car-x", userId: D, body: { config: dealerCfg({}) }, req: {} })).rejects.toMatchObject({ status: 403 });
  });
  test("a required automated deposit cannot publish if dealer collection is disabled", async () => {
    delete process.env.AUCTION_DEALER_DIRECT_COLLECTION_ENABLED;
    await setupSvc.saveAuctionSetup({ carId: "car-d1", userId: D, body: { config: dealerCfg({}) }, req: {} });
    await expect(setupSvc.publishAuctionSetup({ carId: "car-d1", userId: D, req: {} })).rejects.toMatchObject({ status:422, details:{validationErrors:expect.arrayContaining([expect.stringMatching(/Automated dealer collection is not enabled/)])} });
  });
  test("a published per-unit setup is immutable (changes only by controlled amendment)", async () => {
    await setupSvc.saveAuctionSetup({ carId: "car-d1", userId: D, body: { config: dealerCfg({commitment:{required:false}}) }, req: {} });
    await setupSvc.publishAuctionSetup({ carId: "car-d1", userId: D, req: {} });
    await expect(setupSvc.saveAuctionSetup({ carId: "car-d1", userId: D, body: { config: dealerCfg({ bidIncrement: 1 }) }, req: {} })).rejects.toMatchObject({ status: 409 });
  });
});
