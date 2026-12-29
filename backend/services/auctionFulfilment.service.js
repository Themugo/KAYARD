import { findById, findOne, findAll, create, update, updateMany } from "../db/index.js";
import { logActionFromReq } from "../utils/securityLogger.js";
import { emitCommunication, COMMUNICATION_EVENTS } from "./communicationEvents.service.js";
import { getAuctionPlatformPolicy } from "./auctionPlatformPolicy.service.js";
import { ownershipService } from "../ownership/services/ownershipService.js";
import { openDispute as openEscrowDispute } from "./dispute.service.js";
import { governanceService } from "../governance/services/governanceService.js";
import { assertBidderAuthorized } from "./auctionRegistration.service.js";
import { getSupabase } from "../utils/supabase.js";
import { voidFeeForOutcome, accrueSuccessFee } from "./auctionSuccessFee.service.js";

const nowIso = () => new Date().toISOString();
const error = (message, status = 409, code = null) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });

const getContext = async (outcomeId) => {
  const outcome = await findById("auction_outcomes", outcomeId);
  if (!outcome) throw error("Auction outcome not found", 404);
  const car = await findById("cars", outcome.car_id);
  const setup = await findById("auction_setups", outcome.auction_setup_id);
  return { outcome, car, setup };
};

const requireOrganizer = (setup, actorId) => {
  if (!setup || String(setup.organizer_id) !== String(actorId)) throw error("Not authorized for this auction", 403);
};

const recordFulfilmentEvent = async ({ outcomeId, eventType, fromStatus = null, toStatus = null, actorId = null, reference = null, notes = null, metadata = {} }) => {
  await create("auction_fulfilment_events", { auction_outcome_id: outcomeId, event_type: eventType, from_status: fromStatus, to_status: toStatus, actor_id: actorId, reference, notes, metadata }).catch(() => {});
};

export async function listAuctionOperations({ organizerId = null, status = null, limit = 100 } = {}) {
  const filters = organizerId ? { organizer_id: organizerId } : {};
  if (status) filters.status = status;
  const outcomes = await findAll("auction_outcomes", { filters, limit: Math.min(Number(limit) || 100, 250), sort: { updated_at: -1 } });
  return Promise.all(outcomes.map(async (outcome) => ({
    ...outcome,
    car: await findById("cars", outcome.car_id),
  })));
}

export async function getAuctionOperationsCase(outcomeId) {
  const { outcome, car, setup } = await getContext(outcomeId);
  return { outcome, car, setup };
}

export async function markAuctionEscrowFunded({ outcomeId, escrowId, fundingReference = null, actorId = null }) {
  const outcome = await findById("auction_outcomes", outcomeId);
  if (!outcome) return null;
  if (String(outcome.escrow_id || "") !== String(escrowId)) return null;
  if (outcome.status === "completed" || outcome.status === "cancelled" || outcome.status === "disputed") return outcome;
  const updated = await update("auction_outcomes", outcome.id, {
    status: "payment_received",
    payment_status: "paid",
    paid_at: outcome.paid_at || nowIso(),
    collection_status: "ready_for_collection",
    transfer_status: "pending_collection",
    payment_receipt: fundingReference || outcome.payment_receipt || null,
  });
  await recordFulfilmentEvent({ outcomeId: outcome.id, eventType: "escrow_funded", fromStatus: outcome.status, toStatus: "payment_received", actorId, reference: fundingReference });
  return updated;
}

export async function markCollection({ outcomeId, actorId, status = "collected", collectionReference = null, notes = null, req = null }) {
  const { outcome, car, setup } = await getContext(outcomeId);
  requireOrganizer(setup, actorId);
  if (outcome.status === "completed") throw error("Completed fulfilment cannot be changed");
  const allowed = ["scheduled", "collected", "failed"];
  if (!allowed.includes(status)) throw error(`Invalid collection status '${status}'`, 400);
  if (["payment_due", "defaulted", "no_sale", "cancelled", "disputed"].includes(outcome.status)) throw error("Collection is not available in the current outcome state");
  if (outcome.payment_status !== "paid" && outcome.settlement_mode !== "escrow") throw error("Winner payment must be settled before collection");
  if (outcome.settlement_mode === "escrow" && outcome.escrow_id && !["funded", "vehicle_confirmed", "delivered", "released"].includes(String((await findById("escrows", outcome.escrow_id))?.status))) {
    throw error("Escrow must be funded before collection");
  }

  const guard = { id: outcome.id, status: outcome.status };
  const guarded = await updateMany("auction_outcomes", guard, {
    collection_status: status,
    collection_reference: collectionReference,
    collection_notes: notes,
    collection_at: status === "collected" ? nowIso() : outcome.collection_at || null,
    collection_updated_by: actorId,
    status: outcome.status === "payment_received" && status === "collected" ? "payment_received" : outcome.status,
  });
  if (!guarded.length) throw error("Auction outcome changed while collection was being updated; retry", 409, "AUCTION_CONCURRENT_UPDATE");
  const updated = guarded[0];

  if (status === "collected") {
    await emitCommunication({
      userId: outcome.winner_user_id,
      eventType: COMMUNICATION_EVENTS.ESCROW_DELIVERY_CONFIRMED,
      title: "Auction vehicle collection recorded",
      message: `${car?.title || "Your auction vehicle"} has been marked as collected. Complete the ownership transfer step to finish the auction fulfilment process.`,
      channels: ["in_app", "email", "sms"],
      metadata: { auctionOutcomeId: outcome.id, carId: outcome.car_id },
    }).catch(() => {});
  }

  await recordFulfilmentEvent({ outcomeId: outcome.id, eventType: "collection_updated", fromStatus: outcome.collection_status, toStatus: status, actorId, reference: collectionReference, notes });
  await logActionFromReq(req, "auction_collection_updated", { target: outcome.car_id, targetModel: "Car", details: { outcomeId: outcome.id, status, actorId, collectionReference } }).catch(() => {});
  return updated;
}

export async function markTransfer({ outcomeId, actorId, status = "completed", transferReference = null, notes = null, req = null }) {
  const { outcome, car, setup } = await getContext(outcomeId);
  const isOrganizer = setup && String(setup.organizer_id) === String(actorId);
  const isWinner = String(outcome.winner_user_id) === String(actorId);
  if (!isOrganizer && !isWinner) throw error("Not authorized for this ownership transfer", 403);
  if (outcome.status === "completed") {
    if (status === "completed" && outcome.transfer_status === "completed") { await accrueSuccessFee({ outcome }); return outcome; }
    throw error("Completed fulfilment cannot be changed");
  }
  const allowed = ["initiated", "completed", "failed"];
  if (!allowed.includes(status)) throw error(`Invalid transfer status '${status}'`, 400);
  if (outcome.collection_status !== "collected") throw error("Vehicle collection must be completed before ownership transfer");
  if (outcome.payment_status !== "paid") throw error("Winner payment is not settled");
  if (outcome.settlement_mode === "escrow" && outcome.escrow_id) {
    const escrow = await findById("escrows", outcome.escrow_id);
    if (escrow?.status !== "released") throw error("Escrow must be released before ownership transfer can be completed");
  }
  if (outcome.status === "disputed" || outcome.status === "cancelled" || outcome.status === "defaulted") throw error("Ownership transfer is blocked by the current outcome state");

  let ownerVehicleId = outcome.owner_vehicle_id || null;
  if (status === "completed" && !ownerVehicleId) {
    const vin = car?.vin;
    if (!vin || !outcome.winner_user_id) throw error("Vehicle VIN and winner identity are required to complete ownership transfer");
    const existing = await findOne("owner_vehicles", { owner_id: outcome.winner_user_id, vin, status: "active" });
    const ownerVehicle = existing || await ownershipService.addVehicleToGarage(outcome.winner_user_id, {
      passportId: null,
      vin,
      make: car.brand || car.make || "Unknown",
      model: car.model || "Unknown",
      year: car.year,
      registrationNumber: car.registration_number || car.registrationNumber,
      colour: car.color || car.colour,
      ownershipType: "current",
      purchaseDate: nowIso().slice(0, 10),
      purchasePrice: Number(outcome.winning_amount),
      purchaseMileage: Number(car.mileage || 0),
    });
    ownerVehicleId = ownerVehicle.id;
  }

  const completed = status === "completed";
  const guard = { id: outcome.id, status: outcome.status, collection_status: "collected", payment_status: "paid" };
  const guarded = await updateMany("auction_outcomes", guard, {
    transfer_status: status,
    transfer_reference: transferReference,
    transfer_notes: notes,
    transfer_at: completed ? nowIso() : outcome.transfer_at || null,
    transfer_updated_by: actorId,
    owner_vehicle_id: ownerVehicleId,
    status: completed ? "completed" : outcome.status,
    completed_at: completed ? nowIso() : outcome.completed_at || null,
  });
  if (!guarded.length) throw error("Auction outcome changed while ownership transfer was being updated; retry", 409, "AUCTION_CONCURRENT_UPDATE");
  const updated = guarded[0];

  if (completed) {
    await accrueSuccessFee({ outcome: updated });
    await update("cars", outcome.car_id, {
      sold: true,
      status: "sold",
      allow_bid: false,
      allow_buy: false,
      auction_status: "ended",
      highest_bidder_id: outcome.winner_user_id,
      updated_at: nowIso(),
    }).catch(() => {});
    await emitCommunication({
      userId: outcome.winner_user_id,
      eventType: COMMUNICATION_EVENTS.AUCTION_WON,
      title: "Auction completed",
      message: `${car?.title || "Your auction vehicle"} is now recorded in your KAYARD.KE ownership journey.`,
      channels: ["in_app", "email", "sms", "whatsapp"],
      metadata: { auctionOutcomeId: outcome.id, carId: outcome.car_id, ownerVehicleId },
    }).catch(() => {});
    await emitCommunication({
      userId: outcome.organizer_id,
      eventType: COMMUNICATION_EVENTS.ADMIN_ACTION,
      title: "Auction fulfilment completed",
      message: `${car?.title || "Auction vehicle"} has completed payment, collection and ownership-transfer recording.`,
      channels: ["in_app", "email"],
      metadata: { auctionOutcomeId: outcome.id, carId: outcome.car_id },
    }).catch(() => {});
  }

  await recordFulfilmentEvent({ outcomeId: outcome.id, eventType: "transfer_updated", fromStatus: outcome.transfer_status, toStatus: status, actorId, reference: transferReference, notes, metadata: { ownerVehicleId } });
  await logActionFromReq(req, "auction_transfer_updated", { target: outcome.car_id, targetModel: "Car", details: { outcomeId: outcome.id, status, actorId, ownerVehicleId, transferReference } }).catch(() => {});
  return updated;
}

export async function releaseAuctionEscrowAndComplete({ outcomeId, actorId, req = null }) {
  const { outcome, setup } = await getContext(outcomeId);
  if (!setup || String(setup.organizer_id) !== String(actorId)) throw error("Not authorized for this auction", 403);
  if (outcome.settlement_mode !== "escrow" || !outcome.escrow_id) throw error("This auction does not have an escrow settlement", 409);
  if (outcome.collection_status !== "collected") throw error("Vehicle collection must be completed before escrow release");
  if (outcome.status === "disputed") throw error("Escrow release is blocked while the auction outcome is disputed");
  const escrow = await findById("escrows", outcome.escrow_id);
  if (!escrow) throw error("Auction escrow not found", 404);
  // The organizer is the SELLER. escrow.service.releaseEscrow() transitions the
  // escrow with role "admin" and assumes its caller already proved escrow-release
  // authority (POST /api/escrow/:id/release: escrowAdminOnly + escrowReleaseOnly /
  // APPROVE_ESCROW_RELEASE). Calling it here let a seller release buyer funds to
  // themselves as "admin" — bypassing release approval from `delivered`, and
  // releasing a `disputed` escrow whose auction outcome was not marked disputed.
  // The database state machine never lets the seller role release. The organizer
  // may therefore only complete the outcome after a governed release (admin
  // approval or the database auto-release window) has already happened.
  if (escrow.status !== "released") {
    throw error(
      "Escrow funds are released only through KAYARD.KE escrow approval or the automatic release window. Complete the auction after the escrow shows as released.",
      409,
      "ESCROW_RELEASE_REQUIRES_APPROVAL",
    );
  }
  const updated = await update("auction_outcomes", outcome.id, {
    status: outcome.transfer_status === "completed" ? "completed" : "payment_received",
    collection_status: "collected",
    payment_status: "paid",
    escrow_release_at: nowIso(),
  });
  await recordFulfilmentEvent({ outcomeId: outcome.id, eventType: "escrow_released", fromStatus: outcome.status, toStatus: updated.status, actorId, reference: escrow.id });
  await logActionFromReq(req, "auction_escrow_released", { target: outcome.car_id, targetModel: "Car", details: { outcomeId: outcome.id, escrowId: escrow.id, actorId } }).catch(() => {});
  return updated;
}

export async function cancelAuctionOutcome({ outcomeId, actorId, reason, req = null }) {
  const { outcome, setup } = await getContext(outcomeId);
  requireOrganizer(setup, actorId);
  const policy = await getAuctionPlatformPolicy();
  if (!policy.allowDealerCustomCancellationRules) throw error("KAYARD.KE has disabled dealer cancellation controls", 403);
  if (["completed", "defaulted", "cancelled", "disputed"].includes(outcome.status)) throw error("Outcome cannot be cancelled in its current state");
  if (outcome.payment_status === "paid") throw error("A paid auction outcome cannot be cancelled through the dealer control; use the governed refund/dispute process", 409);
  if (outcome.escrow_id) {
    const escrow = await findById("escrows", outcome.escrow_id);
    if (escrow && ["funded", "vehicle_confirmed", "delivered", "released", "disputed"].includes(String(escrow.status))) {
      throw error("A funded or disputed escrow cannot be cancelled through the dealer auction control", 409);
    }
  }
  const updated = await update("auction_outcomes", outcome.id, {
    status: "cancelled",
    cancellation_reason: reason || "Dealer cancellation",
    cancelled_at: nowIso(),
    cancelled_by: actorId,
    collection_status: "blocked",
    transfer_status: "blocked",
  });
  await update("cars", outcome.car_id, { allow_bid: false, auction_status: "ended", sold: false, status: "available" }).catch(() => {});
  await voidFeeForOutcome(outcome.id, "outcome_cancelled");
  await recordFulfilmentEvent({ outcomeId: outcome.id, eventType: "outcome_cancelled", fromStatus: outcome.status, toStatus: "cancelled", actorId, notes: reason });
  await logActionFromReq(req, "auction_outcome_cancelled", { target: outcome.car_id, targetModel: "Car", details: { outcomeId: outcome.id, actorId, reason } }).catch(() => {});
  return updated;
}

export async function openAuctionOutcomeDispute({ outcomeId, actorId, title, description, category = "auction_fulfilment", priority = "normal", req = null }) {
  const { outcome, setup } = await getContext(outcomeId);
  const isParty = String(outcome.winner_user_id) === String(actorId) || String(outcome.organizer_id) === String(actorId);
  if (!isParty) throw error("Only the auction winner or organizer may open a fulfilment dispute", 403);
  if (outcome.status === "completed" && !outcome.escrow_id) throw error("A completed direct settlement requires the governed dispute channel outside the auction completion control");

  let dispute;
  if (outcome.escrow_id) {
    const role = String(outcome.winner_user_id) === String(actorId) ? "buyer" : "seller";
    dispute = await openEscrowDispute({ escrowId: outcome.escrow_id, actorId, role, title, description, category, priority, reason: description });
  } else {
    dispute = await governanceService.createDispute({
      disputeType: "auction_fulfilment",
      complainantId: actorId,
      respondentId: String(actorId) === String(outcome.organizer_id) ? outcome.winner_user_id : outcome.organizer_id,
      subject: title || "Auction fulfilment dispute",
      description: description || "Auction fulfilment dispute",
      listingId: outcome.car_id,
      transactionId: outcome.payment_id || null,
      priority,
      disputedAmount: Number(outcome.winning_amount || 0),
      complainantName: null,
    });
  }
  const updated = await update("auction_outcomes", outcome.id, { status: "disputed", dispute_reference: dispute?.id || dispute?._id || null, dispute_opened_at: nowIso() });
  await recordFulfilmentEvent({ outcomeId: outcome.id, eventType: "dispute_opened", fromStatus: outcome.status, toStatus: "disputed", actorId, reference: dispute?.id || dispute?._id || null, notes: description });
  await logActionFromReq(req, "auction_outcome_disputed", { target: outcome.car_id, targetModel: "Car", details: { outcomeId: outcome.id, actorId, disputeId: dispute?.id || dispute?._id || null } }).catch(() => {});
  return { outcome: updated, dispute };
}

export async function reawardAuctionOutcome({ outcomeId, actorId, req = null }) {
  const { outcome, car, setup } = await getContext(outcomeId);
  requireOrganizer(setup, actorId);
  if (outcome.status !== "reaward_pending") throw error("This auction is not awaiting re-award");
  if (!outcome.reaward_enabled) throw error("Dealer re-award is disabled for this auction");
  const policy = await getAuctionPlatformPolicy();
  if (!policy.allowDealerReaward) throw error("KAYARD.KE has disabled dealer re-award", 403);

  const previousWinner = outcome.winner_user_id;
  const candidates = await findAll("bids", { filters: { car_id: outcome.car_id, status: "lost" }, limit: 500, sort: { amount: -1, created_at: 1 } });
  const reserveMode = car?.reserve_mode || "none";
  const reservePrice = Number(car?.reserve_price || 0);
  let candidate = null;
  for (const bid of candidates) {
    if (String(bid.user_id) === String(previousWinner)) continue;
    if (reserveMode === "hard" && reservePrice > 0 && Number(bid.amount) < reservePrice) continue;
    try {
      await assertBidderAuthorized({ auctionId: outcome.car_id, userId: bid.user_id });
      candidate = bid;
      break;
    } catch (_) {
      // A historical losing bid is not sufficient: registration, eligibility
      // and required commitment must still be valid at the time of re-award.
    }
  }
  if (!candidate) throw error("No currently eligible losing bidder meeting the auction reserve is available for re-award", 409, "AUCTION_NO_REAWARD_CANDIDATE");

  // Commitment credit, bidder status, reserve and payment amount are revalidated
  // inside the row-locked SQL function. Application checks above only select a
  // candidate; they are not the financial authority.
  const paymentDeadlineHours = Number(setup.config?.paymentDeadlineHours || 24);
  if (!Number.isFinite(paymentDeadlineHours) || paymentDeadlineHours < 1 || paymentDeadlineHours > 168) {
    throw error("Auction payment deadline is outside the permitted platform range", 409, "AUCTION_PAYMENT_DEADLINE_INVALID");
  }
  const paymentDueAt = new Date(Date.now() + paymentDeadlineHours * 3600000).toISOString();

  // The PostgreSQL function locks the outcome and candidate bid and commits
  // the winner reassignment as one transaction. Do not emulate this with
  // separate PostgREST writes and compensating rollback.
  const { data: atomicResult, error: atomicError } = await getSupabase().rpc(
    "kayard_reaward_auction_outcome_atomic",
    {
      p_outcome_id: outcome.id,
      p_candidate_bid_id: candidate.id,
      p_actor_id: actorId,
      p_expected_previous_winner_id: previousWinner,
      p_payment_due_at: paymentDueAt,
    }
  );
  if (atomicError) {
    const conflict = /concurrent|already claimed|not awaiting re-award|candidate bid/i.test(atomicError.message || "");
    throw error(atomicError.message || "Atomic auction re-award failed", conflict ? 409 : 500,
      conflict ? "AUCTION_REAWARD_CONCURRENT" : "AUCTION_REAWARD_ATOMIC_FAILED");
  }
  const updated = atomicResult?.outcome || atomicResult;
  if (!updated?.id) throw error("Atomic auction re-award returned no outcome", 500, "AUCTION_REAWARD_ATOMIC_INVALID_RESULT");

  await emitCommunication({
    userId: candidate.user_id,
    eventType: COMMUNICATION_EVENTS.AUCTION_WON,
    title: "Auction re-awarded to you",
    message: `The previous winner did not complete settlement. ${car?.title || "The vehicle"} has been re-awarded to you at KES ${Number(candidate.amount).toLocaleString("en-KE")}.`,
    channels: ["in_app", "email", "sms", "whatsapp"],
    metadata: { auctionOutcomeId: outcome.id, carId: outcome.car_id, reawardCount: Number(outcome.reaward_count || 0) + 1 },
  }).catch(() => {});
  await accrueSuccessFee({ outcome: { ...updated, organizerId: updated.organizerId || updated.organizer_id || outcome.organizer_id, carId: outcome.car_id } });
  await recordFulfilmentEvent({ outcomeId: outcome.id, eventType: "reawarded", fromStatus: outcome.status, toStatus: updated.status, actorId, metadata: { previousWinner, newWinner: candidate.user_id, newBidId: candidate.id } });
  await logActionFromReq(req, "auction_outcome_reawarded", { target: outcome.car_id, targetModel: "Car", details: { outcomeId: outcome.id, actorId, newWinner: candidate.user_id, newBidId: candidate.id } }).catch(() => {});
  return updated;
}
