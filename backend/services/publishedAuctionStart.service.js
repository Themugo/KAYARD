import { findOne } from "../db/index.js";

// All manual launch entry points use the same persisted schedule and financial
// terms. The existing scheduled-start RPC validates the clock and duration again.
export async function getPublishedAuctionStart(carId, now = Date.now()) {
  const setup = await findOne("auction_setups", { car_id: carId });
  const conflict = (message, code) => Object.assign(new Error(message), { status: 409, code });
  if (!setup || setup.publication_status !== "published") {
    throw conflict("Auction must be published through the auction setup wizard before it can start.", "AUCTION_SETUP_REQUIRED");
  }
  const config = setup.config || {};
  const start = config.startsAt ? Date.parse(config.startsAt) : NaN;
  const end = config.endsAt ? Date.parse(config.endsAt) : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw conflict("Published auction has no valid schedule.", "AUCTION_SCHEDULE_INVALID");
  }
  if (now < start) throw conflict(`Auction is scheduled to start at ${new Date(start).toISOString()}.`, "AUCTION_SCHEDULED");
  if (now >= end) throw conflict("Published auction schedule has expired.", "AUCTION_SCHEDULE_EXPIRED");
  return { carId, durationMs: end - now, scheduledEndAt: new Date(end).toISOString(),
    startingBid: Number(config.startingBid) || 0,
    reservePrice: config.reservePrice == null ? null : Number(config.reservePrice),
    reserveMode: config.reserveMode || "none" };
}
