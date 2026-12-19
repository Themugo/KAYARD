// backend/services/escrow.service.js - Production v2.0 (State Machine)
// ─────────────────────────────────────────────────────────────
// Escrow service with atomic state machine transitions,
// idempotency, ledger integration, and full audit logging.
// ─────────────────────────────────────────────────────────────

import { findById, findOne, create } from "../db/index.js";
import { STATES, validateTransition } from "../services/escrowStateMachine.js";
import { logInfo, logError } from "../utils/logger.js";
import { atomicTransitionEscrow } from "../utils/atomicTransactions.js";
import { recordEscrowDeposit } from "./ledgerService.js";
import { syncPurchaseOutcomeFromEscrow } from "./marketplaceFulfilment.service.js";
import { resolveEscrowCustody } from "./escrowConfiguration.service.js";
import { buildReleaseTerms } from "./escrowReleasePolicy.service.js";
import { calculateCommissionForAmount } from "./commission.service.js";

// One commission calculation for escrow and reconciliation: services/commission.service.js (pure maths in utils/commission.js).
const calculateCommission = async (amount) => {
  const { commission, sellerAmount } = await calculateCommissionForAmount(amount);
  return { commission, sellerAmount };
};

export const createEscrow = async (data) => {
  try {
    const { commission, sellerAmount } = await calculateCommission(data.amount);
    // Bind the custody account at creation unless the caller already did.
    const custody = data.custodianAccount ? {} : await resolveEscrowCustody({ amount: data.amount });

    const releaseTerms = await buildReleaseTerms(); // recorded once; later policy changes never rewrite this escrow
    const escrow = await create("escrows", {
      ...custody,
      ...data,
      releaseTerms,
      commission,
      sellerAmount,
      status: STATES.PENDING,
      history: [{ action: "Escrow created", at: new Date() }],
    });

    logInfo("Escrow created", { escrowId: escrow.id, amount: data.amount });
    return escrow;
  } catch (err) {
    logError("Escrow create failed", err);
    throw err;
  }
};

export const fundEscrow = async (escrowId, { idempotencyKey, paymentId } = {}) => {
  const result = await atomicTransitionEscrow({
    escrowId, nextStatus: STATES.FUNDED, actorId: null, role: "system",
    idempotencyKey,
  });
  const escrow = await findById("escrows", escrowId);
  if (escrow?.status === STATES.FUNDED && Number(escrow.amount) > 0) {
    // Ledger posting is deliberately idempotent by external reference. A
    // retry after a provider/network failure therefore converges on one
    // financial entry rather than creating a duplicate deposit.
    await recordEscrowDeposit({
      payment_id: paymentId || escrowId,
      user_id: escrow.buyer,
      amount: Number(escrow.amount),
    });
  }
  logInfo("Escrow funded atomically", { escrowId, paymentId, amount: escrow?.amount });
  return escrow || result;
};

export const confirmVehicle = async (escrowId, userId, { idempotencyKey } = {}) => {
  await atomicTransitionEscrow({
    escrowId, nextStatus: STATES.VEHICLE_CONFIRMED, actorId: userId, role: "buyer",
    idempotencyKey,
  });
  return findById("escrows", escrowId);
};

export const deliverEscrow = async (escrowId, userId, { idempotencyKey } = {}) => {
  await atomicTransitionEscrow({
    escrowId, nextStatus: STATES.DELIVERED, actorId: userId, role: "seller",
    idempotencyKey,
  });
  return findById("escrows", escrowId);
};

// AUTHORITY CONTRACT: this transitions the escrow as role "admin". Callers MUST
// have already verified escrow-release authority (canActAsEscrowAdmin +
// APPROVE_ESCROW_RELEASE, as POST /api/escrow/:id/release does). Never call it
// on behalf of a buyer or seller (see auctionFulfilment.service.js, 2026-10-18).
export const releaseEscrow = async (escrowId, adminId, { idempotencyKey } = {}) => {
  const escrow = await findById("escrows", escrowId);
  if (!escrow) throw new Error("Escrow not found");
  // Explicitly select the canonical role. The DB function enforces whether
  // this actor may release from the current state.
  const role = "admin";
  const result = await atomicTransitionEscrow({
    escrowId, nextStatus: STATES.RELEASED, actorId: adminId, role,
    idempotencyKey,
  });
  const released = await findById("escrows", escrowId);
  // The database transition is the sole financial authority for release.
  // It posts seller settlement + commission inside the same transaction as
  // the state change. Do not post a second application-side ledger event.
  await syncPurchaseOutcomeFromEscrow(escrowId, "released", { actorId: adminId });
  logInfo("Escrow released atomically", { escrowId, sellerAmount: result?.sellerAmount, commission: result?.commission });
  return released || result;
};

export const autoReleaseEscrow = async (escrowId) => {
  const result = await atomicTransitionEscrow({
    escrowId, nextStatus: STATES.RELEASED, actorId: null, role: "system",
    idempotencyKey: `auto-release:${escrowId}`,
  });
  const escrow = await findById("escrows", escrowId);
  await syncPurchaseOutcomeFromEscrow(escrowId, "released", { actorId: null, auto: true });
  logInfo("Escrow auto-released atomically", { escrowId, sellerAmount: result?.sellerAmount, commission: result?.commission });
  return escrow || result;
};

export const refundEscrow = async (escrowId, adminId, reason, { idempotencyKey } = {}) => {
  const result = await atomicTransitionEscrow({
    escrowId, nextStatus: STATES.REFUNDED, actorId: adminId, role: "admin",
    idempotencyKey, reason,
  });
  const escrow = await findById("escrows", escrowId);
  await syncPurchaseOutcomeFromEscrow(escrowId, "refunded", { actorId: adminId, reason });
  logInfo("Escrow refunded atomically", { escrowId, reason });
  return escrow || result;
};

export const disputeEscrow = async (escrowId, userId, role, reason) => {
  await atomicTransitionEscrow({
    escrowId, nextStatus: STATES.DISPUTED, actorId: userId, role,
    reason,
  });
  await syncPurchaseOutcomeFromEscrow(escrowId, "disputed", { actorId: userId, reason });
  return findById("escrows", escrowId);
};

export const closeEscrow = async (escrowId, userId, role, { req, reason = null } = {}) => {
  const escrow = await findById("escrows", escrowId);
  if (!escrow) throw new Error("Escrow not found");

  const validation = validateTransition(escrow.status, STATES.CLOSED, role, escrow);
  if (!validation.allowed) throw new Error(validation.reason);

  // Closure is an escrow state transition too. Do not use a direct document
  // update here: a concurrent release/dispute could otherwise race this
  // emergency operation and bypass the database row lock/idempotency guard.
  const result = await atomicTransitionEscrow({
    escrowId,
    nextStatus: STATES.CLOSED,
    actorId: userId,
    role,
    idempotencyKey: req?.idempotencyKey || null,
    reason: reason || "Administrative closure",
  });

  return (await findById("escrows", escrowId)) || result;
};
