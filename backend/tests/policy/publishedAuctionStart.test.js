import { describe, test, expect, jest, beforeEach } from "@jest/globals";
let setup;
jest.unstable_mockModule("../../db/index.js", () => ({ findOne: jest.fn(async () => setup) }));
const { getPublishedAuctionStart } = await import("../../services/publishedAuctionStart.service.js");
const now = Date.parse("2026-12-28T10:05:00Z");
beforeEach(() => { setup = { publication_status: "published", config: { startsAt: "2026-12-28T10:00:00Z", endsAt: "2026-12-28T10:15:00Z", startingBid: 100000, reservePrice: 200000, reserveMode: "hard" } }; });
describe("published manual auction start", () => {
  test("preserves the actual 15-minute schedule and terms", async () => {
    expect(await getPublishedAuctionStart("car", now)).toMatchObject({ durationMs: 600000, scheduledEndAt: "2026-12-28T10:15:00.000Z", startingBid: 100000, reservePrice: 200000, reserveMode: "hard" });
  });
  test("blocks absent and unpublished setup", async () => {
    setup = null; await expect(getPublishedAuctionStart("car", now)).rejects.toMatchObject({ code: "AUCTION_SETUP_REQUIRED" });
    setup = { publication_status: "draft" }; await expect(getPublishedAuctionStart("car", now)).rejects.toMatchObject({ code: "AUCTION_SETUP_REQUIRED" });
  });
  test("rejects early and expired starts", async () => {
    await expect(getPublishedAuctionStart("car", now - 600000)).rejects.toMatchObject({ code: "AUCTION_SCHEDULED" });
    await expect(getPublishedAuctionStart("car", now + 600000)).rejects.toMatchObject({ code: "AUCTION_SCHEDULE_EXPIRED" });
  });
});
