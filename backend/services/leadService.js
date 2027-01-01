// backend/services/leadService.js - Production Hardened v7.0
// ─────────────────────────────────────────────────────────────
// Lead service
// Manages lead creation, updates, and analytics
// ─────────────────────────────────────────────────────────────

import { sendNotification } from "./notification.service.js";
import { notifyDealership } from "./dealershipNotifications.service.js";
import { addTimelineEvent, getLeadTimeline } from "./leadTimelineService.js";
import { evaluateEligibilityBatch } from "./privateSellerAuctionEligibility.service.js";
import { logInfo, logError } from "../utils/logger.js";
import { findAll, findById, findOne, create, update, updateMany, count, aggregate } from "../db/index.js";
import { getSupabase } from "../utils/supabase.js";

// =============================
// ➕ CREATE LEAD
// =============================

// resolveLead is the single create-or-find pathway (RPC kayard_create_lead_atomic). It returns the lead AND whether
// this call created it, so callers that must not repeat side effects on a retry (POST /api/leads) can tell.
// createLead keeps its historical contract (returns the lead only) for the chat/auction/escrow callers.
export const createLead = async (buyerId, dealerId, vehicleId, source, referenceId) =>
  (await resolveLead(buyerId, dealerId, vehicleId, source, referenceId)).lead;

export const resolveLead = async (buyerId, dealerId, vehicleId, source, referenceId) => {
  try {
    let estimatedValue = 0;
    let vehicleTitle = "";
    if (vehicleId) {
      const vehicle = await findById("cars", vehicleId);
      if (vehicle) { estimatedValue = Number(vehicle.price || 0); vehicleTitle = String(vehicle.title || [vehicle.brand, vehicle.model].filter(Boolean).join(" ") || ""); }
    }
    const { data, error } = await getSupabase().rpc("kayard_create_lead_atomic", {
      p_buyer: buyerId || null, p_dealer: dealerId || null, p_vehicle: vehicleId || null,
      p_source: source || null, p_source_reference: referenceId || null, p_estimated_value: estimatedValue,
    });
    if (error) throw error;
    const lead = data?.lead || data;
    const created = data?.created !== false;
    if (created) {
      await addTimelineEvent(lead.id, "lead_created", buyerId, "buyer", `Lead created from ${source}`, { source, referenceId });
      // Tell the dealership (owner, plus staff who handle buyers) that a new enquiry is waiting. Best-effort: never fails the enquiry.
      if (dealerId) {
        try {
        const seller = await findById("users", dealerId, "role");
        if (seller?.role === "user" || seller?.role === "individual_seller") {
          await sendNotification({ userId: dealerId, title: "New enquiry", message: vehicleTitle ? `A buyer is interested in ${vehicleTitle}.` : "A buyer has contacted you.", type: "lead",
            link: source === "chat" && referenceId ? `/?nav=dashboard&section=messages&thread=${encodeURIComponent(referenceId)}` : "/?nav=dashboard&section=seller-enquiries",
            data: { leadId: lead.id, vehicleId: vehicleId || null, source } });
        } else if (seller?.role === "dealer") {
          await notifyDealership(dealerId, {
            permission: "canChatBuyers",
            title: "New enquiry",
            message: vehicleTitle ? `A buyer is interested in ${vehicleTitle}. Open Leads to reply.` : "A buyer has contacted your dealership. Open Leads to reply.",
            type: "lead",
            link: "/?nav=dealer-dashboard&section=leads",
            data: { leadId: lead.id, vehicleId: vehicleId || null, source },
          });
        }
        } catch (notificationError) { logError("Lead notification failed", notificationError, { leadId: lead.id }); }
      }
    }
    logInfo("Lead resolved", { leadId: lead.id, buyerId, dealerId, source, created });
    return { lead, created };
  } catch (err) {
    logError("Failed to create lead", err, { buyerId, dealerId, source });
    throw err;
  }
};

// =============================
// 📝 SET LEAD NOTES
// =============================
// Leads are plain rows returned by db/index.js (no Mongoose document, no .save()). Notes are persisted with the same
// update() helper archiveLead/markLeadAsHot use; the database row returned by the update is the source of truth.
export const setLeadNotes = async (leadId, notes) => {
  try {
    const updated = await update("leads", leadId, { notes, lastActivityAt: new Date() });
    logInfo("Lead notes updated", { leadId });
    return updated;
  } catch (err) {
    logError("Failed to set lead notes", err, { leadId });
    throw err;
  }
};

// =============================
// 🔄 UPDATE LEAD STAGE
// =============================

export const updateLeadStage = async (leadId, newStage, actorId) => {
  try {
    const { data, error } = await getSupabase().rpc("kayard_transition_lead_atomic", {
      p_lead_id: leadId, p_new_stage: newStage, p_actor_id: actorId || null,
    });
    if (error) throw Object.assign(new Error(error.message), { statusCode: 409 });
    const updated = data?.lead || data;
    logInfo("Lead stage updated", { leadId, newStage, actorId });
    return updated;
  } catch (err) {
    logError("Failed to update lead stage", err, { leadId, newStage });
    throw err;
  }
};

// =============================
// ➕ ADD LEAD ACTIVITY
// =============================

export const addLeadActivity = async (leadId, type, actorId, details) => {
  try {
    const lead = await findById("leads", leadId);
    if (!lead) {
      throw Object.assign(new Error("Lead not found"), { statusCode: 404 });
    }

    const activity = await create("lead_activities", { lead: leadId, type, actor: actorId || null, actorType: actorId ? "dealer" : "system", description: details.description, metadata: details.metadata || {} });
    const updates = { lastActivityAt: new Date() };
    if (details.totalMessages !== undefined) updates.totalMessages = details.totalMessages;
    const updated = await update("leads", leadId, updates);
    logInfo("Lead activity added", { leadId, type, actorId, activityId: activity.id });
    return updated;
  } catch (err) {
    logError("Failed to add lead activity", err, { leadId, type });
    throw err;
  }
};

// =============================
// 📋 GET DEALER LEADS
// =============================

export const getDealerLeads = async (dealerId, filters = {}) => {
  try {
    const leads = await findAll("leads", { filters: { dealer: dealerId, ...filters }, orderBy: "createdAt", ascending: false, limit: 500 });
    return leads;
  } catch (err) {
    logError("Failed to get dealer leads", err, { dealerId });
    throw err;
  }
};

// =============================
// 🔍 GET LEAD BY ID
// =============================

export const getLeadById = async (leadId) => {
  try {
    const lead = await findById("leads", leadId)
       /* .populate("buyer", "name email phone") - TODO: use separate query */
       /* .populate("dealer", "name email businessName") - TODO: use separate query */
       /* .populate("vehicle", "title brand model year price images") - TODO: use separate query */;

    if (!lead) {
      throw Object.assign(new Error("Lead not found"), { statusCode: 404 });
    }

    return lead;
  } catch (err) {
    logError("Failed to get lead by id", err, { leadId });
    throw err;
  }
};

// =============================
// 📦 ARCHIVE LEAD
// =============================

export const archiveLead = async (leadId, actorId) => {
  try {
    const lead = await findById("leads", leadId);
    if (!lead) {
      throw Object.assign(new Error("Lead not found"), { statusCode: 404 });
    }

    const updated = await update("leads", leadId, { archived: true, lastActivityAt: new Date() });
    await addTimelineEvent(leadId, "lead_archived", actorId, "dealer", "Lead archived", {});
    logInfo("Lead archived", { leadId, actorId });
    return updated;
  } catch (err) {
    logError("Failed to archive lead", err, { leadId });
    throw err;
  }
};

// =============================
// 🔥 MARK LEAD AS HOT
// =============================

export const markLeadAsHot = async (leadId, actorId) => {
  try {
    const lead = await findById("leads", leadId);
    if (!lead) {
      throw Object.assign(new Error("Lead not found"), { statusCode: 404 });
    }

    const updated = await update("leads", leadId, { isHot: true, lastActivityAt: new Date() });
    await addTimelineEvent(leadId, "lead_marked_hot", actorId, "dealer", "Lead marked as hot", {});
    logInfo("Lead hot status updated", { leadId, actorId });
    return updated;
  } catch (err) {
    logError("Failed to mark lead as hot", err, { leadId });
    throw err;
  }
};

// =============================
// 📊 CALCULATE CONVERSION RATE
// =============================

export const calculateConversionRate = async (dealerId, startDate, endDate) => {
  try {
    const matchQuery = {
      dealer: dealerId,
      createdAt: {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      },
    };

    const totalLeads = await count("leads", matchQuery);
    const soldLeads = await count("leads", {
      ...matchQuery,
      stage: "sold",
    });

    const conversionRate = totalLeads > 0 ? (soldLeads / totalLeads) * 100 : 0;

    return {
      totalLeads,
      soldLeads,
      conversionRate,
    };
  } catch (err) {
    logError("Failed to calculate conversion rate", err, { dealerId });
    throw err;
  }
};

// =============================
// ⏱️ CALCULATE RESPONSE TIME
// =============================

export const calculateResponseTime = async (dealerId, startDate, endDate) => {
  try {
    const leads = await findAll("leads", {
      filters: {
        dealer: dealerId,
        createdAt: {
          $gte: new Date(startDate),
          $lte: new Date(endDate),
        },
        firstResponseTime: { $gt: 0 },
      }
    });

    if (leads.length === 0) {
      return {
        averageResponseTime: 0,
        totalLeads: 0,
      };
    }

    const totalResponseTime = leads.reduce((sum, lead) => sum + lead.firstResponseTime, 0);
    const averageResponseTime = totalResponseTime / leads.length;

    return {
      averageResponseTime,
      totalLeads: leads.length,
    };
  } catch (err) {
    logError("Failed to calculate response time", err, { dealerId });
    throw err;
  }
};

// =============================
// 📊 GET LEAD PIPELINE
// =============================

export const getLeadPipeline = async (dealerId) => {
  try {
    const leads = await findAll("leads", { filters: { dealer: dealerId, archived: false }, limit: 1000 });
    const stages = {};
    for (const lead of leads) { const key = lead.stage || "new"; stages[key] = (stages[key] || 0) + 1; }
    return Object.entries(stages).map(([stage, count]) => ({ stage, count }));
  } catch (err) {
    logError("Failed to get lead pipeline", err, { dealerId });
    throw err;
  }
};

// =============================
// 📈 GET LEAD ANALYTICS
// =============================

export const getLeadAnalytics = async (dealerId, startDate, endDate) => {
  try {
    const matchQuery = {
      dealer: dealerId,
      createdAt: {
        $gte: new Date(startDate),
        $lte: new Date(endDate),
      },
    };

    // Total leads by source
    const leadsBySource = await aggregate("leads", [{ $match: matchQuery },
      {
        $group: {
          _id: "$source",
          count: { $sum: 1 },
          totalValue: { $sum: "$estimatedValue" },
        },
      },]);

    // Total leads by stage
    const leadsByStage = await aggregate("leads", [{ $match: matchQuery },
      {
        $group: {
          _id: "$stage",
          count: { $sum: 1 },
          totalValue: { $sum: "$estimatedValue" },
        },
      },]);

    // Conversion metrics
    const conversionMetrics = await calculateConversionRate(dealerId, startDate, endDate);

    // Response time metrics
    const responseTimeMetrics = await calculateResponseTime(dealerId, startDate, endDate);

    // Hot leads
    const hotLeadsCount = await count("leads", {
      ...matchQuery,
      isHot: true,
    });

    return {
      leadsBySource,
      leadsByStage,
      conversionMetrics,
      responseTimeMetrics,
      hotLeadsCount,
    };
  } catch (err) {
    logError("Failed to get lead analytics", err, { dealerId });
    throw err;
  }
};

// =============================
// 🔄 FIND OR CREATE LEAD FROM CHAT
// =============================

export const findOrCreateLeadFromChat = async (chatId) => {
  try {
    const chat = await findById("chats", chatId) /* .populate("car") - TODO: use separate query */;
    if (!chat) {
      throw new Error("Chat not found");
    }

    const participants = Array.isArray(chat.participants) ? chat.participants : [];
    const carId = chat.car || chat.carId;
    const vehicle = carId ? await findById("cars", carId) : null;
    const dealerId = vehicle?.dealer ?? vehicle?.dealer_id;
    const buyerId = participants.find((p) => String(p) !== String(dealerId));
    const vehicleId = vehicle?.id || carId;

    if (!buyerId || !dealerId || !vehicle || participants.length !== 2 || !participants.some(p => String(p) === String(dealerId))) {
      throw new Error("Invalid chat participants");
    }

    // One buyer + seller + vehicle = one open enquiry lead. A call/WhatsApp enquiry that already exists becomes the chat lead
    // (same record, same history) instead of a parallel one.
    return (await resolveEnquiryLead({ buyerId, dealerId, vehicleId, source: "chat", reference: String(chatId) })).lead;
  } catch (err) {
    logError("Failed to find or create lead from chat", err, { chatId });
    throw err;
  }
};

// =============================
// 📞 BUYER CONTACT INTENT (call / WhatsApp)
// =============================

const ENQUIRY_SOURCES = ["chat", "phone", "whatsapp"];
const isOpenLead = (l) => !l.archived && !["sold", "lost"].includes(String(l.stage));

/** Open buyer enquiry leads (chat / call / WhatsApp) for this buyer + seller + vehicle, oldest first (id breaks ties). */
const openEnquiryLeads = async (buyerId, dealerId, vehicleId) => {
  const rows = await findAll("leads", { filters: { buyer: buyerId, dealer: dealerId, vehicle: vehicleId }, orderBy: "createdAt", ascending: true, limit: 50 });
  return (rows || [])
    .filter((l) => isOpenLead(l) && ENQUIRY_SOURCES.includes(String(l.source)))
    .sort((x, y) => String(x.createdAt ?? x.created_at ?? "").localeCompare(String(y.createdAt ?? y.created_at ?? "")) || String(x.id).localeCompare(String(y.id)));
};

/** The single open enquiry lead for this buyer + seller + vehicle, or null. Sold/lost/archived and non-enquiry (auction/escrow) leads do not count. */
export const findOpenLeadForListing = async (buyerId, dealerId, vehicleId) => {
  if (!buyerId || !dealerId || !vehicleId) return null;
  return (await openEnquiryLeads(buyerId, dealerId, vehicleId))[0] || null;
};

const adoptChatSource = async (lead, buyerId, chatId) => {
  if (!["phone", "whatsapp"].includes(String(lead.source))) return lead;
  const adopted = await update("leads", lead.id, { source: "chat", sourceReference: String(chatId), lastActivityAt: new Date().toISOString() });
  await addTimelineEvent(lead.id, "chat_started", buyerId, "buyer", "Buyer started a KAYARD chat about this vehicle", { chatId, previousSource: lead.source });
  return adopted || { ...lead, source: "chat", sourceReference: String(chatId) };
};

/**
 * One open enquiry lead per buyer + seller + vehicle, whatever the channel and however many requests arrive at once.
 * 1. Reuse an existing open enquiry lead (a call/WhatsApp lead becomes the chat lead when chat starts).
 * 2. Otherwise create through the atomic RPC. Where the database cannot enforce uniqueness (hosted RPC/index not yet
 *    upgraded), concurrent creators all insert; each then re-reads, the OLDEST lead wins, and every loser archives only the
 *    duplicate it just created. Nothing else is ever touched, so no data is deleted and all callers converge on one lead.
 */
export const resolveEnquiryLead = async ({ buyerId, dealerId, vehicleId, source, reference = null }) => {
  const existing = await findOpenLeadForListing(buyerId, dealerId, vehicleId);
  if (existing) {
    const lead = source === "chat" ? await adoptChatSource(existing, buyerId, reference) : existing;
    return { lead, created: false };
  }
  const { lead: mine, created } = await resolveLead(buyerId, dealerId, vehicleId, source, reference);
  if (!created) return { lead: mine, created: false };
  const open = await openEnquiryLeads(buyerId, dealerId, vehicleId);
  const canonical = open[0];
  if (!canonical || String(canonical.id) === String(mine.id)) return { lead: mine, created: true };
  try {
    await update("leads", mine.id, { archived: true, notes: "Duplicate enquiry merged into an earlier lead for the same buyer and vehicle", lastActivityAt: new Date().toISOString() });
    await addTimelineEvent(mine.id, "duplicate_merged", buyerId, "system", "Concurrent duplicate enquiry merged", { canonicalLeadId: canonical.id });
  } catch (mergeError) { logError("Duplicate lead merge failed", mergeError, { leadId: mine.id, canonicalLeadId: canonical.id }); }
  const lead = source === "chat" ? await adoptChatSource(canonical, buyerId, reference) : canonical;
  return { lead, created: false, merged: true };
};

const CHANNEL_SOURCE = { call: "phone", whatsapp: "whatsapp" };
const CHANNEL_TEXT = {
  call: "Buyer opened the call option for this vehicle (an intent to call, not a confirmed call)",
  whatsapp: "Buyer opened WhatsApp for this vehicle (an intent to message, not a confirmed message)",
};

/**
 * An authenticated buyer explicitly used Call or WhatsApp. Reuses the buyer's existing open enquiry lead for the vehicle, or
 * creates one through the same atomic path as chat. Idempotent per client event id; never records that a call or message
 * actually happened.
 */
export const recordBuyerContactIntent = async ({ buyerId, dealerId, vehicleId, channel, eventId }) => {
  if (!CHANNEL_SOURCE[channel]) throw new Error("Unsupported contact channel");
  const { lead } = await resolveEnquiryLead({ buyerId, dealerId, vehicleId, source: CHANNEL_SOURCE[channel], reference: null });
  if (eventId) {
    const seen = await findAll("lead_activities", { filters: { lead: lead.id, type: "contact_intent" }, orderBy: "createdAt", ascending: false, limit: 100 });
    if ((seen || []).some((a) => a?.metadata?.eventId === eventId)) return { lead, duplicate: true };
  }
  await addTimelineEvent(lead.id, "contact_intent", buyerId, "buyer", CHANNEL_TEXT[channel], { channel, eventId: eventId || null });
  return { lead, duplicate: false };
};

// =============================
// 🔄 FIND OR CREATE LEAD FROM AUCTION
// =============================

export const findOrCreateLeadFromAuction = async (auctionId, buyerId) => {
  try {
    const vehicle = await findById("cars", auctionId);
    if (!vehicle || !["live", "ended"].includes(vehicle.auctionStatus)) {
      throw new Error("Auction not found");
    }
    // Stage 5F.10: no new buyer lead on a live auction that fails the PostgreSQL private-seller gate.
    if (vehicle.auctionStatus === "live") {
      const verdict = (await evaluateEligibilityBatch([vehicle.id])).get(String(vehicle.id));
      if (verdict?.eligible !== true) throw new Error("Auction not found");
    }
    if (!vehicle) {
      throw new Error("Vehicle not found");
    }

    const dealerId = vehicle.dealer;

    return await createLead(buyerId, dealerId, vehicle.id, "auction", auctionId);
  } catch (err) {
    logError("Failed to find or create lead from auction", err, { auctionId });
    throw err;
  }
};

// =============================
// 🔄 FIND OR CREATE LEAD FROM ESCROW
// =============================

export const findOrCreateLeadFromEscrow = async (escrowId) => {
  try {
    const escrow = await findById("escrows", escrowId) /* .populate("car") - TODO: use separate query */;
    if (!escrow) {
      throw new Error("Escrow not found");
    }

    const buyerId = escrow.buyer;
    const dealerId = escrow.seller;
    const vehicleId = escrow.car?.id || escrow.car || null;

    const lead = await createLead(buyerId, dealerId, vehicleId, "chat", null);

    // Update lead stage to escrow_started
    await updateLeadStage(lead.id, "escrow_started", dealerId);

    return lead;
  } catch (err) {
    logError("Failed to find or create lead from escrow", err, { escrowId });
    throw err;
  }
};

export default {
  createLead,
  resolveLead,
  setLeadNotes,
  updateLeadStage,
  addLeadActivity,
  getDealerLeads,
  getLeadById,
  archiveLead,
  markLeadAsHot,
  calculateConversionRate,
  calculateResponseTime,
  getLeadPipeline,
  getLeadAnalytics,
  findOrCreateLeadFromChat,
  findOrCreateLeadFromAuction,
  findOrCreateLeadFromEscrow,
  findOpenLeadForListing,
  recordBuyerContactIntent,
  resolveEnquiryLead,
};
