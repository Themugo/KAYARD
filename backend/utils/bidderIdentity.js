import crypto from "crypto";

/** Anonymous per-auction bidder identity shown in the room (never the real name). Same value at registration and on bids. */
// Part of the hash input of every bidder code. Registrations and bids store the resulting K-XXXXXXXX code and later compare it with a
// recomputed one, so changing this constant would orphan the codes of every existing bidder (live and past auctions). It is a value, not a name.
export const BIDDER_CODE_HASH_SUFFIX = "kayad";
export function bidderNumber(userId, auctionId) {
  return `K-${crypto.createHash("sha256").update(`${auctionId}:${userId}:${BIDDER_CODE_HASH_SUFFIX}`).digest("hex").slice(0, 8).toUpperCase()}`;
}
