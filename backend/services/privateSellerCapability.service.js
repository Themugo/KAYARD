// ============================================================
//  PRIVATE SELLER ACCESS — policy-controlled personal-account capability.
//  Default launch policy is free/open with no seller application or approval. When the administrator enables approval,
//  public.private_seller_capabilities becomes authoritative. Suspension/revocation remain enforceable in either mode.
//  Never touches dealers / dealer_verifications / dealer_teams, never changes users.role or users.status, never creates users.
// ============================================================
import { getSupabase } from "../utils/supabase.js";
import { STAFF_ROLES } from "../config/roles.js";
import { getOnboardingPolicy } from "./onboardingPolicy.service.js";

const TABLE = "private_seller_capabilities";
const EVENTS_TABLE = "private_seller_listing_visibility_events";
export const SELLER_STATUSES = ["pending", "approved", "rejected", "suspended", "revoked"];
// Valid admin transitions (from -> allowed decisions). Applicant transitions: none -> pending, rejected -> pending.
const DECISIONS = {
  approve: { to: "approved", from: ["pending", "suspended", "revoked", "rejected"] },
  reject: { to: "rejected", from: ["pending"] },
  suspend: { to: "suspended", from: ["approved"] },
  revoke: { to: "revoked", from: ["approved", "suspended"] },
};
export const DECISION_NAMES = Object.keys(DECISIONS);

const err = (status, code, message) => Object.assign(new Error(message), { status, code });
const map = (r) => r && ({
  userId: r.user_id, status: r.status, contactPhone: r.contact_phone ?? null, intendedUse: r.intended_use ?? null, source: r.source,
  submittedAt: r.submitted_at, reviewedAt: r.reviewed_at ?? null, reviewReason: r.review_reason ?? null,
});

const isMissingCapabilityTable = (error) =>
  ["42P01", "PGRST205", "PGRST204"].includes(String(error?.code || ""))
  || /could not find the table .*private_seller_capabilities.*schema cache|relation .*private_seller_capabilities.* does not exist/i.test(String(error?.message || ""));

export const getCapabilityRow = async (userId) => {
  const { data, error } = await getSupabase().from(TABLE).select("*").eq("user_id", userId).maybeSingle();
  // The free/no-approval policy must not depend on the optional review table being deployed.
  // Only a confirmed missing-table error is treated as absent; outages and other schema errors still fail closed.
  if (error && isMissingCapabilityTable(error)) return null;
  if (error) throw error;
  return data || null;
};

/** Effective private-seller state for a user ({id, role, status}). Returns { status, source } where status is
 *  none | pending | approved | rejected | suspended | revoked | not_applicable. */
export const resolveSellerState = async (user) => {
  if (!user) return { status: "none", source: "none" };
  if (user.role === "dealer" || STAFF_ROLES.includes(user.role)) return { status: "not_applicable", source: "role" };
  // Selling is a capability of the Personal Account (role user) only. A retired or unknown role (individual_seller, broker, buyer ...) fails closed:
  // it must never inherit "approved" from the free-selling policy default.
  if (user.role !== "user") return { status: "not_applicable", source: "role" };

  const policyResult = await getOnboardingPolicy();
  const approvalRequired = policyResult.policy.privateSellerApprovalMode === "required";
  const row = await getCapabilityRow(user.id ?? user._id);

  // Suspension/revocation remain enforceable safety controls even while routine seller approval is disabled.
  if (row && ["suspended", "revoked"].includes(row.status)) {
    return { status: row.status, source: "capability", application: map(row) };
  }
  if (!approvalRequired) {
    return { status: "approved", source: "policy_default", application: map(row) };
  }

  if (row) return { status: row.status, source: row.source === "legacy_backfill" ? "legacy_backfill" : "capability", application: map(row) };

  return { status: "none", source: "none" };
};

export const getMySellerCapability = async (user) => {
  const policy = await getOnboardingPolicy();
  const state = await resolveSellerState(user);
  const row = ["none", "not_applicable"].includes(state.status) ? null : await getCapabilityRow(user.id ?? user._id);
  return {
    status: state.status, source: state.source, application: state.application || map(row),
    canApply: policy.policy.privateSellerApprovalMode === "required" && user.role === "user" && (state.status === "none" || state.status === "rejected"),
    canList: state.status === "approved" && policy.policy.privateSellerPackageMode === "free",
    approvalRequired: policy.policy.privateSellerApprovalMode === "required",
    packageMode: policy.policy.privateSellerPackageMode,
  };
};

const PHONE_RE = /^\+?[0-9]{9,15}$/;
export const submitApplication = async ({ user, contactPhone, intendedUse }) => {
  const onboarding = await getOnboardingPolicy();
  if (onboarding.policy.privateSellerApprovalMode !== "required") {
    throw err(409, "SELLER_APPROVAL_NOT_REQUIRED", "Private selling is open. No application or administrator approval is required.");
  }
  if (onboarding.policy.privateSellerPackageMode !== "free") {
    throw err(503, "SELLER_PACKAGE_CONFIGURATION_INCOMPLETE", "Paid seller packages are not available until package checkout is configured.");
  }
  if (user.role !== "user") throw err(403, "SELLER_APPLICATION_NOT_ALLOWED", "Only personal buyer accounts can apply for private-seller access.");
  if (user.emailVerified !== true) throw err(403, "EMAIL_VERIFICATION_REQUIRED", "Please verify your email address before applying to sell.");
  const phone = String(contactPhone || "").replace(/[\s-]/g, "");
  if (!PHONE_RE.test(phone)) throw err(400, "INVALID_PHONE", "A valid contact phone number is required.");
  const note = intendedUse == null ? null : String(intendedUse).trim().slice(0, 500) || null;
  const sb = getSupabase();
  const existing = await getCapabilityRow(user.id);
  if (existing && existing.status !== "rejected") throw err(409, "SELLER_APPLICATION_EXISTS", `A private-seller application already exists (status: ${existing.status}).`);
  const now = new Date().toISOString();
  if (!existing) {
    const { data, error } = await sb.from(TABLE).insert({ user_id: user.id, status: "pending", contact_phone: phone, intended_use: note, source: "application", submitted_at: now }).select("*").single();
    // The primary key makes a concurrent double-submit fail closed instead of creating a second application.
    if (error) { if (error.code === "23505") throw err(409, "SELLER_APPLICATION_EXISTS", "A private-seller application already exists."); throw error; }
    return map(data);
  }
  // Re-application after rejection: only from 'rejected', guarded in the WHERE so a concurrent change cannot be overwritten.
  const { data, error } = await sb.from(TABLE).update({ status: "pending", contact_phone: phone, intended_use: note, submitted_at: now, reviewed_by: null, reviewed_at: null, review_reason: null, updated_at: now })
    .eq("user_id", user.id).eq("status", "rejected").select("*").maybeSingle();
  if (error) throw error;
  if (!data) throw err(409, "SELLER_APPLICATION_EXISTS", "A private-seller application already exists.");
  return map(data);
};

export const decideApplication = async ({ targetUserId, decision, reason, adminId }) => {
  const rule = DECISIONS[decision];
  if (!rule) throw err(400, "INVALID_DECISION", "Unknown decision.");
  const row = await getCapabilityRow(targetUserId);
  if (!row) throw err(404, "SELLER_APPLICATION_NOT_FOUND", "No private-seller application exists for this user.");
  if (!rule.from.includes(row.status)) throw err(409, "INVALID_TRANSITION", `Cannot ${decision} an application that is ${row.status}.`);
  if (["reject", "suspend", "revoke"].includes(decision) && !String(reason || "").trim()) throw err(400, "REASON_REQUIRED", "A reason is required for this decision.");
  const now = new Date().toISOString();
  const { data, error } = await getSupabase().from(TABLE).update({ status: rule.to, reviewed_by: adminId, reviewed_at: now, review_reason: reason ? String(reason).slice(0, 500) : null, updated_at: now })
    .eq("user_id", targetUserId).eq("status", row.status).select("*").maybeSingle();
  if (error) throw error;
  if (!data) throw err(409, "INVALID_TRANSITION", "The application changed while it was being reviewed; reload and retry.");
  // The database visibility trigger hides/restores eligible public listings atomically with the capability
  // transition above (same statement, same transaction). Phase 13F: report the outcome truthfully. Cache invalidation
  // runs in strict mode so a Redis failure is surfaced to the administrator instead of being swallowed; the decision
  // itself is NOT undone because the database (and every public read path's status filter) is authoritative.
  const visibilityChanged = (["suspended", "revoked"].includes(data.status) && row.status !== data.status)
    || (data.status === "approved" && ["suspended", "revoked"].includes(row.status));
  const visibility = { changed: visibilityChanged, cacheInvalidated: null, listingsHiddenByPolicy: null };
  if (visibilityChanged) {
    try {
      const { invalidatePublicListingCaches } = await import("../utils/publicListingCache.js");
      await invalidatePublicListingCaches({ strict: true });
      visibility.cacheInvalidated = true;
    } catch (cacheError) {
      visibility.cacheInvalidated = false;
      console.error("Private-seller listing cache invalidation failed", cacheError?.message || cacheError);
    }
    try {
      const { count, error: countError } = await getSupabase().from(EVENTS_TABLE).select("car_id", { count: "exact", head: true }).eq("seller_user_id", targetUserId).is("restored_at", null);
      if (!countError) visibility.listingsHiddenByPolicy = count ?? 0;
    } catch { /* informational only */ }
  }
  return { before: row.status, after: data.status, application: map(data), visibility };
};

export const listApplications = async ({ status, limit = 50 } = {}) => {
  let q = getSupabase().from(TABLE).select("*").order("submitted_at", { ascending: false }).limit(Math.min(Number(limit) || 50, 200));
  if (status && SELLER_STATUSES.includes(status)) q = q.eq("status", status);
  const { data, error } = await q;
  // The historical-application table is optional (the free/no-approval policy does not need it). A confirmed missing table is an
  // honestly EMPTY historical set, not a server error; any other database failure still propagates and fails closed.
  if (error && isMissingCapabilityTable(error)) return [];
  if (error) throw error;
  return (data || []).map(map);
};

const PERSONAL_ROLES = ["user"];
const clean = (v) => String(v ?? "").replace(/[%,()*\\]/g, " ").trim().slice(0, 80);

/** Personal accounts (one unified identity: buy + sell) for staff review. Does NOT depend on historical applications.
 *  Reports account type, account status, email verification, listing count and, separately, any historical application record. */
export const listPersonalAccounts = async ({ q, state = "all", verified, page = 1, limit = 25 } = {}) => {
  const sb = getSupabase();
  const pageNo = Math.max(1, Number.parseInt(page, 10) || 1);
  const size = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 25));
  let query = sb.from("users")
    .select("id,name,email,role,status,email_verified,is_banned,phone,created_at", { count: "exact" })
    .in("role", PERSONAL_ROLES)
    .order("created_at", { ascending: false })
    .range((pageNo - 1) * size, pageNo * size - 1);
  const term = clean(q);
  if (term) query = query.or(`name.ilike.%${term}%,email.ilike.%${term}%`);
  if (state === "restricted") query = query.eq("is_banned", true);
  else if (state === "active") query = query.or("is_banned.is.null,is_banned.eq.false");
  if (verified === "true" || verified === true) query = query.eq("email_verified", true);
  else if (verified === "false" || verified === false) query = query.or("email_verified.is.null,email_verified.eq.false");
  const { data: users, error, count } = await query;
  if (error) throw error;
  const rows = users || [];
  const ids = rows.map((u) => u.id);
  const listings = new Map();
  const apps = new Map();
  if (ids.length) {
    const { data: cars, error: carsError } = await sb.from("cars").select("dealer_id,status").in("dealer_id", ids).limit(5000);
    if (carsError) throw carsError;
    for (const c of cars || []) { const e = listings.get(c.dealer_id) || { total: 0, published: 0 }; e.total += 1; if (c.status === "available") e.published += 1; listings.set(c.dealer_id, e); }
    const { data: capRows, error: capError } = await sb.from(TABLE).select("*").in("user_id", ids);
    if (capError && !isMissingCapabilityTable(capError)) throw capError;
    for (const r of capRows || []) apps.set(r.user_id, map(r));
  }
  return {
    accounts: rows.map((u) => ({
      id: u.id, name: u.name || null, email: u.email || null, phone: u.phone || null, createdAt: u.created_at || null,
      accountType: "personal",
      accountState: u.is_banned ? "restricted" : "active",
      emailVerified: u.email_verified === true,
      // Legacy users.status of an old individual_seller is a historical value, not a current approval gate.
      legacyRecordStatus: null,
      listings: listings.get(u.id) || { total: 0, published: 0 },
      historicalApplication: apps.get(u.id) || null,
    })),
    page: pageNo, limit: size, total: count ?? rows.length,
  };
};

/** Keeps the capability row in step when the LEGACY admin approval endpoint approves an individual_seller.
 *  Only a pending/rejected row is moved to approved. A suspended/revoked row is deliberately NOT reinstated here (reinstatement
 *  restores hidden listings and must go through the review workflow); the returned status lets the caller report that truthfully.
 *  Phase 13F: database errors now propagate (they were silently ignored) and the reviewing administrator is recorded. */
export const syncLegacyApproval = async (userId, adminId = null) => {
  const row = await getCapabilityRow(userId);
  if (!row) return { synced: false, status: null };
  if (row.status === "approved") return { synced: false, status: "approved" };
  if (!["pending", "rejected"].includes(row.status)) return { synced: false, status: row.status };
  const now = new Date().toISOString();
  const { data, error } = await getSupabase().from(TABLE)
    .update({ status: "approved", reviewed_by: adminId, reviewed_at: now, updated_at: now })
    .eq("user_id", userId).in("status", ["pending", "rejected"]).select("status");
  if (error) throw error;
  return { synced: (data || []).length > 0, status: (data || [])[0]?.status || row.status };
};
