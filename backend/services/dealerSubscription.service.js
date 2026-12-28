import crypto from "node:crypto";
import { AppError } from "../utils/AppError.js";
import { getSupabase } from "../utils/supabase.js";
import { findById } from "../db/index.js";
import Car from "../models/Car.js";
import { getDealerListingPolicy } from "./dealerListingPolicy.service.js";
import { logError } from "../infrastructure/logging/index.js";
import { emitCommunication, COMMUNICATION_EVENTS } from "./communicationEvents.service.js";

const normalizePlan = (plan) => ({
  id: String(plan?.id || "").trim(),
  name: String(plan?.name || plan?.id || "").trim(),
  price: Number(plan?.price ?? plan?.priceMonthly ?? 0),
  listingMax: Number(plan?.listingMax ?? plan?.limit ?? 0),
  durationDays: Number(plan?.durationDays || 30),
  features: Array.isArray(plan?.features) ? [...new Set(plan.features.map(String))] : [],
  contactSales: Boolean(plan?.contactSales || Number(plan?.price ?? plan?.priceMonthly ?? 0) <= 0),
  badge: plan?.badge || undefined,
  description: plan?.description || undefined,
});

const validPlan = (p) => p.id && p.name && Number.isFinite(p.price) && p.price >= 0 &&
  Number.isInteger(p.listingMax) && p.listingMax >= 0 &&
  Number.isInteger(p.durationDays) && p.durationDays > 0 && p.durationDays <= 3660;

export async function getDealerPlans() {
  const sb = getSupabase();
  const { data, error } = await sb.from("platform_config").select("packages").limit(1);
  if (error) throw error;
  const configured = Array.isArray(data?.[0]?.packages)
    ? data[0].packages.map(normalizePlan).filter(validPlan)
    : [];
  if (!configured.length) throw new Error("Dealer subscription plan catalogue is not configured");
  return configured;
}

export async function getDealerSubscription(dealerId) {
  const sb = getSupabase();
  const { data, error } = await sb.from("dealer_subscriptions")
    .select("*")
    .eq("dealer", dealerId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;

  const now = Date.now();
  const rows = data || [];
  const active = rows.find((row) => row.status === "active" && (!row.expires_at || new Date(row.expires_at).getTime() > now));
  if (active) return { ...active, effective_status: "active" };
  const cancellable = rows.find((row) => row.status === "cancelled" && (!row.expires_at || new Date(row.expires_at).getTime() > now));
  if (cancellable) return { ...cancellable, effective_status: "cancelled" };
  const latest = rows[0] || null;
  if (!latest) return null;
  const effectiveStatus = ["active", "cancelled"].includes(latest.status) && latest.expires_at && !(new Date(latest.expires_at).getTime() > now)
    ? "expired" : latest.status;
  return { ...latest, effective_status: effectiveStatus };
}

export async function getDealerEntitlement(dealerId, policySnapshot = null) {
  const policy = policySnapshot || await getDealerListingPolicy();
  const [subscription, user] = await Promise.all([
    getDealerSubscription(dealerId).catch((error) => {
      if (policy.subscriptionRequired) throw error;
      // In free mode a commercial subsystem outage must not prevent an approved dealer from listing.
      logError("Dealer subscription lookup unavailable in free mode", { code: "DEALER_SUBSCRIPTION_LOOKUP_FAILED" });
      return { effective_status: "unavailable" };
    }),
    findById("users", dealerId, "id role listingsLocked"),
  ]);
  if (!user || user.role !== "dealer") throw Object.assign(new Error("Dealer not found"), { statusCode: 404 });

  const usable = Boolean(subscription && ["active", "cancelled"].includes(subscription.effective_status));
  // Listing capacity is a commercial entitlement over live inventory, not a
  // historical count. Deleted and sold vehicles must not permanently consume
  // a dealer's plan capacity. Keep this query in the entitlement service so
  // every caller uses the same definition.
  const used = await Car.countDocuments({
    dealer: dealerId,
    deletedAt: { $exists: false },
    status: { $in: ["available", "pending"] },
  });
  const listingMax = policy.subscriptionRequired && usable ? Number(subscription.listing_max || 0) : 0;
  return {
    subscription: subscription?.effective_status === "unavailable" ? null : subscription,
    subscriptionLookupAvailable: subscription?.effective_status !== "unavailable",
    planId: usable ? subscription.plan_id : null,
    planName: usable ? subscription.plan_name : null,
    status: usable ? subscription.effective_status : "none",
    startsAt: usable ? subscription.starts_at : null,
    expiresAt: usable ? subscription.expires_at : null,
    listingMax,
    listingsUsed: used,
    listingsRemaining: listingMax === 0 ? null : Math.max(0, listingMax - used),
    unlimitedListings: policy.source !== "unavailable" && (!policy.subscriptionRequired || (usable && listingMax === 0)),
    features: usable && Array.isArray(subscription.features) ? subscription.features : [],
    locked: Boolean(user.listingsLocked),
    subscriptionRequired: policy.subscriptionRequired,
    policyAvailable: policy.source !== "unavailable",
    checkoutEnabled: policy.subscriptionRequired && (process.env.NODE_ENV !== "production" || policy.paidActivationReady === true),
  };
}

export async function initiateDealerUpgrade({ dealerId, planId, phone, initiatePayment }) {
  const policy = await getDealerListingPolicy();
  if (!policy.subscriptionRequired || (process.env.NODE_ENV === "production" && !policy.paidActivationReady)) {
    throw Object.assign(new Error("Dealer package checkout is not enabled."), { code: "DEALER_CHECKOUT_DISABLED", status: 409 });
  }
  const user = await findById("users", dealerId, "id role");
  if (!user || user.role !== "dealer") throw Object.assign(new Error("Dealer not found"), { statusCode: 404 });
  // Prevent a pending, rejected or suspended dealership from initiating a real package charge.
  const approval = await getSupabase().rpc("gov__dealer_may_publish", { p_user: dealerId });
  if (approval.error) throw Object.assign(new Error("Dealer approval could not be confirmed."), { status: 503, code: "DEALER_APPROVAL_UNAVAILABLE" });
  if (approval.data !== true) throw Object.assign(new Error("Business approval is required before purchasing a package."), { status: 403, code: "DEALER_APPROVAL_REQUIRED" });
  const plans = await getDealerPlans();
  const plan = plans.find((p) => p.id === planId);
  if (!plan) throw new Error("Invalid plan");
  if (plan.contactSales || plan.price <= 0) throw new Error("Contact sales for this plan");
  if (!phone) throw new Error("M-Pesa phone number required");

  const existing = await getDealerSubscription(dealerId);
  if (existing?.plan_id === plan.id && ["active", "cancelled"].includes(existing.effective_status) && existing.expires_at && new Date(existing.expires_at) > new Date()) {
    throw new Error("Already on this plan");
  }

  const amount = Number(plan.price);
  const planSnapshotHash = crypto.createHash("sha256").update(JSON.stringify(plan)).digest("hex");
  const metadata = {
    planId: plan.id,
    planSnapshot: plan,
    planSnapshotHash,
    // Keep legacy fields for existing payment/audit consumers.
    planName: plan.name,
    listingMax: plan.listingMax,
    features: plan.features,
    durationDays: plan.durationDays,
  };

  const payment = await initiatePayment({ userId: dealerId, type: "package_upgrade", amount, phone, metadata });
  if (!payment?.success) throw new Error(payment?.message || "Payment initiation failed");
  return { plan, payment };
}

export async function activateDealerSubscriptionFromPayment(payment) {
  if (!payment?.id || !payment?.user) throw new Error("Subscription payment identity is incomplete");
  const metadata = payment.metadata || {};
  const snapshot = normalizePlan(metadata.planSnapshot || {
    id: metadata.planId, name: metadata.planName, price: payment.amount,
    listingMax: metadata.listingMax, features: metadata.features, durationDays: metadata.durationDays,
  });
  if (!validPlan(snapshot) || snapshot.contactSales || snapshot.price <= 0) throw new Error("Invalid subscription payment plan snapshot");

  const expectedHash = crypto.createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  if (metadata.planSnapshotHash !== expectedHash) throw new Error("Subscription plan snapshot integrity check failed");
  if (Number(payment.amount) !== Number(snapshot.price)) throw new Error("Subscription payment amount does not match the purchased plan");

  const sb = getSupabase();
  const { data, error } = await sb.rpc("kayard_activate_dealer_subscription_atomic", {
    p_payment_id: payment.id,
    p_dealer: payment.user,
    p_plan_id: snapshot.id,
    p_plan_name: snapshot.name,
    p_amount: Number(payment.amount),
    p_currency: "KES",
    p_listing_max: snapshot.listingMax,
    p_features: snapshot.features,
    p_duration_days: snapshot.durationDays,
    p_snapshot_hash: expectedHash,
  });
  if (error) throw error;
  await emitCommunication({ userId: payment.user, eventType: COMMUNICATION_EVENTS.SUBSCRIPTION_ACTIVATED, title: "Dealer subscription activated", message: `Your ${snapshot.name} dealer subscription is now active.`, channels: ["in_app", "email", "sms", "whatsapp"], metadata: { paymentId: payment.id, planId: snapshot.id, expiresAt: data?.expires_at || null } }).catch(() => {});
  return data;
}

export async function cancelDealerSubscription(dealerId) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc("kayard_cancel_dealer_subscription_atomic", { p_dealer: dealerId });
  // This is an explicit state conflict raised by the atomic SQL contract.
  // Preserve every other RPC/database failure.
  if (error?.code === "P0001" && error.message === "No active subscription to cancel") {
    throw AppError.conflict(error.message);
  }
  if (error) throw error;
  return data;
}

export async function reactivateDealerSubscription(dealerId) {
  const sb = getSupabase();
  const { data, error } = await sb.rpc("kayard_reactivate_dealer_subscription_atomic", { p_dealer: dealerId });
  // This is an explicit state conflict raised by the atomic SQL contract.
  // Preserve every other RPC/database failure.
  if (error?.code === "P0001" && error.message === "No cancellable subscription is available for reactivation") {
    throw AppError.conflict(error.message);
  }
  if (error) throw error;
  return data;
}


/**
 * Authoritative pre-create commercial gate for dealer inventory.
 * Controllers should call this immediately before creating a new listing;
 * the database entitlement remains the source of truth for plan state.
 */
export async function assertDealerCanCreateListing(dealerId) {
  const policy = await getDealerListingPolicy();
  if (policy.source === "unavailable") throw Object.assign(new Error("Dealer commercial policy could not be verified. Retry shortly."), { status: 503, code: "DEALER_LISTING_POLICY_UNAVAILABLE" });
  const entitlement = await getDealerEntitlement(dealerId, policy);
  if (entitlement.locked) {
    const error = new Error("Dealer listings are currently locked. Contact platform support.");
    error.code = "LISTINGS_LOCKED";
    error.status = 403;
    throw error;
  }
  // Free listing (default): no plan, limit or expiry applies, so a granted plan never leaves a dealer worse off than a free one.
  if (!policy.subscriptionRequired) return entitlement;
  if (entitlement.status === "none") {
    const error = new Error("An active dealer subscription is required to list vehicles.");
    error.code = "SUBSCRIPTION_REQUIRED";
    error.status = 402;
    throw error;
  }
  if (entitlement.locked) {
    const error = new Error("Dealer listings are currently locked. Contact platform support.");
    error.code = "LISTINGS_LOCKED";
    error.status = 403;
    throw error;
  }
  if (entitlement.expiresAt && new Date(entitlement.expiresAt) <= new Date()) {
    const error = new Error("Your dealer subscription has expired. Renew your plan to continue listing.");
    error.code = "SUBSCRIPTION_EXPIRED";
    error.status = 402;
    throw error;
  }
  if (entitlement.listingMax > 0 && entitlement.listingsUsed >= entitlement.listingMax) {
    const error = new Error(`You've reached your plan limit of ${entitlement.listingMax} listings. Upgrade to list more.`);
    error.code = "LISTING_LIMIT_REACHED";
    error.status = 402;
    throw error;
  }
  return entitlement;
}
