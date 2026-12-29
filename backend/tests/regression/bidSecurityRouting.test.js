// Commitment payment routing: private sellers are always KAYARD-held (seller-supplied account ignored), every car gets its
// own M-Pesa AccountReference, no silent default amount, and bidder identity is one anonymous value everywhere.
import { jest, describe, it, expect, beforeEach } from "@jest/globals";

const CAR = "05752bf6-34b9-40e2-8566-68c01f133179";
const stk = jest.fn(async () => ({ CheckoutRequestID: "ws_1" }));
const gate = jest.fn();
const db = {
  findAll: jest.fn(async () => []), findById: jest.fn(async () => ({ id: CAR, status: "available", auctionStatus: "draft", paymentReference: "KY0000000123" })),
  findOne: jest.fn(async (t) => (t === "auction_setups" ? { car_id: CAR, publication_status: "published", config: { startsAt: new Date(Date.now()+3600000).toISOString(), commitment: { recipient: "organizer", recipientAccount: "SCAMMER-TILL" } } } : null)),
  create: jest.fn(async (_t, d) => ({ id: "tx", ...d })),
  update: jest.fn(async () => ({})),
};
jest.unstable_mockModule("../../services/mpesaService.js", () => ({ stkPush: stk }));
jest.unstable_mockModule("../../services/notification.service.js", () => ({ sendNotification: jest.fn() }));
jest.unstable_mockModule("../../db/index.js", () => db);
jest.unstable_mockModule("../../utils/supabase.js", () => ({ getSupabase: () => ({}) }));
jest.unstable_mockModule("../../services/securityPaymentStore.js", () => ({
  createSecurityPayment: jest.fn(async (p) => ({ row: { id: "tx", ...p } })), findSecurityPaymentByCheckout: jest.fn(), updateSecurityPayment: jest.fn(),
}));
jest.unstable_mockModule("../../services/privateSellerAuctionEligibility.service.js", () => ({ evaluatePrivateSellerAuctionEligibility: gate }));
const dealerCollection = jest.fn(async () => null);
jest.unstable_mockModule("../../services/dealerPaymentAccount.service.js", () => ({ resolveDealerCollection: dealerCollection }));
const { initiateBidSecurity } = await import("../../services/bidSecurityService.js");
const { resolveAutomatedCommitmentRoute } = await import("../../services/auctionCollectionRouting.service.js");
const { bidderNumber } = await import("../../utils/bidderIdentity.js");

beforeEach(() => { stk.mockClear(); dealerCollection.mockReset().mockResolvedValue(null); delete process.env.AUCTION_DEALER_DIRECT_COLLECTION_ENABLED; });

describe("bid commitment routing", () => {
  it("private seller: platform recipient, seller account ignored, per-car reference", async () => {
    gate.mockResolvedValue({ eligible: true, scope: "private_seller_proposal" });
    const r = await initiateBidSecurity({ auctionId: CAR, userId: "u1", phone: "0712345678", amount: 5000 });
    expect(r.success).toBe(true);
    expect(r.recipient).toBe("platform");
    expect(r.destination).toBeNull();
    expect(stk).toHaveBeenCalledWith("0712345678", 5000, { accountReference: "KY0000000123", transactionDesc: "Bid commitment" });
  });
  it("unverifiable seller type refuses payment without initiating an STK", async () => {
    gate.mockRejectedValue(new Error("down"));
    const r = await initiateBidSecurity({ auctionId: CAR, userId: "u1", phone: "0712345678", amount: 5000 });
    expect(r).toMatchObject({ success: false, code: "COLLECTION_UNAVAILABLE" });
    expect(stk).not.toHaveBeenCalled();
  });
  it("dealer: refuses an unverified destination instead of relying on configured account text", async () => {
    gate.mockResolvedValue({ eligible: true, scope: "not_private_seller" });
    const r = await initiateBidSecurity({ auctionId: CAR, userId: "u1", phone: "0712345678", amount: 5000 });
    expect(r).toMatchObject({ success: false, code: "COLLECTION_UNAVAILABLE" });
    expect(stk).not.toHaveBeenCalled();
  });
  it("manual collection never initiates an automated STK", async () => {
    db.findOne.mockResolvedValueOnce({publication_status:"published",config:{commitment:{collectionMode:"manual"}}});
    const r=await initiateBidSecurity({auctionId:CAR,userId:"u1",phone:"0712345678",amount:5000});
    expect(r.success).toBe(false); expect(stk).not.toHaveBeenCalled();
  });
  it("refuses instead of defaulting to a hidden amount", async () => {
    gate.mockResolvedValue({ eligible: true, scope: "not_private_seller" });
    const r = await initiateBidSecurity({ auctionId: CAR, userId: "u1", phone: "0712345678" });
    expect(r.success).toBe(false);
    expect(stk).not.toHaveBeenCalled();
  });
});

describe("dealer-direct collection", () => {
  const overrides = { consumerKey: "k", consumerSecret: "s", passkey: "p", shortCode: "174379", transactionType: "CustomerBuyGoodsOnline", partyB: "522522" };
  it("keeps dealer-direct collection disabled until the owner explicitly enables the migrated flow", async () => {
    gate.mockResolvedValue({ eligible: true, scope: "not_private_seller" });
    dealerCollection.mockResolvedValueOnce({ overrides, kind: "till", shortcode: "174379" });
    const r = await initiateBidSecurity({ auctionId: CAR, userId: "u1", phone: "0712345678", amount: 5000, holdId: null });
    expect(r).toMatchObject({ success: false, code: "COLLECTION_UNAVAILABLE" });
    expect(dealerCollection).not.toHaveBeenCalled();
    expect(stk).not.toHaveBeenCalled();
  });
  it("verified dealer account: STK uses dealer credentials only when owner enables the migrated flow", async () => {
    process.env.AUCTION_DEALER_DIRECT_COLLECTION_ENABLED = "true";
    gate.mockResolvedValue({ eligible: true, scope: "not_private_seller" });
    dealerCollection.mockResolvedValueOnce({ overrides, kind: "till", shortcode: "174379" });
    const r = await initiateBidSecurity({ auctionId: CAR, userId: "u1", phone: "0712345678", amount: 5000, holdId: null });
    expect(r.custody).toBe("dealer");
    expect(r.destination).toBe("522522");
    expect(r.accountReference).toBe("KY0000000123");
    expect(stk).toHaveBeenCalledWith("0712345678", 5000, { ...overrides, accountReference: "KY0000000123", transactionDesc: "Bid commitment" });
  });
  it("exposes the same effective custody to the public room as the STK route", async () => {
    const setup = { organizer_id: "d1", config: { commitment: { recipient: "organizer" } } };
    expect(await resolveAutomatedCommitmentRoute(setup, false)).toMatchObject({ blocked: true, custody: null });
    process.env.AUCTION_DEALER_DIRECT_COLLECTION_ENABLED = "true";
    dealerCollection.mockResolvedValueOnce({ overrides, kind: "till", shortcode: "174379" });
    expect((await resolveAutomatedCommitmentRoute(setup, false)).custody).toBe("dealer");
    expect((await resolveAutomatedCommitmentRoute(setup, true)).custody).toBe("kayard");
    dealerCollection.mockResolvedValueOnce(null);
    expect(await resolveAutomatedCommitmentRoute(setup, false)).toMatchObject({ blocked: true, custody: null });
  });
  it("missing and unreadable dealer accounts never launch an STK", async () => {
    process.env.AUCTION_DEALER_DIRECT_COLLECTION_ENABLED = "true";
    gate.mockResolvedValue({ eligible: true, scope: "not_private_seller" });
    for (const bad of [() => dealerCollection.mockResolvedValueOnce(null), () => dealerCollection.mockRejectedValueOnce(new Error("storage unavailable"))]) {
      bad();
      const r = await initiateBidSecurity({ auctionId: CAR, userId: "u1", phone: "0712345678", amount: 5000 });
      expect(r).toMatchObject({ success: false, code: "COLLECTION_UNAVAILABLE" });
      expect(stk).not.toHaveBeenCalled();
    }
  });
  it("explicit platform recipient is not authorised for a dealer auction", async () => {
    process.env.AUCTION_DEALER_DIRECT_COLLECTION_ENABLED = "true";
    const route = await resolveAutomatedCommitmentRoute({ organizer_id: "dealer", config: { commitment: { recipient: "platform" } } }, false);
    expect(route).toMatchObject({ blocked: true, custody: null });
    expect(dealerCollection).not.toHaveBeenCalled();
  });
  it("private seller never reaches the dealer account lookup", async () => {
    gate.mockResolvedValue({ eligible: true, scope: "private_seller_proposal" });
    dealerCollection.mockClear();
    const r = await initiateBidSecurity({ auctionId: CAR, userId: "u1", phone: "0712345678", amount: 5000 });
    expect(dealerCollection).not.toHaveBeenCalled();
    expect(r.custody).toBe("kayard");
  });
});

describe("bidder identity", () => {
  it("is stable, per auction, anonymous", () => {
    const a = bidderNumber("u1", CAR);
    expect(a).toMatch(/^K-[0-9A-F]{8}$/);
    expect(bidderNumber("u1", CAR)).toBe(a);
    expect(bidderNumber("u1", "other")).not.toBe(a);
  });
});
