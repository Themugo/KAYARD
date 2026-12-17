import { describe, it, expect } from "@jest/globals";
import { dailyTrend, groupBidsByCar, groupBidsByUserAndCar } from "../../services/auctionIntegrityService.js";

describe("auction integrity JS grouping (replaces unsupported db.aggregate pipelines)", () => {
  it("groups bids per car with distinct bidders and counts", () => {
    const g = groupBidsByCar([
      { carId: "c1", user: "u1" }, { carId: "c1", user: "u2" }, { carId: "c1", user: "u1" }, { carId: "c2", user: "u1" }, { user: "x" },
    ]);
    const c1 = g.find((x) => x.id === "c1");
    expect(c1.bidCount).toBe(3);
    expect(c1.bidders.sort()).toEqual(["u1", "u2"]);
    expect(g).toHaveLength(2);
  });
  it("groups per user+car and keeps bid rows", () => {
    const g = groupBidsByUserAndCar([{ id: "b1", user: "u1", carId: "c1", amount: 5, createdAt: "t" }, { id: "b2", user: "u1", carId: "c1", amount: 6, createdAt: "t" }, { id: "b3", user: "u2", carId: "c1", amount: 7, createdAt: "t" }]);
    expect(g.find((x) => x.id.user === "u1").bidCount).toBe(2);
    expect(g).toHaveLength(2);
  });
  it("daily trend buckets by day, sorted ascending", () => {
    const t = dailyTrend([{ createdAt: "2026-12-02T10:00:00Z" }, { createdAt: "2026-12-01T10:00:00Z" }, { createdAt: "2026-12-02T23:00:00Z" }, { createdAt: "bad" }]);
    expect(t).toEqual([{ _id: "2026-12-01", count: 1 }, { _id: "2026-12-02", count: 2 }]);
  });
});
