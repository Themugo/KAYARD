// startAuction: a personal account's NEW auction start needs the grant; dealers are unaffected; a revoked grant never touches a live auction.
import { describe, test, expect, jest, beforeEach } from "@jest/globals";
let car; let grantRow; let users; let globalEnabled;
jest.unstable_mockModule("../../db/index.js", () => ({
  findOne: jest.fn(async (t) => t === "system_settings" ? { value: { enabled: globalEnabled } } : grantRow), findById: jest.fn(async (t, id) => users[id] || null), findAll: jest.fn(), create: jest.fn(), update: jest.fn(),
}));
const atomicStart = jest.fn(async () => ({ starting_bid: 1, reserve_price: null, auction_end: "x" }));
jest.unstable_mockModule("../../utils/atomicTransactions.js", () => ({ atomicStartAuction: atomicStart, atomicStartScheduledAuction: atomicStart, atomicExtendAuction: jest.fn() }));
jest.unstable_mockModule("../../utils/securityLogger.js", () => ({ logActionFromReq: jest.fn(async () => {}) }));
jest.unstable_mockModule("../../services/auctionClose.service.js", () => ({ closeAuction: jest.fn() }));
jest.unstable_mockModule("../../services/communicationEvents.service.js", () => ({ emitCommunication: jest.fn(async () => {}), COMMUNICATION_EVENTS: {} }));
jest.unstable_mockModule("../../services/auctionEngagement.service.js", () => ({ notifyAuctionStartedToRegistrants: jest.fn(async () => {}), notifyAuctionFollowers: jest.fn(async () => {}) }));
jest.unstable_mockModule("../../services/privateSellerAuctionEligibility.service.js", () => ({ assertPrivateSellerAuctionEligible: jest.fn(async () => {}) }));
const chain = (v) => { const q = { select: () => q, lean: () => q, then: (r, j) => Promise.resolve(v()).then(r, j) }; return q; };
jest.unstable_mockModule("../../models/Car.js", () => ({ default: { findById: () => chain(() => car) } }));
const { startAuction } = await import("../../services/auctionLifecycle.service.js");
const U = "11111111-1111-4111-8111-111111111111"; const D = "44444444-4444-4444-8444-444444444444";
beforeEach(() => { atomicStart.mockClear(); grantRow = null; globalEnabled = true; users = { [U]: { id: U, role: "user", status: "approved", emailVerified: true }, [D]: { id: D, role: "dealer" } }; });
const run = () => startAuction({ carId: "c1", durationMs: 1000, startingBid: 1, req: {} });

describe("startAuction and the personal-account grant", () => {
  test("personal owner without a grant cannot start", async () => {
    car = { id: "c1", dealer: U, title: "t" };
    await expect(run()).rejects.toMatchObject({ code: "PERSONAL_AUCTION_NOT_GRANTED" });
    expect(atomicStart).not.toHaveBeenCalled();
  });
  test("personal owner with a grant starts (the DB gate still runs inside the transaction)", async () => {
    car = { id: "c1", dealer: U, title: "t" }; grantRow = { status: "granted" };
    await run(); expect(atomicStart).toHaveBeenCalledTimes(1);
  });
  test("revoked grant blocks a NEW start", async () => {
    car = { id: "c1", dealer: U, title: "t" }; grantRow = { status: "revoked" };
    await expect(run()).rejects.toMatchObject({ code: "PERSONAL_AUCTION_NOT_GRANTED" });
  });
  test("global disabled blocks a previously granted owner", async () => {
    car = { id: "c1", dealer: U, title: "t" }; grantRow = { status: "granted" }; globalEnabled = false;
    await expect(run()).rejects.toMatchObject({ code: "PERSONAL_AUCTION_SELLING_DISABLED" });
    expect(atomicStart).not.toHaveBeenCalled();
  });
  test("dealer starts with no grant at all", async () => {
    car = { id: "c1", dealer: D, title: "t" };
    await run(); expect(atomicStart).toHaveBeenCalledTimes(1);
  });
});
