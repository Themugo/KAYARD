// The published schedule governs the admission boundary; a lifecycle flag can lag the clock.
export function publicAuctionListing(car) {
  if (!car || car.deletedAt || car.deleted_at) return false;
  return car.status === "available" || (car.status === "sold" && (car.auctionStatus || car.auction_status) === "ended");
}

export function registrationWindowOpen(car, setup, now = Date.now()) {
  if (!publicAuctionListing(car) || car.status !== "available" || setup?.publication_status !== "published") return false;
  if (["live", "ended", "cancelled", "suspended"].includes(String(car.auctionStatus || car.auction_status))) return false;
  const start = Date.parse(setup.config?.startsAt);
  const deadline = setup.config?.registrationDeadline ? Date.parse(setup.config.registrationDeadline) : start;
  return Number.isFinite(start) && Number.isFinite(deadline) && now < Math.min(start, deadline);
}

export function assertRegistrationWindow(car, setup, now = Date.now()) {
  if (!registrationWindowOpen(car, setup, now)) {
    throw Object.assign(new Error("Auction registration has closed or the vehicle is no longer available. You may watch a published live auction only."), { status: 409, code: "AUCTION_REGISTRATION_CLOSED" });
  }
}
