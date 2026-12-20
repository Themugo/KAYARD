import { getSupabase } from "./supabase.js";
import { isGateRefusal, toGateConflict } from "../services/privateSellerAuctionEligibility.service.js";

// Stage 5F.10: the DB gate raises PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE inside the transaction; surface it as a 409.
const throwMapped = (error) => { throw isGateRefusal(error) ? toGateConflict(error) : error; };

/**
 * Database-level atomic operations for financial and auction-critical paths.
 * These are PostgreSQL functions invoked through Supabase RPC. They must not
 * be replaced with application-side read/validate/write sequences.
 */

export async function atomicCreateDealerListing({ dealerId, listing, idempotencyKey, requestHash = null }) {
  const { data, error } = await getSupabase().rpc("kayard_create_dealer_listing_atomic", {
    p_dealer_id: dealerId,
    p_listing: listing,
    p_idempotency_key: idempotencyKey,
    p_request_hash: requestHash,
  });
  if (error) throw error;
  return data;
}

export async function atomicPlaceBid({
  carId,
  userId,
  amount,
  bidderTag,
  phone,
  maxBid = null,
  status,
  checkoutRequestId = null,
}) {
  const { data, error } = await getSupabase().rpc("kayard_place_bid_atomic", {
    p_car_id: carId,
    p_user_id: userId,
    p_amount: amount,
    p_bidder_tag: bidderTag,
    p_phone: phone || null,
    p_max_bid: maxBid,
    p_status: status,
    p_checkout_request_id: checkoutRequestId,
  });
  if (error) throwMapped(error);
  return data;
}

export async function atomicConfirmBidPayment(checkoutRequestId, receipt = null) {
  const { data, error } = await getSupabase().rpc("kayard_confirm_bid_payment_atomic", {
    p_checkout_request_id: checkoutRequestId,
    p_receipt: receipt,
  });
  if (error) throwMapped(error);
  return data;
}


export async function atomicAutoBid(carId) {
  const { data, error } = await getSupabase().rpc("kayard_auto_bid_atomic", {
    p_car_id: carId,
  });
  if (error) throwMapped(error);
  return data;
}

export async function atomicCloseAuction(carId, winnerBidId = null) {
  const { data, error } = await getSupabase().rpc("kayard_close_auction_atomic", {
    p_car_id: carId,
    p_winner_bid_id: winnerBidId,
  });
  if (error) throw error;
  return data;
}

export async function atomicSettleBidPayment(paymentId, receipt = null) {
  const { data, error } = await getSupabase().rpc("kayard_settle_bid_payment_atomic", {
    p_payment_id: paymentId,
    p_receipt: receipt,
  });
  if (error) throwMapped(error);
  return data;
}

export async function atomicSettlePurchasePayment(paymentId, receipt = null) {
  const { data, error } = await getSupabase().rpc("kayard_settle_purchase_payment_atomic", {
    p_payment_id: paymentId,
    p_receipt: receipt,
  });
  if (error) throw error;
  return data;
}

export async function atomicTransitionPurchaseOutcome({ outcomeId, nextStatus, collectionStatus = null, transferStatus = null, reference = null, reason = null, ownershipVehicleId = null }) {
  const { data, error } = await getSupabase().rpc("kayard_transition_purchase_outcome_atomic", {
    p_outcome_id: outcomeId, p_next_status: nextStatus, p_collection_status: collectionStatus,
    p_transfer_status: transferStatus, p_reference: reference, p_reason: reason, p_ownership_vehicle_id: ownershipVehicleId,
  });
  if (error) throw error;
  return data;
}

export async function atomicVerifyEscrowFunding(escrowId, actorId, fundingReference) {
  const { data, error } = await getSupabase().rpc("kayard_verify_escrow_funding_atomic", {
    p_escrow_id: escrowId,
    p_actor_id: actorId,
    p_reference: fundingReference,
  });
  if (error) throw error;
  return data;
}


export async function atomicTransitionEscrow({
  escrowId,
  nextStatus,
  actorId = null,
  role,
  idempotencyKey = null,
  reason = null,
}) {
  const { data, error } = await getSupabase().rpc("kayard_transition_escrow_atomic", {
    p_escrow_id: escrowId,
    p_next_status: nextStatus,
    p_actor_id: actorId,
    p_role: role,
    p_idempotency_key: idempotencyKey,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}


export async function atomicStartAuction({ carId, durationMs, startingBid, reservePrice = null, reserveMode = "none" }) {
  const { data, error } = await getSupabase().rpc("kayard_start_auction_atomic", { p_car_id: carId, p_duration_ms: durationMs, p_starting_bid: startingBid, p_reserve_price: reservePrice, p_reserve_mode: reserveMode });
  if (error) throwMapped(error);
  return data;
}

export async function atomicStartScheduledAuction({ carId, scheduledEndAt, startingBid, reservePrice = null, reserveMode = "none" }) {
  const { data, error } = await getSupabase().rpc("kayard_start_scheduled_auction_atomic", {
    p_car_id: carId,
    p_scheduled_end_at: scheduledEndAt,
    p_starting_bid: startingBid,
    p_reserve_price: reservePrice,
    p_reserve_mode: reserveMode,
  });
  if (error) throwMapped(error);
  return data;
}

export async function atomicExtendAuction({ carId, extraMs }) {
  const { data, error } = await getSupabase().rpc("kayard_extend_auction_atomic", { p_car_id: carId, p_extra_ms: extraMs });
  if (error) throw error;
  return data;
}

// P0/P1 SOURCE-LEVEL TRUST BOUNDARY SWEEP — Item 8 ("winner payment +
// deadline"). markAuctionPaymentReceived and defaultAuctionWinner previously
// raced each other via a plain findById()/update() pair with no row lock, so
// a payment confirmed at nearly the same moment the deadline swept could
// both credit the seller payable AND forfeit the winner's security deposit
// for the same sale. These two RPCs lock the same auction_outcomes row
// first, so only one of the two transitions can ever apply.
export async function atomicSettleAuctionWinnerPayment({ outcomeId, paymentId, winnerUserId, expectedAmount, actualAmount, receipt = null }) {
  const { data, error } = await getSupabase().rpc("kayard_settle_auction_winner_payment_atomic", {
    p_outcome_id: outcomeId,
    p_payment_id: paymentId,
    p_winner_user_id: winnerUserId,
    p_expected_amount: expectedAmount,
    p_actual_amount: actualAmount,
    p_receipt: receipt,
  });
  if (error) throw error;
  return data;
}

export async function atomicDefaultAuctionWinner({ outcomeId, actorId, reawardAllowed }) {
  const { data, error } = await getSupabase().rpc("kayard_default_auction_winner_atomic", {
    p_outcome_id: outcomeId,
    p_actor_id: actorId,
    p_reaward_allowed: reawardAllowed,
  });
  if (error) throw error;
  return data;
}

export async function atomicResolveDispute({ escrowId, actorId, decision, amount = null, sellerAmount = null, buyerAmount = null, reason = null, idempotencyKey = null }) {
  const { data, error } = await getSupabase().rpc('kayard_resolve_dispute_atomic', {
    p_escrow_id: escrowId, p_actor_id: actorId, p_decision: decision,
    p_amount: amount, p_seller_amount: sellerAmount, p_buyer_amount: buyerAmount,
    p_reason: reason, p_idempotency_key: idempotencyKey,
  });
  if (error) throw error;
  return data;
}
