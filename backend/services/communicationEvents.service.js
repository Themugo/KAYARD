import { findById, findAll } from "../db/index.js";
import { sendUserCommunication } from "./communicationGateway.service.js";

export const COMMUNICATION_EVENTS = Object.freeze({
  REGISTRATION: "registration.completed",
  EMAIL_VERIFICATION: "account.email_verification",
  PASSWORD_RESET: "account.password_reset",
  OWNER_INVITATION: "owner.invitation", // STAGE 5B: secret-bearing (one-time acceptance link)
  OWNER_SECURITY_NOTICE: "owner.security_notice", // STAGE 5B: owner-membership change notices (no link, no secret)
  PHONE_VERIFICATION: "account.phone_verification",
  BID_PLACED: "auction.bid_placed",
  BID_CONFIRMED: "auction.bid_confirmed",
  OUTBID: "auction.outbid",
  AUCTION_STARTED: "auction.started",
  AUCTION_EXTENDED: "auction.extended",
  AUCTION_ENDING_SOON: "auction.ending_soon",
  AUCTION_WON: "auction.won",
  AUCTION_LOST: "auction.lost",
  AUCTION_COMMITMENT_CONFIRMED: "auction.commitment_confirmed",
  AUCTION_BID_RECEIVED: "auction.bid_received", // to the organising dealer
  AUCTION_SOLD: "auction.sold", // to the organising dealer when the auction closes
  AUCTION_REFUND_REQUESTED: "auction.refund_requested", // loser -> dealer
  AUCTION_REFUND_SENT: "auction.refund_sent", // dealer -> loser
  AUCTION_FEE_ACCRUED: "auction.fee_accrued", // KAYARD.KE -> dealer, success fee on a completed sale
  PAYMENT_SUCCESS: "payment.succeeded",
  PAYMENT_FAILED: "payment.failed",
  RECEIPT_ISSUED: "payment.receipt_issued",
  ESCROW_CREATED: "escrow.created",
  ESCROW_FUNDED: "escrow.funded",
  ESCROW_RELEASED: "escrow.released",
  ESCROW_REFUNDED: "escrow.refunded",
  ESCROW_PAYOUT_COMPLETED: "escrow.payout_completed",
  INSPECTION_BOOKED: "inspection.booked",
  INSPECTION_ASSIGNED: "inspection.assigned",
  INSPECTION_STARTED: "inspection.started",
  INSPECTION_COMPLETED: "inspection.completed",
  DISPUTE_OPENED: "dispute.opened",
  DISPUTE_UPDATED: "dispute.updated",
  DISPUTE_RESOLVED: "dispute.resolved",
  DEALER_SUBMITTED: "dealer.submitted",
  DEALER_VERIFIED: "dealer.verified",
  SUBSCRIPTION_ACTIVATED: "dealer.subscription_activated",
  SUBSCRIPTION_EXPIRING: "dealer.subscription_expiring",
  SUBSCRIPTION_EXPIRED: "dealer.subscription_expired",
  SUPPORT_CASE_CREATED: "support.case_created",
  SUPPORT_CASE_UPDATED: "support.case_updated",
  ADMIN_ACTION: "admin.action",
  SAVED_SEARCH_MATCH: "marketplace.saved_search_match",
  REMINDER: "system.reminder",
  CONTACT_FORM: "support.contact_form",
  ESCROW_DELIVERY_CONFIRMED: "escrow.delivery_confirmed",
  SECURITY_ALERT: "security.alert",
});

const defaults = {
  channels: ["in_app", "email"],
  category: "transactional",
};

export async function emitCommunication({ userId, eventType, title, message, channels = defaults.channels, category = defaults.category, templateCode = null, html, metadata = {} }) {
  if (!userId) return [];
  return sendUserCommunication({ userId, channels, eventType, category, templateCode, title, message, html, metadata });
}

export async function emitToUsers(userIds, payload) {
  const ids = [...new Set((userIds || []).filter(Boolean).map(String))];
  return Promise.all(ids.map((userId) => emitCommunication({ ...payload, userId })));
}

export async function emitToUserFromRecord(userId, payload) {
  return emitCommunication({ userId, ...payload });
}

const money = (n) => `KES ${Number(n || 0).toLocaleString("en-KE")}`;
const auctionLink = (carId) => `${String(process.env.FRONTEND_URL || "").replace(/\/$/, "")}/auction/${carId}`;

/**
 * Everything that happens when an auction closes, to everyone who must hear about it:
 *  - the winner (certificate link + balance due),
 *  - every other holder of a paid commitment AND every losing bidder (what to do next depends on who holds their money),
 *  - the organising dealer (result, refunds due, success fee),
 *  - followers (in-app).
 */
export async function emitAuctionOutcome({ carId, winnerUserId, winnerAmount, carTitle, outcome = null, organizerId = null, fee = null }) {
  const title = carTitle || "the vehicle";
  const isSale = Boolean(winnerUserId) && outcome?.status !== "no_sale";
  const bids = await findAll("bids", { filters: { car: carId, status: "lost" }, limit: 500 }).catch(() => []);
  const holds = await findAll("auction_security_holds", { filters: { auction_id: carId, hold_type: "commitment" }, limit: 1000 }).catch(() => []);

  // bidderId -> custody of that bidder's commitment ("dealer" = paid straight to the dealer, anything else = held by KAYARD.KE)
  const custodyOf = new Map();
  for (const h of holds || []) {
    if (["failed", "cancelled", "pending"].includes(h.status)) continue;
    custodyOf.set(String(h.bidderId || h.bidder_id), (h.custody || "kayard") === "dealer" ? "dealer" : "kayard");
  }
  const skip = String(winnerUserId || "");
  const bidLoserIds = (bids || []).map((b) => String(b.user || b.userId));
  const loserIds = [...new Set([...bidLoserIds, ...custodyOf.keys()])].filter((id) => id && id !== skip && id !== "undefined" && id !== "null");

  const jobs = [];
  if (isSale) jobs.push(emitCommunication({
    userId: winnerUserId,
    eventType: COMMUNICATION_EVENTS.AUCTION_WON,
    title: "You won the auction",
    message: `Congratulations. You won ${title} with a bid of ${money(winnerAmount)}. Open ${auctionLink(carId)} to view and print your winner certificate and to see the balance and payment deadline.`,
    channels: ["in_app", "email", "sms", "whatsapp"],
    metadata: { carId, winnerAmount, eventId: `won-${outcome?.id || carId}-${winnerUserId}`, link: auctionLink(carId) },
  }));

  for (const userId of loserIds) {
    const dealerHeld = custodyOf.get(userId) === "dealer";
    const refundNote = !custodyOf.has(userId) ? ""
      : dealerHeld ? " Your commitment was paid directly to the dealer: open the auction page and choose Request refund, and the dealer will send it to you and notify you."
        : " Your commitment is held by KAYARD.KE: open the auction page to refund it to your KAYARD.KE wallet or your M-Pesa.";
    jobs.push(emitCommunication({
      userId,
      eventType: COMMUNICATION_EVENTS.AUCTION_LOST,
      title: isSale ? "Auction ended" : "Auction ended without a sale",
      message: isSale
        ? `${title} auction has ended. Your bid was not the winning bid.${refundNote}`
        : `${title} auction ended without a sale (reserve not met or no qualifying bid).${refundNote}`,
      channels: ["in_app", "email", "sms"],
      metadata: { carId, eventId: `close-${outcome?.id || carId}`, link: auctionLink(carId) },
    }));
  }

  if (organizerId) {
    const refundsDue = loserIds.filter((id) => custodyOf.get(id) === "dealer").length;
    const { notifyDealership } = await import("./dealershipNotifications.service.js");
    jobs.push(emitCommunication({
      userId: organizerId,
      eventType: COMMUNICATION_EVENTS.AUCTION_SOLD,
      title: isSale ? "Your auction sold" : "Your auction ended without a sale",
      message: isSale
        ? `${title} sold for ${money(winnerAmount)}. ${refundsDue ? `${refundsDue} losing bidder${refundsDue === 1 ? "" : "s"} paid their commitment directly to you and can now request a refund: open Auction money in your dealer area (/dealer/auction-money). ` : ""}${fee ? `KAYARD.KE success fee: ${money(fee.feeAmount)}. ` : ""}The winner settles the balance with you directly using your selected payment methods.`
        : `${title} ended without a sale. ${refundsDue ? `${refundsDue} bidder${refundsDue === 1 ? "" : "s"} paid their commitment directly to you and are owed a refund: open Auction money in your dealer area (/dealer/auction-money).` : "No commitment refunds are owed to you."}`,
      channels: ["in_app", "email"],
      metadata: { carId, winnerAmount, refundsDue, eventId: `sold-${outcome?.id || carId}`, link: "/dealer/auction-money" },
    }).catch(() => {}));
    jobs.push(notifyDealership(organizerId, { permission: "canEditCars", title: isSale ? "Auction sold" : "Auction ended without a sale", message: `${title}${isSale ? ` sold for ${money(winnerAmount)}` : " had no sale"}.`, type: "auction", link: "/dealer/auction-money", skipOwner: true }).catch(() => {}));
  }

  const { notifyAuctionFollowers } = await import("./auctionEngagement.service.js");
  jobs.push(notifyAuctionFollowers({ auctionId: carId, eventType: COMMUNICATION_EVENTS.AUCTION_LOST, title: "Auction you follow has ended", message: `${title} has closed${isSale && winnerAmount ? ` at ${money(winnerAmount)}` : " without a sale"}.`, excludeUserIds: [winnerUserId, ...loserIds] }));
  return Promise.all(jobs);
}
