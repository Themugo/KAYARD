// ============================================================
// DEALER PLATFORM - COMPLETE DEALERSHIP MANAGEMENT SYSTEM
// Digital Operating System for KAYARD Dealers
// ============================================================

import { invalidatePublicListingCaches } from "../utils/publicListingCache.js";
import { checkPasswordStepUp } from "../utils/stepUp.js"; // Phase 14.9
import User from "../models/User.js";
import Dealer from "../models/Dealer.js";
import InspectionOrder from "../models/InspectionOrder.js";
import DealerAnalytics from "../models/DealerAnalytics.js";
import Car from "../models/Car.js";
import { loadInventoryPage, parseInventoryPaging } from "../services/dealerInventoryQuery.js";
import Escrow from "../models/Escrow.js";
import MarketingCampaign from "../models/MarketingCampaign.js";
import { listDealerReviews } from '../services/review.service.js';
import { loadCommandCentre } from "../services/dealerCommandCentre.service.js";
import { isDealerApprovedForOperations, buildPendingDealerCommandCentre } from "../services/dealerApprovalGate.service.js";
import { listingStatusBreakdown, buildTopPerformers, buildRecentActivity } from "../services/dealerDashboardSummary.js";

import { createCar, updateCar, deleteCar } from "./carController.js";
import { logError, logInfo } from "../utils/logger.js";
import { getDealerEntitlement } from "../services/dealerSubscription.service.js";
import { getDealerLeads, getLeadById, updateLeadStage as serviceUpdateLeadStage, addLeadActivity as serviceAddLeadActivity } from "../services/leadService.js";
import { create, findAll, findOne, update } from "../db/index.js";
import { normalizeEmail, emailsMatch, maskEmail } from "../utils/emailIdentity.js";
import * as dbApi from "../db/index.js"; // updateMany: compare-and-set for single-use invitation acceptance
import { logAuditEvent } from "../services/auditService.js";
import crypto from "crypto";
import { sellerMayPublishDirectly } from "../services/onboardingPolicy.service.js"; // listing self-publication
import { sendTeamInviteEmail, sendTeamAcceptedEmail } from "../services/email.service.js";
import { PERMISSION_LABELS, listRoles, resolveRole, createCustomRole, updateCustomRole, resetBuiltinRole, deleteCustomRole, RoleError, newInviteToken } from "../services/dealerTeamRoles.service.js";
import { formatPhone } from "../utils/format.js";
import { bulkChangeDealerListingStatus } from "../services/dealerListingSale.service.js";
import { TEMPORARY_DUTY_PERMISSIONS, MAX_DUTY_DAYS, DutyError, validateGrant, listGrants, createGrant, revokeGrant } from "../services/dealerTemporaryDuties.service.js";
import { DEALER_TEAM_PERMISSIONS } from "../middleware/dealerOrgAccess.js";
import { employmentAvailable, recordEmploymentEvent, listEmploymentEvents, allocateStaffNumber, setStaffCode, getStaffSettings, accessLevel, cleanBusinessEmail, cleanText, todayDate, ACTION_RESULT, BASIC_ROLE_KEY } from "../services/dealerEmployment.service.js";

import { invitationDeliveryAvailable } from "../services/dealerEmployment.service.js";
import { validateCompanyName, dealerPublicName } from '../utils/companyName.js';
// ============================================================
// DEALER DASHBOARD
// ============================================================

// Fixed: this entire function previously returned a single, fully
// hardcoded object (47 listings, KES 187,500,000 revenue, 156 leads,
// etc.) - identical for every dealer who ever calls it, regardless
// of who they are or what's actually in the database. Rebuilt around
// real, computed data: the real, signed-in dealer's own real
// listings (Car.find, scoped to req.user.id, matching the same
// secure pattern as getMyListings elsewhere in this project), real
// per-listing view counts, real leads from the real leads table
// (found already fully defined in the schema but never actually
// queried by this controller), and real revenue derived from this
// dealer's own real, released escrow deals - not invented.
export async function getDealerDashboard(req, res) {
  try {
    const dealerId = req.user.id;
    const [listings, leads, releasedEscrows] = await Promise.all([
      Car.find({ dealer: dealerId, deletedAt: { $exists: false } }),
      getDealerLeads(dealerId),
      Escrow.find({ seller: dealerId, status: "released" }),
    ]);

    const activeListings = listings.filter((l) => l.status === "available" || l.status === "active").length;
    const totalViews = listings.reduce((sum, l) => sum + (l.views || 0), 0);
    const totalRevenue = releasedEscrows.reduce((sum, e) => sum + (e.sellerAmount || 0), 0);

    const leadStageCounts = { new: 0, contacted: 0, negotiating: 0, inspectionBooked: 0, reserved: 0, sold: 0, lost: 0 };
    for (const lead of leads) {
      if (Object.prototype.hasOwnProperty.call(leadStageCounts, lead.stage)) {
        leadStageCounts[lead.stage]++;
      }
    }

    const listingStatus = listingStatusBreakdown(listings);
    const topPerformers = buildTopPerformers(listings, leads);
    const recentActivity = buildRecentActivity(listings, leads);

    const dashboard = {
      overview: {
        totalListings: listings.length,
        activeListings,
        listingStatus,
        totalViews,
        leads: { total: leads.length, ...leadStageCounts },
        revenue: { total: totalRevenue },
      },
      topPerformers: { vehicles: topPerformers },
      recentActivity,
    };

    res.json({ success: true, data: dashboard });
  } catch (err) {
    logError("Error fetching dealer dashboard:", err);
    res.status(500).json({ success: false, message: "Failed to load dashboard" });
  }
}


// ============================================================
// DEALER COMMAND CENTRE (read-only, role-aware; see reports/DEALER-FINANCIAL-DEFINITIONS.md)
// The dealership id comes from the authenticated membership (req.dealerId / req.user.id after delegation), never from the request.
// ============================================================
export async function getCommandCentre(req, res) {
  try {
    const dealerId = req.dealerId || req.user.id;
    // Delegated members carry their membership (permissions); the owner and staff keep the existing full behaviour.
    const org = req.actingMember && req.dealerOrg ? req.dealerOrg : { isOwner: true, permissions: {} };
    // A pending dealer may see only a count of its own private drafts. Never expose leads, customers, finance, auctions or team data
    // before the administrator approval has been synchronized across the KAYARD account and verification projections.
    const dealerApproved = isDealerApprovedForOperations({ user: req.user, verification: req.verification, dealer: req.dealer, progressiveAccess: req.progressiveAccess });
    const requestedDays = Number(req.query?.days);
    const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 30;
    let data;
    if (!dealerApproved) {
      const draftFilter = { dealer: dealerId, status: "draft", deletedAt: { $exists: false } };
      const draftCount = await Car.countDocuments(draftFilter);
      data = buildPendingDealerCommandCentre({ draftCount, days, owner: !req.actingMember });
    } else {
      // `actorId` is the authenticated member (never a request value): it only scopes the member's OWN recent activity.
      data = await loadCommandCentre({ dealerId, org, actorId: req.actingMember ? req.actingMember.id : null, days });
    }
    res.set("Cache-Control", "private, no-store");
    res.json({ success: true, data });
  } catch (err) {
    logError("Error fetching dealer command centre:", err);
    res.status(500).json({ success: false, message: "Failed to load command centre" });
  }
}


// ============================================================
// DEALER PROFILE (PUBLIC SHOWROOM)
// ============================================================

// Public storefront profile. Only fields in PUBLIC_DEALER_FIELDS are ever returned (allowlist built here, not trimmed in the browser).
// A dealership is publicly visible only when it is approved and not suspended; its owner (and platform staff) can still preview it.
// Public image links are accepted only from the configured image host(s): Cloudinary by default, extendable with PUBLIC_IMAGE_HOSTS
// (comma-separated hostnames, https only). Outside production, a loopback http URL is also accepted so the disposable test stack can
// exercise the real upload path. Anything else (other hosts, javascript:, data:, http) is refused on write and never returned on read.
const publicImageHosts = () => ["res.cloudinary.com", ...String(process.env.PUBLIC_IMAGE_HOSTS || "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean)];
export const isSafePublicImageUrl = (value) => {
  if (typeof value !== "string" || value.length > 500 || /[\s"'<>\\]/.test(value)) return false;
  let u;
  try { u = new URL(value); } catch { return false; }
  if (u.username || u.password) return false;
  if (u.protocol === "https:") return publicImageHosts().includes(u.hostname.toLowerCase());
  return u.protocol === "http:" && process.env.NODE_ENV !== "production" && ["127.0.0.1", "localhost"].includes(u.hostname);
};

export async function getDealerProfile(req, res) {
  try {
    const { dealerId } = req.params;
    const [dealerUser, dealerRecord] = await Promise.all([
      User.findById(dealerId),
      Dealer.findOne({ user: dealerId }),
    ]);
    if (!dealerUser || dealerUser.role !== 'dealer') {
      return res.status(404).json({ success: false, message: 'Dealer not found' });
    }
    const isOwner = Boolean(req.user && String(req.user.id) === String(dealerId));
    const isPlatformStaff = Boolean(req.user && ["admin", "superadmin"].includes(String(req.user.role || "").toLowerCase()));
    const suspended = Boolean(dealerRecord?.isSuspended ?? dealerRecord?.is_suspended);
    const publiclyVisible = Boolean(dealerRecord?.approved) && !suspended;
    if (!publiclyVisible && !isOwner && !isPlatformStaff) {
      // Same answer as an unknown id: a pending, rejected or suspended dealership is not discoverable by outsiders.
      return res.status(404).json({ success: false, message: 'Dealer not found' });
    }

    const [listings, reviewSummary] = await Promise.all([
      Car.find({ dealer: dealerId, deletedAt: { $exists: false } }),
      listDealerReviews(dealerId, { page: 1, limit: 1 }),
    ]);

    const averageRating = reviewSummary.total ? reviewSummary.averageRating : null;
    const logo = dealerRecord?.logoUrl ?? dealerRecord?.logo_url ?? null;
    const banner = dealerRecord?.bannerUrl ?? dealerRecord?.banner_url ?? null;

    res.set("Cache-Control", isOwner || isPlatformStaff ? "private, no-store" : "public, max-age=60");
    res.json({
      success: true,
      data: {
        id: dealerUser.id,
        businessName: dealerRecord?.businessName || dealerUser.businessName || null,
        bio: dealerUser.bio || null,
        location: dealerRecord?.location || dealerUser.location || null,
        logoUrl: isSafePublicImageUrl(logo) ? logo : null,
        bannerUrl: isSafePublicImageUrl(banner) ? banner : null,
        // Phase 14.5: the account phone is returned ONLY to the signed-in owner of this profile. The storefront contacts the dealer through enquiries/chat.
        ...(isOwner ? { phone: dealerUser.phone || null } : {}),
        approved: Boolean(dealerRecord?.approved),
        verified: publiclyVisible,
        publiclyVisible,
        memberSince: dealerRecord?.createdAt || dealerUser.createdAt || null,
        stats: {
          activeListings: listings.filter((car) => ['available', 'active'].includes(car.status)).length,
          averageRating: averageRating === null ? null : Number(averageRating.toFixed(2)),
          totalReviews: reviewSummary.total,
        },
      },
    });
  } catch (err) {
    logError('Error fetching dealer profile:', err);
    res.status(500).json({ success: false, message: 'Failed to load dealer profile' });
  }
}

const PROFILE_TEXT_LIMITS = Object.freeze({ businessName: 120, location: 200, bio: 2000 });
// Fields that must never be set through the profile endpoint (mass-assignment / escalation guard).
const PROFILE_PROTECTED_FIELDS = Object.freeze([
  "role", "permissions", "status", "approved", "verificationStatus", "dealer", "dealerId", "user", "owner",
  "isOwner", "email", "id", "_id", "tokenVersion", "emailVerified", "phoneVerified", "password",
]);

export async function updateDealerProfile(req, res) {
  try {
    const { dealerId } = req.params;

    // 1. Identity + role BEFORE anything is read for update or written.
    if (!req.user || String(req.user.id) !== String(dealerId)) {
      return res.status(403).json({
        success: false,
        message: "You can only update your own dealer profile",
      });
    }
    if (req.user.role !== "dealer") {
      return res.status(403).json({ success: false, message: "Dealer access only" });
    }

    // 2. Validate the whole body before any write.
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({ success: false, message: "Request body must be an object" });
    }
    const forbidden = PROFILE_PROTECTED_FIELDS.filter((f) => Object.prototype.hasOwnProperty.call(body, f));
    if (forbidden.length) {
      return res.status(400).json({ success: false, code: "PROFILE_FIELD_NOT_ALLOWED", message: "These fields cannot be changed here", fields: forbidden });
    }
    const updates = {};
    const fieldErrors = {};
    for (const field of Object.keys(PROFILE_TEXT_LIMITS)) {
      if (body[field] === undefined) continue; // omitted = unchanged
      if (typeof body[field] !== "string") { fieldErrors[field] = "Must be text"; continue; }
      const value = body[field].trim();
      if (field === "businessName" && !value) { fieldErrors[field] = "Business name is required"; continue; }
      if (value.length > PROFILE_TEXT_LIMITS[field]) { fieldErrors[field] = `Must be ${PROFILE_TEXT_LIMITS[field]} characters or fewer`; continue; }
      updates[field] = value; // "" clears location / bio
    }
    for (const f of ["logoUrl", "bannerUrl"]) {
      if (body[f] === undefined) continue;
      if (body[f] === "" || body[f] === null) { updates[f] = ""; continue; }
      if (!isSafePublicImageUrl(body[f])) { fieldErrors[f] = "Upload the image through the uploader (https image link required)"; continue; }
      updates[f] = body[f];
    }
    let normalizedPhone;
    if (body.phone !== undefined) {
      if (typeof body.phone !== "string" || !body.phone.trim()) fieldErrors.phone = "Enter a valid Kenyan phone number";
      else {
        normalizedPhone = formatPhone(body.phone);
        if (!normalizedPhone) fieldErrors.phone = "Enter a valid Kenyan phone number";
      }
    }
    if (Object.keys(fieldErrors).length) {
      return res.status(400).json({ success: false, code: "VALIDATION_FAILED", message: "Profile details are invalid", errors: fieldErrors });
    }
    if (!Object.keys(updates).length && normalizedPhone === undefined) {
      return res.status(400).json({ success: false, message: "No valid profile changes supplied" });
    }

    // 3. Confirm the dealer account exists (read only) before the first write.
    const existingUser = await User.findById(dealerId);
    if (!existingUser || existingUser.role !== "dealer") {
      return res.status(404).json({ success: false, message: "Dealer not found" });
    }
    const dealerRecord = await Dealer.findOne({ user: dealerId });
    if (updates.businessName !== undefined) {
      const company = validateCompanyName(updates.businessName, { personName: existingUser.name });
      if (!company.ok) return res.status(400).json({ success: false, code: company.code, message: company.message });
    }

    const userUpdates = { ...updates };
    // Logo and banner live on the dealership record, not the user account.
    delete userUpdates.logoUrl; delete userUpdates.bannerUrl;
    if (normalizedPhone !== undefined && normalizedPhone !== existingUser.phone) {
      // Phase 14.9: the account phone is the payout destination - a changed number needs password step-up (before any write).
      const refusal = await checkPasswordStepUp(req.user.id, body.currentPassword);
      if (refusal) return res.status(403).json(refusal);
      userUpdates.phone = normalizedPhone;
      // A changed number is a new, unverified number: never carry the old verification across.
      userUpdates.phoneVerified = false;
    }

    // 4. Write. Dealer record first, user second; if the second write fails, restore the first.
    const dealerUpdates = {};
    if (updates.businessName !== undefined) dealerUpdates.businessName = updates.businessName;
    if (updates.location !== undefined) dealerUpdates.location = updates.location;
    if (updates.logoUrl !== undefined) dealerUpdates.logoUrl = updates.logoUrl || null;
    if (updates.bannerUrl !== undefined) dealerUpdates.bannerUrl = updates.bannerUrl || null;
    let dealerWritten = false;
    if (dealerRecord && Object.keys(dealerUpdates).length) {
      await Dealer.findByIdAndUpdate(dealerRecord.id, dealerUpdates, { new: true, runValidators: true });
      dealerWritten = true;
    }
    let user;
    try {
      user = Object.keys(userUpdates).length
        ? await User.findByIdAndUpdate(dealerId, userUpdates, { new: true, runValidators: true })
        : existingUser;
    } catch (writeErr) {
      if (dealerWritten) {
        await Dealer.findByIdAndUpdate(dealerRecord.id, { businessName: dealerRecord.businessName, location: dealerRecord.location }).catch(() => {});
      }
      throw writeErr;
    }
    if (!user) {
      if (dealerWritten) {
        await Dealer.findByIdAndUpdate(dealerRecord.id, { businessName: dealerRecord.businessName, location: dealerRecord.location }).catch(() => {});
      }
      return res.status(404).json({ success: false, message: "Dealer not found" });
    }

    await invalidatePublicListingCaches().catch(() => {});
    await logAuditEvent({
      action: "dealer_profile_updated", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email,
      target: dealerId, targetModel: "User", details: { fields: [...Object.keys(userUpdates).filter((f) => f !== "phoneVerified"), ...Object.keys(updates).filter((f) => f === "logoUrl" || f === "bannerUrl")] },
      ipAddress: req.ip, userAgent: req.get?.("user-agent"), requestId: req.id,
    }).catch(() => {});

    return res.json({
      success: true,
      data: {
        id: user.id,
        businessName: user.businessName || dealerRecord?.businessName || null,
        location: user.location || dealerRecord?.location || null,
        phone: user.phone || null,
        bio: user.bio || null,
        logoUrl: updates.logoUrl !== undefined ? (updates.logoUrl || null) : (dealerRecord?.logoUrl ?? dealerRecord?.logo_url ?? null),
        bannerUrl: updates.bannerUrl !== undefined ? (updates.bannerUrl || null) : (dealerRecord?.bannerUrl ?? dealerRecord?.banner_url ?? null),
        approved: Boolean(dealerRecord?.approved),
        updatedAt: user.updatedAt || new Date().toISOString(),
      },
    });
  } catch (err) {
    logError("Error updating dealer profile:", err);
    return res.status(500).json({ success: false, message: "Failed to update dealer profile" });
  }
}

// ============================================================
// INVENTORY MANAGEMENT
// ============================================================

export async function getInventory(req, res) {
  try {
    const { pageNum, limitNum } = parseInventoryPaging(req.query);
    const dealerMayPublish = isDealerApprovedForOperations({ user: req.user, verification: req.verification, dealer: req.dealer, progressiveAccess: req.progressiveAccess });
    const requestedStatus = dealerMayPublish ? req.query.status : "draft";
    const data = await loadInventoryPage(Car, { dealerId: req.user.id, status: requestedStatus, page: pageNum, limit: limitNum });
    res.json({ success: true, data });
  } catch (err) {
    logError("Error fetching dealer inventory:", err);
    res.status(500).json({ success: false, message: "Failed to load dealer inventory" });
  }
}

// Listing mutations use the canonical car controller so dealer inventory
// cannot drift into a second persistence implementation.
export async function createListing(req, res) { return createCar(req, res); }
export async function updateListing(req, res) { req.params.id = req.params.listingId; return updateCar(req, res); }
export async function deleteListing(req, res) { req.params.id = req.params.listingId; return deleteCar(req, res); }

export async function bulkUpdateListings(req, res) {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const action = req.body?.action;
    const allowedStatuses = new Set(["available", "active", "draft", "pending", "hidden", "paused", "sold"]);
    if (!ids.length || !action) return res.status(400).json({ success: false, message: "ids and action are required" });
    if (action !== "status") return res.status(400).json({ success: false, message: "Only status bulk updates are supported" });
    // The route admits canEditCars OR canDeleteCars; a status change is an edit, so delete-only staff are refused here (owners have no dealerOrg).
    if (req.dealerOrg && req.dealerOrg.permissions?.canEditCars !== true) return res.status(403).json({ success: false, code: "DEALER_PERMISSION_REQUIRED", message: "Missing dealer permission: canEditCars", requiredPermission: ["canEditCars"] });
    const status = req.body?.data?.status;
    if (!allowedStatuses.has(status)) return res.status(400).json({ success: false, message: "Invalid listing status" });
    // Per-listing administrator approval is retired. Keep account/email/package eligibility checks.
    if ((status === "available" || status === "active") && !(await sellerMayPublishDirectly({
      ...req.user,
      progressiveAccess: req.progressiveAccess === true,
      dealerVerificationStatus: req.verification?.verificationStatus,
    }))) {
      return res.status(403).json({ success: false, code: "SELLER_ACCOUNT_NOT_ELIGIBLE", message: "This account is not currently eligible to publish listings." });
    }
    // Same canonical lifecycle as /api/dealer/cars/bulk-status: itemised, atomic per listing, sold/escrow/settlement locks enforced.
    const normalized = status === "active" ? "available" : status;
    const result = await bulkChangeDealerListingStatus({ dealerId: req.user.id, actorId: req.actingMember?.id || req.user.id, ids, status: normalized, sale: req.body?.data?.sale || {} });
    if (result.updated.length) await invalidatePublicListingCaches();
    const allBlocked = result.updated.length === 0 && result.skipped.length > 0;
    if (allBlocked) return res.status(409).json({ success: false, code: result.skipped[0].code, message: result.skipped[0].message, data: { updated: 0, status: normalized, skipped: result.skipped } });
    res.json({ success: true, data: { updated: result.updated.length, status: normalized, updatedIds: result.updated, skipped: result.skipped } });
  } catch (err) {
    if (err?.expose) return res.status(err.status).json({ success: false, code: err.code, message: err.message });
    logError("Error bulk updating dealer inventory:", err);
    res.status(500).json({ success: false, message: "Failed to update dealer inventory" });
  }
}

/**
 * Bulk delete: every id goes through the SAME canonical `deleteCar` (ownership, auction/settlement lock, idempotency, listing count,
 * cache invalidation, audit) one at a time, so authorisation is verified per record and a partial failure is reported item by item.
 * The route requires canDeleteCars; ids that are not this dealership's are reported as not_found and never touched.
 */
export async function bulkDeleteListings(req, res) {
  try {
    const raw = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = [...new Set(raw.filter((v) => typeof v === "string" && /^[0-9a-fA-F-]{8,64}$/.test(v)))];
    if (!ids.length) return res.status(400).json({ success: false, message: "ids are required" });
    if (ids.length > 50) return res.status(400).json({ success: false, code: "BULK_LIMIT", message: "Select at most 50 listings at a time." });
    const deleted = [];
    const skipped = [];
    for (const id of ids) {
      const car = await Car.findById(id);
      if (!car || String(car.dealer ?? car.dealer_id ?? "") !== String(req.user.id)) { skipped.push({ id, code: "NOT_FOUND", message: "Listing not found." }); continue; }
      let status = 200; let body = {};
      const stub = { status(c) { status = c; return this; }, json(b) { body = b || {}; return this; } };
      await deleteCar(Object.create(req, { params: { value: { id } }, body: { value: {} }, query: { value: {} } }), stub); // inherits headers/ip/user from the real request
      if (status < 300 && body.success) deleted.push(id);
      else skipped.push({ id, code: body.code || "DELETE_FAILED", message: body.message || "This listing could not be deleted." });
    }
    const code = deleted.length === 0 ? 409 : 200;
    return res.status(code).json({ success: deleted.length > 0, data: { deleted: deleted.length, deletedIds: deleted, skipped } });
  } catch (err) {
    logError("Error bulk deleting dealer inventory:", err);
    return res.status(500).json({ success: false, message: "Failed to delete listings" });
  }
}

// ============================================================
// LEAD MANAGEMENT (CRM)
// ============================================================

// Fixed: this previously returned 7 fully hardcoded, invented leads
// (with fake email addresses, a fake "lead score", and fake staff
// assignments - no real lead-scoring or staff-assignment system
// exists anywhere in this project) - identical for every dealer who
// ever called it. Rebuilt around the real, already-fully-defined
// `leads` table (found never actually queried by this controller at
// all despite existing in the schema).
/** Adds the buyer's name/e-mail and the vehicle title to leads (the table stores only ids). Best effort: on any failure the raw leads are returned. */
async function withLeadPeople(leads) {
  const list = Array.isArray(leads) ? leads : [];
  if (!list.length) return list;
  try {
    const { getSupabase } = await import("../utils/supabase.js");
    const sb = getSupabase();
    const ids = (k) => [...new Set(list.map((l) => l[k]).filter((v) => typeof v === "string" && v))];
    const [users, cars] = await Promise.all([
      sb.from("users").select("id,name,email").in("id", ids("buyer")),
      sb.from("cars").select("id,title,brand,model,year").in("id", ids("vehicle")),
    ]);
    const u = new Map((users.data || []).map((r) => [r.id, r]));
    const c = new Map((cars.data || []).map((r) => [r.id, r]));
    return list.map((l) => ({
      ...l,
      buyer: typeof l.buyer === "string" && u.has(l.buyer) ? { id: l.buyer, name: u.get(l.buyer).name, email: u.get(l.buyer).email } : l.buyer,
      vehicle: typeof l.vehicle === "string" && c.has(l.vehicle) ? { id: l.vehicle, title: c.get(l.vehicle).title || [c.get(l.vehicle).year, c.get(l.vehicle).brand, c.get(l.vehicle).model].filter(Boolean).join(" ") } : l.vehicle,
    }));
  } catch { return list; }
}

export async function getLeads(req, res) {
  try {
    const { stage, page = 1, limit = 20 } = req.query;
    const dealerId = req.user.id;
    const all = await getDealerLeads(dealerId, stage ? { stage } : {});
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    const items = await withLeadPeople(all.slice((pageNum - 1) * limitNum, pageNum * limitNum));
    const stats = { total: all.length, new: 0, contacted: 0, negotiating: 0, inspectionBooked: 0, reserved: 0, sold: 0, lost: 0 };
    for (const lead of all) if (Object.prototype.hasOwnProperty.call(stats, lead.stage)) stats[lead.stage]++;
    return res.json({ success: true, data: { items, pagination: { page: pageNum, limit: limitNum, total: all.length, pages: Math.ceil(all.length / limitNum) }, stats } });
  } catch (err) { logError("Error fetching leads:", err); return res.status(500).json({ success: false, message: "Failed to load leads" }); }
}

export async function updateLead(req, res) {
  try {
    const lead = await getLeadById(req.params.leadId);
    if (!lead) return res.status(404).json({ success: false, message: "Lead not found" });
    if (String(lead.dealer) !== String(req.user.id)) return res.status(403).json({ success: false, message: "Not authorized to update this lead" });
    let updated = lead;
    if (req.body?.stage !== undefined) updated = await serviceUpdateLeadStage(lead.id, req.body.stage, req.user.id);
    const updates = {};
    for (const field of ["isHot", "archived", "estimatedValue"]) if (req.body?.[field] !== undefined) updates[field] = req.body[field];
    if (Object.keys(updates).length) updated = await update("leads", lead.id, { ...updates, lastActivityAt: new Date().toISOString() });
    return res.json({ success: true, data: (await withLeadPeople([updated]))[0] });
  } catch (err) { logError("Error updating lead:", err); return res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : "Failed to update lead" }); }
}

export async function addLeadNote(req, res) {
  const lead = await getLeadById(req.params.leadId);
  if (!lead) return res.status(404).json({ success: false, message: "Lead not found" });
  if (String(lead.dealer) !== String(req.user.id)) return res.status(403).json({ success: false, message: "Not authorized to access this lead" });
  const text = String(req.body?.note || req.body?.description || "").trim();
  if (text.length < 1 || text.length > 4000) return res.status(400).json({ success: false, message: "Note must be between 1 and 4000 characters" });
  const updated = await serviceAddLeadActivity(lead.id, "note", req.user.id, { description: text, metadata: {} });
  return res.status(201).json({ success: true, data: updated });
}

export async function getLeadActivities(req, res) {
  const lead = await getLeadById(req.params.leadId);
  if (!lead) return res.status(404).json({ success: false, message: "Lead not found" });
  if (String(lead.dealer) !== String(req.user.id)) return res.status(403).json({ success: false, message: "Not authorized to access this lead" });
  const rows = await findAll("lead_activities", { filters: { lead: lead.id }, orderBy: "createdAt", ascending: false, limit: 100 });
  return res.json({ success: true, data: { items: rows } });
}

// ---- Buyer conversation on a lead (dealer or delegated staff holding canChatBuyers) ----
// The lead must belong to this dealership AND come from a chat; the chat id is taken from the lead, never from the request, so a
// dealer can never read or write another dealership's conversation. Sending reuses the canonical chat logic (participant check,
// idempotency, notification, lead activity).
async function loadOwnChatLead(req, res) {
  let lead = null;
  try { lead = await getLeadById(req.params.leadId); } catch { lead = null; }
  if (!lead) { res.status(404).json({ success: false, message: "Lead not found" }); return null; }
  if (String(lead.dealer) !== String(req.user.id)) { res.status(404).json({ success: false, message: "Lead not found" }); return null; }
  const chatId = lead.source === "chat" ? (lead.source_reference ?? lead.sourceReference ?? lead.referenceId ?? null) : null;
  if (!chatId) { res.status(409).json({ success: false, code: "LEAD_HAS_NO_CONVERSATION", message: "This lead did not start as a chat, so there is no conversation to reply in." }); return null; }
  return { lead, chatId };
}

export async function getLeadMessages(req, res) {
  const ctx = await loadOwnChatLead(req, res);
  if (!ctx) return undefined;
  req.params.chatId = ctx.chatId;
  const { getMessages: chatGetMessages } = await import("./chatController.js"); // loaded on use: keeps this module's import graph small
  return chatGetMessages(req, res);
}

export async function sendLeadMessage(req, res) {
  const ctx = await loadOwnChatLead(req, res);
  if (!ctx) return undefined;
  req.params.chatId = ctx.chatId;
  if (req.actingMember) {
    logAuditEvent({ action: "dealer_lead_reply_sent", actor: req.actingMember.id, actorRole: req.actingMember.role, actorName: req.actingMember.name, actorEmail: req.actingMember.email, target: ctx.lead.id, targetModel: "Lead", details: { onBehalfOf: req.user.id, membershipId: req.actingMember.membershipId || null }, ipAddress: req.ip, userAgent: req.get?.("user-agent"), requestId: req.id }).catch(() => {});
  }
  const { sendMessage: chatSendMessage } = await import("./chatController.js");
  return chatSendMessage(req, res);
}

// ---- Vehicle-specific requests to KAYARD admin (feature / change requests), carried by the existing support-case system ----
const VEHICLE_REQUEST_PREFIX = "[Vehicle request] ";
const VEHICLE_REQUEST_TYPES = { feature: "Feature request", change: "Change request", correction: "Listing correction", other: "Other" };

export async function createVehicleRequest(req, res) {
  const vehicleId = String(req.body?.vehicleId || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vehicleId)) return res.status(400).json({ success: false, code: "VEHICLE_REQUIRED", message: "Choose one of your vehicles." });
  const car = await findOne("cars", { id: vehicleId });
  if (!car || String(car.dealer) !== String(req.user.id) || car.deleted_at || car.deletedAt) return res.status(404).json({ success: false, code: "VEHICLE_NOT_FOUND", message: "Vehicle not found in your inventory." });
  const type = Object.prototype.hasOwnProperty.call(VEHICLE_REQUEST_TYPES, req.body?.type) ? req.body.type : "feature";
  const title = String(req.body?.title || "").trim();
  const details = String(req.body?.details || "").trim();
  if (title.length < 3 || title.length > 120) return res.status(400).json({ success: false, code: "REQUEST_TITLE_INVALID", message: "Give the request a short title (3 to 120 characters)." });
  if (details.length < 10) return res.status(400).json({ success: false, code: "REQUEST_DETAILS_REQUIRED", message: "Describe what you need in at least 10 characters." });
  const by = req.actingMember ? `\n\nSubmitted by team member ${req.actingMember.name || req.actingMember.email} on behalf of the dealership.` : "";
  const { createCase: createSupportCase } = await import("../services/support/supportCase.service.js");
  const { SupportError } = await import("../services/support/supportPolicy.js");
  try {
    const out = await createSupportCase(req.user, {
      category: "seller",
      subject: `${VEHICLE_REQUEST_PREFIX}${VEHICLE_REQUEST_TYPES[type]}: ${title}`.slice(0, 160),
      description: `Vehicle: ${car.title || [car.year, car.brand, car.model].filter(Boolean).join(" ")} (${vehicleId})\n\n${details}${by}`,
      reference: { kind: "vehicle", id: vehicleId },
      idempotencyKey: typeof req.body?.idempotencyKey === "string" ? req.body.idempotencyKey : null,
    });
    return res.status(201).json({ success: true, data: { request: out.case, vehicleLinked: out.referenceLinked, deduplicated: out.deduplicated, note: "KAYARD.KE will review this. A request is not an approval, and nothing changes on your listing until you hear back." } });
  } catch (e) {
    if (e instanceof SupportError) return res.status(e.status || 400).json({ success: false, code: e.code, message: e.message });
    throw e;
  }
}

export async function listVehicleRequests(req, res) {
  const { listOwnCases: listSupportCases } = await import("../services/support/supportCase.service.js");
  const out = await listSupportCases(req.user, { limit: 100 });
  const items = (out.cases || []).filter((c) => String(c.subject || "").startsWith(VEHICLE_REQUEST_PREFIX));
  return res.json({ success: true, data: { items, total: items.length } });
}

export async function createTask(req, res) {
  const lead = await getLeadById(req.params.leadId);
  if (!lead) return res.status(404).json({ success: false, message: "Lead not found" });
  if (String(lead.dealer) !== String(req.user.id)) return res.status(403).json({ success: false, message: "Not authorized to access this lead" });
  const title = String(req.body?.title || req.body?.task || "").trim();
  if (title.length < 2 || title.length > 200) return res.status(400).json({ success: false, message: "Task title must be between 2 and 200 characters" });
  const dueAt = req.body?.dueAt ? new Date(req.body.dueAt) : null;
  if (dueAt && Number.isNaN(dueAt.getTime())) return res.status(400).json({ success: false, message: "Invalid due date" });
  const updated = await serviceAddLeadActivity(lead.id, "task", req.user.id, { description: title, metadata: { dueAt: dueAt?.toISOString() || null, priority: ["low","normal","high"].includes(req.body?.priority) ? req.body.priority : "normal", status: "open" } });
  return res.status(201).json({ success: true, data: updated });
}

// ============================================================
// SALES PIPELINE
// ============================================================

export async function getSalesPipeline(req, res) {
  try {
    const dealerId = req.user.id;
    const [leads, releasedEscrows] = await Promise.all([
      getDealerLeads(dealerId),
      Escrow.find({ seller: dealerId, status: "released" }),
    ]);

    const stages = [
      ["new", "New Leads"],
      ["contacted", "Contacted"],
      ["negotiating", "Negotiating"],
      ["inspectionBooked", "Inspection Booked"],
      ["reserved", "Reserved"],
      ["sold", "Sold"],
    ];

    const pipelineStages = stages.map(([id, name]) => {
      const stageLeads = leads.filter((lead) => lead.stage === id);
      const value = stageLeads.reduce((sum, lead) => sum + Number(lead.estimatedValue || 0), 0);
      return { id, name, count: stageLeads.length, value };
    });

    const soldValue = releasedEscrows.reduce((sum, escrow) => sum + Number(escrow.sellerAmount || escrow.amount || 0), 0);
    const total = leads.length;
    const contacted = leads.filter((lead) => ["contacted", "negotiating", "inspectionBooked", "reserved", "sold"].includes(lead.stage)).length;
    const negotiating = leads.filter((lead) => ["negotiating", "inspectionBooked", "reserved", "sold"].includes(lead.stage)).length;
    const reserved = leads.filter((lead) => ["reserved", "sold"].includes(lead.stage)).length;

    const rate = (num, den) => den > 0 ? Math.round((num / den) * 100) : 0;

    res.json({
      success: true,
      data: {
        stages: pipelineStages,
        deals: [],
        forecast: { thisMonth: 0, nextMonth: 0, thisQuarter: soldValue },
        conversionRates: {
          leadToContacted: rate(contacted, total),
          contactedToNegotiating: rate(negotiating, contacted),
          negotiatingToReserved: rate(reserved, negotiating),
          reservedToSold: rate(releasedEscrows.length, reserved),
        },
      },
    });
  } catch (err) {
    logError("Error fetching sales pipeline:", err);
    res.status(500).json({ success: false, message: "Failed to load sales pipeline" });
  }
}

// ============================================================
// MARKETING CENTER
// ============================================================

// Fixed: this previously returned 4 fully hardcoded, invented
// campaigns with fabricated impressions/clicks/conversions/ROI
// numbers - no real ad-performance tracking infrastructure (real
// impression or click counters tied to a campaign) exists anywhere
// in this project, so those metrics are not included here rather
// than invent a version of them. Real, basic campaign info (name,
// type, budget, status, start date) is genuinely persisted via a new
// real table.
export async function getMarketingCampaigns(req, res) {
  const campaigns = await findAll("marketing_campaigns", { filters: { dealer: req.user.id }, orderBy: "createdAt", ascending: false, limit: 100 });
  const stats = { total: campaigns.length, draft: 0, scheduled: 0, active: 0, paused: 0, completed: 0, archived: 0, budget: 0 };
  for (const campaign of campaigns) {
    if (stats[campaign.status] !== undefined) stats[campaign.status] += 1;
    stats.budget += Number(campaign.budget || 0);
  }
  return res.json({ success: true, data: { items: campaigns, stats, metricsSource: "campaign_configuration_only" } });
}

export async function createCampaign(req, res) {
  const name = String(req.body?.name || "").trim();
  const campaignType = String(req.body?.campaignType || "promotion").trim();
  const allowedTypes = new Set(["promotion", "listing", "brand", "event", "social"]);
  if (name.length < 2 || name.length > 160) return res.status(400).json({ success: false, message: "Campaign name must be between 2 and 160 characters" });
  if (!allowedTypes.has(campaignType)) return res.status(400).json({ success: false, message: "Invalid campaign type" });
  const budget = Number(req.body?.budget || 0);
  if (!Number.isFinite(budget) || budget < 0) return res.status(400).json({ success: false, message: "Budget must be a non-negative number" });
  const status = ["draft","scheduled","active","paused","completed","archived"].includes(req.body?.status) ? req.body.status : "draft";
  const row = await create("marketing_campaigns", { dealer: req.user.id, name, campaignType, budget, status, startDate: req.body?.startDate || null, endDate: req.body?.endDate || null, description: String(req.body?.description || "").trim().slice(0, 2000), metadata: {} });
  await logAuditEvent({ action: "dealer_marketing_campaign_created", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: row.id, targetModel: "MarketingCampaign", details: { name, campaignType }, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
  return res.status(201).json({ success: true, data: row });
}

export async function updateCampaign(req, res) {
  const existing = await findOne("marketing_campaigns", { id: req.params.campaignId, dealer: req.user.id });
  if (!existing) return res.status(404).json({ success: false, message: "Campaign not found" });
  const updates = {};
  for (const field of ["name","description","startDate","endDate"]) if (req.body?.[field] !== undefined) updates[field] = String(req.body[field]).trim();
  if (req.body?.budget !== undefined) { const budget = Number(req.body.budget); if (!Number.isFinite(budget) || budget < 0) return res.status(400).json({ success: false, message: "Budget must be a non-negative number" }); updates.budget = budget; }
  if (req.body?.status !== undefined) { if (!["draft","scheduled","active","paused","completed","archived"].includes(req.body.status)) return res.status(400).json({ success: false, message: "Invalid campaign status" }); updates.status = req.body.status; }
  if (Object.keys(updates).length === 0) return res.status(400).json({ success: false, message: "No valid campaign changes supplied" });
  const row = await update("marketing_campaigns", existing.id, updates);
  await logAuditEvent({ action: "dealer_marketing_campaign_updated", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: row.id, targetModel: "MarketingCampaign", oldValue: existing, newValue: row, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
  return res.json({ success: true, data: row });
}

export async function getDealerAnalytics(req, res) {
  try {
    const dealerId = req.user.id;
    const [listings, leads, releasedEscrows] = await Promise.all([
      Car.find({ dealer: dealerId, deletedAt: { $exists: false } }),
      getDealerLeads(dealerId),
      Escrow.find({ seller: dealerId, status: "released" }),
    ]);

    const totalViews = listings.reduce((sum, car) => sum + Number(car.views || 0), 0);
    const totalSales = releasedEscrows.length;
    const totalRevenue = releasedEscrows.reduce((sum, escrow) => sum + Number(escrow.sellerAmount || escrow.amount || 0), 0);
    const avgDealSize = totalSales ? Math.round(totalRevenue / totalSales) : 0;
    const activeListings = listings.filter((car) => ["available", "active"].includes(car.status)).length;
    const slowMoving = listings.filter((car) => Number(car.views || 0) < 5).length;
    const fastMoving = listings.filter((car) => Number(car.views || 0) >= 20).length;

    const byMonth = new Map();
    for (const escrow of releasedEscrows) {
      const date = new Date(escrow.createdAt || escrow.updatedAt || Date.now());
      const month = date.toLocaleString("en-US", { month: "short" });
      const current = byMonth.get(month) || { month, sales: 0, revenue: 0 };
      current.sales += 1;
      current.revenue += Number(escrow.sellerAmount || escrow.amount || 0);
      byMonth.set(month, current);
    }

    const topVehicles = [...listings]
      .sort((a, b) => Number(b.views || 0) - Number(a.views || 0))
      .slice(0, 5)
      .map((car) => ({
        id: car.id,
        title: car.title,
        views: Number(car.views || 0),
        leads: leads.filter((lead) => lead.vehicle === car.id).length,
      }));

    res.json({
      success: true,
      data: {
        overview: { totalViews, totalLeads: leads.length, totalSales, totalRevenue },
        performance: {
          avgDealSize,
          leadConversion: leads.length ? Math.round((totalSales / leads.length) * 100) : 0,
        },
        inventoryHealth: { total: listings.length, active: activeListings, fastMoving, slowMoving },
        topVehicles: topVehicles,
        salesTrend: Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month)),
      },
    });
  } catch (err) {
    logError("Error fetching dealer analytics:", err);
    res.status(500).json({ success: false, message: "Failed to load dealer analytics" });
  }
}


export async function getAIRecommendations(req, res) {
  const dealerId = req.user.id;
  const [listings, leads, entitlement] = await Promise.all([Car.find({ dealer: dealerId, deletedAt: { $exists: false } }), getDealerLeads(dealerId), getDealerEntitlement(dealerId)]);
  const recommendations = [];
  const slow = listings.filter((car) => Number(car.views || 0) < 5 && ["available","active"].includes(car.status));
  const hot = leads.filter((lead) => lead.isHot && !["sold","lost"].includes(lead.stage));
  const stale = leads.filter((lead) => { const at = new Date(lead.lastActivityAt || lead.createdAt || 0); return at.getTime() && Date.now() - at.getTime() > 7 * 86400000 && !["sold","lost"].includes(lead.stage); });
  if (slow.length) recommendations.push({ key: "slow_inventory", priority: "high", title: "Review slow-moving inventory", reason: `${slow.length} active listing(s) have fewer than 5 recorded views.`, evidence: { listingIds: slow.slice(0,10).map(x => x.id) } });
  if (hot.length) recommendations.push({ key: "hot_leads", priority: "high", title: "Follow up hot leads", reason: `${hot.length} hot lead(s) remain open.`, evidence: { leadIds: hot.slice(0,10).map(x => x.id) } });
  if (stale.length) recommendations.push({ key: "stale_leads", priority: "medium", title: "Refresh stale leads", reason: `${stale.length} open lead(s) have had no recorded activity for more than 7 days.`, evidence: { leadIds: stale.slice(0,10).map(x => x.id) } });
  const max = Number(entitlement?.entitlement?.listingLimit ?? entitlement?.listingLimit ?? 0);
  const active = listings.filter((car) => ["available","active"].includes(car.status)).length;
  if (max > 0 && active >= max) recommendations.push({ key: "listing_capacity", priority: "medium", title: "Review listing capacity", reason: `Active inventory is at or above the current subscription limit (${active}/${max}).`, evidence: { activeListings: active, listingLimit: max } });
  return res.json({ success: true, data: recommendations, source: "dealer_operational_records", generatedAt: new Date().toISOString() });
}

// ============================================================
// TEAM MANAGEMENT
// ============================================================

// Never send invitation token material to a client.
const publicTeamRow = (row) => {
  if (!row || typeof row !== "object") return row;
  // 14.8: the data layer returns BOTH the snake_case column and a camelCase alias, so strip every spelling.
  const { inviteTokenHash, inviteToken, invite_token_hash, invite_token, ...safe } = row; // eslint-disable-line no-unused-vars
  const invitationState = invitationStateOf(row);
  return invitationState ? { ...safe, invitationState } : safe;
};
// Truthful, derived invitation state (never stored, so it cannot go stale): pending_delivery | sent | resend_required (e-mail failed) |
// expired | accepted | cancelled | removed. "sent" means the e-mail provider accepted the message, not that the invitee read it.
function invitationStateOf(row) {
  if (row.status === "removed") return row.employmentStatus === "invited" || !row.member ? "cancelled" : "removed";
  if (row.status === "active" || row.status === "suspended") return "accepted";
  if (row.status !== "invited") return null;
  const exp = row.inviteExpiresAt ?? row.invite_expires_at;
  if (exp && new Date(exp) <= new Date()) return "expired";
  const d = row.inviteDeliveryState ?? row.invite_delivery_state;
  return d === "failed" ? "resend_required" : d === "sent" ? "sent" : "pending_delivery";
}
const isUniqueViolation = (err) => err?.code === "23505" || /duplicate key|unique constraint|already exists/i.test(String(err?.message || err?.details || ""));
const reasonOrNull = (v) => { const t = String(v ?? "").trim(); return t.length >= 3 ? t.slice(0, 500) : null; };
const REASON_REQUIRED = (res, what) => res.status(400).json({ success: false, code: "REASON_REQUIRED", message: `Give a short reason (at least 3 characters) for ${what}. It is kept in the employment record.` });
// Persist the outcome of the e-mail attempt on the invitation itself so every page tells the same truth.
async function persistDelivery(rowId, result) {
  if (!(await invitationDeliveryAvailable())) return null;
  const patch = result.sent
    ? { inviteDeliveryState: "sent", inviteDeliveryReason: null, inviteLastSentAt: new Date().toISOString() }
    : { inviteDeliveryState: "failed", inviteDeliveryReason: String(result.reason || "Delivery failed").slice(0, 200) };
  try { return await update("dealer_teams", rowId, patch); } catch (err) { logError("dealer_team_delivery_state_failed", { invitation: rowId, error: err?.message }); return null; }
}
// Phase 14.7 team least-privilege rules (non-owner actors only; the dealership owner and admin/superadmin are unrestricted):
//  * only the owner may create or promote a "manager" (a manager could otherwise mint peers);
//  * a non-owner may not modify, suspend or remove a "manager", nor a member holding any permission the actor does not hold.
const isUnrestrictedTeamActor = (req) => Boolean(req.dealerOrg?.isOwner) || ["admin", "superadmin"].includes(req.user?.role);
const TEAM_PROTECTED = (res, code, message) => res.status(403).json({ success: false, code, message });
const grantedKeys = (perms) => Object.keys(perms && typeof perms === "object" ? perms : {}).filter((k) => perms[k] === true);
function teamActorMayManage(req, target) {
  if (isUnrestrictedTeamActor(req)) return null;
  if (target.role === "manager") return { code: "TEAM_TARGET_PROTECTED", message: "Only the dealership owner can change or remove a manager." };
  const own = req.dealerOrg?.permissions || {};
  if (grantedKeys(target.permissions).some((k) => !own[k])) return { code: "TEAM_TARGET_PROTECTED", message: "You cannot change a member who holds permissions you do not hold." };
  return null;
}

// Server-enforced lifecycle: from -> allowed targets. "invited" is never a client-selectable target and a
// pending invitation can only become active through POST /team/accept (invitee proves the token + email).
const TEAM_TRANSITIONS = Object.freeze({
  active: ["suspended", "removed"],
  suspended: ["active", "removed"],
  invited: ["removed"],
  removed: [],
});

// Employment columns that must change together with an ACCESS status change (DB constraint dealer_teams_access_employment_consistent).
function employmentPatchForStatus(existing, nextStatus, reason) {
  if (nextStatus === "suspended") return { employmentStatus: "suspended" };
  if (nextStatus === "active") return { employmentStatus: "active" };
  if (nextStatus === "removed" && existing.status !== "invited") return { employmentStatus: "terminated", employmentEndDate: todayDate(), employmentEndReason: reason ? String(reason).slice(0, 500) : null };
  return {};
}
const eventForStatus = (existing, nextStatus) => (nextStatus === "suspended" ? "suspended" : nextStatus === "active" ? "reinstated" : existing.status === "invited" ? "invitation_cancelled" : "terminated");

export async function getTeamMembers(req, res) {
  const dealerId = req.dealerId || req.user.id;
  const rows = await findAll("dealer_teams", { filters: { dealer: dealerId }, orderBy: "createdAt", ascending: false, limit: 200 });
  const memberIds = rows.map(r => r.member).filter(Boolean);
  const users = memberIds.length ? await User.find({ id: { $in: memberIds } }) : [];
  const byId = new Map(users.map(u => [u.id, u]));
  const employment = await employmentAvailable();
  const roleList = await listRoles(dealerId);
  const roleByKey = new Map(roleList.roles.map((x) => [x.key, x]));
  return res.json({ success: true, employmentAvailable: employment, data: { items: rows.map(r => ({ ...publicTeamRow(r), roleLabel: roleByKey.get(r.role)?.label || String(r.role).replace(/_/g, " "), accessLevel: accessLevel(r.permissions), memberProfile: r.member ? { id: r.member, name: byId.get(r.member)?.name || null, email: byId.get(r.member)?.email || r.inviteEmail } : null })), stats: { total: rows.length, active: rows.filter(r => r.status === "active").length, invited: rows.filter(r => r.status === "invited").length, suspended: rows.filter(r => r.status === "suspended").length, onboarding: rows.filter(r => r.employmentStatus === "onboarding").length, basicAccess: rows.filter(r => r.status === "active" && r.role === BASIC_ROLE_KEY).length } } });
}

const roleError = (res, err) => (err instanceof RoleError ? res.status(err.status).json({ success: false, code: err.code, message: err.message }) : null);
// A non-owner may only hand out a role whose permissions they hold themselves (no privilege expansion through role templates).
const roleOverreach = (req, role) => (isUnrestrictedTeamActor(req) ? [] : grantedKeys(role.permissions).filter((k) => !req.dealerOrg?.permissions?.[k]));
const INVITE_TTL_MS = 7 * 86400000;

// Sends the invitation e-mail and reports what really happened (the provider returns {success:false} rather than throwing).
async function deliverInvite(email, inviterName, roleLabel, token, invitedBy) {
  try {
    const r = await sendTeamInviteEmail(email, inviterName || "KAYARD.KE Dealer", roleLabel, token, { invitedBy });
    if (r && r.success === true) return { sent: true };
    return { sent: false, reason: r?.disabled ? "Email sending is not configured on the server." : "The email provider did not accept the message." };
  } catch (err) {
    return { sent: false, reason: "The email could not be sent." };
  }
}

// In-app notice for the DEALERSHIP that owns the team (never KAYARD staff). Best-effort: a notification failure never fails the team action.
async function notifyDealer(dealerId, { title, message, type = "info", data = {} }) {
  try { const { createNotification } = await import("./notificationController.js"); await createNotification({ user: dealerId, title, message, type, data, link: "/?nav=dealer-dashboard&section=team" }); } catch { /* best-effort */ }
}

// In-app notice to ONE employee about a change to their own access (never e-mail/SMS). Best-effort.
async function notifyStaffMember(dealerId, memberUserId, { title, message }) {
  if (!memberUserId) return;
  try {
    const { sendNotification } = await import("../services/notification.service.js");
    await sendNotification({ userId: memberUserId, title, message, type: "team", link: "/?nav=dealer-dashboard", data: { dealerId: String(dealerId) }, channels: [] });
  } catch { /* best-effort */ }
}
const dealershipLabel = async (dealerId) => { try { return dealerPublicName(await User.findById(dealerId)) || "your dealership"; } catch { return "your dealership"; } };

export async function inviteTeamMember(req, res) {
  const email = normalizeEmail(req.body?.email);
  // Product rule: every new invitation starts with Basic Staff Access (no operational permissions). The dealer assigns the job role AFTER the person joins.
  const roleKey = String(req.body?.role || BASIC_ROLE_KEY);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ success: false, message: "Valid email is required" });
  const dealerId = req.dealerId || req.user.id;
  const role = await resolveRole(dealerId, roleKey);
  if (!role) return res.status(400).json({ success: false, message: "Invalid team role" });
  if (role.key === "manager" && !isUnrestrictedTeamActor(req)) return TEAM_PROTECTED(res, "TEAM_ROLE_OWNER_ONLY", "Only the dealership owner can invite a manager.");
  const over = roleOverreach(req, role);
  if (over.length) return res.status(403).json({ success: false, code: "PERMISSION_GRANT_FORBIDDEN", message: "You cannot invite someone into a role that holds permissions you do not hold.", fields: over });
  if (emailsMatch(email, req.user.email)) return res.status(400).json({ success: false, message: "You cannot invite your own account" });
  const existing = await findOne("dealer_teams", { dealer: dealerId, inviteEmail: email });
  const expiredPending = Boolean(existing && existing.status === "invited" && existing.inviteExpiresAt && new Date(existing.inviteExpiresAt) <= new Date());
  const duplicate = (row) => res.status(409).json({ success: false, code: "INVITATION_ALREADY_EXISTS", message: "An active or pending invitation already exists for this email. Use Resend on the Invitations tab if the person did not receive it.", data: publicTeamRow(row) });
  if (existing && existing.status !== "removed" && !expiredPending) return duplicate(existing);
  const token = newInviteToken();
  const hash = crypto.createHash("sha256").update(token).digest("hex");
  // A removed row is a RE-HIRE of the same person: the row (and its staff number and history) is reused, never recreated, and the previous
  // member id is kept so the staff identity cannot silently pass to a different account (acceptance refuses a different account).
  const employment = await employmentAvailable();
  let employeeName = null, businessEmail = null;
  try { employeeName = cleanText(req.body?.employeeName, 80, "Employee name"); businessEmail = cleanBusinessEmail(req.body?.businessEmail); }
  catch (err) { return res.status(400).json({ success: false, code: err.code || "INVALID_INPUT", message: err.message }); }
  const rehire = Boolean(existing && existing.member);
  const fields = { member: rehire ? existing.member : null, role: role.key, permissions: { ...role.permissions }, status: "invited", inviteEmail: email, inviteTokenHash: hash, inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString(), invitedBy: req.user.id };
  if (employment) {
    Object.assign(fields, { employmentStatus: "invited", employmentEndDate: null, employmentEndReason: null });
    if (employeeName) fields.staffDisplayName = employeeName;
    if (businessEmail) { fields.businessEmail = businessEmail; fields.businessEmailUpdatedAt = new Date().toISOString(); }
  }
  const trackDelivery = await invitationDeliveryAvailable();
  if (trackDelivery) Object.assign(fields, { inviteDeliveryState: "pending", inviteDeliveryReason: null, inviteCancelledAt: null, inviteCancelReason: null });
  // Concurrency: a pending/removed row is claimed with compare-and-set (same id + status [+ token hash]); a brand-new row relies on the
  // (dealer, invite_email) unique index. Whoever loses either race gets a controlled 409, never a 500, and never sends a second e-mail.
  let row;
  try {
    if (existing) {
      const guard = { id: existing.id, status: existing.status, ...(existing.inviteTokenHash ? { inviteTokenHash: existing.inviteTokenHash } : {}) };
      const claimed = await dbApi.updateMany("dealer_teams", guard, fields);
      row = Array.isArray(claimed) ? claimed[0] : null;
      if (!row) return duplicate((await findOne("dealer_teams", { id: existing.id })) || existing);
    } else {
      row = await create("dealer_teams", { dealer: dealerId, ...fields });
    }
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const winner = await findOne("dealer_teams", { dealer: dealerId, inviteEmail: email });
    return duplicate(winner || { inviteEmail: email, status: "invited" });
  }
  if (employment) await recordEmploymentEvent({ dealerId, teamId: row.id, type: rehire ? "rehire_invited" : "invited", actor: req.user.id, actorLabel: req.user.name, staffNumber: row.staffNumber ?? existing?.staffNumber ?? null, to: { role: role.key, roleLabel: role.label } });
  // The e-mail must name the DEALERSHIP the person is joining (not the inviting person, who may be a delegated team member).
  const email_ = await deliverInvite(email, dealerPublicName(await User.findById(dealerId)), role.label, token, req.user.name);
  if (!email_.sent) await notifyDealer(dealerId, { title: "Invitation e-mail not delivered", message: `The invitation for ${email} could not be e-mailed. Use Resend on the Team page once e-mail is available; nobody else holds a link.`, type: "warning", data: { invitation: row.id, kind: "team_invitation_delivery_failed" } });
  const withDelivery = (await persistDelivery(row.id, email_)) || row;
  logInfo("dealer_team_invitation_created",{ invitation: row.id, fingerprint: hash.slice(0, 8), emailSent: email_.sent });
  await logAuditEvent({ action: "dealer_team_invitation_created", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: row.id, targetModel: "DealerTeam", newValue: { ...publicTeamRow(withDelivery), emailSent: email_.sent }, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
  return res.status(201).json({ success: true, data: publicTeamRow(withDelivery), email: { ...email_, state: email_.sent ? "sent" : "resend_required" } });
}

// Re-issue the link (new token, new 7 days) for a pending invitation and send it again.
export async function resendTeamInvite(req, res) {
  const dealerId = req.dealerId || req.user.id;
  const existing = await findOne("dealer_teams", { id: req.params.memberId, dealer: dealerId });
  if (!existing) return res.status(404).json({ success: false, message: "Team member not found" });
  if (existing.status !== "invited") return res.status(409).json({ success: false, code: "INVALID_TEAM_TRANSITION", message: "Only a pending invitation can be re-sent." });
  const protectedTarget = teamActorMayManage(req, existing);
  if (protectedTarget) return TEAM_PROTECTED(res, protectedTarget.code, protectedTarget.message);
  const role = (await resolveRole(dealerId, existing.role)) || { label: String(existing.role || "member") };
  const token = newInviteToken();
  const newHash = crypto.createHash("sha256").update(token).digest("hex");
  const previous = { inviteTokenHash: existing.inviteTokenHash ?? null, inviteExpiresAt: existing.inviteExpiresAt ?? null };
  let row = await update("dealer_teams", existing.id, { inviteTokenHash: newHash, inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS).toISOString() });
  const email_ = await deliverInvite(existing.inviteEmail, dealerPublicName(await User.findById(dealerId)), role.label, token, req.user.name);
  if (!email_.sent) await notifyDealer(dealerId, { title: "Invitation e-mail not delivered", message: `The re-sent invitation for ${existing.inviteEmail} could not be e-mailed. The previous link keeps working until a new e-mail is delivered.`, type: "warning", data: { invitation: existing.id, kind: "team_invitation_delivery_failed" } });
  // Policy: a successful resend replaces the previous link (only the newest e-mail works). If the e-mail was NOT delivered nobody holds the new
  // link, so the previous link must keep working: restore it (only while the row still carries the hash we just wrote).
  let previousLinkRestored = false;
  if (!email_.sent && previous.inviteTokenHash) {
    const restored = await dbApi.updateMany("dealer_teams", { id: existing.id, status: "invited", inviteTokenHash: newHash }, previous);
    if (Array.isArray(restored) && restored[0]) { row = restored[0]; previousLinkRestored = true; }
  }
  // Safe fingerprints (first 8 hex of the SHA-256, never the token) let support compare "emailed link" and "stored link".
  row = (await persistDelivery(existing.id, email_)) || row;
  if (await employmentAvailable()) await recordEmploymentEvent({ dealerId, teamId: existing.id, type: "invitation_resent", actor: req.user.id, actorLabel: req.user.name, staffNumber: existing.staffNumber ?? null });
  logInfo("dealer_team_invitation_resent", { invitation: existing.id, newFingerprint: newHash.slice(0, 8), emailSent: email_.sent, previousLinkRestored });
  await logAuditEvent({ action: "dealer_team_invitation_resent", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: row.id, targetModel: "DealerTeam", newValue: { emailSent: email_.sent, previousLinkRestored }, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
  return res.json({ success: true, data: publicTeamRow(row), email: { ...email_, state: email_.sent ? "sent" : "resend_required", previousLinkStillValid: previousLinkRestored } });
}

// ---- Roles (named permission sets) ----
export async function getTeamRoles(req, res) {
  return res.json({ success: true, data: await listRoles(req.dealerId || req.user.id) });
}
const ownerOnlyRoles = (req, res) => {
  if (isUnrestrictedTeamActor(req)) return false;
  TEAM_PROTECTED(res, "TEAM_ROLE_OWNER_ONLY", "Only the dealership owner can create, edit or delete roles.");
  return true;
};
export async function createTeamRole(req, res) {
  if (ownerOnlyRoles(req, res)) return;
  try {
    const role = await createCustomRole(req.dealerId || req.user.id, req.body || {});
    await logAuditEvent({ action: "dealer_team_role_created", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: role.id, targetModel: "DealerTeamRole", newValue: role, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
    return res.status(201).json({ success: true, data: role });
  } catch (err) { if (roleError(res, err)) return; throw err; }
}
// Members already in a role pick up the role's new permissions, except people whose access the owner has adjusted individually
// (their permissions no longer match the role's previous set): those keep what the owner gave them.
async function propagateRolePermissions(dealerId, roleKey, previous, next) {
  const members = await findAll("dealer_teams", { filters: { dealer: dealerId, role: roleKey }, limit: 500 });
  const same = (a, b) => { const x = grantedKeys(a).sort().join("|"); return x === grantedKeys(b).sort().join("|"); };
  let updatedMembers = 0; let keptCustom = 0;
  for (const m of members) {
    if (m.status === "removed") continue;
    if (!same(m.permissions, previous)) { keptCustom += 1; continue; }
    await update("dealer_teams", m.id, { permissions: { ...next } });
    updatedMembers += 1;
  }
  return { updatedMembers, keptCustom };
}
export async function updateTeamRole(req, res) {
  if (ownerOnlyRoles(req, res)) return;
  try {
    const dealerId = req.dealerId || req.user.id;
    const role = await updateCustomRole(dealerId, req.params.roleKey, req.body || {});
    let counts = { updatedMembers: 0, keptCustom: 0 };
    if (req.body?.permissions !== undefined) counts = await propagateRolePermissions(dealerId, role.key, role.previousPermissions, role.permissions);
    await logAuditEvent({ action: "dealer_team_role_updated", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: role.id, targetModel: "DealerTeamRole", oldValue: role.previousPermissions, newValue: { ...role, ...counts }, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
    const { previousPermissions, ...publicRole } = role; // eslint-disable-line no-unused-vars
    return res.json({ success: true, data: publicRole, ...counts });
  } catch (err) { if (roleError(res, err)) return; throw err; }
}
export async function resetTeamRole(req, res) {
  if (ownerOnlyRoles(req, res)) return;
  try {
    const dealerId = req.dealerId || req.user.id;
    const role = await resetBuiltinRole(dealerId, req.params.roleKey);
    const counts = await propagateRolePermissions(dealerId, role.key, role.previousPermissions, role.permissions);
    await logAuditEvent({ action: "dealer_team_role_reset", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: dealerId, targetModel: "DealerTeamRole", oldValue: role.previousPermissions, newValue: { key: role.key, ...counts }, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
    const { previousPermissions, ...publicRole } = role; // eslint-disable-line no-unused-vars
    return res.json({ success: true, data: publicRole, ...counts });
  } catch (err) { if (roleError(res, err)) return; throw err; }
}
export async function deleteTeamRole(req, res) {
  if (ownerOnlyRoles(req, res)) return;
  try {
    const dealerId = req.dealerId || req.user.id;
    const members = await findAll("dealer_teams", { filters: { dealer: dealerId, role: req.params.roleKey }, limit: 500 });
    const inUseCount = members.filter((m) => m.status !== "removed").length;
    const out = await deleteCustomRole(dealerId, req.params.roleKey, { inUseCount });
    await logAuditEvent({ action: "dealer_team_role_deleted", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: dealerId, targetModel: "DealerTeamRole", oldValue: out, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
    return res.json({ success: true, data: out });
  } catch (err) { if (roleError(res, err)) return; throw err; }
}

export async function updateTeamMember(req, res) {
  const dealerId = req.dealerId || req.user.id;
  const existing = await findOne("dealer_teams", { id: req.params.memberId, dealer: dealerId });
  if (!existing) return res.status(404).json({ success: false, message: "Team member not found" });
  if (String(existing.member || "") === String(req.user.id)) {
    return res.status(403).json({ success: false, message: "You cannot change your own role, permissions, or status" });
  }
  const protectedTarget = teamActorMayManage(req, existing);
  if (protectedTarget) return TEAM_PROTECTED(res, protectedTarget.code, protectedTarget.message);
  const body = req.body && typeof req.body === "object" && !Array.isArray(req.body) ? req.body : {};
  const updates = {};
  if (body.role === "manager" && existing.role !== "manager" && !isUnrestrictedTeamActor(req)) return TEAM_PROTECTED(res, "TEAM_ROLE_OWNER_ONLY", "Only the dealership owner can promote a member to manager.");
  if (existing.status === "removed") return res.status(409).json({ success: false, code: "INVALID_TEAM_TRANSITION", message: "This team member has been removed" });
  if (body.role !== undefined) {
    const nextRole = await resolveRole(dealerId, body.role);
    if (!nextRole) return res.status(400).json({ success: false, message: "Invalid team role" });
    const over = roleOverreach(req, nextRole);
    if (over.length) return res.status(403).json({ success: false, code: "PERMISSION_GRANT_FORBIDDEN", message: "You cannot move someone into a role that holds permissions you do not hold.", fields: over });
    updates.role = nextRole.key;
    // Moving to a role gives that role's permission set (an explicit `permissions` in the same request still wins below).
    if (nextRole.key !== existing.role) updates.permissions = { ...nextRole.permissions };
  }
  if (body.status !== undefined) {
    if (!["invited","active","suspended","removed"].includes(body.status)) return res.status(400).json({ success: false, message: "Invalid team status" });
    if (body.status !== existing.status) {
      if (!(TEAM_TRANSITIONS[existing.status] || []).includes(body.status)) return res.status(409).json({ success: false, code: "INVALID_TEAM_TRANSITION", message: `A ${existing.status} team member cannot be set to ${body.status}` });
      // reactivation requires an accepted membership
      if (body.status === "active" && !existing.member) return res.status(409).json({ success: false, code: "INVALID_TEAM_TRANSITION", message: "A pending invitation can only be activated by the invitee accepting it" });
      updates.status = body.status;
      if (body.status === "removed" && existing.status !== "invited") { updates.inviteTokenHash = null; updates.inviteExpiresAt = null; } // pending invitation keeps its hash (see removeTeamMember)
    }
  }
  if (body.permissions !== undefined) {
    const perms = body.permissions;
    if (!perms || typeof perms !== "object" || Array.isArray(perms)) return res.status(400).json({ success: false, message: "Permissions must be an object" });
    const keys = Object.keys(perms);
    const unknown = keys.filter((k) => !DEALER_TEAM_PERMISSIONS.includes(k));
    if (unknown.length) return res.status(400).json({ success: false, code: "UNKNOWN_PERMISSION", message: "Unknown permission keys", fields: unknown });
    if (keys.some((k) => typeof perms[k] !== "boolean")) return res.status(400).json({ success: false, message: "Permission values must be true or false" });
    // No privilege expansion: a non-owner may only grant permissions they hold themselves.
    const actor = req.dealerOrg || {};
    const unrestricted = actor.isOwner || ["admin", "superadmin"].includes(req.user.role);
    const overreach = unrestricted ? [] : keys.filter((k) => perms[k] === true && !actor.permissions?.[k]);
    if (overreach.length) return res.status(403).json({ success: false, code: "PERMISSION_GRANT_FORBIDDEN", message: "You cannot grant permissions you do not hold", fields: overreach });
    updates.permissions = perms;
  }
  if (!Object.keys(updates).length) return res.status(400).json({ success: false, message: "No valid team changes supplied" });
  const employment = await employmentAvailable();
  let reason = null;
  try { reason = body.reason === undefined ? null : cleanText(body.reason, 500, "Reason"); } catch (err) { return res.status(400).json({ success: false, code: err.code || "INVALID_INPUT", message: err.message }); }
  if ((updates.status === "suspended" || (updates.status === "removed" && existing.status !== "invited")) && !reasonOrNull(reason)) return REASON_REQUIRED(res, updates.status === "suspended" ? "suspending access" : "ending employment");
  if (employment) {
    if (updates.status) Object.assign(updates, employmentPatchForStatus(existing, updates.status, reason));
    // Assigning an operational role to someone still onboarding completes onboarding (access status is unchanged).
    if (updates.role && updates.role !== BASIC_ROLE_KEY && existing.employmentStatus === "onboarding" && !updates.employmentStatus) updates.employmentStatus = "active";
  }
  const row = await update("dealer_teams", existing.id, updates);
  if (employment) {
    const common = { dealerId, teamId: existing.id, actor: req.user.id, actorLabel: req.actingMember?.name || req.user.name, staffNumber: existing.staffNumber ?? null, reason };
    if (updates.role && updates.role !== existing.role) await recordEmploymentEvent({ ...common, type: "role_changed", from: { role: existing.role, accessLevel: accessLevel(existing.permissions) }, to: { role: updates.role, accessLevel: accessLevel(updates.permissions ?? existing.permissions) } });
    else if (updates.permissions) await recordEmploymentEvent({ ...common, type: "permissions_changed", from: { permissions: grantedKeys(existing.permissions) }, to: { permissions: grantedKeys(updates.permissions) } });
    if (updates.status && updates.status !== existing.status) await recordEmploymentEvent({ ...common, type: eventForStatus(existing, updates.status), from: { status: existing.status }, to: { status: updates.status } });
  }
  await logAuditEvent({ action: "dealer_team_member_updated", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: row.id, targetModel: "DealerTeam", oldValue: publicTeamRow(existing), newValue: publicTeamRow(row), ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
  if (existing.member) {
    const dn = await dealershipLabel(dealerId);
    if (updates.role && updates.role !== existing.role) {
      const r = await resolveRole(dealerId, updates.role);
      await notifyStaffMember(dealerId, existing.member, { title: "Your role changed", message: `Your role at ${dn} is now ${r?.label || String(updates.role).replace(/_/g, " ")}. Your access has been updated.` });
    } else if (updates.permissions) {
      await notifyStaffMember(dealerId, existing.member, { title: "Your access changed", message: `${dn} updated what you can do in the dealer workspace.` });
    }
    if (updates.status && updates.status !== existing.status) {
      await notifyStaffMember(dealerId, existing.member, updates.status === "suspended"
        ? { title: "Your access was suspended", message: `Your access to ${dn} has been suspended.` }
        : updates.status === "active"
          ? { title: "Your access was restored", message: `Your access to ${dn} has been restored.` }
          : { title: "Your access ended", message: `Your access to ${dn} has ended.` });
    }
  }
  return res.json({ success: true, data: publicTeamRow(row) });
}

// ---- Temporary duties (time-boxed extra permissions; the member's role is never changed) ----
const dutyFail = (res, err) => {
  if (err instanceof DutyError) return res.status(err.status).json({ success: false, code: err.code, message: err.message, ...err.extra });
  throw err;
};

export async function getTemporaryDuties(req, res) {
  const dealerId = req.dealerId || req.user.id;
  const member = await findOne("dealer_teams", { id: req.params.memberId, dealer: dealerId });
  if (!member) return res.status(404).json({ success: false, message: "Team member not found" });
  const grants = await listGrants(dealerId, member.id).catch(() => []);
  const active = grants.filter((g) => g.state === "active");
  const lent = [...new Set(active.flatMap((g) => g.permissions))];
  return res.json({ success: true, data: {
    grants, catalogue: TEMPORARY_DUTY_PERMISSIONS, maxDays: MAX_DUTY_DAYS,
    rolePermissions: grantedKeys(member.permissions), temporaryPermissions: lent,
    effectivePermissions: [...new Set([...grantedKeys(member.permissions), ...lent])],
  } });
}

export async function createTemporaryDuty(req, res) {
  const dealerId = req.dealerId || req.user.id;
  const member = await findOne("dealer_teams", { id: req.params.memberId, dealer: dealerId });
  if (!member) return res.status(404).json({ success: false, message: "Team member not found" });
  if (member.status !== "active" || !member.member) return res.status(409).json({ success: false, code: "DUTY_MEMBER_NOT_ACTIVE", message: "Temporary duties can only be given to an active member." });
  const blocked = teamActorMayManage(req, member);
  if (blocked) return TEAM_PROTECTED(res, blocked.code, blocked.message);
  let grant;
  try {
    grant = validateGrant({
      permissions: req.body?.permissions, startsAt: req.body?.startsAt, expiresAt: req.body?.expiresAt, reason: req.body?.reason,
      actorId: req.user.id, targetMemberId: member.member, actorPermissions: req.dealerOrg?.permissions || {}, unrestricted: isUnrestrictedTeamActor(req),
    });
  } catch (err) { return dutyFail(res, err); }
  const row = await createGrant({ dealerId, teamId: member.id, actor: req.user.id, actorLabel: req.actingMember?.name || req.user.name, grant });
  await recordEmploymentEvent({ dealerId, teamId: member.id, type: "temporary_duty_granted", actor: req.user.id, actorLabel: req.user.name, staffNumber: member.staffNumber ?? null, to: { permissions: grant.permissions, expiresAt: grant.expiresAt }, reason: grant.reason });
  await logAuditEvent({ action: "dealer_temporary_duty_granted", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: member.id, targetModel: "DealerTeam", newValue: { permissions: grant.permissions, expiresAt: grant.expiresAt } }).catch(() => {});
  return res.status(201).json({ success: true, data: row });
}

export async function revokeTemporaryDuty(req, res) {
  const dealerId = req.dealerId || req.user.id;
  const member = await findOne("dealer_teams", { id: req.params.memberId, dealer: dealerId });
  if (!member) return res.status(404).json({ success: false, message: "Team member not found" });
  const blocked = teamActorMayManage(req, member);
  if (blocked) return TEAM_PROTECTED(res, blocked.code, blocked.message);
  try {
    const out = await revokeGrant({ dealerId, teamId: member.id, grantId: req.params.grantId, actor: req.user.id });
    if (out.changed) {
      await recordEmploymentEvent({ dealerId, teamId: member.id, type: "temporary_duty_revoked", actor: req.user.id, actorLabel: req.user.name, staffNumber: member.staffNumber ?? null, from: { permissions: out.grant.permissions } });
      await logAuditEvent({ action: "dealer_temporary_duty_revoked", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: member.id, targetModel: "DealerTeam", oldValue: { permissions: out.grant.permissions } }).catch(() => {});
    }
    return res.json({ success: true, changed: out.changed });
  } catch (err) { return dutyFail(res, err); }
}

export async function removeTeamMember(req, res) {
  const dealerId = req.dealerId || req.user.id;
  const existing = await findOne("dealer_teams", { id: req.params.memberId, dealer: dealerId });
  if (!existing) return res.status(404).json({ success: false, message: "Team member not found" });
  if (String(existing.member || "") === String(req.user.id)) {
    return res.status(403).json({ success: false, message: "You cannot remove yourself from the dealer team" });
  }
  const protectedTarget = teamActorMayManage(req, existing);
  if (protectedTarget) return TEAM_PROTECTED(res, protectedTarget.code, protectedTarget.message);
  if (existing.status === "removed") return res.status(409).json({ success: false, code: "INVALID_TEAM_TRANSITION", message: "This team member has already been removed" });
  // A cancelled PENDING invitation keeps its token hash (status "removed" makes it unusable: acceptance only claims status "invited") so the
  // link can later say "cancelled" instead of "not found". An active member's hash is already cleared, so nothing else changes.
  const employment = await employmentAvailable();
  let endReason = null;
  try { endReason = req.body && typeof req.body === "object" && req.body.reason ? cleanText(req.body.reason, 500, "Reason") : null; } catch (err) { return res.status(400).json({ success: false, code: err.code || "INVALID_INPUT", message: err.message }); }
  if (existing.status !== "invited" && !reasonOrNull(endReason)) return REASON_REQUIRED(res, "ending employment");
  const removal = existing.status === "invited" ? { status: "removed" } : { status: "removed", inviteTokenHash: null, inviteExpiresAt: null };
  if (employment) Object.assign(removal, employmentPatchForStatus(existing, "removed", endReason));
  const row = await update("dealer_teams", existing.id, removal);
  if (employment) await recordEmploymentEvent({ dealerId, teamId: existing.id, type: eventForStatus(existing, "removed"), actor: req.user.id, actorLabel: req.actingMember?.name || req.user.name, staffNumber: existing.staffNumber ?? null, from: { status: existing.status }, to: { status: "removed" }, reason: endReason });
  await logAuditEvent({
    action: "dealer_team_member_removed",
    actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email,
    target: row.id, targetModel: "DealerTeam", oldValue: publicTeamRow(existing), newValue: publicTeamRow(row),
    ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id,
  });
  return res.json({ success: true, data: publicTeamRow(row) });
}

// Cancel a PENDING invitation. Distinct from removing an employee: nothing about employment exists yet, the link simply stops working.
// Compare-and-set on status so a concurrent accept and cancel cannot both win.
export async function cancelTeamInvitation(req, res) {
  const dealerId = req.dealerId || req.user.id;
  const existing = await findOne("dealer_teams", { id: req.params.memberId, dealer: dealerId });
  if (!existing) return res.status(404).json({ success: false, message: "Team member not found" });
  if (existing.status !== "invited") return res.status(409).json({ success: false, code: "INVALID_TEAM_TRANSITION", message: existing.status === "removed" ? "This invitation is already cancelled." : "Only a pending invitation can be cancelled. Use suspend or end employment for a team member." });
  const protectedTarget = teamActorMayManage(req, existing);
  if (protectedTarget) return TEAM_PROTECTED(res, protectedTarget.code, protectedTarget.message);
  const reason = reasonOrNull(req.body?.reason);
  const patch = { status: "removed" };
  if (await invitationDeliveryAvailable()) Object.assign(patch, { inviteCancelledAt: new Date().toISOString(), inviteCancelReason: reason });
  const claimed = await dbApi.updateMany("dealer_teams", { id: existing.id, status: "invited" }, patch);
  const row = Array.isArray(claimed) ? claimed[0] : null;
  if (!row) return res.status(409).json({ success: false, code: "INVALID_TEAM_TRANSITION", message: "This invitation was already accepted or cancelled." });
  if (await employmentAvailable()) await recordEmploymentEvent({ dealerId, teamId: existing.id, type: "invitation_cancelled", actor: req.user.id, actorLabel: req.actingMember?.name || req.user.name, staffNumber: existing.staffNumber ?? null, reason });
  await logAuditEvent({ action: "dealer_team_invitation_cancelled", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: row.id, targetModel: "DealerTeam", oldValue: publicTeamRow(existing), newValue: publicTeamRow(row), details: { reason }, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
  return res.json({ success: true, data: publicTeamRow(row) });
}

const INVITATION_LINK_NOT_VALID = { success: false, code: "INVITATION_LINK_NOT_VALID", message: "This invitation link is not recognised. It may have been replaced by a newer e-mail from the dealership, or it is not a KAYARD.KE invitation link. Open the most recent invitation e-mail, or ask the dealership to resend it." };

// Lifecycle state of a stored invitation, from the row alone. A cancelled (removed) or accepted (active/suspended) row keeps its token hash, so those
// links say what happened. A link that was REPLACED by a resend has no row any more (the hash is rotated), so it cannot be told apart from an
// unknown link: both are "not recognised" (no schema change to keep old hashes; documented limitation).
const invitationState = (row) => {
  if (row.status === "removed") return "cancelled";
  if (row.status === "active" || row.status === "suspended") return "accepted";
  if (row.inviteExpiresAt && new Date(row.inviteExpiresAt) <= new Date()) return "expired";
  return "valid";
};
const hashInviteToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

// Public, rate-limited, POST (so the bearer token never lands in an access log or query string). Answers "what is this link?" for the person
// holding it: dealership, role, state and whether an account exists for the invited address. It never changes anything and never returns
// tokens, hashes or other members. The invited e-mail is returned only for a still-valid link (the holder received it at that address).
export async function previewTeamInvitation(req, res) {
  res.set("Cache-Control", "no-store");
  const token = String(req.body?.token || "").trim();
  if (!/^[0-9a-f]{64}$/.test(token)) return res.status(400).json({ success: false, code: "INVITATION_LINK_INCOMPLETE", message: "This invitation link is incomplete. Open the link from the e-mail again, or ask the dealership to resend it." });
  const row = await findOne("dealer_teams", { inviteTokenHash: hashInviteToken(token) });
  if (!row) return res.json({ success: true, data: { state: "not_recognised" } });
  const state = invitationState(row);
  const dealer = await User.findById(row.dealer);
  const data = { state, dealershipName: dealerPublicName(dealer) };
  if (state === "valid") {
    const role = (await resolveRole(row.dealer, row.role)) || { label: String(row.role || "member") };
    const account = await findOne("users", { email: normalizeEmail(row.inviteEmail) });
    Object.assign(data, { roleLabel: role.label, invitedEmail: row.inviteEmail, expiresAt: row.inviteExpiresAt || null, accountStatus: !account ? "none" : account.role === "user" ? "personal" : "other" });
  }
  return res.json({ success: true, data });
}

export async function acceptTeamInvite(req, res) {
  const token = String(req.body?.token || "").trim();
  if (token.length !== 64) return res.status(400).json({ success: false, message: "Invalid invitation token" });
  const hash = hashInviteToken(token);
  const row = await findOne("dealer_teams", { inviteTokenHash: hash });
  if (!row) {
    logInfo("dealer_team_accept_no_pending_invitation", { fingerprint: hash.slice(0, 8), user: req.user.id });
    return res.status(404).json(INVITATION_LINK_NOT_VALID);
  }
  const state = invitationState(row);
  if (state === "cancelled") return res.status(410).json({ success: false, code: "INVITATION_CANCELLED", message: "The dealership cancelled this invitation. Ask them to send you a new one." });
  if (state === "accepted") return res.status(409).json({ success: false, code: "INVITATION_ALREADY_ACCEPTED", alreadyMember: String(row.member || "") === String(req.user.id), message: "This invitation has already been accepted." });
  if (state === "expired") return res.status(410).json({ success: false, code: "INVITATION_EXPIRED", message: "This invitation has expired. Ask the dealership to resend it." });
  // Identity: req.user.email is the FRESH users.email of the user id inside the verified session token (middleware/auth.js re-reads it on every
  // request; the JWT carries no e-mail claim and a browser-supplied e-mail is never consulted). The invitation is never edited to fit the caller
  // and is NOT consumed by a mismatch, so the right person can still accept it.
  if (!emailsMatch(req.user.email, row.inviteEmail)) {
    logInfo("dealer_team_accept_email_mismatch", { invitation: row.id, user: req.user.id, fingerprint: hash.slice(0, 8) });
    return res.status(403).json({ success: false, code: "INVITATION_EMAIL_MISMATCH", message: "The e-mail address this invitation was sent to does not match the account you are signed in with.", invitedEmailHint: maskEmail(row.inviteEmail) });
  }
  // Team members are personal accounts. A dealer (business) or staff account never becomes a member, and a membership never changes the member's role.
  if (req.user.role !== "user") return res.status(403).json({ success: false, code: "TEAM_MEMBER_MUST_BE_PERSONAL_ACCOUNT", message: "Dealership team members join with a personal account. A dealer owner who also has a personal account can invite it from that account's email." });
  if (String(row.dealer) === String(req.user.id)) return res.status(403).json({ success: false, code: "TEAM_SELF_MEMBERSHIP", message: "A dealer account cannot be a member of its own team." });
  const activeMembership = await findOne("dealer_teams", { dealer: row.dealer, member: req.user.id, status: "active" });
  if (activeMembership) return res.status(409).json({ success: false, code: "INVITATION_ALREADY_ACCEPTED", alreadyMember: true, message: "You are already an active member of this dealer team" });
  // Compare-and-set: the row is claimed only while it is still the same pending invitation (id + status + token hash). Two simultaneous
  // accepts (double click, two tabs, replay) therefore cannot both succeed; the loser is told the invitation was already accepted. The hash is
  // kept on the active row (acceptance only ever claims status "invited") so the spent link can say "already accepted" rather than "not found".
  // A re-hire keeps the previous member id on the row; a different account cannot inherit that person's staff identity.
  if (row.member && String(row.member) !== String(req.user.id)) return res.status(409).json({ success: false, code: "INVITATION_ACCOUNT_MISMATCH", message: "This invitation belongs to a different KAYARD.KE account than the one you are signed in with." });
  const employment = await employmentAvailable();
  const claimPatch = { member: req.user.id, status: "active", inviteExpiresAt: null };
  if (employment) Object.assign(claimPatch, { employmentStatus: row.role === BASIC_ROLE_KEY ? "onboarding" : "active", employmentStartDate: todayDate(), employmentEndDate: null, employmentEndReason: null });
  const claimed = await dbApi.updateMany("dealer_teams", { id: row.id, status: "invited", inviteTokenHash: hash }, claimPatch);
  const updated = Array.isArray(claimed) ? claimed[0] : null;
  if (!updated) {
    const now = await findOne("dealer_teams", { id: row.id });
    if (now && now.status === "active") return res.status(409).json({ success: false, code: "INVITATION_ALREADY_ACCEPTED", alreadyMember: String(now.member || "") === String(req.user.id), message: "This invitation has already been accepted." });
    return res.status(404).json(INVITATION_LINK_NOT_VALID);
  }
  // Staff identity: allocated ON ACCEPTANCE (never for abandoned invitations). Idempotent and race-safe in SQL; a failure leaves the member
  // active with Basic access and tells the dealership so it can set its staff code (the number is then issued on the next attempt).
  let staffNumber = updated.staffNumber ?? null;
  if (employment) {
    try { staffNumber = await allocateStaffNumber(updated.id); }
    catch (err) {
      logError("dealer_team_staff_number_failed", { invitation: updated.id, code: err?.code });
      await notifyDealer(row.dealer, { title: "Staff number not assigned yet", message: `${req.user.name || req.user.email} joined, but no staff number could be issued. Set your dealership staff code on the Team & Employment page.`, type: "warning", data: { invitation: updated.id } });
    }
    await recordEmploymentEvent({ dealerId: row.dealer, teamId: updated.id, type: "accepted", actor: req.user.id, actorLabel: req.user.name, staffNumber, to: { role: row.role } });
  }
  await logAuditEvent({ action: "dealer_team_invitation_accepted", actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: updated.id, targetModel: "DealerTeam", details: { dealerId: row.dealer }, ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
  // Tell the INVITING DEALERSHIP (in-app and e-mail, no token or link secret). Never KAYARD staff. Best-effort: the membership is already real.
  try {
    const dealer = await User.findById(row.dealer);
    const dealerName = dealerPublicName(dealer);
    const roleLabel = ((await resolveRole(row.dealer, row.role)) || {}).label || row.role;
    await notifyDealer(row.dealer, { title: "Team invitation accepted", message: `${req.user.name || req.user.email} accepted your invitation and is now ${String(roleLabel).replace(/_/g, " ")} on your team.`, type: "success", data: { invitation: updated.id, kind: "team_invitation_accepted" } });
    if (dealer?.email) await sendTeamAcceptedEmail(dealer.email, { dealerName, memberName: req.user.name, memberEmail: req.user.email, role: roleLabel });
  } catch (err) { logError("dealer_team_accept_notify_failed", { invitation: updated.id, error: err?.message }); }
  return res.json({ success: true, data: publicTeamRow({ ...updated, staffNumber }) });
}

// ============================================================
// EMPLOYMENT (built on dealer_teams): detail, history, lifecycle actions, business contact, own staff profile, staff code
// ============================================================
const employmentUnavailable = (res) => res.status(503).json({ success: false, code: "EMPLOYMENT_UNAVAILABLE", message: "Employment records need a database update that has not been applied yet.", employmentAvailable: false });
const badInput = (res, err) => res.status(400).json({ success: false, code: err.code || "INVALID_INPUT", message: err.message });

async function loadTargetForManager(req, res) {
  const dealerId = req.dealerId || req.user.id;
  const target = await findOne("dealer_teams", { id: req.params.memberId, dealer: dealerId });
  if (!target) { res.status(404).json({ success: false, message: "Team member not found" }); return null; }
  return { dealerId, target };
}

// Everything a dealership manager may see about ONE employee: business identity, employment, effective permissions, history. No tokens.
export async function getTeamMemberDetail(req, res) {
  const ctx = await loadTargetForManager(req, res); if (!ctx) return;
  const { dealerId, target } = ctx;
  const employment = await employmentAvailable();
  const member = target.member ? await User.findById(target.member) : null;
  const role = (await resolveRole(dealerId, target.role)) || { label: String(target.role).replace(/_/g, " ") };
  const events = employment ? await listEmploymentEvents(dealerId, { teamId: target.id, limit: 100 }) : [];
  return res.json({ success: true, employmentAvailable: employment, data: {
    ...publicTeamRow(target), roleLabel: role.label, accessLevel: accessLevel(target.permissions),
    effectivePermissions: DEALER_TEAM_PERMISSIONS.map((k) => ({ key: k, label: PERMISSION_LABELS[k] || k, granted: target.permissions?.[k] === true })),
    identity: { loginEmail: member?.email || null, invitationEmail: target.inviteEmail, businessEmail: target.businessEmail || null, name: member?.name || null },
    events,
  } });
}

export async function getEmploymentRecords(req, res) {
  const dealerId = req.dealerId || req.user.id;
  if (!(await employmentAvailable())) return employmentUnavailable(res);
  const events = await listEmploymentEvents(dealerId, { limit: 200 });
  return res.json({ success: true, data: { events } });
}

// suspend | reinstate | terminate | resign | archive. Rehire is a new invitation to the same address (POST /team/invite) and keeps the old row.
export async function applyEmploymentAction(req, res) {
  if (!(await employmentAvailable())) return employmentUnavailable(res);
  const ctx = await loadTargetForManager(req, res); if (!ctx) return;
  const { dealerId, target } = ctx;
  const action = String(req.body?.action || "");
  if (String(target.member || "") === String(req.user.id)) return res.status(403).json({ success: false, message: "You cannot change your own employment" });
  const protectedTarget = teamActorMayManage(req, target);
  if (protectedTarget) return TEAM_PROTECTED(res, protectedTarget.code, protectedTarget.message);
  let reason = null;
  try { reason = cleanText(req.body?.reason, 500, "Reason"); } catch (err) { return badInput(res, err); }

  if (action === "archive") {
    // Archive = close the record of someone already gone; access is unaffected (already removed).
    if (target.status !== "removed" || !["terminated", "resigned"].includes(target.employmentStatus)) return res.status(409).json({ success: false, code: "INVALID_EMPLOYMENT_TRANSITION", message: "Only a terminated or resigned record can be archived." });
    const row = await update("dealer_teams", target.id, { employmentStatus: "archived" });
    await recordEmploymentEvent({ dealerId, teamId: target.id, type: "archived", actor: req.user.id, actorLabel: req.actingMember?.name || req.user.name, staffNumber: target.staffNumber ?? null, from: { employmentStatus: target.employmentStatus }, to: { employmentStatus: "archived" }, reason });
    return res.json({ success: true, data: publicTeamRow(row) });
  }
  const rule = ACTION_RESULT[action];
  if (!rule) return res.status(400).json({ success: false, code: "UNKNOWN_EMPLOYMENT_ACTION", message: "Unknown employment action." });
  if (!rule.from.includes(target.status)) return res.status(409).json({ success: false, code: "INVALID_EMPLOYMENT_TRANSITION", message: `A ${target.status} team member cannot be ${action === "resign" ? "recorded as resigned" : action + "d"}.` });
  if (rule.ends && !reason) return res.status(400).json({ success: false, code: "REASON_REQUIRED", message: "Give a short reason for ending employment." });
  if (action === "suspend" && !reasonOrNull(reason)) return REASON_REQUIRED(res, "suspending access");
  const patch = { status: rule.status, employmentStatus: rule.employmentStatus };
  if (rule.ends) Object.assign(patch, { employmentEndDate: todayDate(), employmentEndReason: reason, inviteTokenHash: null, inviteExpiresAt: null });
  const row = await update("dealer_teams", target.id, patch);
  await recordEmploymentEvent({ dealerId, teamId: target.id, type: rule.event, actor: req.user.id, actorLabel: req.actingMember?.name || req.user.name, staffNumber: target.staffNumber ?? null, from: { status: target.status, employmentStatus: target.employmentStatus }, to: { status: rule.status, employmentStatus: rule.employmentStatus }, reason });
  await logAuditEvent({ action: `dealer_team_employment_${action}`, actor: req.user.id, actorRole: req.user.role, actorName: req.user.name, actorEmail: req.user.email, target: row.id, targetModel: "DealerTeam", oldValue: publicTeamRow(target), newValue: publicTeamRow(row), ipAddress: req.ip, userAgent: req.get("user-agent"), requestId: req.id });
  if (target.member) {
    const dn = await dealershipLabel(dealerId);
    await notifyStaffMember(dealerId, target.member, action === "suspend"
      ? { title: "Your access was suspended", message: `Your access to ${dn} has been suspended.` }
      : action === "reinstate"
        ? { title: "Your access was restored", message: `Your access to ${dn} has been restored.` }
        : { title: "Your employment record was updated", message: `Your employment with ${dn} has ended and your access has been removed. Your personal KAYARD.KE account is not affected.` });
  }
  return res.json({ success: true, data: publicTeamRow(row) });
}

// The business contact is a RECORD. It is not a login identity, is never used to authenticate or to deliver invitation links, and
// changing it never changes who the employee is. It is not a provisioned mailbox.
export async function setMemberBusinessEmail(req, res) {
  if (!(await employmentAvailable())) return employmentUnavailable(res);
  const ctx = await loadTargetForManager(req, res); if (!ctx) return;
  const { dealerId, target } = ctx;
  const protectedTarget = teamActorMayManage(req, target);
  if (protectedTarget) return TEAM_PROTECTED(res, protectedTarget.code, protectedTarget.message);
  let next = null;
  try { next = cleanBusinessEmail(req.body?.businessEmail); } catch (err) { return badInput(res, err); }
  const row = await update("dealer_teams", target.id, { businessEmail: next, businessEmailUpdatedAt: new Date().toISOString() });
  await recordEmploymentEvent({ dealerId, teamId: target.id, type: "business_email_changed", actor: req.user.id, actorLabel: req.actingMember?.name || req.user.name, staffNumber: target.staffNumber ?? null, from: { businessEmail: target.businessEmail || null }, to: { businessEmail: next } });
  return res.json({ success: true, data: publicTeamRow(row) });
}

// ---- The employee's OWN staff identity. Needs only an ACTIVE membership (Basic Staff Access is enough) and returns only that membership. ----
export async function getMyStaffProfile(req, res) {
  const org = req.dealerOrg;
  if (!org?.membershipId) return res.status(403).json({ success: false, code: "DEALER_ORG_ACCESS_REQUIRED", message: "Active dealer organization access required" });
  const row = await findOne("dealer_teams", { id: org.membershipId, member: req.user.id, status: "active" });
  if (!row) return res.status(403).json({ success: false, code: "DEALER_ORG_ACCESS_REQUIRED", message: "Active dealer organization access required" });
  const dealer = await User.findById(row.dealer);
  const role = (await resolveRole(row.dealer, row.role)) || { label: String(row.role).replace(/_/g, " ") };
  return res.json({ success: true, employmentAvailable: await employmentAvailable(), data: {
    dealershipName: dealerPublicName(dealer), staffNumber: row.staffNumber ?? null, roleKey: row.role, roleLabel: role.label, accessLevel: accessLevel(row.permissions),
    employmentStatus: row.employmentStatus ?? "active", employmentStartDate: row.employmentStartDate ?? null,
    loginEmail: req.user.email, businessEmail: row.businessEmail ?? null, displayName: row.staffDisplayName ?? null, workPhone: row.workPhone ?? null,
    profileCompleted: Boolean(row.profileCompletedAt), isBasicAccess: row.role === BASIC_ROLE_KEY,
    permissions: DEALER_TEAM_PERMISSIONS.filter((k) => row.permissions?.[k] === true),
  } });
}

export async function updateMyStaffProfile(req, res) {
  if (!(await employmentAvailable())) return employmentUnavailable(res);
  const org = req.dealerOrg;
  const row = org?.membershipId ? await findOne("dealer_teams", { id: org.membershipId, member: req.user.id, status: "active" }) : null;
  if (!row) return res.status(403).json({ success: false, code: "DEALER_ORG_ACCESS_REQUIRED", message: "Active dealer organization access required" });
  let displayName, workPhone;
  try {
    displayName = cleanText(req.body?.displayName, 80, "Display name");
    workPhone = req.body?.workPhone ? formatPhone(String(req.body.workPhone)) : null;
    if (req.body?.workPhone && !workPhone) return res.status(400).json({ success: false, code: "PHONE_INVALID", message: "Enter a valid phone number." });
  } catch (err) { return badInput(res, err); }
  if (!displayName) return res.status(400).json({ success: false, code: "DISPLAY_NAME_REQUIRED", message: "Enter the name the dealership should use for you." });
  // Only the profile fields are writable here: never role, permissions, status, staff number or business e-mail (those are dealer-managed).
  const row2 = await update("dealer_teams", row.id, { staffDisplayName: displayName, workPhone: workPhone || null, profileCompletedAt: row.profileCompletedAt || new Date().toISOString() });
  if (!row.profileCompletedAt) await recordEmploymentEvent({ dealerId: row.dealer, teamId: row.id, type: "profile_completed", actor: req.user.id, actorLabel: displayName, staffNumber: row.staffNumber ?? null });
  return res.json({ success: true, data: { displayName: row2.staffDisplayName ?? displayName, workPhone: row2.workPhone ?? workPhone, profileCompleted: true } });
}

// ---- Dealership staff code (prefix of staff numbers) ----
export async function getStaffCodeSettings(req, res) {
  const dealerId = req.dealerId || req.user.id;
  if (!(await employmentAvailable())) return employmentUnavailable(res);
  return res.json({ success: true, data: await getStaffSettings(dealerId) });
}
export async function putStaffCodeSettings(req, res) {
  if (!isUnrestrictedTeamActor(req)) return TEAM_PROTECTED(res, "TEAM_ROLE_OWNER_ONLY", "Only the dealership owner can set the staff code.");
  if (!(await employmentAvailable())) return employmentUnavailable(res);
  const dealerId = req.dealerId || req.user.id;
  try { const code = await setStaffCode(dealerId, req.body?.staffCode); return res.json({ success: true, data: { staffCode: code, locked: false } }); }
  catch (err) {
    const status = { STAFF_CODE_INVALID: 400, STAFF_CODE_LOCKED: 409, STAFF_CODE_TAKEN: 409 }[err.code] || 500;
    const msg = { STAFF_CODE_INVALID: "Use 2 to 8 letters or digits.", STAFF_CODE_LOCKED: "Staff numbers have already been issued, so the code can no longer change.", STAFF_CODE_TAKEN: "Another dealership already uses that code." }[err.code] || "Could not set the staff code.";
    return res.status(status).json({ success: false, code: err.code || "STAFF_CODE_FAILED", message: msg });
  }
}

// ============================================================
// SUBSCRIPTIONS & BILLING
// ============================================================

export async function getSubscription(req, res) {
  const entitlement = await getDealerEntitlement(req.user.id);
  return res.json({ success: true, subscription: entitlement.subscription, entitlement });
}

// ============================================================
// AI DEALER COPILOT
// ============================================================

export async function askDealerCopilot(req, res) {
  const question = String(req.body?.question || "").trim();
  if (question.length < 3 || question.length > 1000) return res.status(400).json({ success: false, message: "Question must be between 3 and 1000 characters" });
  const dealerId = req.user.id;
  const [listings, leads, escrows, entitlement] = await Promise.all([Car.find({ dealer: dealerId, deletedAt: { $exists: false } }), getDealerLeads(dealerId), Escrow.find({ seller: dealerId, status: "released" }), getDealerEntitlement(dealerId)]);
  const q = question.toLowerCase();
  let answer;
  if (q.includes("listing") || q.includes("inventory")) answer = { type: "inventory", totalListings: listings.length, activeListings: listings.filter(x => ["available","active"].includes(x.status)).length, totalViews: listings.reduce((n,x) => n + Number(x.views || 0), 0) };
  else if (q.includes("lead")) answer = { type: "leads", total: leads.length, open: leads.filter(x => !["sold","lost"].includes(x.stage)).length, hot: leads.filter(x => x.isHot && !["sold","lost"].includes(x.stage)).length };
  else if (q.includes("revenue") || q.includes("sales")) answer = { type: "sales", releasedDeals: escrows.length, revenue: escrows.reduce((n,x) => n + Number(x.sellerAmount || x.amount || 0), 0) };
  else if (q.includes("subscription") || q.includes("plan") || q.includes("limit")) answer = { type: "subscription", subscription: entitlement.subscription, entitlement: entitlement.entitlement };
  else answer = { type: "supported_topics", topics: ["inventory", "leads", "sales/revenue", "subscription/limits"], message: "Ask about one of the supported operational topics; responses are derived from your dealer records." };
  return res.json({ success: true, data: { question, answer, source: "dealer_operational_records", generatedAt: new Date().toISOString() } });
}

// ============================================================
// CUSTOMER DATABASE
// ============================================================


// Customer records are derived from real released escrow deals.
// No lender identity is inferred or advertised by this endpoint.
// for every dealer. "Customer" is honestly derived from this dealer's
// own real, released escrow deals (the same real revenue source
// already used for the dashboard overview), grouped by real buyer -
// there is no separate real "customer" entity anywhere in this
// project's schema.
export async function getCustomers(req, res) {
  try {
    const dealerId = req.user.id;
    const releasedEscrows = await Escrow.find({ seller: dealerId, status: "released" })
      .populate("buyer", "name email phone")
      .populate("car", "title");

    const byBuyer = {};
    for (const e of releasedEscrows) {
      const buyerId = e.buyer?.id;
      if (!buyerId) continue;
      if (!byBuyer[buyerId]) {
        byBuyer[buyerId] = {
          id: buyerId,
          name: e.buyer?.name || "Buyer",
          email: e.buyer?.email,
          phone: e.buyer?.phone,
          vehicles: [],
          totalSpent: 0,
        };
      }
      byBuyer[buyerId].vehicles.push({ title: e.car?.title || "Vehicle", amount: e.sellerAmount || e.amount });
      byBuyer[buyerId].totalSpent += e.sellerAmount || e.amount || 0;
    }

    const items = Object.values(byBuyer);
    res.json({
      success: true,
      data: {
        items,
        stats: {
          total: items.length,
          lifetimeValue: items.reduce((sum, c) => sum + c.totalSpent, 0),
        },
      },
    });
  } catch (err) {
    logError("Error fetching customers:", err);
    res.status(500).json({ success: false, message: "Failed to load customers" });
  }
}

export async function getCustomerTimeline(req, res) {
  try {
    const { customerId } = req.params;
    const dealerId = req.user.id;
    const escrows = await Escrow.find({ seller: dealerId, buyer: customerId })
      .populate("car", "title")
      .sort({ createdAt: -1 });

    const events = escrows.map((e) => ({
      type: "purchase",
      title: `Deal ${e.status}`,
      description: e.car?.title || "Vehicle",
      date: e.createdAt,
      amount: e.amount,
    }));

    res.json({ success: true, data: { customerId, events } });
  } catch (err) {
    logError("Error fetching customer timeline:", err);
    res.status(500).json({ success: false, message: "Failed to load customer history" });
  }
}

// ============================================================
// AUCTION MANAGEMENT
// ============================================================

export async function getAuctionInventory(req, res) {
  try {
    const dealerId = req.user.id;
    const cars = await Car.find({ dealer: dealerId, deletedAt: { $exists: false }, auctionStatus: { $ne: "none" } }).sort({ auctionEnd: 1 });
    const items = cars.map((car) => {
      const end = car.auctionEnd ? new Date(car.auctionEnd) : null;
      let status = car.auctionStatus || "none";
      if (status === "live" && end && end <= new Date()) status = "ended";
      return {
        id: car.id,
        title: car.title,
        startingBid: Number(car.startingBid || 0),
        reservePrice: Number(car.reservePrice || 0),
        currentBid: Number(car.currentBid || 0),
        bidsCount: Number(car.bidsCount || 0),
        auctionEnd: car.auctionEnd || null,
        status,
        views: Number(car.views || 0),
      };
    });
    const live = items.filter((item) => item.status === "live").length;
    const upcoming = items.filter((item) => item.status === "upcoming").length;
    const ended = items.filter((item) => item.status === "ended").length;
    const totalRevenue = items.filter((item) => item.status === "ended").reduce((sum, item) => sum + item.currentBid, 0);
    res.json({ success: true, data: { items, stats: { total: items.length, live, upcoming, ended, totalRevenue } } });
  } catch (err) {
    logError("Error fetching dealer auctions:", err);
    res.status(500).json({ success: false, message: "Failed to load auctions" });
  }
}

// ============================================================
// FINANCE CENTER
// ============================================================

export async function getFinanceApplications(req, res) {
  const applications = await findAll("loan_applications", { filters: { dealer: req.user.id }, orderBy: "createdAt", ascending: false, limit: 100 });
  const stats = { total: applications.length, submitted: 0, under_review: 0, approved: 0, declined: 0, disbursed: 0 };
  for (const application of applications) if (stats[application.status] !== undefined) stats[application.status] += 1;
  // Phase 12 fix: `loan_applications` rows only carry raw `vehicle`/`applicant`
  // UUIDs (see supabase/migrations/20260908043000_dealer_platform_domain_end_to_end.sql),
  // no join. The dashboard's Finance tab needs a human-readable vehicle title
  // and applicant name, not a bare UUID, so resolve both the same way
  // getInspectionOrders already resolves vehicle titles for this dealer.
  const vehicleIds = [...new Set(applications.map((a) => a.vehicle).filter(Boolean))];
  const applicantIds = [...new Set(applications.map((a) => a.applicant).filter(Boolean))];
  const [cars, applicants] = await Promise.all([
    vehicleIds.length ? Car.find({ id: { $in: vehicleIds } }) : [],
    applicantIds.length ? User.find({ id: { $in: applicantIds } }) : [],
  ]);
  const items = applications.map((application) => ({
    ...application,
    vehicle: cars.find((car) => car.id === application.vehicle)?.title || "Vehicle",
    applicantName: applicants.find((person) => person.id === application.applicant)?.name || "Buyer",
  }));
  return res.json({ success: true, data: { items, stats, source: "loan_applications" } });
}

// ============================================================
// INSPECTION CENTER
// ============================================================

export async function getInspectionOrders(req, res) {
  try {
    const dealerId = req.user.id;
    const cars = await Car.find({ dealer: dealerId, deletedAt: { $exists: false } });
    const carIds = cars.map((car) => car.id);
    if (!carIds.length) {
      return res.json({ success: true, data: { items: [], stats: { total: 0, completed: 0, inProgress: 0, scheduled: 0 } } });
    }
    const inspections = await InspectionOrder.find({ car: { $in: carIds } }).sort({ createdAt: -1 });
    // PRIVACY: the sellers' view is deliberately minimal. `notes` holds the BUYER's request details
    // (phone, location, fee) and the report belongs to the requester, so neither is exposed here.
    // A seller learns only that an inspection of their vehicle exists, its stage and its dates.
    const items = inspections.map((inspection) => ({
      id: inspection.id,
      vehicleId: inspection.car,
      vehicle: cars.find((car) => car.id === inspection.car)?.title || "Vehicle",
      status: inspection.status,
      scheduledAt: inspection.scheduledAt || null,
      completedAt: inspection.completedAt || null,
      createdAt: inspection.createdAt,
    }));
    res.json({
      success: true,
      data: {
        items,
        stats: {
          total: items.length,
          completed: items.filter((item) => item.status === "completed").length,
          inProgress: items.filter((item) => ["in_progress", "in-progress", "started"].includes(item.status)).length,
          scheduled: items.filter((item) => ["requested", "booked", "scheduled"].includes(item.status)).length,
        },
      },
    });
  } catch (err) {
    logError("Error fetching dealer inspections:", err);
    res.status(500).json({ success: false, message: "Failed to load inspections" });
  }
}

// ============================================================
// REPUTATION MANAGEMENT
// ============================================================

export async function getReputation(req, res) {
  try {
    const result = await listDealerReviews(req.user.id, { page: 1, limit: 10 });
    res.json({ success: true, data: { overall: { rating: result.averageRating || null, totalReviews: result.total }, recentReviews: result.reviews.map((r) => ({ id: r.id, name: r.user?.name || "Buyer", rating: Number(r.rating), text: r.comment || null, vehicle: r.car?.title || null, date: r.createdAt || null, status: r.status })) } });
  } catch (err) {
    logError("Error fetching dealer reputation:", err);
    res.status(500).json({ success: false, message: "Failed to load dealer reputation" });
  }
}

