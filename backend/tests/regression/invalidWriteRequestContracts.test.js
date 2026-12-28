import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import express from "express";
import { once } from "node:events";

const findById = jest.fn();
const findOne = jest.fn();
const create = jest.fn();
const update = jest.fn();
const remove = jest.fn();
const audit = jest.fn();
const closeAuction = jest.fn();
const carRead = jest.fn();
const noOp = (_req, _res, next) => next();
jest.unstable_mockModule("../../db/index.js", () => ({ findById, findOne, findAll: jest.fn(), create, update, remove }));
jest.unstable_mockModule("../../services/communicationEvents.service.js", () => ({ emitToUsers: jest.fn(), COMMUNICATION_EVENTS: {} }));
jest.unstable_mockModule("../../models/AuditLog.js", () => ({ default: { create: audit } }));
jest.unstable_mockModule("../../utils/io.js", () => ({ getIO: () => null }));
jest.unstable_mockModule("../../models/Car.js", () => ({ default: { findById: () => ({ lean: carRead }) } }));
jest.unstable_mockModule("../../models/User.js", () => ({ default: {} }));
jest.unstable_mockModule("../../models/Bid.js", () => ({ default: {} }));
jest.unstable_mockModule("../../middleware/auth.js", () => ({ protect: noOp, adminOnly: noOp }));
jest.unstable_mockModule("../../middleware/rbac.js", () => ({ requirePermission: () => noOp }));
jest.unstable_mockModule("../../middleware/validate.js", () => ({ validateObjectId: noOp }));
jest.unstable_mockModule("../../services/auctionClose.service.js", () => ({ closeAuction }));
jest.unstable_mockModule("../../services/auctionLifecycle.service.js", () => ({ startAuction: jest.fn(), extendAuction: jest.fn() }));
jest.unstable_mockModule("../../services/auctionSuccessFee.service.js", () => ({ listAllFees: jest.fn(), setFeeStatus: jest.fn() }));

const escrow = await import("../../services/escrowConfiguration.service.js");
const governance = await import("../../controllers/governanceController.js");
const auctionRoutes = (await import("../../routes/auctionAdminRoutes.js")).default;
const errorHandler = (await import("../../middleware/errorHandler.js")).default;
const admin = { id: "00000000-0000-4000-8000-000000000001", role: "admin" };
const missingId = "00000000-0000-4000-8000-0000000000aa";
const mockRes = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() });
beforeEach(() => jest.resetAllMocks());

describe("escrow account validation preserves operational errors", () => {
  const valid = { accountName: "Custody", bankName: "Test bank", accountNumber: "001234" };
  test.each([null, missingId])("empty request for %s is 400 and does not write", async (id) => {
    await expect(escrow.saveEscrowAccount({}, id)).rejects.toMatchObject({ statusCode: 400 });
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });
  test("valid edit with missing primary key is 404", async () => {
    update.mockRejectedValue({ code: "PGRST116" });
    await expect(escrow.saveEscrowAccount(valid, missingId)).rejects.toMatchObject({ statusCode: 404 });
  });
  test("delete nonexistent account is 404, with no delete", async () => {
    findById.mockResolvedValue(null);
    await expect(escrow.removeEscrowAccount(missingId)).rejects.toMatchObject({ statusCode: 404 });
    expect(remove).not.toHaveBeenCalled();
  });
  test("referenced account is 409, with no delete", async () => {
    findById.mockResolvedValue({ id: missingId });
    findOne.mockResolvedValue({ id: "existing-escrow" });
    await expect(escrow.removeEscrowAccount(missingId)).rejects.toMatchObject({ statusCode: 409 });
    expect(remove).not.toHaveBeenCalled();
  });
  test("genuine database outage remains unclassified", async () => {
    const outage = Object.assign(new Error("connection failure"), { code: "08006" });
    update.mockRejectedValue(outage);
    await expect(escrow.saveEscrowAccount(valid, missingId)).rejects.toBe(outage);
    findById.mockRejectedValue(outage);
    await expect(escrow.removeEscrowAccount(missingId)).rejects.toBe(outage);
  });
  test("valid creation retains custody fields", async () => {
    create.mockResolvedValue({ id: "account" });
    await expect(escrow.saveEscrowAccount(valid)).resolves.toEqual({ id: "account" });
    expect(create).toHaveBeenCalledWith("escrow_accounts", expect.objectContaining({ ...valid, accountType: "bank", currency: "KES" }));
  });
});

const governanceCases = [
  ["createPolicy", "governance_policies", { name: "Policy", description: "Details" }],
  ["createChangeRequest", "change_requests", { title: "Change", description: "Details" }],
  ["createApprovalRule", "approval_rules", { name: "Rule" }],
  ["createFeatureLifecycle", "feature_lifecycles", { name: "Feature" }],
  ["createRisk", "risk_assessments", { title: "Risk", severity: "high" }],
  ["createStandard", "enterprise_standards", { name: "Standard" }],
  ["createCountryRule", "country_rules", { countryCode: "KE", name: "Rule" }],
  ["createPartnerRequirement", "partner_requirements", { partnerType: "garage", name: "Requirement" }],
  ["createRelease", "releases", { name: "Release" }],
  ["createDecision", "decision_registers", { title: "Decision", decision: "Approved" }],
];
describe("governance create schemas reject invalid requests before persistence", () => {
  test.each(governanceCases)("%s rejects the empty audit payload, and accepts valid required fields", async (handler, table, valid) => {
    const bad = mockRes();
    await governance[handler]({ user: admin, body: {} }, bad);
    expect(bad.status).toHaveBeenCalledWith(400);
    expect(create).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
    create.mockResolvedValue({ id: "record" });
    const good = mockRes();
    await governance[handler]({ user: admin, body: valid }, good);
    expect(good.json).toHaveBeenCalledWith({ success: true, data: { id: "record" } });
    expect(create).toHaveBeenCalledWith(table, expect.objectContaining(valid));
    expect(audit).toHaveBeenCalledTimes(1);
  });
  test("snake_case remains accepted and conflicting/missing final values are refused", async () => {
    create.mockResolvedValue({ id: "record" });
    await governance.createCountryRule({ user: admin, body: { country_code: "KE", name: "Rule" } }, mockRes());
    expect(create).toHaveBeenCalledTimes(1);
    const res = mockRes();
    await governance.createCountryRule({ user: admin, body: { countryCode: "KE", country_code: "", name: "Rule" } }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe("admin auction close endpoint", () => {
  async function invoke() {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = admin; next(); });
    app.use(auctionRoutes);
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/${missingId}/end`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Admin recovery: listing under review" }) });
      return { status: response.status, data: await response.json() };
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  }
  test("a force end without an intervention reason is refused before any lookup or close", async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { req.user = admin; next(); });
    app.use(auctionRoutes);
    app.use(errorHandler);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}/${missingId}/end`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      expect(response.status).toBe(400);
      expect((await response.json()).code).toBe("AUCTION_INTERVENTION_REASON_REQUIRED");
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
    expect(closeAuction).not.toHaveBeenCalled();
  });
  test("missing car returns 404, never enters the atomic close", async () => {
    carRead.mockResolvedValue(null);
    expect((await invoke()).status).toBe(404);
    expect(closeAuction).not.toHaveBeenCalled();
  });
  test("existing car continues through canonical close, with real failures still 500", async () => {
    carRead.mockResolvedValue({ id: missingId });
    closeAuction.mockResolvedValue({ success: false });
    expect((await invoke()).status).toBe(500);
    expect(closeAuction).toHaveBeenCalledWith(missingId, expect.objectContaining({ reason: "admin_force_end" }));
  });
  test("a successful close is still successful", async () => {
    carRead.mockResolvedValue({ id: missingId });
    closeAuction.mockResolvedValue({ success: true, winner: null, finalBid: 0 });
    expect((await invoke()).status).toBe(200);
  });
});
