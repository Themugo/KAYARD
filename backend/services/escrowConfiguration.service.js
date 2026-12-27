// KAYARD escrow custody configuration.
// Vehicle purchase funds are NOT collected through M-Pesa STK. Until a future
// KAYARD e-wallet/custody rail exists, escrow funding is by bank transfer into
// an admin-configured KAYARD escrow account.

import { findById, findOne, findAll, create, update, remove } from "../db/index.js";
import { emitToUsers, COMMUNICATION_EVENTS } from "./communicationEvents.service.js";
import { AppError } from "../utils/AppError.js";

const DEFAULT_RULES = Object.freeze({
  enabled: false,
  privateSellerRequirement: "mandatory", // mandatory | optional | disabled
  fundingMethods: ["bank_transfer"],
  releaseDays: 1,
  releaseOnBuyerConfirmation: false,
  minimumAmount: 0,
  maximumAmount: null,
  commissionPct: 0,
  futureWalletEnabled: false,
});

const mergeRules = (rules = {}) => ({ ...DEFAULT_RULES, ...rules, fundingMethods: ["bank_transfer"] });

export async function getEscrowRules() {
  const config = await findOne("platform_config", {});
  return mergeRules(config?.escrowRules || config?.escrow_rules || {});
}

/** Persist the release policy (days and/or release-on-buyer-confirmation) into platform_config.escrow_rules (merge: other rules untouched). Returns the saved rules. */
export async function saveEscrowReleasePolicy(changes) {
  const config = await findOne("platform_config", {});
  if (!config?.id) throw Object.assign(new Error("Platform configuration row is missing"), { status: 503 });
  const current = config.escrowRules || config.escrow_rules || {};
  const next = { ...current };
  if (changes.releaseDays !== undefined) next.releaseDays = changes.releaseDays;
  if (changes.releaseOnBuyerConfirmation !== undefined) next.releaseOnBuyerConfirmation = changes.releaseOnBuyerConfirmation;
  await update("platform_config", config.id, { escrowRules: next });
  return mergeRules(next);
}

export async function getActiveEscrowAccounts() {
  return findAll("escrow_accounts", {
    filters: { isActive: true },
    orderBy: [{ field: "isPrimary", ascending: false }, { field: "createdAt", ascending: true }],
  });
}

export async function getPrimaryEscrowAccount() {
  const primary = await findOne("escrow_accounts", { isActive: true, isPrimary: true });
  if (primary) return primary;
  return findOne("escrow_accounts", { isActive: true });
}

export async function getEscrowAccountById(id) {
  return findById("escrow_accounts", id);
}

export async function saveEscrowAccount(data, id = null) {
  const payload = {
    accountName: String(data.accountName || "").trim(),
    accountType: "bank",
    bankName: String(data.bankName || "").trim(),
    accountNumber: String(data.accountNumber || "").trim(),
    branch: String(data.branch || "").trim() || null,
    currency: String(data.currency || "KES").toUpperCase(),
    isActive: data.isActive !== false,
    isPrimary: data.isPrimary === true,
    notes: String(data.notes || "").trim() || null,
  };
  if (!payload.accountName || !payload.bankName || !payload.accountNumber) {
    throw AppError.badRequest("Escrow bank account name, bank name and account number are required");
  }
  if (id) {
    try {
      return await update("escrow_accounts", id, payload);
    } catch (error) {
      // The update is constrained by the primary key and uses .single().
      // No matching row is a 404, not an infrastructure failure.
      if (error?.code === "PGRST116") throw AppError.notFound("Escrow account not found");
      throw error;
    }
  }
  return create("escrow_accounts", payload);
}

export async function removeEscrowAccount(id) {
  const account = await findById("escrow_accounts", id);
  if (!account) throw AppError.notFound("Escrow account not found");
  const inUse = await findOne("escrows", { custodianAccount: id });
  if (inUse) throw AppError.conflict("This escrow account is referenced by an escrow and cannot be deleted; deactivate it instead");
  await remove("escrow_accounts", id);
  return true;
}

export async function validatePrivateSellerEscrow({ car, seller, amount }) {
  if (!seller || seller.role !== "user") { // operator precedence: this was `!seller.role === "user"`, which is always false
    throw new Error("KAYARD.KE vehicle escrow is available only for private-seller transactions");
  }

  const rules = await getEscrowRules();
  if (!rules.enabled || rules.privateSellerRequirement === "disabled") {
    throw new Error("Private-seller escrow is currently disabled by KAYARD.KE administration");
  }
  if (rules.minimumAmount > 0 && Number(amount) < Number(rules.minimumAmount)) {
    throw new Error(`Escrow minimum is KES ${Number(rules.minimumAmount).toLocaleString("en-KE")}`);
  }
  if (rules.maximumAmount != null && Number(amount) > Number(rules.maximumAmount)) {
    throw new Error(`Escrow maximum is KES ${Number(rules.maximumAmount).toLocaleString("en-KE")}`);
  }

  const account = await getPrimaryEscrowAccount();
  if (!account) throw new Error("No active KAYARD.KE escrow bank account is configured by an administrator");
  return { rules, account };
}

/**
 * Custody terms for a NEW escrow. Applied by every code path that inserts an
 * escrow so that:
 *  - the admin-configured minimum/maximum are actually enforced (they were
 *    displayed in the funding instructions but nothing enforced them), and
 *  - the escrow is bound to the custody account the buyer is told to pay into
 *    (kayard_verify_escrow_funding_atomic refuses an escrow with no bound
 *    account, so an unbound escrow could never be funded).
 * Fails closed: no active account, or an amount outside the rules, means no
 * escrow is created.
 */
export async function resolveEscrowCustody({ amount }) {
  const rules = await getEscrowRules();
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) throw Object.assign(new Error("Escrow amount must be greater than zero"), { status: 400 });
  if (rules.minimumAmount > 0 && value < Number(rules.minimumAmount)) {
    throw Object.assign(new Error(`Escrow minimum is KES ${Number(rules.minimumAmount).toLocaleString("en-KE")}`), { status: 409 });
  }
  if (rules.maximumAmount != null && value > Number(rules.maximumAmount)) {
    throw Object.assign(new Error(`Escrow maximum is KES ${Number(rules.maximumAmount).toLocaleString("en-KE")}`), { status: 409 });
  }
  const account = await getPrimaryEscrowAccount();
  if (!account) throw Object.assign(new Error("No active KAYARD.KE escrow bank account is configured by an administrator"), { status: 409 });
  return { custodianAccount: account.id, fundingMethod: "bank_transfer" };
}

export function sanitizeEscrowAccount(account) {
  if (!account) return null;
  return {
    id: account.id,
    accountName: account.accountName,
    accountType: "bank",
    bankName: account.bankName,
    accountNumber: account.accountNumber,
    branch: account.branch,
    currency: account.currency || "KES",
    notes: account.notes || null,
  };
}

export async function verifyEscrowFunding(escrowId, actorId, fundingReference) {
  const { atomicVerifyEscrowFunding } = await import("../utils/atomicTransactions.js");
  const result = await atomicVerifyEscrowFunding(escrowId, actorId, fundingReference);

  const escrow = await findById("escrows", escrowId);
  if (escrow?.auctionOutcomeId) {
    const { markAuctionEscrowFunded } = await import("./auctionFulfilment.service.js");
    await markAuctionEscrowFunded({ outcomeId: escrow.auctionOutcomeId, escrowId, fundingReference, actorId }).catch(() => {});
  }
  const recipients = [escrow?.buyer, escrow?.seller].filter(Boolean);
  if (recipients.length) {
    await emitToUsers(recipients, {
      eventType: COMMUNICATION_EVENTS.ESCROW_FUNDED,
      category: "transactional",
      title: "Escrow funded",
      message: `KAYARD.KE has verified the escrow funding for KES ${Number(escrow?.amount || 0).toLocaleString("en-KE")}. Funds are now held under the configured custody process.`,
      channels: ["in_app", "email", "sms", "whatsapp"],
      metadata: {
        escrowId,
        fundingReference,
        carId: escrow?.car || null,
      },
    });
  }

  return result;
}
