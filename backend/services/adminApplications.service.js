// CORE PLATFORM (Stage E, revised): ONE administrative view of every registration that needs a decision.
//
// KAYARD.KE has three separate approval pipelines, each with its own table, state machine and screen:
//   dealers                -> dealer_verifications (+ dealers, users.status)       pending/approved/rejected/suspended
//   inspection businesses  -> inspection_providers (lifecycle_stage)               REGISTERED ... ACTIVE/SUSPENDED/INACTIVE
//   garage businesses      -> inspection_providers (business_type = garage_business)
// A dealer who has registered but not yet submitted documents had NO dealer_verifications row, so the "Dealer Verifications" queue
// (which lists that table) did not show them at all, and no screen showed inspection / garage business applications next to dealers.
// This service reads the three authoritative tables and normalises them for display. It never decides anything and never writes:
// decisions are made through the existing, already-audited endpoints, and each row says which of those the caller may use.
//
// Personal accounts are deliberately NOT listed: the owner decision is that personal accounts are free with no manual approval.
import { getSupabase } from "../utils/supabase.js";
import { mayDecide, mayReviewDealerApplications } from "./onboardingPolicy.service.js";

export const APPLICATION_KINDS = Object.freeze(["dealer", "inspection_company", "garage_business"]);
export const APPLICATION_STATUSES = Object.freeze(["registered", "pending", "info_requested", "approved", "rejected", "suspended"]);
const SCAN_LIMIT = 2000; // the whole population is scanned and filtered here; documented limit, surfaced as `truncated`

const sb = () => getSupabase();
const must = ({ data, error }) => { if (error) throw error; return data; };
const norm = (v) => String(v ?? "").trim().toLowerCase();

/** dealer_verifications.verification_status + info flag + whether a verification row exists -> one display status. */
export function dealerDisplayStatus({ userStatus, userAccessState, isBanned, deactivatedAt, deletedAt, verification, dealerProfile }) {
  if (["suspended", "banned", "deactivated", "deleted"].includes(String(userStatus || "").toLowerCase()) || String(userAccessState || "active").toLowerCase() !== "active" || isBanned === true || deactivatedAt || deletedAt || dealerProfile?.is_suspended === true) return "suspended";
  if (!verification) {
    if (userStatus === "rejected") return "rejected";
    // Do not display a legacy `users.status=approved` projection as approved when the actual dealer profile is not approved.
    // This makes legacy/incomplete accounts visible to administrators as registered and prevents an approval-state mismatch.
    if (userStatus === "approved" && dealerProfile?.approved === true) return "approved";
    return "registered";
  }
  if (dealerProfile?.is_suspended === true || verification.verification_status === "suspended") return "suspended";
  if (verification.verification_status === "pending") return verification.info_requested_at ? "info_requested" : "pending";
  return verification.verification_status; // approved | rejected | suspended
}

/** inspection_providers.lifecycle_stage -> display status. UNDER_REVIEW with an outstanding request is "info_requested". */
export function providerDisplayStatus(p) {
  switch (p.lifecycle_stage) {
    case "ACTIVE": case "VERIFIED": return "approved";
    case "SUSPENDED": return "suspended";
    case "INACTIVE": return p.rejection_reason ? "rejected" : "suspended";
    case "UNDER_REVIEW": return p.info_requested ? "info_requested" : "pending";
    case "CREDENTIALS_SUBMITTED": return "pending";
    default: return "registered"; // REGISTERED / PROFILE_COMPLETED: registered, not yet submitted for review
  }
}

/** What THIS caller may do to THIS row. Mirrors the server rules of the endpoints that actually perform the action. */
export function allowedActionsFor({ kind, status, caller, policy, hasVerification }) {
  const actions = [];
  const isAdmin = caller?.role === "admin" || caller?.role === "superadmin";
  if (!isAdmin) return actions;
  if (kind === "dealer") {
    // Dealer decisions are subject to the owner's decision-authority setting (owner_only | admins).
    const decide = mayDecide(caller, "dealer", policy);
    // Reviewing (asking for more information) belongs to every admin; approve/reject belong to the designated approval authority.
    if (hasVerification && decide) {
      if (status === "pending" || status === "info_requested") actions.push("approve", "reject");
      if (status === "rejected") actions.push("approve");
    }
    if (hasVerification && status === "pending" && mayReviewDealerApplications(caller)) actions.push("request_info");
    // Suspension: only a super admin suspends/reinstates directly; admin staff submit a request (existing workflow).
    if (hasVerification && status === "approved") actions.push(caller.role === "superadmin" ? "suspend" : "request_suspension");
    if (hasVerification && status === "suspended") actions.push(caller.role === "superadmin" ? "reinstate" : "request_reinstatement");
  } else {
    // Provider network governance is administrator-only (no owner-only setting applies).
    if (status === "pending" || status === "info_requested") actions.push("approve", "reject");
    if (status === "pending") actions.push("request_info");
    if (status === "approved") actions.push("suspend");
    if (status === "suspended") actions.push("reinstate");
  }
  return actions;
}

async function loadDealers() {
  const users = must(await sb().from("users")
    .select("id,name,email,phone,status,access_state,is_banned,deactivated_at,deleted_at,email_verified,created_at,business_name,location")
    .eq("role", "dealer").order("created_at", { ascending: false }).limit(SCAN_LIMIT));
  if (!users.length) return { rows: [], truncated: false };
  const ids = users.map((u) => u.id);
  const [dealers, verifications] = await Promise.all([
    sb().from("dealers").select('id,"user",business_name,location,approved,is_suspended').in("user", ids).then(must),
    sb().from("dealer_verifications").select('id,"user",verification_status,documents,submitted_at,rejection_reason,suspension_reason,reviewed_at,reviewed_by,info_requested_at,info_request_message').in("user", ids).then(must),
  ]);
  const dealerBy = new Map(dealers.map((d) => [String(d.user), d]));
  const verBy = new Map(verifications.map((v) => [String(v.user), v]));
  return {
    truncated: users.length >= SCAN_LIMIT,
    rows: users.map((u) => {
      const d = dealerBy.get(String(u.id)); const v = verBy.get(String(u.id));
      return {
        kind: "dealer", id: String(u.id), verificationId: v?.id || null, applicantUserId: u.id,
        applicantName: u.name, email: u.email, phone: u.phone || null, emailVerified: u.email_verified === true,
        businessName: d?.business_name || u.business_name || null, location: d?.location || u.location || null,
        status: dealerDisplayStatus({ userStatus: u.status, userAccessState: u.access_state, isBanned: u.is_banned, deactivatedAt: u.deactivated_at, deletedAt: u.deleted_at, verification: v, dealerProfile: d }),
        registeredAt: u.created_at, submittedAt: v?.submitted_at || null,
        documentsSubmitted: Boolean(v),
        outstanding: [!v && "Application not submitted", u.email_verified !== true && "Email not verified"].filter(Boolean),
        infoRequest: v?.info_requested_at ? { at: v.info_requested_at, message: v.info_request_message } : null,
        reason: v?.rejection_reason || v?.suspension_reason || null,
        source: "self_registration", // dealers are created only through POST /auth/register (no admin-side dealer creation exists)
        _hasVerification: Boolean(v),
      };
    }),
  };
}

async function loadProviders() {
  const rows = must(await sb().from("inspection_providers")
    .select("id,user_id,company_name,business_type,email,phone,county,town,lifecycle_stage,status,verification_status,info_requested,info_requested_at,rejection_reason,suspended_reason,reviewed_at,created_at")
    .order("created_at", { ascending: false }).limit(SCAN_LIMIT));
  if (!rows.length) return { rows: [], truncated: false };
  const owners = must(await sb().from("users").select("id,name,email,phone,email_verified").in("id", [...new Set(rows.map((r) => r.user_id).filter(Boolean))]));
  const ownerBy = new Map(owners.map((o) => [String(o.id), o]));
  return {
    truncated: rows.length >= SCAN_LIMIT,
    rows: rows.map((p) => {
      const o = ownerBy.get(String(p.user_id)) || {};
      const kind = p.business_type === "garage_business" ? "garage_business" : "inspection_company";
      return {
        kind, id: String(p.id), verificationId: null, applicantUserId: p.user_id || null,
        applicantName: o.name || null, email: o.email || p.email || null, phone: o.phone || p.phone || null, emailVerified: o.email_verified === true,
        businessName: p.company_name, location: [p.town, p.county].filter(Boolean).join(", ") || null,
        status: providerDisplayStatus(p),
        registeredAt: p.created_at, submittedAt: p.reviewed_at || null,
        documentsSubmitted: ["CREDENTIALS_SUBMITTED", "UNDER_REVIEW", "VERIFIED", "ACTIVE", "SUSPENDED", "INACTIVE"].includes(p.lifecycle_stage),
        outstanding: [["REGISTERED", "PROFILE_COMPLETED"].includes(p.lifecycle_stage) && "Business not yet submitted for review", p.info_requested && "Information requested from applicant"].filter(Boolean),
        infoRequest: p.info_requested ? { at: p.info_requested_at, message: p.info_requested } : null,
        reason: p.rejection_reason || p.suspended_reason || null,
        source: "self_registration", // POST /inspection-marketplace/providers/register by the owner's own account
        lifecycleStage: p.lifecycle_stage,
        _hasVerification: true,
      };
    }),
  };
}

const matchesSearch = (r, q) => !q || [r.applicantName, r.email, r.businessName, r.phone].some((v) => norm(v).includes(q));

export async function listApplications({ caller, policy, kind, status, source, q, page = 1, limit = 20 } = {}) {
  if (kind && kind !== "all" && !APPLICATION_KINDS.includes(kind)) throw Object.assign(new Error("Unsupported application type"), { statusCode: 400 });
  if (status && status !== "all" && !APPLICATION_STATUSES.includes(status)) throw Object.assign(new Error("Unsupported application status"), { statusCode: 400 });
  if (source && source !== "all" && source !== "self_registration") throw Object.assign(new Error("Unsupported application source"), { statusCode: 400 });
  // Inspecting dealer applications needs the dealer_application_review permission (owner decision 2).
  const wantDealer = (!kind || kind === "all" || kind === "dealer") && mayReviewDealerApplications(caller);
  const wantProvider = !kind || kind === "all" || kind === "inspection_company" || kind === "garage_business";
  const [dealers, providers] = await Promise.all([wantDealer ? loadDealers() : { rows: [], truncated: false }, wantProvider ? loadProviders() : { rows: [], truncated: false }]);
  const all = [...dealers.rows, ...providers.rows].filter((r) => (!kind || kind === "all" || r.kind === kind));
  const needle = norm(q);
  const filtered = all.filter((r) => (!status || status === "all" || r.status === status) && matchesSearch(r, needle));
  // Counts ignore the status filter (so tabs can show totals) but honour type + search.
  const base = all.filter((r) => matchesSearch(r, needle));
  const counts = { all: base.length, ...Object.fromEntries(APPLICATION_STATUSES.map((s) => [s, base.filter((r) => r.status === s).length])) };
  const byKind = Object.fromEntries(APPLICATION_KINDS.map((k) => [k, all.filter((r) => r.kind === k).length]));
  filtered.sort((a, b) => String(b.registeredAt).localeCompare(String(a.registeredAt)));
  const p = Math.max(1, Number(page) || 1); const l = Math.min(100, Math.max(1, Number(limit) || 20));
  const items = filtered.slice((p - 1) * l, p * l).map(({ _hasVerification, ...r }) => ({
    ...r, actions: allowedActionsFor({ kind: r.kind, status: r.status, caller, policy, hasVerification: _hasVerification }),
  }));
  return {
    items, counts, byKind, truncated: dealers.truncated || providers.truncated,
    pagination: { page: p, limit: l, total: filtered.length, pages: Math.ceil(filtered.length / l) },
  };
}

/** One application with its decision history (audit_logs for dealers, inspection_status_history for providers). */
export async function getApplication({ caller, policy, kind, id }) {
  if (!APPLICATION_KINDS.includes(kind)) throw Object.assign(new Error("Unsupported application type"), { statusCode: 400 });
  if (kind === "dealer" && !mayReviewDealerApplications(caller)) throw Object.assign(new Error("You have not been granted permission to review dealer applications."), { statusCode: 403 });
  const loader = kind === "dealer" ? loadDealers : loadProviders;
  const { rows } = await loader();
  const row = rows.find((r) => r.kind === kind && r.id === String(id));
  if (!row) throw Object.assign(new Error("Application not found"), { statusCode: 404 });
  let history = [];
  if (kind === "dealer" && row.verificationId) {
    const logs = must(await sb().from("audit_logs").select("action,actor_id,actor_name,actor_role,details,created_at").eq("entity_id", row.verificationId).order("created_at", { ascending: false }).limit(100));
    history = logs.map((h) => ({ at: h.created_at, action: h.action, actor: h.actor_name || h.actor_id || null, actorRole: h.actor_role || null, note: h.details?.adminNotes || h.details?.rejectionReason || h.details?.message || h.details?.suspensionReason || null }));
  } else if (kind !== "dealer") {
    const logs = must(await sb().from("inspection_status_history").select("*").eq("entity_id", row.id).order("created_at", { ascending: false }).limit(100));
    history = logs.map((h) => ({ at: h.created_at, action: `${h.from_status || h.from_stage || ""} → ${h.to_status || h.to_stage || ""}`.trim(), actor: h.actor_id || null, note: h.note || h.reason || null }));
  }
  const { _hasVerification, ...rest } = row;
  return { ...rest, actions: allowedActionsFor({ kind, status: row.status, caller, policy, hasVerification: _hasVerification }), history };
}
