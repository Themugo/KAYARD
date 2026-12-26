import { describe, it, expect, beforeEach, jest } from "@jest/globals";
const db = {
  findById: jest.fn(), findOne: jest.fn(), findAll: jest.fn(),
  create: jest.fn(), update: jest.fn(), remove: jest.fn(),
};
jest.unstable_mockModule("../../db/index.js", () => db);
jest.unstable_mockModule("../../services/communicationEvents.service.js", () => ({ emitToUsers: jest.fn(), COMMUNICATION_EVENTS: {} }));
const { saveEscrowAccount, removeEscrowAccount } = await import("../../services/escrowConfiguration.service.js");
const good = { accountName: "Test", bankName: "Bank", accountNumber: "00123" };
beforeEach(() => {
  jest.resetAllMocks();
  db.findById.mockResolvedValue({ id: "id", isActive: false });
  db.findOne.mockResolvedValue(null);
  db.create.mockImplementation(async (_, data) => data);
  db.update.mockImplementation(async (_, id, data) => ({ id, ...data }));
  db.remove.mockResolvedValue(true);
});
describe("escrow account contract", () => {
  it.each([{}, { ...good, accountNumber: 123 }, { ...good, accountName: [] }, { ...good, currency: "USD" }, { ...good, isActive: "false" }, { ...good, accountType: "wallet" }])("rejects invalid input before persistence", async data => {
    await expect(saveEscrowAccount(data)).rejects.toMatchObject({ status: 400 });
    expect(db.create).not.toHaveBeenCalled();
  });
  it("preserves account number formatting and bank-only defaults", async () => {
    expect(await saveEscrowAccount(good)).toMatchObject({ accountNumber: "00123", accountType: "bank", currency: "KES", isActive: true, isPrimary: false });
  });
  it("PATCH does not reset any omitted field", async () => {
    await saveEscrowAccount({ notes: " new " }, "id");
    expect(db.update).toHaveBeenCalledWith("escrow_accounts", "id", { notes: "new" });
  });
  it("rejects missing record without attempting mutation", async () => {
    db.findById.mockResolvedValue(null);
    await expect(saveEscrowAccount({ notes: "x" }, "id")).rejects.toMatchObject({ status: 404 });
    await expect(removeEscrowAccount("id")).rejects.toMatchObject({ status: 404 });
    expect(db.update).not.toHaveBeenCalled();
    expect(db.remove).not.toHaveBeenCalled();
  });
  it("never deletes a referenced account", async () => {
    db.findOne.mockResolvedValue({ id: "escrow" });
    await expect(removeEscrowAccount("id")).rejects.toMatchObject({ status: 409 });
    expect(db.remove).not.toHaveBeenCalled();
  });
  it("preserves concurrent FK rejection", async () => {
    db.remove.mockRejectedValue({ code: "23503", message: "escrows_custodian_account_fkey" });
    await expect(removeEscrowAccount("id")).rejects.toMatchObject({ status: 409 });
  });
  it("does not turn an actual persistence failure into a client error", async () => {
    const failure = new Error("connection lost");
    db.create.mockRejectedValue(failure);
    await expect(saveEscrowAccount(good)).rejects.toBe(failure);
    db.findById.mockRejectedValue(failure);
    await expect(removeEscrowAccount("id")).rejects.toBe(failure);
  });
});
