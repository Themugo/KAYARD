import { beforeEach, test, expect, jest } from "@jest/globals";
const create = jest.fn();
jest.unstable_mockModule("../../models/AuditLog.js", () => ({ default: { create } }));
const { requireAuctionInterventionReason } = await import("../../middleware/auctionIntervention.js");
let req, res, next;
beforeEach(() => {
  create.mockReset().mockResolvedValue({});
  req = { body: {}, user: { id: "admin", role: "admin" }, params: { id: "car" }, ip: "127.0.0.1" };
  res = { status: jest.fn().mockReturnThis(), json: jest.fn() }; next = jest.fn();
});
test("missing reason blocks intervention", async () => {
  await requireAuctionInterventionReason("start")(req, res, next);
  expect(res.status).toHaveBeenCalledWith(400); expect(next).not.toHaveBeenCalled(); expect(create).not.toHaveBeenCalled();
});
test("records actor, reason and target before intervention", async () => {
  req.body.reason = "  Recover missed start  ";
  await requireAuctionInterventionReason("start")(req, res, next);
  expect(create).toHaveBeenCalledWith(expect.objectContaining({ actor: "admin", target: "car", details: { action: "start", reason: "Recover missed start" } }));
  expect(next).toHaveBeenCalledWith();
});
test("audit write failure blocks intervention", async () => {
  req.body.reason = "Recover missed start";
  const error = new Error("audit unavailable"); create.mockRejectedValue(error);
  await requireAuctionInterventionReason("start")(req, res, next);
  expect(next).toHaveBeenCalledWith(error);
});
