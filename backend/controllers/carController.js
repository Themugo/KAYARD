import { isPublicListing } from "../middleware/publicListingVisibility.js";
import Car from "../models/Car.js";
import { bodyTypeInCondition } from "../utils/bodyTypeAliases.js";
import User from "../models/User.js";
import PlatformConfig from "../models/PlatformConfig.js";
import { MAX_LISTING_IMAGES_CEILING, MAX_LISTING_IMAGES_PER_REQUEST, imageCapViolation } from "../config/listingLimits.js";

export { MAX_LISTING_IMAGES_CEILING };
export async function effectiveMaxListingImages() {
  try {
    const cfg = await PlatformConfig.findOne().lean();
    const n = Number(cfg?.maxListingImages);
    return Number.isInteger(n) && n >= 1 && n <= MAX_LISTING_IMAGES_CEILING ? n : MAX_LISTING_IMAGES_CEILING;
  } catch {
    return MAX_LISTING_IMAGES_CEILING;
  }
}
import { invalidatePublicListingCaches } from "../utils/publicListingCache.js";
import { readListingIdempotency, classifyReplay, isCreationKeyUniqueViolation, isKeyReusedError } from "../utils/listingIdempotency.js";
import { uploadMultiple, deleteImage } from "../config/cloudinary.js";
import { cleanupFiles } from "../middleware/upload.js";
import { logWarn, logError } from "../utils/logger.js";
import { isSupabaseConnected, getSupabase } from "../utils/supabase.js";
import { logActionFromReq } from "../utils/securityLogger.js";
import * as path from "path";
import { STAFF_ROLES } from "../config/roles.js";
import { detectDuplicates, flagDuplicate } from "../services/duplicateVehicleService.js";
import { logVehicleCreated, logVehicleEdited, logVehicleDeleted } from "../services/auditService.js";
import { getDealerEntitlement, assertDealerCanCreateListing } from "../services/dealerSubscription.service.js";
import { isPetrolFuel } from "../utils/vehicleOptions.js";
import { atomicCreateDealerListing } from "../utils/atomicTransactions.js";
import { evaluateEligibilityBatch } from "../services/privateSellerAuctionEligibility.service.js";
import { randomUUID } from "node:crypto";
import { registerMediaUploadJob, registerMediaUploadFailure, completeMediaUpload } from "../services/mediaRecovery.service.js";
import { sellerMayPublishDirectly } from "../services/onboardingPolicy.service.js";
import { isDealerApprovedForOperations } from "../services/dealerApprovalGate.service.js"; // STAGE 5
import { getEscrowEnabledForNewOrEditedCar, getEffectiveEscrowForCar } from "../services/escrowCapability.service.js";
import { listingDeletionBlock, DELETE_BLOCK_CODES } from "../utils/carDeletionGuard.js";
import { getPersonalListingActionEligibility, assertPersonalListingMutationAllowed, buildPersonalListingMutationFilter } from "../services/personalListingMutationGuard.service.js";
import { attachReservations } from "../services/offerSettlement.service.js"; // decision 3/4: derived reservation flag
import { toPublicVehicleDetail, PUBLIC_VEHICLE_POLICY } from "../utils/publicVehicleProjection.js"; // Phase 13K: public responses are allowlisted, never raw rows

const DEALER_ROLES = ["dealer"]; // business identity only; personal selling is governed by sellerListingAccess

// =============================
// 🧠 SAFE NUMBER PARSER
// =============================
const toNumber = (val, def) => {
  const n = Number(val);
  return isNaN(n) ? def : n;
};

// =============================
// 📦 GET ALL CARS (SERVER-SIDE FILTERING + PAGINATION)
// =============================
export const getCars = async (req, res) => {
  if (!isSupabaseConnected()) {
    return res.status(503).json({
      success: false,
      code: "DATABASE_UNAVAILABLE",
      message: "Marketplace data is temporarily unavailable because the database is not configured.",
      data: [],
      cars: [],
    });
  }

  // Fixed (re-applied - this project's own earlier hardening work
  // already found and fixed this exact defect; confirmed reverted):
  // query/pageNum/limitNum/sortOption were all declared with
  // const/let inside the try block below, but the catch block at the
  // bottom of this function references all four for error logging -
  // a real ReferenceError (reproduced directly against a real
  // database), since JS does not expose try-block-scoped bindings to
  // their own catch block. This masks whatever the original error
  // actually is: any real failure inside the try (such as the wrong-
  // column-name bug fixed in fieldMap.js) throws a second, unrelated
  // ReferenceError from this catch block's own logging code, hiding
  // the real cause. Hoisted here so the catch block can safely
  // reference them.
  let query = {};
  let pageNum = 1;
  let limitNum = 12;
  let sortOption = {};
  try {
    const {
      keyword,
      brand,
      model,
      city,
      minPrice,
      maxPrice,
      yearMin,
      yearMax,
      body,
      fuel,
      transmission,
      color,
      condition,
      mileageMin,
      mileageMax,
      category,
      sort,
      featured,
      ids,
      auctionStatus,
      dealerType,
      dealer,
      vin,
      engine,
      drivetrain,
      brandLike,
      modelLike,
      colorLike,
      page = 1,
      limit = 12,
    } = req.query;

    pageNum = Math.max(toNumber(page, 1), 1);
    // Hard cap: clamp limit to 1..100 so a request like ?limit=999999 can
    // never trigger an unbounded query (pagination cap — Issue: security test).
    limitNum = Math.min(Math.max(toNumber(limit, 12), 1), 100);

    // Phase C.1: Car.softDelete() stamps deleted_at but keeps status, so "available" alone would keep a
    // deleted listing in the public marketplace. Soft-deleted vehicles are never public.
    query = { status: "available", deletedAt: { $exists: false } };
    // Bounded public catalogue batch lookup (e.g. homepage campaign hydration).
    // Use the same public query, projection, auction gates and caches; never
    // call the detail endpoint just to paint a carousel (it records views).
    if (ids !== undefined) {
      const values = typeof ids === "string" ? ids.split(",") : [];
      if (!values.length || values.length > 100 || values.some(id => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) {
        return res.status(400).json({ success: false, message: "Invalid vehicle ids." });
      }
      query.id = { $in: [...new Set(values)] };
    }


    if (keyword) {
      const trimmed = keyword.trim();
      if (trimmed.length >= 3) {
        // Use indexed full-text search for 3+ character queries.
        query.$text = { $search: trimmed };
      } else {
        // Short queries: fall back to regex (text index needs full tokens)
        const safe = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        query.$or = [{ title: { $regex: safe, $options: "i" } }, { brand: { $regex: safe, $options: "i" } }];
      }
    }

    if (brand) query.brand = { $in: brand.split(",") };
    // Manual entry: a typed make/model/colour that is not one of the listed options matches by "contains" (case-insensitive), so a
    // visitor can type "prad" or "land" and still find vehicles. Values are escaped and length-capped; they never reach the query raw.
    const likeText = (value) => {
      if (typeof value !== "string") return null;
      const text = value.trim().slice(0, 40);
      return text.length >= 2 ? { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } : null;
    };
    const brandContains = !brand && likeText(brandLike);
    if (brandContains) query.brand = brandContains;
    const modelContains = !model && likeText(modelLike);
    if (model) {
      const safeModel = model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.model = { $regex: `^${safeModel}$`, $options: "i" };
    } else if (modelContains) {
      query.model = modelContains;
    }
    if (city) {
      const safeCity = city.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query["location.city"] = { $regex: `^${safeCity}$`, $options: "i" };
    }

    if (minPrice || maxPrice) {
      query.price = {};
      if (minPrice) query.price.$gte = toNumber(minPrice, 0);
      if (maxPrice) query.price.$lte = toNumber(maxPrice, 999999999);
    }

    if (yearMin || yearMax) {
      query.year = {};
      if (yearMin) query.year.$gte = toNumber(yearMin, 0);
      if (yearMax) query.year.$lte = toNumber(yearMax, 9999);
    }

    const exactText = (value) => ({
      $regex: `^${String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
      $options: "i",
    });
    if (body) query.bodyType = bodyTypeInCondition(body) || exactText(body); // synonyms ("Wagon" = "Station Wagon") match each other; see utils/bodyTypeAliases.js
    // "Petrol" and the older "Gasoline" are one fuel: a Petrol search must still find listings stored as Gasoline, and the reverse.
    if (fuel) query.fuel = isPetrolFuel(fuel) ? { $regex: "^(petrol|gasoline|gas)$", $options: "i" } : exactText(fuel);
    if (transmission) query.transmission = exactText(transmission);
    if (color) query.color = exactText(color);
    else { const colorContains = likeText(colorLike); if (colorContains) query.color = colorContains; }
    if (condition) query.condition = exactText(condition);

    if (mileageMin || mileageMax) {
      query.mileage = {};
      if (mileageMin) query.mileage.$gte = toNumber(mileageMin, 0);
      if (mileageMax) query.mileage.$lte = toNumber(mileageMax, 9999999);
    }

    if (vin) {
      const safeVin = vin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.vin = { $regex: safeVin, $options: "i" };
    }
    if (engine) {
      const safeEngine = engine.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.engine = { $regex: `^${safeEngine}$`, $options: "i" };
    }
    if (drivetrain) query.drivetrain = exactText(drivetrain);
    // A dealer's own showroom: only that seller's vehicles (still status "available" and not deleted).
    // The value must be a UUID, so it can never be used to inject anything into the query.
    if (typeof dealer === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(dealer)) {
      query.dealer = { $in: [dealer] };
    } else if (dealerType === "dealer") {
      const dealerIds = await User.find({ role: "dealer" }).distinct("_id").lean();
      query.dealer = { $in: dealerIds };
    } else if (dealerType === "private") {
      const sellerIds = await User.find({ role: "user" }).distinct("_id").lean();
      query.dealer = { $in: sellerIds };
    }

    if (category === "auction") {
      const categoryOr = [{ auctionStatus: "live" }, { allowBid: true }];
      if (query.$or) {
        query.$and = [{ $or: query.$or }, { $or: categoryOr }];
        delete query.$or;
      } else {
        query.$or = categoryOr;
      }
    } else if (category === "fixed") {
      query.auctionStatus = { $ne: "live" };
      query.allowBid = { $ne: true };
    }

    if (featured === "true" || featured === true) {
      query.isPromoted = true;
    }

    if (auctionStatus) {
      query.auctionStatus = auctionStatus;
    }

    sortOption = {};
    if (query.$text && !sort) {
      // When using text search without explicit sort, rank by relevance
      sortOption = { score: { $meta: "textScore" }, createdAt: -1 };
    } else if (sort === "price_asc") sortOption = { price: 1 };
    else if (sort === "price_desc" || sort === "-price") sortOption = { price: -1 };
    else if (sort === "year_desc" || sort === "-year") sortOption = { year: -1 };
    else if (sort === "year_asc") sortOption = { year: 1 };
    else if (sort === "mileage_asc") sortOption = { mileage: 1 };
    else if (sort === "views_desc" || sort === "-views") sortOption = { views: -1 };
    else if (sort === "-createdAt" || sort === "createdAt_desc" || sort === "newest") sortOption = { createdAt: -1 };
    else if (sort === "createdAt_asc") sortOption = { createdAt: 1 };
    else if (sort === "ending_soon") sortOption = { auctionEnd: 1 };
    else sortOption = { createdAt: -1 };

    const skip = (pageNum - 1) * limitNum;

    // Build the query chain — add text score projection if using $text
    let findQuery = Car.find(query);
    if (query.$text) {
      findQuery = findQuery.select({
        score: { $meta: "textScore" },
        title: 1,
        price: 1,
        images: 1,
        coverImage: 1,
        brand: 1,
        year: 1,
        model: 1,
        // Fixed (re-applied): "location" is not a real field/alias -
        // the real column is location_city, reached via the "city"
        // app-level alias.
        city: 1,
        fuel: 1,
        transmission: 1,
        mileage: 1,
        bodyType: 1,
        color: 1,
        condition: 1,
        description: 1,
        allowBid: 1,
        allowBuy: 1,
        auctionStatus: 1,
        currentBid: 1,
        bidsCount: 1,
        views: 1,
        trustScore: 1,
        dealRating: 1,
        createdAt: 1,
        dealer: 1,
        isVerifiedDealer: 1,
        inspectionStatus: 1,
        ntsaVerified: 1,
        dutyStatus: 1,
        isPromoted: 1,
        // STAGE 8 MARKETPLACE TRUST SIGNAL FIX: escrowEnabled already
        // exists on the Car model (server-enforced by seller role — see
        // carController.js create/update handlers) but was never
        // selected into the public listing projection, so the public
        // marketplace could not show an authoritative ESCROW badge at
        // all. See MARKETPLACE_TRUST_SIGNAL_MATRIX_20261008.md.
        escrowEnabled: 1,
      });
    } else {
      findQuery = findQuery.select(
        "title price images coverImage brand year model city fuel transmission mileage bodyType color condition description allowBid allowBuy auctionStatus currentBid bidsCount views trustScore dealRating createdAt dealer isVerifiedDealer inspectionStatus ntsaVerified dutyStatus isPromoted escrowEnabled",
      );
    }

    // Fixed (Auction page real-data integration): reproduced directly
    // - "logo" and "verified" are not real columns on the users
    // table (confirmed: only "avatar" exists; there is no plain
    // boolean "verified" field, only the real, honest signal
    // dealer_approved_at being non-null). This entire populate call
    // was silently failing on every single request (population is
    // best-effort and swallows its own error), so car.dealer was
    // always just the raw, unpopulated foreign key - never the real
    // dealer object - on every real car fetch, not just auctions.
    findQuery = findQuery.populate("dealer", PUBLIC_VEHICLE_POLICY.exposeSellerPhone ? "name businessName phone role avatar dealerApprovedAt" : "name businessName role avatar dealerApprovedAt"); // Phase 13K: seller account phone only when the owner policy allows it

    let [cars, total] = await Promise.all([
      findQuery.sort(sortOption).skip(skip).limit(limitNum).lean(),

      Car.countDocuments(query),
    ]);

    // Stage 5F.10: a live auction whose vehicle fails the PostgreSQL private-seller gate is not shown publicly.
    const liveIds = (cars || []).filter((c) => c?.auctionStatus === "live").map((c) => c.id ?? c._id);
    if (liveIds.length) {
      const verdicts = await evaluateEligibilityBatch(liveIds); // throws 503 (fail-closed) when the gate cannot be evaluated
      cars = cars.filter((c) => c?.auctionStatus !== "live" || verdicts.get(String(c.id ?? c._id))?.eligible === true);
    }

    cars = await attachReservations(cars || []);
    res.json({
      success: true,
      data: cars || [],
      cars: cars || [], // Include both for frontend compatibility
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    logError("FETCH ERROR", {
      message: err.message,
      name: err.name,
      code: err.code,
      query: JSON.stringify(query),
      sort: JSON.stringify(sortOption),
      page: pageNum,
      limit: limitNum,
    });
    if (err?.status === 503) return res.status(503).json({ success: false, code: err.code, message: err.message, data: [] });
    res.status(500).json({ success: false, message: "Failed to fetch cars", data: [] });
  }
};

// =============================
// 📋 GET MY LISTINGS (real, signed-in seller's own inventory, every
// status - not the public "available only" default GET /cars uses)
// =============================
// Fixed: PrivateSellerPlatform.tsx's own dashboard previously called
// a completely fake backend endpoint (dealerPlatformController.js's
// getInventory) that returned 7 hardcoded, invented vehicles
// regardless of who called it or what's actually in the database - a
// backend-side fake, not just a frontend display issue. This is a
// real query, scoped to req.user.id directly (never a client-
// supplied id, since GET /cars itself is fully public with no auth -
// a client-suppliable sellerId filter that bypassed the public
// status:"available" default would let anyone view any other user's
// private draft/pending listings without authentication).
/**
 * Stable per-seller listing numbers: 1 = the seller's first listing ever, 2 = the second, and so on. The number is derived from creation
 * order (created_at, then id) over ALL of the seller's listings INCLUDING soft-deleted ones, so it never changes with filters, sorting,
 * paging, status changes or removal of another listing, and it is never a database id. Read-only: nothing is stored or reset.
 */
export async function personalListingNumbers(ownerId) {
  const numbers = new Map();
  if (!ownerId) return numbers;
  try {
    // DA-07: the permanent counter (cars.listing_number) is authoritative once the migration is applied. Where the column does not exist
    // yet (older schema) the previous derived creation-order number is used so the screen keeps working.
    let { data, error } = await getSupabase().from("cars").select("id,created_at,listing_number").eq("dealer_id", ownerId).order("created_at", { ascending: true }).order("id", { ascending: true }).limit(10000);
    if (error && /listing_number/i.test(String(error.message || ""))) {
      ({ data, error } = await getSupabase().from("cars").select("id,created_at").eq("dealer_id", ownerId).order("created_at", { ascending: true }).order("id", { ascending: true }).limit(10000));
    }
    if (error) throw error;
    (data || []).forEach((row, index) => numbers.set(String(row.id), Number.isInteger(row.listing_number) ? row.listing_number : index + 1));
  } catch (error) {
    logWarn("Listing numbers unavailable", { error: error?.message });
  }
  return numbers;
}

async function addPersonalListingPermissions(cars, owner) {
  const rows = Array.isArray(cars) ? cars : [];
  const role = String(owner?.role || "").toLowerCase();
  // Dealer inventory uses its established dealer dashboard and capability model. Only personal
  // account roles receive this additive read-only projection, avoiding extra work or contract
  // changes for dealer inventory consumers of the same owner-scoped endpoint.
  if (!role === "user") {
    // Dealers keep their own capability model, plus the permanent listing number (read-only, additive).
    if (!rows.length || !owner?.id) return rows;
    const dealerNumbers = await personalListingNumbers(owner.id);
    return rows.map((row) => {
      const plain = typeof row?.toObject === "function" ? row.toObject() : { ...row };
      return { ...plain, listingNumber: dealerNumbers.get(String(plain.id ?? plain._id ?? "")) ?? null };
    });
  }
  const maxListingImages = await effectiveMaxListingImages();
  const maxImagesPerRequest = MAX_LISTING_IMAGES_PER_REQUEST;
  let eligibility;
  let outageSource = "";
  try {
    eligibility = await getPersonalListingActionEligibility(rows, owner);
  } catch (error) {
    // Inventory remains readable during a permissions-data outage, but every mutation is disabled. The real cause is
    // logged (which record set failed and why) so operations can tell a schema/database fault from a genuine permission denial.
    outageSource = String(error?.source || "unknown");
    logWarn("Personal listing action eligibility unavailable; failing closed", { source: outageSource, error: error?.message, cause: error?.cause?.message || error?.cause?.code });
    eligibility = new Map();
  }
  const numbers = await personalListingNumbers(owner?.id);
  return rows.map((row) => {
    const plain = typeof row?.toObject === "function" ? row.toObject() : { ...row };
    const permission = eligibility.get(String(plain.id ?? plain._id ?? ""));
    return {
      ...plain,
      listingNumber: numbers.get(String(plain.id ?? plain._id ?? "")) ?? null,
      ownerActionEligibility: permission
        ? { ...permission, maxListingImages, maxImagesPerRequest }
        : {
            permissionsAvailable: false,
            isSellerHidden: false,
            isPolicyHidden: false,
            canEdit: false,
            canManagePhotos: false,
            canHide: false,
            canRepublish: false,
            canMarkSold: false,
            canRemove: false,
            maxListingImages,
            maxImagesPerRequest,
            reasonCode: "PERMISSION_CHECK_UNAVAILABLE",
            reason: "Listing tools are temporarily unavailable because KAYARD.KE could not load this listing's account records. Your listing is unchanged and still visible to you. Try again shortly; if this continues, contact support.",
          },
    };
  });
}

export const getMyListings = async (req, res) => {
  try {
    const filter = { dealer: req.user.id, deletedAt: { $exists: false } }; // 14.8: soft-deleted listings are not inventory
    if (String(req.user.role || "").toLowerCase() === "dealer") {
      const mayPublish = await sellerMayPublishDirectly({ ...req.user, dealerVerificationStatus: req.verification?.verificationStatus });
      const approved = isDealerApprovedForOperations({ user: req.user, verification: req.verification, dealer: req.dealer, progressiveAccess: req.progressiveAccess });
      if (!mayPublish || !approved) filter.status = "draft";
    }
    // Pending or inconsistently-projected dealers see only private drafts; approved owners retain the complete inventory view.
    // Backward compatible: without paging, every eligible listing is still returned. Eligibility is an additive read-only projection.
    const paged = req.query?.page !== undefined || req.query?.limit !== undefined;
    if (paged) {
      const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const [cars, total] = await Promise.all([
        Car.find(filter).populate("dealer", "name businessName avatar").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        Car.countDocuments(filter),
      ]);
      const data = await addPersonalListingPermissions(cars, req.user);
      return res.json({ success: true, data, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
    }
    const cars = await Car.find(filter)
      .populate("dealer", "name businessName avatar")
      .sort({ createdAt: -1 });
    const data = await addPersonalListingPermissions(cars, req.user);
    res.json({ success: true, data });
  } catch (err) {
    logError("Error fetching my listings:", err);
    res.status(500).json({ success: false, message: "Failed to fetch your listings" });
  }
};

// The database publish guard (gov__dealer_may_publish) is stricter than the application check: it needs users.status = 'approved' AND
// users.access_state = 'active'. Ask the same source before choosing a status so an account the guard would refuse is saved as a private
// draft (allowed) instead of failing the whole save. Returns true / false, or null when the answer cannot be read (then the DB guard decides).
async function dealerMayPublishInDatabase(userId) {
  try {
    if (!isSupabaseConnected()) return null;
    const { data, error } = await getSupabase().from("users").select("status, access_state").eq("id", String(userId)).maybeSingle();
    if (error || !data) return null;
    return String(data.status || "").toLowerCase() === "approved" && String(data.access_state || "active").toLowerCase() === "active";
  } catch { return null; }
}

const DRAFT_MESSAGES = Object.freeze({
  chosen: "Saved as a private draft. Press Publish on the listing when you are ready; no KAYARD.KE approval is needed.",
  unconfirmed: "Saved as a private draft because your approval status could not be confirmed just now. Open the listing and press Publish; no new approval is needed.",
  awaiting_approval: "Saved as a private draft. It will be publishable once your dealership is approved.",
});

// Translate a database/PostgREST error from a listing write into a user-facing 4xx, or null when it is not a known input problem.
const FIELD_LABELS = { model: "Model", year: "Year", price: "Price", title: "Title", brand: "Brand", mileage: "Mileage" };
export function describeListingDbError(err) {
  const code = String(err?.code || "");
  const text = String(err?.message || "");
  // Governance guards in the database (trigger gov__cars_publish_guard) raise named errors. Each is a business rule, never a server fault.
  if (/GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING/.test(text)) return { status: 403, code: "DEALER_NOT_APPROVED_FOR_PUBLISHING", message: "Your dealership is not approved to publish yet. Save this vehicle as a private draft; it can be published once your account is approved." };
  if (/GOV_PUBLISH_REQUIRES_EXPLICIT_ACTION/.test(text)) return { status: 409, code: "PUBLISH_REQUIRES_EXPLICIT_ACTION", message: "A draft is published with the Publish action on the listing." };
  if (/GOV_DRAFT_CANNOT_BE_PROMOTED_OR_AUCTIONED/.test(text)) return { status: 400, code: "DRAFT_CANNOT_BE_PROMOTED", message: "A private draft cannot be featured or put to auction. Publish it first." };
  if (code === "23514" || /violates check constraint/i.test(text)) return { status: 400, code: "LISTING_VALUE_INVALID", message: "A value in the listing is not allowed. Check the year, price, mileage and the dropdown choices, then try again." };
  // Schema drift: the application is newer than the database (missing column/table/function). Not the dealer's fault and not retryable by them.
  if (code === "42703" || code === "42P01" || code === "42883" || code === "PGRST204" || code === "PGRST202" || code === "PGRST205") return { status: 503, code: "LISTING_SCHEMA_OUT_OF_DATE", message: "Listing is temporarily unavailable while the platform is being updated. Your entries are kept; please try again shortly. Support has been notified." };
  if (code === "42501") return { status: 403, code: "LISTING_NOT_PERMITTED", message: "Your account is not permitted to save this listing right now. Contact KAYARD.KE support." };
  if (code === "23502" || /violates not-null constraint/i.test(text)) {
    const col = /column "?([a-z_]+)"?/i.exec(text)?.[1];
    const label = FIELD_LABELS[col] || (col ? col.replace(/_/g, " ") : "A required field");
    return { status: 400, code: "LISTING_FIELD_REQUIRED", message: `${label} is required.` };
  }
  if (code === "23505" || /duplicate key value|already exists/i.test(text)) {
    if (/vin/i.test(text)) return { status: 409, code: "DUPLICATE_VIN", message: "A vehicle with this VIN is already listed." };
    if (/chassis|registration|identity/i.test(text)) return { status: 409, code: "DUPLICATE_VEHICLE", message: "This vehicle (chassis or registration number) is already listed." };
    return { status: 409, code: "DUPLICATE_LISTING", message: "This listing already exists." };
  }
  if (code === "22003" || /out of range/i.test(text)) return { status: 400, code: "LISTING_NUMBER_OUT_OF_RANGE", message: "A number in the listing (price, mileage or year) is too large." };
  if (code === "22P02" || /invalid input syntax/i.test(text)) return { status: 400, code: "LISTING_VALUE_INVALID", message: "A value in the listing is not in the expected format." };
  return null;
}

// =============================
// ➕ CREATE CAR
// =============================
// Exactly-once listing creation (Phase 1). Replays and refusals never create a listing, never charge, and discard this request's temp uploads.
const discardUploads = (req) => { try { cleanupFiles(Array.isArray(req.files) ? req.files : []); } catch { /* best effort: temp files only */ } };
// This request already uploaded its photos to durable storage before the insert. When the insert turns out to be a replay or a key conflict
// (a concurrent duplicate won the race, or the database recognised the key) those uploads belong to no listing: remove them, best effort.
const discardUploadedImages = async (images) => {
  await Promise.allSettled((Array.isArray(images) ? images : []).map((image) => (image?.public_id ? deleteImage(image.public_id) : Promise.resolve())));
};
const respondListingReplay = (req, res, car) => {
  discardUploads(req);
  res.set("Idempotent-Replay", "true");
  return res.status(200).json({ success: true, data: car, idempotentReplay: true });
};
const respondListingKeyConflict = (req, res, verdict) => {
  discardUploads(req);
  return verdict === "gone"
    ? res.status(409).json({ success: false, code: "IDEMPOTENCY_KEY_USED", message: "This Idempotency-Key belongs to a listing that no longer exists. Use a new key for a new listing." })
    : res.status(409).json({ success: false, code: "IDEMPOTENCY_KEY_REUSED", message: "This Idempotency-Key was already used for a different listing request. Use a new key for a different listing." });
};

export const createCar = async (req, res) => {
  let uploadedListingImages = [];
  try {
    const idem = readListingIdempotency(req);
    if (idem?.error) { discardUploads(req); return res.status(400).json({ success: false, code: "INVALID_IDEMPOTENCY_KEY", message: idem.error }); }
    if (idem) {
      // Fast path only: the database unique index (below) is what makes concurrent duplicates safe.
      const prior = await Car.findOne({ dealer: req.user.id, creationIdempotencyKey: idem.key });
      const verdict = classifyReplay(prior, idem);
      if (verdict === "replay") return respondListingReplay(req, res, prior);
      if (verdict !== "new") return respondListingKeyConflict(req, res, verdict);
    }
    const seller = await User.findById(req.user.id).select(
      "+trialStartedAt +trialListingsUsed +firstVehicleUsed dealerPackage packageListingMax packageExpiresAt listingCount role status",
    );

    if (!seller) return res.status(404).json({ success: false, message: "Seller not found" });

    // ── PACKAGE / TRIAL ENFORCEMENT ─────────────────────────
    const config = await PlatformConfig.findOne().lean();
    const pkgs = config?.packages || [];
    const isDealer = seller.role === "dealer";
    const isSeller = seller.role === "user" && req.sellerCapability?.status === "approved"; // 13E

    // The platform free-market switch applies only to private sellers.
    // Dealer commercial access is always determined by the authoritative
    // dealer_subscriptions entitlement service; a missing configuration must
    // never accidentally turn dealer inventory into a free unlimited plan.
    const monetisationOff = config?.freeMarket !== false || config?.waivePayments === true;
    const currentListingCount = await Car.countDocuments({ dealer: req.user.id });

    // Determine if user is allowed to create a listing (without incrementing yet)
    let shouldIncrementListingCount = false;
    let freeDealerListing = false;

    // Slice 3: a dealer who is not approved to publish (req.draftOnly, set by requireDealerVerification) can only create PRIVATE drafts;
    // an approved dealer may also choose to save one as a draft (saveAsDraft). A draft consumes no plan capacity and no listing count:
    // those are enforced when the owner publishes it (services/dealerListingSale.service.js -> gov_publish_listing).
    const databaseApproval = isDealer && req.draftOnly !== true ? await dealerMayPublishInDatabase(req.user.id) : null;
    const applicationApproval = isDealer ? await sellerMayPublishDirectly({
      ...req.user,
      ...seller,
      id: req.user.id,
      role: seller.role,
      status: seller.status,
      progressiveAccess: req.progressiveAccess === true,
      dealerVerificationStatus: req.verification?.verificationStatus,
    }) : null;
    // Both independent approval projections must positively agree. If either is pending, restricted or unavailable,
    // the dealer may prepare a private draft but cannot create a public/pending inventory row as a workaround.
    const dbBlocksPublish = isDealer && databaseApproval !== true;
    const policyBlocksPublish = isDealer && applicationApproval !== true;
    const draftMode = isDealer && (req.draftOnly === true || dbBlocksPublish || policyBlocksPublish || [true, "true", "1", 1].includes(req.body?.saveAsDraft));
    // Why this became a draft decides what the dealer is told: approval outstanding, approval could not be confirmed just now,
    // or the dealer simply chose "save as draft". An approved dealer must never be told they are waiting for approval.
    const draftReason = !draftMode ? null
      : ([true, "true", "1", 1].includes(req.body?.saveAsDraft) && !dbBlocksPublish && !policyBlocksPublish) ? "chosen"
        : databaseApproval === null && applicationApproval === true && req.draftOnly !== true ? "unconfirmed"
          : "awaiting_approval";
    if (draftMode) {
      freeDealerListing = true; // use the plain insert path: no subscription capacity is consumed by a draft
      shouldIncrementListingCount = false;
    } else if (isDealer) {
      // Dealer monetisation never bypasses the entitlement contract, even
      // while the public/private-seller market switch is in free mode.
      const gate = await assertDealerCanCreateListing(req.user.id);
      // Free listing (admin has not required a subscription): the database function kayard_create_dealer_listing_atomic enforces
      // a subscription on its own, so it is used only when a subscription IS required. Otherwise the listing is created like any
      // other (no plan, no cap), which is what lets approved dealers populate the marketplace.
      freeDealerListing = gate?.subscriptionRequired === false;
      shouldIncrementListingCount = true;
    } else if (monetisationOff) {
      // Free-market mode is intentionally limited to individual sellers.
      shouldIncrementListingCount = true;
    }

    if (!monetisationOff && isSeller) {
      const sellerPkg = pkgs.find((p) => p.id === seller.dealerPackage) || null;

      if (!seller.firstVehicleUsed || currentListingCount === 0) {
        shouldIncrementListingCount = true;
      } else if (sellerPkg && !sellerPkg.isFree) {
        if (sellerPkg.listingMax > 0 && currentListingCount >= sellerPkg.listingMax) {
          return res.status(402).json({
            success: false,
            message: `You've reached your plan limit of ${sellerPkg.listingMax} listings.`,
            code: "LISTING_LIMIT_REACHED",
          });
        }
        shouldIncrementListingCount = true;
      } else if (!sellerPkg) {
        return res.status(402).json({
          success: false,
          message: "Your free listing has been used. Subscribe to a seller plan to list more vehicles.",
          code: "FREE_VEHICLE_USED",
        });
      } else {
        shouldIncrementListingCount = true;
      }
    }

    // ── ESCROW ENFORCEMENT ─────────────────────────────────
    // STAGE 9: vehicle escrow eligibility is no longer hard-coded to
    // seller.role. It is now derived from the admin-grantable
    // users.escrow_capability_status authority (see
    // escrowCapability.service.js) — the client cannot submit
    // escrowEnabled=true and have it honored either way; this value is
    // always server-computed and overwrites anything in req.body.
    // The backfill migration (20261008120000) set every existing
    // individual_seller's capability to 'granted', so this preserves
    // today's exact behavior for every seller an admin has not yet
    // touched, while making dealer escrow a real, grantable possibility
    // instead of a permanent hard-coded false.
    req.body.escrowEnabled = await getEscrowEnabledForNewOrEditedCar(seller.id, seller.role);

    // Listing-by-listing administrator approval is retired. The server always derives the initial
    // status from the seller's eligibility: personal sellers need verified email and no suspension;
    // dealers must have an approved business account. Client-supplied status is never trusted.
    const publishNow = isDealer ? !draftMode && databaseApproval === true && applicationApproval === true
      : await sellerMayPublishDirectly({
        ...req.user,
        id: req.user.id,
        role: seller.role,
        status: seller.status,
        progressiveAccess: req.progressiveAccess === true,
        dealerVerificationStatus: req.verification?.verificationStatus,
      });
    const body = {
      ...req.body,
      dealer: req.user.id,
      views: 0,
      bidsCount: 0,
      trustScore: 0,
      // Phase 13F: a personal (role=user) seller's eligibility is the authoritative private-seller capability that
      // sellerListingAccess already resolved, never users.status (the buyer-account state). A private seller is also
      // never labelled a verified dealer: that flag is dealer identity and a seller capability grants none.
      status: publishNow ? "available" : "pending",
      isVerifiedDealer: isDealer && publishNow,
    };
    delete body.saveAsDraft; // control flag, not a column
    // Slice 3: a draft is always private, whatever the seller's publication eligibility says.
    if (draftMode) { body.status = "draft"; body.isPromoted = false; body.auctionStatus = "none"; body.allowBid = false; }
    // `city` is the correct app-level alias for the real
    // location_city column (confirmed and fixed in this project's own
    // earlier hardening work - utils/fieldMap.js's cars.city ->
    // location_city alias). This block previously built body.location
    // instead - a real, reproduced failure ("Could not find the
    // 'location' column of 'cars'"), since no such column or alias
    // exists at all. Every display site across the app already reads
    // car.location as a plain string (a frontend-level naming choice,
    // separate from the real backend column) - that mapping is
    // handled by mapBackendCarToVehicle, not here.
    if (!body.city) {
      body.city = [body.city || seller.location || "", body.address || ""]
        .filter(Boolean)
        .join(", ");
    }
    delete body.address;

    // ── PROCESS UPLOADED IMAGES ───────────────────────────────
    const cloudinaryConfigured =
      process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET;

    if (!cloudinaryConfigured && req.files && req.files.length > 0) {
      return res.status(503).json({
        success: false,
        code: "MEDIA_STORAGE_UNAVAILABLE",
        message: "Vehicle photo storage is temporarily unavailable. Please contact KAYARD.KE support before retrying.",
      });
    }

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one image is required.",
      });
    }

    // The admin photo cap applies to creation too (it was only enforced on the add-photos route), before any upload happens.
    {
      const violation = imageCapViolation({ max: await effectiveMaxListingImages(), incomingTotal: req.files.length, existingCount: 0 });
      if (violation) { cleanupFiles(req.files); return res.status(400).json({ success: false, code: "IMAGE_LIMIT_EXCEEDED", message: violation.message }); }
    }

    // Upload every selected photo to durable object storage BEFORE the listing
    // is committed or a success response is returned. Never persist ephemeral
    // /uploads paths: Render instances are replaceable and those files are not
    // a durable public media origin. uploadMultiple is all-or-nothing and
    // removes successful siblings if any selected file fails.
    uploadedListingImages = await uploadMultiple(req.files, "kayard/cars", {
      generateVariants: true,
      preserveOriginal: true,
      compress: true,
      userId: req.user.id,
      visibility: "public",
    });
    if (!Array.isArray(uploadedListingImages) || uploadedListingImages.length !== req.files.length || uploadedListingImages.some((image) => !image?.url || !image?.public_id)) {
      throw Object.assign(new Error("Image storage did not return a complete result for every selected photo"), { code: "MEDIA_STORAGE_INCOMPLETE" });
    }
    body.images = uploadedListingImages.map((image) => ({
      url: image.url,
      thumb: image.thumb || image.card || image.url,
      card: image.card || image.thumb || image.url,
      mobile: image.mobile || image.card || image.url,
      tablet: image.tablet || image.card || image.url,
      desktop: image.desktop || image.url,
      public_id: image.public_id,
      ...(image.original_url ? { original_url: image.original_url } : {}),
      width: image.width || null,
      height: image.height || null,
      bytes: image.bytes || null,
      format: image.format || null,
    }));
    // The local multipart temp files are no longer needed once Cloudinary
    // confirms the complete batch.
    cleanupFiles(req.files);

    // Set coverImage: use user selection if valid, otherwise default to 0
    const totalImages = (body.images || []).length;
    const requestedCover = Number(body.coverImage);
    body.coverImage =
      !isNaN(requestedCover) && requestedCover >= 0 && requestedCover < totalImages ? requestedCover : 0;

    // ── CREATE CAR / ENTITLEMENT ATOMICALLY ─────────────────────
    // Dealer listing creation and subscription capacity are one database
    // transaction. The legacy read-count-then-insert sequence was raceable
    // under concurrent requests and could over-consume a plan.
    let car;
    if (isDealer && !freeDealerListing) {
      const listingPayload = {
        ...body,
        slug: body.slug || undefined,
        body_type: body.bodyType,
        location_city: body.city,
        is_verified_dealer: body.isVerifiedDealer,
        is_promoted: body.isPromoted,
        auction_status: body.auctionStatus,
        auction_end: body.auctionEnd,
        current_bid: body.currentBid,
        bids_count: body.bidsCount,
        highest_bidder_id: body.highestBidderId,
        allow_bid: body.allowBid,
        allow_buy: body.allowBuy,
        cover_image: body.coverImage,
        trust_score: body.trustScore,
        escrow_enabled: body.escrowEnabled,
        price_history: body.priceHistory,
        starting_bid: body.startingBid,
        reserve_price: body.reservePrice,
        reserve_mode: body.reserveMode,
        promotion_expires_at: body.promotionExpiresAt,
        dealer_phone: body.dealerPhone,
        ntsa_verified: body.ntsaVerified,
        duty_status: body.dutyStatus,
        logbook_verified: body.logbookVerified,
      };
      const result = await atomicCreateDealerListing({
        dealerId: req.dealerId || req.user.id,
        listing: listingPayload,
        idempotencyKey: idem?.key || `listing:${req.user.id}:${randomUUID()}`,
        requestHash: idem?.hash || null,
      }).catch((err) => { if (isKeyReusedError(err)) return { keyReused: true }; throw err; });
      if (result?.keyReused) { await discardUploadedImages(uploadedListingImages); uploadedListingImages = []; return respondListingKeyConflict(req, res, "conflict"); }
      car = await Car.findById(result?.listing?.id);
      if (!car) throw new Error("Atomic listing creation returned no persisted listing");
      if (result?.idempotent) { await discardUploadedImages(uploadedListingImages); uploadedListingImages = []; return respondListingReplay(req, res, car); }
    } else {
      if (idem) { body.creationIdempotencyKey = idem.key; body.creationRequestHash = idem.hash; }
      try {
        car = await Car.create(body);
      } catch (err) {
        if (!idem || !isCreationKeyUniqueViolation(err)) throw err;
        // A concurrent duplicate won the race: the unique index refused this insert atomically. Replay the winner (or refuse a different payload).
        const winner = await Car.findOne({ dealer: req.user.id, creationIdempotencyKey: idem.key });
        const verdict = classifyReplay(winner, idem);
        await discardUploadedImages(uploadedListingImages); uploadedListingImages = [];
        if (verdict === "replay") return respondListingReplay(req, res, winner);
        return respondListingKeyConflict(req, res, verdict === "new" ? "conflict" : verdict);
      }
      if (shouldIncrementListingCount) {
        const updateOps = { $inc: { listingCount: 1 } };
        if (isSeller && !seller.firstVehicleUsed) updateOps.firstVehicleUsed = true;
        await User.findByIdAndUpdate(req.user.id, updateOps);
      }
    }

    // The database write above is the commit point. Cache invalidation and
    // audit/telemetry are post-commit effects: if an optional cache or audit
    // sink is temporarily unavailable, do not report the already-persisted
    // vehicle as a failed save (which encourages duplicate retries). Attempt
    // each effect independently and retain a server-side diagnostic.
    const postCommitEffects = [
      ["public listing cache invalidation", () => invalidatePublicListingCaches()],
      ["listing action audit", () => logActionFromReq(req, "create_car", {
        target: car._id,
        targetModel: "Car",
        details: { title: car.title, price: car.price },
      })],
      ["vehicle creation audit", () => logVehicleCreated(car, req.user, req)],
    ];
    const postCommitResults = await Promise.allSettled(
      postCommitEffects.map(([, run]) => Promise.resolve().then(run)),
    );
    postCommitResults.forEach((result, index) => {
      if (result.status === "rejected") {
        logWarn(`Post-commit ${postCommitEffects[index][0]} failed`, {
          listingId: String(car._id),
          error: result.reason?.message || String(result.reason),
        });
      }
    });

    // ── DUPLICATE DETECTION (Non-blocking) ──
    setImmediate(async () => {
      try {
        const detectionData = await detectDuplicates(
          {
            vin: car.vin,
            chassisNumber: car.chassisNumber,
            registrationNumber: car.registrationNumber,
            brand: car.brand,
            model: car.model,
            year: car.year,
            price: car.price,
            mileage: car.mileage,
          },
          req.user.id,
        );

        if (detectionData.hasDuplicates) {
          await flagDuplicate(car._id, detectionData, req.user.id);
        }
      } catch (err) {
        // Duplicate detection failure should not affect listing creation
        logWarn("Duplicate detection failed", { error: err.message });
      }
    });

    res.status(201).json({
      success: true,
      data: car,
      ...(draftMode && isDealer ? { savedAsDraft: true, draftReason, message: DRAFT_MESSAGES[draftReason] || DRAFT_MESSAGES.awaiting_approval } : {}),
    });


  } catch (err) {
    // If media upload succeeded but the listing transaction failed, compensate
    // by deleting the unreferenced Cloudinary assets. Keep the original error
    // as the response/logging source even if cleanup itself fails.
    if (Array.isArray(uploadedListingImages) && uploadedListingImages.length) {
      await Promise.allSettled(uploadedListingImages.map((image) => image?.public_id ? deleteImage(image.public_id) : Promise.resolve()));
    }
    const failureRef = `L-${Date.now().toString(36)}-${String(err?.code || "ERR").slice(0, 12)}`;
    logError("CREATE ERROR", { ref: failureRef, userId: req.user?.id, error: err.message, code: err.code, details: err.details, hint: err.hint });
    cleanupFiles(req.files);
    const isDev = process.env.NODE_ENV === "development";
    // The atomic listing function raises plain-text entitlement errors; surface them as a clear 402/403 instead of an opaque 500.
    if (!res.headersSent && /active dealer subscription is required/i.test(err?.message || "")) {
      return res.status(402).json({ success: false, code: "SUBSCRIPTION_REQUIRED", message: "An active dealer subscription is required to list vehicles." });
    }
    if (!res.headersSent && /Dealer listing entitlement exhausted/i.test(err?.message || "")) {
      return res.status(402).json({ success: false, code: "LISTING_LIMIT_REACHED", message: "You've reached your plan's listing limit. Upgrade to list more." });
    }
    // Entitlement errors (assertDealerCanCreateListing) carry a deliberate
    // 402/403 status and a user-facing message. Surface them instead of
    // collapsing them into an opaque 500 so a dealer learns they need a plan.
    if (!res.headersSent && Number.isInteger(err?.status) && err.status >= 400 && err.status < 500 && err.code) {
      return res.status(err.status).json({ success: false, message: err.message, code: err.code });
    }
    // Known database rejections become a clear 4xx the dealer can act on (never an opaque 500).
    const db = describeListingDbError(err);
    if (!res.headersSent && db) return res.status(db.status).json({ success: false, message: db.message, code: db.code, reference: failureRef });
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        code: "LISTING_SAVE_FAILED",
        message: "Failed to create car",
        // Non-sensitive reference so support can find the matching server log line (CREATE ERROR) for this attempt.
        reference: failureRef,
        ...(isDev && { error: err.message }),
      });
    }
  }
};

// =============================
// ✏️ UPDATE CAR
// =============================
export const updateCar = async (req, res) => {
  try {
    let car = await Car.findById(req.params.id);
    if (!car) return res.status(404).json({ success: false, message: "Car not found" });

    // Snapshot before any mutation so the audit trail records the real
    // before/after state rather than two identical post-save objects.
    const oldData = car.toObject();

    // Inventory belongs to its seller. Platform staff use the dedicated
    // moderation/verification routes and cannot edit the seller's business data.
    // Only the explicitly provisioned webhoist break-glass identity bypasses ownership.
    const isStaff = req.user?.effectiveRole === "webhoist";
    const isDealer = DEALER_ROLES.includes(req.user.role);
    const isOwner = car.dealer?.toString() === req.user.id;
    const isPersonalOwner = !isStaff && String(req.user?.role || "").toLowerCase() === "user";

    // Permission rule: only the listing owner (or explicit webhoist break-glass) may edit.
    const canEdit = isOwner || isStaff;
    if (!canEdit) {
      return res.status(403).json({ success: false, message: "Not authorized to edit this listing" });
    }

    // 14.8: a soft-deleted listing is read-only history. Owners cannot edit it or change its photos (404, as for any missing
    // listing); staff keep administrative access.
    if ((car.deletedAt || car.deleted_at) && !isStaff) return res.status(404).json({ success: false, message: "Car not found" });
    if (!isStaff) await assertPersonalListingMutationAllowed({ car, owner: req.user, action: "edit" });
    if (!isStaff && String(req.user?.role || "").toLowerCase() === "user" && req.body && ("images" in req.body || "coverImage" in req.body)) {
      return res.status(400).json({ success: false, code: "PERSONAL_PHOTO_ROUTE_REQUIRED", message: "Manage listing photos through the dedicated photo-management actions." });
    }

    // The admin photo cap also applies when a dealer or staff edit sends an images array (personal accounts are refused above).
    if (Array.isArray(req.body?.images)) {
      const violation = imageCapViolation({ max: await effectiveMaxListingImages(), incomingTotal: req.body.images.length, existingCount: (car.images || []).length });
      if (violation) return res.status(400).json({ success: false, code: "IMAGE_LIMIT_EXCEEDED", message: violation.message });
    }

    // ── ESCROW ENFORCEMENT ON UPDATE ─────────────────────
    // STAGE 9: see createCar's identical comment — this is now derived
    // from the admin-grantable escrow_capability_status authority instead
    // of a seller-role hard-code. Editing a listing re-applies the
    // *listing owner's* current capability (so a later admin grant/revoke
    // is picked up the next time the listing is touched, not only on
    // create) — deliberately the owner's role/capability, not the
    // editor's: a staff member editing someone else's listing must not
    // accidentally wipe that seller's own escrow eligibility just because
    // staff isn't an "individual_seller"/"dealer".
    const ownerForEscrow = isOwner ? req.user : await User.findById(car.dealer).select("role");
    car.escrowEnabled = ownerForEscrow
      ? await getEscrowEnabledForNewOrEditedCar(car.dealer, ownerForEscrow.role)
      : false;

    // ── AUCTION PARAMETER LOCK ───────────────────────────
    // The canonical path for changing auction terms is auctionSetup.service.js
    // (saveAuctionSetup / publishAuctionSetup / requestAuctionAmendment), which
    // already enforces that a *published* setup is immutable (409) and that any
    // change afterward goes through a reviewed amendment with a reason. That
    // boundary mirrors its config onto these same `cars` columns
    // (auctionStartTime, auctionEnd, auctionStatus, allowBid), but this generic
    // listing-edit endpoint was mutating the identical columns directly via the
    // allowedFields loop below with no reference to auctionStatus at all — so a
    // dealer could silently change reservePrice/startingBid/auctionEnd/allowBid
    // on a live, closing, ended, or sold auction, bypassing the amendment
    // workflow entirely. Lock those fields once the auction has left `draft`.
    const AUCTION_LOCKED_FIELDS = [
      "auctionStartTime",
      "auctionEnd",
      "startingBid",
      "reservePrice",
      "reserveMode",
      "allowBid",
    ];
    const auctionStatus = String(car.auctionStatus || "draft").toLowerCase();
    const auctionIsLocked = auctionStatus !== "draft" && auctionStatus !== "";
    if (auctionIsLocked && !isStaff) {
      const attemptedLockedField = AUCTION_LOCKED_FIELDS.find((field) => {
        if (!(field in req.body)) return false;
        const incoming = req.body[field];
        const current = car[field];
        // Allow no-op resubmission of the current value (idempotent retries,
        // forms that round-trip the full record) without allowing a real change.
        if (incoming === undefined) return false;
        if (field === "auctionStartTime" || field === "auctionEnd") {
          const incomingTime = incoming ? new Date(incoming).getTime() : null;
          const currentTime = current ? new Date(current).getTime() : null;
          return incomingTime !== currentTime;
        }
        return String(incoming) !== String(current ?? "");
      });
      if (attemptedLockedField) {
        return res.status(409).json({
          success: false,
          code: "AUCTION_TERMS_LOCKED",
          message: `Auction terms are locked once the auction leaves draft (current status: "${auctionStatus}"). Submit a controlled amendment instead of editing "${attemptedLockedField}" directly.`,
        });
      }
    }

    // ── "REJECTED" STATUS IS ADMIN-MODERATION-ONLY ───────
    // Phase 12 fix (dealer-platform convergence mission, gap register R15):
    // `status` was in `allowedFields` below with no enum validation and no
    // entry in AUCTION_LOCKED_FIELDS above, so a dealer editing their own
    // listing through this generic endpoint could set status:"rejected" -
    // the one value bidController.js's placeBid (and auctionController.js's
    // detail/bid-list routes) specifically checks to stop all further
    // bidding on a listing (added for admin moderation, see
    // CUSTOMER_AUCTION_EXPERIENCE_AUDIT_20261008.md). That gave any dealer
    // a way to silently freeze bidding on their own live auction without
    // going through the amendment/lock workflow the AUCTION_LOCKED_FIELDS
    // guard above exists to enforce - "rejected" is only ever meant to be
    // written by admin moderation (adminRoutes.js, duplicateController.js),
    // never by the listing's own owner. Block it here regardless of
    // auction state, for anyone but staff.
    if (!isStaff && req.body.status === "rejected" && car.status !== "rejected") {
      return res.status(403).json({
        success: false,
        code: "STATUS_ADMIN_ONLY",
        message: "This status can only be set by admin moderation.",
      });
    }

    // ── MODERATION / VERIFICATION / PROMOTION FIELDS ARE NOT SELF-SERVICE ──
    // updateCarSchema is non-strict and validateCar merges (does not strip) on
    // PUT, so `allowedFields` below was the only gate — and it let a listing's
    // own seller publish a pending listing (status), self-certify trust badges
    // (ntsaVerified/logbookVerified/dutyStatus) and grant themselves front-page
    // promotion (isPromoted/promotionExpiresAt). Each has a canonical path:
    // admin moderation (/admin/cars/:id/moderate), admin verification
    // (/admin/cars/:id/verify), the promote endpoint, and dealer status routes.
    // No-op resubmission of the current value is allowed (round-tripped forms).
    const STAFF_ONLY_LISTING_FIELDS = ["status", "ntsaVerified", "logbookVerified", "dutyStatus", "isPromoted", "promotionExpiresAt"];
    if (!isStaff) {
      const sameValue = (field, incoming, current) => {
        if (field === "promotionExpiresAt") {
          const a = incoming ? new Date(incoming).getTime() : null;
          const b = current ? new Date(current).getTime() : null;
          return a === b;
        }
        return String(incoming) === String(current ?? (typeof incoming === "boolean" ? false : ""));
      };
      const attemptedProtected = STAFF_ONLY_LISTING_FIELDS.find(
        (field) => field in req.body && req.body[field] !== undefined && !sameValue(field, req.body[field], car[field]),
      );
      if (attemptedProtected) {
        return res.status(403).json({
          success: false,
          code: "LISTING_FIELD_ADMIN_ONLY",
          message: `"${attemptedProtected}" cannot be changed through listing edit. Use the moderation, verification, promotion or listing-status workflow instead.`,
        });
      }
    }

    // Preserve existing coverImage if caller didn't explicitly send one
    const incomingCover = req.body.coverImage;
    const hadExplicitCover = incomingCover !== undefined && incomingCover !== null && incomingCover !== "";

    // Track price change
    const newPrice = Number(req.body.price);
    if (!isNaN(newPrice) && newPrice !== car.price) {
      car.priceHistory.push({ price: car.price || 0, date: new Date() });
    }

    const allowedFields = [
      "title",
      "brand",
      "model",
      "year",
      "price",
      "city",
      "address",
      "fuel",
      "transmission",
      "mileage",
      "bodyType",
      "color",
      "condition",
      "description",
      "features",
      "images",
      "coverImage",
      "status",
      "allowBuy",
      "allowBid",
      // escrowEnabled is deliberately NOT client-assignable: it is server-computed
      // above from the listing owner's escrow capability (same invariant as createCar).
      "auctionStartTime",
      "auctionEnd",
      "startingBid",
      "reservePrice",
      "reserveMode",
      "isPromoted",
      "promotionExpiresAt",
      "dealerPhone",
      "ntsaVerified",
      "dutyStatus",
      "logbookVerified",
    ];
    // The real cars column is location_city. `city` is the application
    // field mapped to that column; `address` is not a cars column. Keep
    // the edit path on the same contract as createCar instead of writing
    // a nonexistent `location` field.
    if (req.body.city || req.body.address) {
      const existingCity = car.city || "";
      const cityPart = req.body.city ?? existingCity;
      const addressPart = req.body.address ?? "";
      req.body.city = [cityPart, addressPart].filter(Boolean).join(", ");
      // The folded value used to be computed and then skipped by the loop below, so a city edit returned 200 and changed nothing
      // (found by the real-schema rehearsal, tests/rehearsal/listingRealSchema.test.js).
      car.city = req.body.city;
    }
    for (const key of Object.keys(req.body)) {
      if (key === "city" || key === "address") continue; // folded into location above
      if (allowedFields.includes(key) || key === "location") {
        // The Car model (backend/models/_base.js wrapDoc) returns a plain
        // object with a handful of explicitly defined methods (save,
        // toObject, deleteOne, addTimelineEntry) — it is not a Mongoose
        // document and has no .set() method. `car.set(key, value)` threw
        // "car.set is not a function" on every single field, for every
        // listing edit, unconditionally — caught by this function's own
        // outer try/catch and surfaced only as a generic 500 "Failed to
        // update car", with no real-database end-to-end test exercising
        // this path to catch it. Plain property assignment is the correct
        // equivalent here: save() persists via `Object.entries(this)`, so
        // any enumerable own property is picked up identically.
        car[key] = req.body[key];
      }
    }

    // ── SMART COVER IMAGE AUTO-SELECTION ────────────────────
    // Helper: find first index with a real URL
    const findFirstValidIdx = (images) => {
      for (let i = 0; i < images.length; i++) {
        const img = images[i];
        const url = typeof img === "string" ? img : img?.url;
        if (url && url.startsWith("http")) return i;
      }
      return 0; // fallback to index 0
    };

    const totalImages = (car.images || []).length;
    if (totalImages === 0) {
      car.coverImage = 0;
    } else if (!hadExplicitCover) {
      // No explicit cover sent — keep existing if still valid, else auto-pick
      if (isNaN(car.coverImage) || car.coverImage < 0 || car.coverImage >= totalImages) {
        car.coverImage = findFirstValidIdx(car.images);
      }
      // else: keep the existing coverImage value untouched
    } else {
      // Explicit cover sent — validate it's in range
      const idx = Number(incomingCover);
      car.coverImage = !isNaN(idx) && idx >= 0 && idx < totalImages ? idx : findFirstValidIdx(car.images);
    }

    if (isPersonalOwner) {
      // Personal edits write only changed fields. The conditional UPDATE rechecks owner, status,
      // auction and bid state at write time, avoiding a stale whole-row save that could overwrite
      // a concurrent reservation, bid counter or auction transition.
      const patch = {};
      for (const field of allowedFields) {
        if (["images", "coverImage"].includes(field)) continue;
        if (JSON.stringify(car[field]) !== JSON.stringify(oldData[field])) patch[field] = car[field];
      }
      if (JSON.stringify(car.priceHistory) !== JSON.stringify(oldData.priceHistory)) patch.priceHistory = car.priceHistory;
      patch.escrowEnabled = car.escrowEnabled;
      patch.updatedAt = new Date();
      const updated = await Car.findOneAndUpdate(
        buildPersonalListingMutationFilter({ car, ownerId: req.user.id, expectedUpdatedAt: oldData.updatedAt }),
        { $set: patch },
        { new: true },
      );
      if (!updated) return res.status(409).json({ success: false, code: "LISTING_MUTATION_RACE", message: "This listing changed or became protected while you were editing it. Refresh the listing and try again." });
      car = updated;
    } else {
      await car.save();
    }

    // Listing changes refresh every public inventory cache (listing, search, facets, autocomplete). Phase C.1.
    await invalidatePublicListingCaches();

    await logActionFromReq(req, "update_car", {
      target: car._id,
      targetModel: "Car",
      details: { title: car.title, price: car.price },
    });

    // Log vehicle edit to audit trail
    await logVehicleEdited(car, oldData, req.user, req);

    res.json({ success: true, data: car });
  } catch (err) {
    if (err?.expose && Number.isInteger(err.status)) return res.status(err.status).json({ success: false, code: err.code, message: err.message });
    logError("UPDATE ERROR", { error: err.message });
    res.status(500).json({ success: false, message: "Failed to update car" });
  }
};

// =============================
// ❌ DELETE CAR
// =============================
export const deleteCar = async (req, res) => {
  try {
    const car = await Car.findById(req.params.id);
    if (!car) return res.status(404).json({ success: false, message: "Car not found" });

    // Inventory belongs to its seller. Platform staff use the dedicated
    // moderation/verification routes and cannot edit the seller's business data.
    // Only the explicitly provisioned webhoist break-glass identity bypasses ownership.
    const isStaff = req.user?.effectiveRole === "webhoist";
    const isDealer = DEALER_ROLES.includes(req.user.role);
    const isOwner = car.dealer?.toString() === req.user.id;
    if (!isOwner && !isStaff) {
      return res.status(403).json({ success: false, message: "Not authorized to delete this listing" });
    }

    // Phase 14.7: repeated deletion is idempotent - an already-deleted listing is a success that changes nothing (no second
    // listing-count decrement, no second audit entry).
    if (car.deletedAt || car.deleted_at) {
      return res.json({ success: true, message: "Already deleted", alreadyDeleted: true });
    }
    if (!isStaff) await assertPersonalListingMutationAllowed({ car, owner: req.user, action: "remove" });

    // Phase 14.7: the backend, not the UI, refuses to delete a listing that is part of an auction/settlement record.
    // Readable pre-check first (precise error); the write below re-enforces the same rule atomically.
    const blockedBefore = listingDeletionBlock(car, await Car.countBidRows(req.params.id));
    if (blockedBefore) {
      return res.status(409).json({ success: false, code: "LISTING_DELETE_BLOCKED", reason: blockedBefore.code, message: blockedBefore.message });
    }

    const deletion = await Car.softDeleteGuarded(req.params.id, req.user.id);
    if (deletion?.modifiedCount === 0) {
      // Lost a race: a bid/auction change or a concurrent delete landed between the pre-check and the write.
      const fresh = await Car.findById(req.params.id);
      if (!fresh || fresh.deletedAt || fresh.deleted_at) return res.json({ success: true, message: "Already deleted", alreadyDeleted: true });
      const blockedNow = listingDeletionBlock(fresh) || { code: DELETE_BLOCK_CODES.BIDS_PRESENT, message: "This listing changed and can no longer be deleted." };
      return res.status(409).json({ success: false, code: "LISTING_DELETE_BLOCKED", reason: blockedNow.code, message: blockedNow.message });
    }

    // Decrement listing counts (only reached when this request performed the deletion)
    if (car.dealer) {
      const owner = await User.findById(car.dealer).select("listingCount");
      if (owner && owner.listingCount > 0) {
        // listingCount represents currently retained listings.
        // trialListingsUsed is historical entitlement consumption and must
        // not be refunded when a trial listing is later deleted.
        await User.findByIdAndUpdate(car.dealer, { listingCount: owner.listingCount - 1 });
      }
    }

    // Listing changes refresh every public inventory cache (listing, search, facets, autocomplete). Phase C.1.
    await invalidatePublicListingCaches();

    await logActionFromReq(req, "delete_car", {
      target: req.params.id,
      targetModel: "Car",
      details: { title: car.title },
    });

    // Log vehicle deletion to audit trail
    await logVehicleDeleted(car, req.user, req);

    res.json({
      success: true,
      message: "Deleted",
    });
  } catch (err) {
    if (err?.expose && Number.isInteger(err.status)) return res.status(err.status).json({ success: false, code: err.code, message: err.message });
    logError("DELETE ERROR", { error: err.message });
    res.status(500).json({ success: false, message: "Failed to fetch cars", data: [] });
  }
};

// =============================
// 🖼 DELETE IMAGE FROM CAR
// =============================
export const deleteCarImage = async (req, res) => {
  try {
    let car = await Car.findById(req.params.id);
    if (!car) return res.status(404).json({ success: false, message: "Car not found" });

    // Inventory belongs to its seller. Platform staff use the dedicated
    // moderation/verification routes and cannot edit the seller's business data.
    // Only the explicitly provisioned webhoist break-glass identity bypasses ownership.
    const isStaff = req.user?.effectiveRole === "webhoist";
    const isDealer = DEALER_ROLES.includes(req.user.role);
    const isOwner = car.dealer?.toString() === req.user.id;
    const isPersonalOwner = !isStaff && String(req.user?.role || "").toLowerCase() === "user";
    if (!isOwner && !isStaff) {
      return res.status(403).json({ success: false, message: "Not authorized to edit this listing" });
    }

    // 14.8: a soft-deleted listing is read-only history. Owners cannot edit it or change its photos (404, as for any missing
    // listing); staff keep administrative access.
    if ((car.deletedAt || car.deleted_at) && !isStaff) return res.status(404).json({ success: false, message: "Car not found" });
    if (!isStaff) await assertPersonalListingMutationAllowed({ car, owner: req.user, action: "photos" });

    const imageIndex = Number(req.params.imageIndex);
    if (isNaN(imageIndex) || imageIndex < 0 || imageIndex >= (car.images || []).length) {
      return res.status(400).json({ success: false, message: "Invalid image index" });
    }

    // Optional identity check: the client names the photo it means to remove, so a double-click or a stale second tab can never
    // delete a DIFFERENT photo that has since moved into that index.
    const expectedPublicId = String(req.query?.publicId || "").trim();
    if (expectedPublicId && String(car.images[imageIndex]?.public_id || "") !== expectedPublicId) {
      return res.status(409).json({ success: false, code: "LISTING_PHOTO_CONFLICT", message: "The vehicle photos changed in another session. Refresh the photo manager and try again." });
    }

    // A listing that is (or can become) public must keep at least one photo. Enforced here, not just in the UI.
    if ((car.images || []).length <= 1 && car.status !== "draft" && !isStaff) {
      return res.status(409).json({ success: false, code: "LAST_PHOTO_REQUIRED", message: "A listing must keep at least one photo. Add another photo before removing this one." });
    }

    const originalImages = [...(car.images || [])];
    const removedImage = car.images[imageIndex];

    // Remove from array
    car.images.splice(imageIndex, 1);

    // Adjust coverImage if needed
    if (car.images.length === 0) {
      car.coverImage = 0;
    } else if (imageIndex < car.coverImage) {
      car.coverImage -= 1;
    } else if (imageIndex === car.coverImage) {
      car.coverImage = 0;
    }

    if (isPersonalOwner) {
      const updated = await Car.findOneAndUpdate(
        buildPersonalListingMutationFilter({ car, ownerId: req.user.id, expectedImages: originalImages, expectedUpdatedAt: car.updatedAt }),
        { $set: { images: car.images, coverImage: car.coverImage, updatedAt: new Date() } },
        { new: true },
      );
      if (!updated) return res.status(409).json({ success: false, code: "LISTING_PHOTO_CONFLICT", message: "The vehicle photos changed in another session. Refresh the photo manager and try again." });
      car = updated;
    } else {
      await car.save();
    }
    // Storage is cleaned only AFTER the listing no longer references the file, so a failed save can never leave a
    // listing pointing at a deleted asset. A failed cleanup leaves an orphan (logged for the storage sweep), never a broken photo.
    if (removedImage?.public_id) {
      try { await deleteImage(removedImage.public_id); }
      catch (cleanupError) { logError("DELETE IMAGE STORAGE CLEANUP FAILED", { publicId: removedImage.public_id, error: cleanupError?.message }); }
    }
    // Listing changes refresh every public inventory cache (listing, search, facets, autocomplete). Phase C.1.
    await invalidatePublicListingCaches();

    await logActionFromReq(req, "delete_car_image", {
      target: car._id,
      targetModel: "Car",
      details: { imageIndex, removedPublicId: removedImage?.public_id },
    });

    res.json({ success: true, data: { images: car.images, coverImage: car.coverImage } });
  } catch (err) {
    if (err?.expose && Number.isInteger(err.status)) return res.status(err.status).json({ success: false, code: err.code, message: err.message });
    logError("DELETE IMAGE ERROR", { error: err.message });
    res.status(500).json({ success: false, message: "Failed to delete image" });
  }
};

// =============================
// ⭐ CHOOSE THE POSTER (COVER) IMAGE
// =============================
// The chosen photo is moved to position 0 and coverImage is set to 0, so every consumer that shows `images[0]` (cards, search, detail,
// SEO) and every consumer that honours `coverImage` agree on the poster without each page having to be taught about the index.
export const setCoverImage = async (req, res) => {
  try {
    let car = await Car.findById(req.params.id);
    if (!car) return res.status(404).json({ success: false, message: "Car not found" });

    const isStaff = req.user?.effectiveRole === "webhoist";
    const isOwner = car.dealer?.toString() === req.user.id;
    const isPersonalOwner = !isStaff && String(req.user?.role || "").toLowerCase() === "user";
    if (!isOwner && !isStaff) {
      return res.status(403).json({ success: false, message: "Not authorized to edit this listing" });
    }
    if ((car.deletedAt || car.deleted_at) && !isStaff) return res.status(404).json({ success: false, message: "Car not found" });
    if (!isStaff) await assertPersonalListingMutationAllowed({ car, owner: req.user, action: "photos" });

    const images = [...(car.images || [])];
    const originalImages = [...images];
    const index = Number(req.body?.index);
    if (!Number.isInteger(index) || index < 0 || index >= images.length) {
      return res.status(400).json({ success: false, message: "Invalid image index" });
    }
    const expectedCoverId = String(req.body?.publicId || "").trim();
    if (expectedCoverId && String(images[index]?.public_id || "") !== expectedCoverId) {
      return res.status(409).json({ success: false, code: "LISTING_PHOTO_CONFLICT", message: "The vehicle photos changed in another session. Refresh the photo manager and try again." });
    }

    if (index !== 0 || car.coverImage !== 0) {
      const [chosen] = images.splice(index, 1);
      images.unshift(chosen);
      car.images = images;
      car.coverImage = 0;
      if (isPersonalOwner) {
        const updated = await Car.findOneAndUpdate(
          buildPersonalListingMutationFilter({ car, ownerId: req.user.id, expectedImages: originalImages, expectedUpdatedAt: car.updatedAt }),
          { $set: { images: car.images, coverImage: 0, updatedAt: new Date() } },
          { new: true },
        );
        if (!updated) return res.status(409).json({ success: false, code: "LISTING_PHOTO_CONFLICT", message: "The vehicle photos changed in another session. Refresh the photo manager and try again." });
        car = updated;
      } else {
        await car.save();
      }
      await invalidatePublicListingCaches();
      await logActionFromReq(req, "set_car_cover_image", {
        target: car._id,
        targetModel: "Car",
        details: { fromIndex: index },
      });
    }

    res.json({ success: true, data: { images: car.images, coverImage: car.coverImage } });
  } catch (err) {
    if (err?.expose && Number.isInteger(err.status)) return res.status(err.status).json({ success: false, code: err.code, message: err.message });
    logError("SET COVER IMAGE ERROR", { error: err.message });
    res.status(500).json({ success: false, message: "Failed to set the poster image" });
  }
};

// =============================
// ↕ REORDER PHOTOS
// =============================
// Body: { order: [i0, i1, ...] } - a permutation of the listing's CURRENT image indexes (new position -> old index). Photo 0 becomes the poster.
// Same ownership, lifecycle-eligibility and optimistic-concurrency rules as the cover/delete routes; no storage object is touched.
export const reorderCarImages = async (req, res) => {
  try {
    let car = await Car.findById(req.params.id);
    if (!car) return res.status(404).json({ success: false, message: "Car not found" });
    const isStaff = req.user?.effectiveRole === "webhoist";
    const isOwner = car.dealer?.toString() === req.user.id;
    const isPersonalOwner = !isStaff && String(req.user?.role || "").toLowerCase() === "user";
    if (!isOwner && !isStaff) return res.status(403).json({ success: false, message: "Not authorized to edit this listing" });
    if ((car.deletedAt || car.deleted_at) && !isStaff) return res.status(404).json({ success: false, message: "Car not found" });
    if (!isStaff) await assertPersonalListingMutationAllowed({ car, owner: req.user, action: "photos" });

    const original = [...(car.images || [])];
    const order = req.body?.order;
    const valid = Array.isArray(order) && order.length === original.length && order.every((n) => Number.isInteger(n) && n >= 0 && n < original.length) && new Set(order).size === original.length;
    if (!valid) return res.status(400).json({ success: false, code: "INVALID_IMAGE_ORDER", message: "The photo order must list every current photo exactly once." });

    // Optional identity check: the order the client was looking at must still be the current order.
    const currentOrder = req.body?.currentOrder;
    if (Array.isArray(currentOrder) && JSON.stringify(currentOrder.map(String)) !== JSON.stringify(original.map((img) => String(img?.public_id || "")))) {
      return res.status(409).json({ success: false, code: "LISTING_PHOTO_CONFLICT", message: "The vehicle photos changed in another session. Refresh the photo manager and try again." });
    }

    const reordered = order.map((n) => original[n]);
    const unchanged = order.every((n, i) => n === i);
    if (!unchanged) {
      if (isPersonalOwner) {
        const updated = await Car.findOneAndUpdate(
          buildPersonalListingMutationFilter({ car, ownerId: req.user.id, expectedImages: original, expectedUpdatedAt: car.updatedAt }),
          { $set: { images: reordered, coverImage: 0, updatedAt: new Date() } },
          { new: true },
        );
        if (!updated) return res.status(409).json({ success: false, code: "LISTING_PHOTO_CONFLICT", message: "The vehicle photos changed in another session. Refresh the photo manager and try again." });
        car = updated;
      } else {
        car.images = reordered; car.coverImage = 0;
        await car.save();
      }
      await invalidatePublicListingCaches();
      await logActionFromReq(req, "reorder_car_images", { target: car._id, targetModel: "Car", details: { order } });
    }
    res.json({ success: true, data: { images: car.images, coverImage: car.coverImage } });
  } catch (err) {
    if (err?.expose && Number.isInteger(err.status)) return res.status(err.status).json({ success: false, code: err.code, message: err.message });
    logError("REORDER IMAGES ERROR", { error: err.message });
    res.status(500).json({ success: false, message: "Failed to reorder photos" });
  }
};

// =============================
// 📤 ADD IMAGES TO CAR
// =============================
export const addCarImages = async (req, res) => {
  try {
    let car = await Car.findById(req.params.id);
    if (!car) return res.status(404).json({ success: false, message: "Car not found" });

    // Inventory belongs to its seller. Platform staff use the dedicated
    // moderation/verification routes and cannot edit the seller's business data.
    // Only the explicitly provisioned webhoist break-glass identity bypasses ownership.
    const isStaff = req.user?.effectiveRole === "webhoist";
    const isDealer = DEALER_ROLES.includes(req.user.role);
    const isOwner = car.dealer?.toString() === req.user.id;
    const isPersonalOwner = !isStaff && String(req.user?.role || "").toLowerCase() === "user";
    if (!isOwner && !isStaff) {
      return res.status(403).json({ success: false, message: "Not authorized to edit this listing" });
    }

    // 14.8: a soft-deleted listing is read-only history. Owners cannot edit it or change its photos (404, as for any missing
    // listing); staff keep administrative access.
    if ((car.deletedAt || car.deleted_at) && !isStaff) return res.status(404).json({ success: false, message: "Car not found" });
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: "No images provided" });
    }
    if (!isStaff) await assertPersonalListingMutationAllowed({ car, owner: req.user, action: "photos" });

    // Admin setting `maxListingImages` (Settings > Marketplace) is the per-listing photo cap; the hard ceiling stays 20. An unset or
    // invalid value (or an unreadable config) falls back to the ceiling rather than blocking uploads.
    const maxImages = await effectiveMaxListingImages();
    const currentCount = (car.images || []).length;
    if (currentCount + req.files.length > maxImages) {
      cleanupFiles(req.files);
      return res.status(400).json({
        success: false,
        message: `Maximum ${maxImages} images allowed. You have ${currentCount}, trying to add ${req.files.length}.`,
      });
    }

    const cloudinaryConfigured =
      process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET;

    if (!cloudinaryConfigured) {
      cleanupFiles(req.files);
      return res.status(500).json({
        success: false,
        message: "Cloud storage not configured. Please set CLOUDINARY credentials.",
      });
    }

    const originalImages = [...(car.images || [])];
    const newImages = await uploadMultiple(req.files, "kayard/cars");
    cleanupFiles(req.files);

    car.images = [...originalImages, ...newImages];
    if (isPersonalOwner) {
      let updated;
      try {
        updated = await Car.findOneAndUpdate(
          buildPersonalListingMutationFilter({ car, ownerId: req.user.id, expectedImages: originalImages, expectedUpdatedAt: car.updatedAt }),
          { $set: { images: car.images, updatedAt: new Date() } },
          { new: true },
        );
      } catch (writeError) {
        await Promise.all(newImages.filter((image) => image?.public_id).map((image) => deleteImage(image.public_id).catch((cleanupError) => logError("PHOTO UPLOAD RACE CLEANUP FAILED", { publicId: image.public_id, error: cleanupError?.message }))));
        throw writeError;
      }
      if (!updated) {
        await Promise.all(newImages.filter((image) => image?.public_id).map((image) => deleteImage(image.public_id).catch((cleanupError) => logError("PHOTO UPLOAD RACE CLEANUP FAILED", { publicId: image.public_id, error: cleanupError?.message }))));
        return res.status(409).json({ success: false, code: "LISTING_PHOTO_CONFLICT", message: "The vehicle photos changed in another session. Your new upload was not attached; refresh and try again." });
      }
      car = updated;
    } else {
      await car.save();
    }
    // Listing changes refresh every public inventory cache (listing, search, facets, autocomplete). Phase C.1.
    await invalidatePublicListingCaches();

    await logActionFromReq(req, "add_car_images", {
      target: car._id,
      targetModel: "Car",
      details: { addedCount: newImages.length, totalImages: car.images.length },
    });

    res.json({ success: true, data: { images: car.images } });
  } catch (err) {
    if (err?.expose && Number.isInteger(err.status)) {
      cleanupFiles(req.files);
      return res.status(err.status).json({ success: false, code: err.code, message: err.message });
    }
    logError("ADD IMAGES ERROR", { error: err.message });
    res.status(500).json({ success: false, message: "Failed to add images" });
  }
};

// =============================
// 📦 GET SINGLE CAR
// =============================
export const getCar = async (req, res) => {
  try {
    // Fixed (Auction page real-data integration): reproduced the
    // same real defect found in the other dealer populate() call
    // above - "visibility" and "approved" are not real columns on
    // the users table (confirmed directly). Removed "visibility" (no
    // real equivalent found) and corrected "approved" to the real,
    // honest signal (dealerApprovedAt being non-null means the dealer
    // is approved) - this populate call was silently failing on
    // every single vehicle-detail-page view.
    const car = await Car.findById(req.params.id)
      .populate("dealer", "_id name email phone location businessName bio dealerRating dealerApprovedAt role")
      .lean();

    if (!car) {
      return res.status(404).json({ success: false, message: "Car not found" });
    }

    const isOwner = req.user && String(car.dealer?.id ?? car.dealer?._id ?? car.dealer) === String(req.user.id);
    const isAdmin = req.user && STAFF_ROLES.includes(req.user.role);
    // Phase C.1: a soft-deleted listing is treated like a non-public status: owner and staff may still open it.
    if (!isPublicListing(car) && !isOwner && !isAdmin) {
      return res.status(404).json({ success: false, message: "Car not found" });
    }
    // Stage 5F.10: public viewers never see a live auction that fails the PostgreSQL private-seller gate.
    if (car.auctionStatus === "live" && !isOwner && !isAdmin) {
      let verdicts;
      try { verdicts = await evaluateEligibilityBatch([car.id ?? car._id]); } catch (gateErr) {
        return res.status(503).json({ success: false, code: gateErr.code || "ELIGIBILITY_UNAVAILABLE", message: gateErr.message });
      }
      if (verdicts.get(String(car.id ?? car._id))?.eligible !== true) return res.status(404).json({ success: false, message: "Car not found" });
    }

    if (car.dealer?.visibility) {
      const vis = car.dealer.visibility;
      if (!vis.showPhone) {
        car.dealerPhone = undefined;
        if (car.dealer) car.dealer.phone = undefined;
      }
      if (!vis.showEmail) {
        if (car.dealer) car.dealer.email = undefined;
      }
      if (!vis.showLocation) {
        if (car.dealer) car.dealer.location = undefined;
      }
      if (!vis.chatEnabled) {
        car.chatDisabled = true;
      }
      delete car.dealer?.visibility;
    }

    // STAGE 9: the single-vehicle detail read is where a customer
    // actually decides to buy — this is the one authoritative place (along
    // with the auction-detail equivalent in auctionController.js::getAuction)
    // where the ESCROW badge is re-derived live from the seller's current
    // escrow_capability_status, rather than trusting the stored
    // cars.escrow_enabled column, which is only guaranteed in sync
    // immediately after an admin revoke/suspend (see
    // escrowCapability.service.js's cascade) and at each create/edit of
    // this specific car. This guarantees the badge the buyer sees here can
    // never disagree with the real purchase-time decision
    // (paymentController.js uses the identical computeEffectiveEscrowEnabled()).
    car.escrowEnabled = await getEffectiveEscrowForCar({
      carEscrowEnabled: car.escrowEnabled,
      sellerId: car.dealer?.id ?? car.dealer?._id ?? car.dealer,
    });

    // ── VIEW COUNT ────────────────────────────────────────────
    // A view is counted once per visitor per vehicle per 30 minutes, and never for the seller or staff looking at their own
    // listing, so refreshing or scripting the page cannot inflate "Most viewed", sorting or seller analytics. Best effort:
    // a failed count never fails the page.
    try {
      if (!isOwner && !isAdmin) {
        const { claimVisitorEvent } = await import("../services/visitorDedupe.js");
        if (await claimVisitorEvent(req, "car", String(car.id ?? car._id), "view")) {
          await Car.updateMany({ id: car.id }, { $inc: { views: 1 } });
        }
      }
    } catch (e) {
      logWarn("View count increment failed", { error: e.message });
    }

    // Phase 13K: the owner and staff keep the full record (dealer edit page); every other viewer, authenticated or not, receives the public projection.
    const [carWithReservation] = await attachReservations([car]);
    res.json({ success: true, data: isOwner || isAdmin ? carWithReservation : toPublicVehicleDetail(carWithReservation) });
  } catch (err) {
    logError("GET ONE ERROR", { error: err.message });
    res.status(500).json({ success: false, message: "Failed to fetch car" });
  }
};

// (getDemoCars removed — demo data eliminated)
