import { publicAuctionListing, registrationWindowOpen } from "./auctionWindow.js";
import { findById, findOne } from "../db/index.js";
import { evaluatePrivateSellerAuctionEligibility } from "./privateSellerAuctionEligibility.service.js";
import { resolveAutomatedCommitmentRoute } from "./auctionCollectionRouting.service.js";

/**
 * Canonical public room-state contract.
 * Registration is only possible before the published auction start.
 * Once the auction is live, the room is watch-only for anyone who did not
 * already complete bidder registration and eligibility.
 */
export async function getAuctionRoomState(auctionId) {
  const [car, setup] = await Promise.all([
    findById("cars", auctionId),
    findOne("auction_setups", { car_id: auctionId }),
  ]);

  if (!publicAuctionListing(car) || !setup || setup.publication_status !== "published") {
    return null;
  }

  // Stage 5F.10: the room never opens bidding unless the PostgreSQL private-seller gate currently passes.
  // Gate failures (including "cannot verify") propagate: the route must answer 409/503, not "bidding open".
  const gate = await evaluatePrivateSellerAuctionEligibility(car);
  if (!gate.eligible) {
    return { auctionId: String(auctionId), publicationStatus: setup.publication_status, auctionStatus: "blocked", biddingOpen: false, registrationOpen: false, biddingRoomClosed: true, viewerOnlyBeforeRegistration: false, blocked: true, blockReason: "VERIFICATION_OR_CUSTODY_PENDING", startsAt: null, endsAt: null, registrationDeadline: null, bidIncrement: 0 };
  }

  const config = setup.config || {};
  const now = Date.now();
  const startsAtMs = Date.parse(config.startsAt);
  const liveByStatus = String(car.auctionStatus || car.auction_status || "").toLowerCase() === "live";
  const endsAt = liveByStatus ? (car.auctionEnd || car.auction_end || config.endsAt) : (config.endsAt || car.auctionEnd || car.auction_end);
  const endsAtMs = Date.parse(endsAt);
  const biddingOpen = liveByStatus && car.status === "available" && Number.isFinite(startsAtMs)
    && startsAtMs <= now && Number.isFinite(endsAtMs) && endsAtMs > now;
  const registrationOpen = registrationWindowOpen(car, setup, now);

  // What the commitment is, never where to send money (the STK prompt does that): amount, who collects it, and whether it is refundable.
  const c = config.commitment || {};
  const manual = c.collectionMode === "manual";
  // Public projection uses the same actual routing decision as payment initiation.
  // Never expose private collection credentials.
  const route = c.required && !manual ? await resolveAutomatedCommitmentRoute(setup, gate.scope === "not_private_seller" ? false : ["private_seller", "private_seller_proposal"].includes(gate.scope) ? true : null) : null;
  const commitment = c.required ? {
    required: true, collectionMode: manual ? "manual" : "automated", collectedBy: manual ? "dealer" : route.blocked ? null : route.custody === "dealer" ? "dealer" : "platform", collectionBlocked: Boolean(route?.blocked), collectionBlockReason: route?.reason || null, type: c.type || "fixed", amount: c.type === "percent" ? Math.round(Number(config.startingBid || 0) * Number(c.percent || 0) / 100) : Number(c.amount) || 0, percent: Number(c.percent) || 0,
    refundable: c.refundable !== false,
  } : { required: false };

  return {
    auctionId: String(auctionId),
    // Authoritative clock: clients correct their countdown by (serverTime - their own clock), so a phone with a wrong clock still sees the true time left.
    serverTime: new Date(now).toISOString(),
    commitment,
    publicationStatus: setup.publication_status,
    auctionStatus: car.auctionStatus || car.auction_status || "scheduled",
    biddingOpen,
    registrationOpen,
    biddingRoomClosed: !registrationOpen,
    viewerOnlyBeforeRegistration: biddingOpen,
    startsAt: config.startsAt || null,
    endsAt: liveByStatus ? (car.auctionEnd || car.auction_end || config.endsAt || null) : (config.endsAt || car.auctionEnd || car.auction_end || null),
    registrationDeadline: config.registrationDeadline || null,
    bidIncrement: Number(config.bidIncrement) || 0,
    biddingMode: config.biddingMode === "commitment_only" ? "commitment_only" : "per_bid_confirmation",
    settlementMode: config.settlement?.mode || "direct",
  };
}
