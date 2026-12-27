import { publicAuctionListing } from "../services/auctionWindow.js";
import Car from "../models/Car.js";
import Bid from "../models/Bid.js";
import { findAll } from "../db/index.js";
import { getEffectiveEscrowForCar } from "../services/escrowCapability.service.js";
import { evaluateEligibilityBatch } from "../services/privateSellerAuctionEligibility.service.js";

// Stage 5F.10: public exposure goes through the PostgreSQL private-seller gate. Non-ended auctions of a
// vehicle that fails the gate are not shown (fail-closed: if the gate cannot be evaluated, nothing
// unverified is shown and the caller gets a 503). Ended auctions stay visible so winners keep their record.
const gateOpenAuctions = async (cars) => {
  const rows = Array.isArray(cars) ? cars : [];
  const open = rows.filter((c) => c && c.auctionStatus !== "ended");
  if (!open.length) return rows;
  const verdicts = await evaluateEligibilityBatch(open.map((c) => c.id ?? c._id));
  return rows.filter((c) => c && (c.auctionStatus === "ended" || verdicts.get(String(c.id ?? c._id))?.eligible === true));
};
const isCarPubliclyEligible = async (car) => (await gateOpenAuctions([car])).length === 1;
const sendGateError = (res, err) => {
  if (err?.status === 503) return res.status(503).json({ success: false, code: err.code, message: err.message });
  throw err;
};

// KAYARD canonical auction model: auction lifecycle state is stored on the
// cars row (auctionStatus, auctionStartTime, auctionEnd, currentBid, etc.).
// There is intentionally no separate `auctions` table in the authoritative
// Supabase migration chain. Public auction endpoints therefore expose a
// stable auction-shaped response derived from the canonical car record.

const toPublicStatus = (car) => {
  if (car.auctionStatus === "ended") return "ended";
  if (car.auctionStatus === "live") {
    const end = car.auctionEnd ? new Date(car.auctionEnd).getTime() : NaN;
    if (Number.isFinite(end) && end <= Date.now()) return "ended";
    return "active";
  }
  return "draft";
};

const toAuctionResponse = (car) => ({
  id: car.id,
  carId: car.id,
  status: toPublicStatus(car),
  startingBid: Number(car.startingBid ?? car.price ?? 0),
  highestBid: Number(car.currentBid ?? 0),
  startTime: car.auctionStartTime ?? null,
  endTime: car.auctionEnd ?? null,
  bidIncrement: Number(car.bidIncrement ?? 0),
  bidCount: Number(car.bidsCount ?? 0),
  allowBid: Boolean(car.allowBid),
  allowBuy: Boolean(car.allowBuy),
  car: {
    _id: car.id,
    title: car.title,
    brand: car.brand,
    model: car.model,
    year: car.year,
    price: car.price,
    images: car.images,
    fuel: car.fuel,
    bodyType: car.bodyType ?? null,
    transmission: car.transmission,
    mileage: car.mileage,
    // STAGE 2 API CONTRACT CONVERGENCE FIX: car.location is not a real field
    // or alias at all (the real DB column is location_city, app-level alias
    // "city" — see utils/fieldMap.js's cars.city -> location_city entry and
    // carController.js's own documented fix of the identical defect at
    // listing-creation time). car.location was always undefined here, so
    // every public auction response's nested car.location silently carried
    // no city text whatsoever, with no error raised anywhere.
    location: car.city,
    // The frontend's AuctionsView.tsx already defensively reads
    // `auction.car?.location || auction.car?.location_city` (a leftover
    // guard from when this was broken) — sending the snake_case key too
    // costs nothing and means that fallback isn't dead weight.
    location_city: car.city,
    dealer: car.dealer ? {
      id: car.dealer.id || car.dealer._id || car.dealer,
      name: car.dealer.name || car.dealer.businessName || 'Verified organizer',
      businessName: car.dealer.businessName || null,
      avatar: car.dealer.avatar || null,
      dealerRating: car.dealer.dealerRating ?? null,
      verified: Boolean(car.dealer.dealerApprovedAt),
    } : null,
    currentBid: car.currentBid,
    bidsCount: car.bidsCount,
    auctionStatus: car.auctionStatus,
    allowBid: car.allowBid,
    description: car.description,
    features: car.features,
    reserveMode: car.reserveMode,
    // STAGE 8 MARKETPLACE TRUST SIGNAL FIX: the auction detail response
    // must agree with the marketplace card for the same vehicle (master
    // prompt: "The detail page must agree with the listing card"). Both
    // fields already exist on the canonical Car record; they were simply
    // never threaded through this serializer.
    escrowEnabled: Boolean(car.escrowEnabled),
    inspectionStatus: car.inspectionStatus ?? null,
  },
});

const buildAuctionFilter = ({ status, search } = {}) => {
  const now = new Date().toISOString();
  const filter = {
    deletedAt: { $exists: false }, // soft-deleted vehicles are never public auctions (bare null is ignored by the adapter)
    auctionStatus: { $in: ["live", "ended"] },
    // Admin rejection must be respected by the canonical discovery endpoint
    // too; guarding only /active left the public /api/auctions feed inconsistent.
    status: { $ne: "rejected" },
  };

  if (status === "active" || status === "live") {
    filter.auctionStatus = "live";
    // A stale lifecycle row must not be advertised as live after its start/end
    // boundary. The dedicated /active endpoint applies the same time contract.
    filter.auctionStartTime = { $lte: now };
    filter.auctionEnd = { $gt: now };
  }
  if (status === "ended") filter.auctionStatus = "ended";

  if (search) filter.$text = { $search: String(search).trim() };
  return filter;
};

export const listAuctions = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const skip = (page - 1) * limit;
  // Scheduled auctions live in the published auction setup contract until their
  // start time; they do not have to be copied into the cars lifecycle row early.
  if (req.query.status === "draft" || req.query.status === "scheduled") {
    const setups = await findAll("auction_setups", {
      filters: { publication_status: "published" },
      limit: 1000,
    });
    const now = Date.now();
    const scheduled = setups
      .filter((setup) => {
        const start = setup?.config?.startsAt ? Date.parse(setup.config.startsAt) : NaN;
        return Number.isFinite(start) && start > now;
      })
      .sort((a, b) => Date.parse(a.config.startsAt) - Date.parse(b.config.startsAt));
    const ids = scheduled.map((setup) => setup.car_id).filter(Boolean);
    const cars = ids.length ? await Car.find({ deletedAt: { $exists: false }, status: "available", id: { $in: ids } }).lean() : [];
    const byId = new Map(cars.map((car) => [String(car.id), car]));
    let gatedCars;
    try { gatedCars = await gateOpenAuctions(cars); } catch (err) { return sendGateError(res, err); }
    const gatedIds = new Set(gatedCars.map((c) => String(c.id)));
    const auctions = scheduled.map((setup) => {
      if (!gatedIds.has(String(setup.car_id))) return null;
      const car = byId.get(String(setup.car_id));
      if (!car) return null;
      const config = setup.config || {};
      return toAuctionResponse({
        ...car,
        auctionStatus: "draft",
        auctionStartTime: config.startsAt,
        auctionEnd: config.endsAt,
        startingBid: config.startingBid,
        currentBid: config.startingBid,
        bidIncrement: config.bidIncrement,
        reservePrice: config.reservePrice,
        reserveMode: config.reserveMode,
      });
    }).filter(Boolean);
    return res.json({ success: true, auctions: auctions.slice(skip, skip + limit), pagination: { page, limit, total: auctions.length, pages: Math.ceil(auctions.length / limit) } });
  }

  const filter = buildAuctionFilter(req.query);

  let sort = { auctionEnd: -1 };
  if (req.query.sort === "newest") sort = { auctionStartTime: -1 };
  else if (req.query.sort === "ending_soon") sort = { auctionEnd: 1 };
  else if (req.query.sort === "price_asc") sort = { currentBid: 1 };
  else if (req.query.sort === "price_desc") sort = { currentBid: -1 };

  const [cars, total] = await Promise.all([
    Car.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Car.countDocuments(filter),
  ]);

  let gated;
  try { gated = await gateOpenAuctions(cars); } catch (err) { return sendGateError(res, err); }
  const auctions = gated.map(toAuctionResponse);
  res.json({
    success: true,
    auctions,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
};

export const getAuction = async (req, res) => {
  const car = await Car.findById(req.params.id).populate("dealer", "name businessName avatar dealerApprovedAt dealerRating").lean();
  if (!publicAuctionListing(car)) {
    return res.status(404).json({ success: false, message: "Auction not found" });
  }

  try {
    if (!(await isCarPubliclyEligible(car))) return res.status(404).json({ success: false, message: "Auction not published" });
  } catch (err) { return sendGateError(res, err); }

  const setup = await findAll("auction_setups", {
    filters: { car_id: car.id, publication_status: "published" },
    limit: 1,
  }).then((rows) => rows[0] || null);

  if (!setup) {
    return res.status(404).json({ success: false, message: "Auction not published" });
  }

  const config = setup.config || {};
  const startsAt = car.auctionStatus === "live" || car.auctionStatus === "ended"
    ? (car.auctionStartTime || config.startsAt || null)
    : (config.startsAt || car.auctionStartTime || null);
  const hasFuturePublishedStart = Boolean(startsAt && Number.isFinite(Date.parse(startsAt)) && Date.parse(startsAt) > Date.now());
  // A published setup is the scheduled-auction authority before the lifecycle
  // row is mirrored onto cars. Permit that canonical pre-start state, but do
  // not use it to bypass the published-setup requirement above.
  const scheduled = (car.auctionStatus === "draft" || !car.auctionStatus) && hasFuturePublishedStart;
  if (!["draft", "live", "ended"].includes(car.auctionStatus) && !scheduled) {
    return res.status(404).json({ success: false, message: "Auction not published" });
  }
  const endsAt = car.auctionStatus === "live" || car.auctionStatus === "ended" ? (car.auctionEnd || config.endsAt || null) : (config.endsAt || car.auctionEnd || null);

  // STAGE 9: same live re-check as carController.js::getCar — the auction
  // detail view is the single-vehicle authoritative read for an auction
  // listing, so its ESCROW badge must be re-derived from the seller's
  // current escrow_capability_status, not the possibly-stale stored
  // cars.escrow_enabled column.
  const effectiveEscrowEnabled = await getEffectiveEscrowForCar({
    carEscrowEnabled: car.escrowEnabled,
    sellerId: car.dealer?.id ?? car.dealer?._id ?? car.dealer,
  });

  // Public auction activity must never expose bidder PII. Only confirmed
  // market-moving bids are returned, using the auction's pseudonymous bidder tag.
  const bids = await Bid.find({
    carId: car.id,
    status: { $in: ["paid", "won", "lost"] },
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.json({
    success: true,
    auction: toAuctionResponse({
      ...car,
      auctionStartTime: startsAt,
      auctionEnd: endsAt,
      bidIncrement: config.bidIncrement ?? car.bidIncrement,
      startingBid: config.startingBid ?? car.startingBid,
      currentBid: scheduled ? config.startingBid : car.currentBid,
      reservePrice: config.reservePrice ?? car.reservePrice,
      reserveMode: config.reserveMode ?? car.reserveMode,
      auctionStatus: scheduled ? "draft" : car.auctionStatus,
      escrowEnabled: effectiveEscrowEnabled,
    }),
    bids: bids.map((b) => ({
      id: b.id || b._id,
      amount: Number(b.amount || 0),
      bidderTag: b.bidderTag || "Bidder",
      status: b.status,
      isAuto: Boolean(b.isAuto),
      createdAt: b.createdAt,
    })),
  });
};

export const getPublicAuctionBids = async (req, res) => {
  const car = await Car.findById(req.params.id).populate("dealer", "name businessName avatar dealerApprovedAt dealerRating").lean();
  if (!publicAuctionListing(car)) {
    return res.status(404).json({ success: false, message: "Auction not found" });
  }
  try {
    if (!(await isCarPubliclyEligible(car))) return res.status(404).json({ success: false, message: "Auction not published" });
  } catch (err) { return sendGateError(res, err); }
  const setup = await findAll("auction_setups", {
    filters: { car_id: car.id, publication_status: "published" },
    limit: 1,
  }).then((rows) => rows[0] || null);
  if (!setup) return res.status(404).json({ success: false, message: "Auction not published" });
  const configuredStart = car.auctionStatus === "live" || car.auctionStatus === "ended"
    ? (car.auctionStartTime || setup.config?.startsAt || null)
    : (setup.config?.startsAt || car.auctionStartTime || null);
  const scheduled = (car.auctionStatus === "draft" || !car.auctionStatus)
    && Boolean(configuredStart && Number.isFinite(Date.parse(configuredStart)) && Date.parse(configuredStart) > Date.now());
  if (!["draft", "live", "ended"].includes(car.auctionStatus) && !scheduled) {
    return res.status(404).json({ success: false, message: "Auction not published" });
  }

  const bids = await Bid.find({
    carId: car.id,
    status: { $in: ["paid", "won", "lost"] },
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.json({
    success: true,
    bids: bids.map((b) => ({
      id: b.id || b._id,
      amount: Number(b.amount || 0),
      bidderTag: b.bidderTag || "Bidder",
      status: b.status,
      isAuto: Boolean(b.isAuto),
      createdAt: b.createdAt,
    })),
  });
};

export const getMyAuctions = async (req, res) => {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const skip = (page - 1) * limit;
  const filter = {
    deletedAt: { $exists: false },
    dealer: userId,
    auctionStatus: { $in: ["live", "ended"] },
  };
  if (req.query.status === "active" || req.query.status === "live") filter.auctionStatus = "live";
  if (req.query.status === "ended") filter.auctionStatus = "ended";

  const [cars, total] = await Promise.all([
    Car.find(filter).sort({ auctionEnd: -1 }).skip(skip).limit(limit).lean(),
    Car.countDocuments(filter),
  ]);

  res.json({
    success: true,
    auctions: cars.map(toAuctionResponse),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
};

export const getActiveAuctions = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const skip = (page - 1) * limit;
  const now = new Date().toISOString();
  const filter = {
    deletedAt: { $exists: false },
    auctionStatus: "live",
    allowBid: true,
    auctionStartTime: { $lte: now },
    auctionEnd: { $gt: now },
    // STAGE 8 CUSTOMER AUCTION JOURNEY FIX: a listing an admin has
    // rejected mid-auction (POST /admin/cars/:id/moderate, action:
    // "reject") only ever sets car.status = "rejected" — it does not
    // touch auctionStatus/allowBid (closing the auction is a separate,
    // deliberately-not-automatic decision; see
    // CUSTOMER_AUCTION_EXPERIENCE_AUDIT_20261008.md). Without this
    // exclusion, a rejected listing's auction stayed fully live and
    // biddable and was displayed to customers as a perfectly normal
    // active auction (vehicleApi.ts maps any non-sold/pending/draft
    // status, including "rejected", to frontend "active") — directly
    // contradicting the admin's rejection decision.
    status: { $ne: "rejected" },
  };

  const [cars, total] = await Promise.all([
    Car.find(filter).sort({ auctionEnd: 1 }).skip(skip).limit(limit).lean(),
    Car.countDocuments(filter),
  ]);

  let gated;
  try { gated = await gateOpenAuctions(cars); } catch (err) { return sendGateError(res, err); }
  res.json({
    success: true,
    auctions: gated.map(toAuctionResponse),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
};
