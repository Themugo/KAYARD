
import crypto from "crypto";
import { create, update, findById, findOne } from "../db/index.js";
import { sendRawEmail } from "./email.service.js";
import { sendSMS } from "../utils/sms.js";
import { sendTwilioWhatsApp } from "./whatsappProvider.service.js";
import { isCommunicationEnabled } from "./communicationRollout.service.js";
import { logError, logInfo } from "../utils/logger.js";
import { getIO } from "../utils/io.js";
import { withLock } from "../middleware/distributedLock.js";

const CHANNELS = new Set(["in_app", "email", "sms", "whatsapp"]);
const TERMINAL = new Set(["sent", "delivered", "failed", "bounced", "read", "dead_letter"]);
const DELIVERY_TRANSITIONS = {
  queued: new Set(["sending", "queued", "failed"]),
  sending: new Set(["sent", "failed", "queued"]),
  sent: new Set(["sent", "delivered", "read", "bounced", "failed"]),
  delivered: new Set(["delivered", "read"]),
  read: new Set(["read"]),
  failed: new Set(["failed", "queued", "sending", "sent", "dead_letter"]),
  dead_letter: new Set(["dead_letter"]),
  bounced: new Set(["bounced"]),
};

// Stored notification type for a communication event ("bid.confirmed" -> "bid"). Unknown events are plain "info".
const IN_APP_TYPES = { bid: "bid", auction: "auction", payment: "payment", escrow: "escrow", dispute: "dispute", inspection: "inspection", chat: "chat", dealer: "verification", support: "system", security: "system", admin: "system" };
const inAppTypeFor = (eventType) => IN_APP_TYPES[String(eventType || "").split(/[._:]/)[0]] || "info";
const safeInAppLink = (value) => (typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && !/[\u0000-\u001f\u007f]/.test(value) ? value : undefined);

const normalizePhone = (phone) => {
  if (!phone) return null;
  const raw = String(phone).trim();
  if (/^\+2547\d{8}$/.test(raw)) return raw;
  if (/^2547\d{8}$/.test(raw)) return `+${raw}`;
  if (/^07\d{8}$/.test(raw)) return `+254${raw.slice(1)}`;
  return null;
};

const redactAddress = (value) => {
  if (!value) return null;
  const s = String(value);
  if (s.includes("@")) return s.replace(/^(.{2}).*(@.*)$/, "$1***$2");
  return s.replace(/^(\+?\d{3})\d+(\d{2})$/, "$1******$2");
};

const hashExternalId = (provider, externalId) =>
  crypto.createHash("sha256").update(`${provider}:${externalId}`).digest("hex");

// Verification/reset links contain bearer-equivalent secrets. Never persist
// rendered bodies or arbitrary metadata for these events: the delivery ledger
// and retry worker are durable operational records, not secret storage.
// Failed verification delivery is recovered through the existing rate-limited
// resend flow, which rotates the stored token rather than replaying a secret.
const SECRET_BEARING_EVENTS = new Set([
  "account.email_verification",
  "account.password_reset",
  "owner.invitation", // STAGE 5B
]);
const SAFE_TRACE_ID = /^(?:[a-f0-9]{12}|[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/i;
const SAFE_SOURCE_EVENTS = new Set(["seller.approval_pending"]);

export const persistedDeliveryMetadata = ({ eventType, category, metadata = {}, subject, message, text, html }) => {
  const safe = { ...metadata };

  // STAGE 5C: one-time codes (category "otp") are secret-bearing regardless of the event name; the rendered body is never persisted.
  if (SECRET_BEARING_EVENTS.has(String(eventType || "").toLowerCase()) || String(category || "").toLowerCase() === "otp") {
    // Never persist rendered content, subject text, URLs, or arbitrary caller
    // values for token-bearing messages. Even allow-listed key names are not
    // trusted: a caller could otherwise place a raw token in `verification`
    // or `requestId`. Trace IDs must match the application's generated ID
    // formats; event flags must be booleans; sourceEvent must be a known value.
    const safeMetadata = {};

    for (const key of ["verification", "resend"]) {
      if (typeof safe[key] === "boolean") safeMetadata[key] = safe[key];
    }

    for (const key of ["correlationId", "requestId"]) {
      if (typeof safe[key] === "string" && SAFE_TRACE_ID.test(safe[key])) safeMetadata[key] = safe[key];
    }

    if (typeof safe.sourceEvent === "string" && SAFE_SOURCE_EVENTS.has(safe.sourceEvent)) {
      safeMetadata.sourceEvent = safe.sourceEvent;
    }

    return { ...safeMetadata, sensitiveBodyOmitted: true };
  }

  return { ...safe, subject, message, text, html };
};

const emitDeliveryUpdate = (delivery) => {
  const io = getIO();
  if (!io || !delivery?.user_id) return;

  io.to(`user_${delivery.user_id}`).emit("communicationDeliveryUpdated", {
    id: delivery.id,
    channel: delivery.channel,
    eventType: delivery.event_type,
    status: delivery.status,
    provider: delivery.provider,
    occurredAt: delivery.updated_at || delivery.created_at,
  });
};

export const recordDelivery = async (payload) => {
  const row = await create("communication_deliveries", {
    userId: payload.userId || null,
    channel: payload.channel,
    eventType: payload.eventType || "transactional",
    templateCode: payload.templateCode || null,
    recipient: payload.recipient,
    recipientHash: crypto.createHash("sha256").update(String(payload.recipient || "")).digest("hex"),
    provider: payload.provider || "unknown",
    status: payload.status || "queued",
    providerMessageId: payload.providerMessageId || null,
    providerEventId: payload.providerEventId ? hashExternalId(payload.provider || "unknown", payload.providerEventId) : null,
    metadata: payload.metadata || {},
    category: payload.category || "transactional",
    retryCount: payload.retryCount || 0,
    idempotencyKey: payload.idempotencyKey || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  // STAGE 2 API CONTRACT CONVERGENCE FIX: this returned the undefined
  // identifier `delivery` (the created row was assigned to `row`), so every
  // call that actually inserted a new row (i.e. every delivery that wasn't an
  // idempotency-key cache hit) threw a ReferenceError here. deliver() below
  // only recovers from a Postgres unique-violation (code 23505); a
  // ReferenceError has no .code, so it re-threw out to every caller, which in
  // turn all swallow it with .catch(() => {}) / .catch(e => console.warn(...)).
  // Net effect: no communication_deliveries row was ever durably recorded for
  // a fresh delivery, and no email/SMS/WhatsApp was actually sent through this
  // path, while callers observed no error at all.
  return row;
};

export const updateDelivery = async (id, patch) => {
  const delivery = await update("communication_deliveries", id, {
    ...patch,
    updatedAt: new Date().toISOString(),
  });

  emitDeliveryUpdate(delivery);
  return delivery;
};

const providerConfigured = (channel) => {
  if (channel === "email") return Boolean(process.env.BREVO_API_KEY);
  if (channel === "sms") return Boolean(process.env.AT_API_KEY && process.env.AT_USERNAME);
  if (channel === "whatsapp") return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_WHATSAPP_NUMBER
  );
  return true;
};

const sendWhatsApp = async (phone, body) => sendTwilioWhatsApp({ phone, message: body });

const preferenceAllows = async (userId, channel, category) => {
  if (!userId || channel === "in_app" || category === "otp" || category === "system") return true;

  try {
    const prefs = await findOne("communication_preferences", { userId });
    if (!prefs) return category !== "marketing";
    const key = `${channel}${category === "marketing" ? "Marketing" : "Transactional"}`;
    return prefs[key] !== false;
  } catch {
    return category !== "marketing";
  }
};

const escapeHtml = (value) =>
  String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const deliver = async ({
  userId = null,
  channel,
  eventType = "transactional",
  category = "transactional",
  templateCode = null,
  recipient,
  subject,
  html,
  text,
  message,
  metadata = {},
  deliveryId = null,
  idempotencyKey = null,
}) => {
  if (!CHANNELS.has(channel)) throw new Error(`Unsupported communication channel: ${channel}`);
  if (!recipient && channel !== "in_app") throw new Error(`Missing ${channel} recipient`);
  if (!(await preferenceAllows(userId, channel, category))) throw new Error(`Communication channel ${channel} is disabled for ${category} messages`);

  if (!(await isCommunicationEnabled({ eventType, channel, category }))) {
    logInfo("Communication suppressed by admin rollout control", { eventType, channel, category });
    return null;
  }

  const provider = channel === "email"
    ? "brevo"
    : channel === "sms"
      ? "africastalking"
      : channel === "whatsapp"
        ? "twilio_whatsapp"
        : "socket";

  let delivery = deliveryId ? await findById("communication_deliveries", deliveryId) : null;

  if (!delivery && idempotencyKey) {
    delivery = await findOne("communication_deliveries", { provider, channel, idempotencyKey });
    if (delivery) return delivery;
  }

  if (!delivery) {
    try {
      delivery = await recordDelivery({
        userId,
        channel,
        eventType,
        templateCode,
        recipient: recipient || String(userId || ""),
        provider,
        status: channel === "in_app" ? "delivered" : "queued",
        metadata: persistedDeliveryMetadata({ eventType, category, metadata, subject, message, text, html }),
        category,
        idempotencyKey,
      });
    } catch (error) {
      // Two workers may pass the pre-read simultaneously. The database
      // unique constraint is the final arbiter; recover the canonical row
      // instead of sending the provider twice or surfacing a false failure.
      if (error?.code === "23505" && idempotencyKey) {
        delivery = await findOne("communication_deliveries", { provider, channel, idempotencyKey });
      }

      if (!delivery) throw error;
    }
  } else {
    await updateDelivery(delivery.id, {
      status: "sending",
      lastAttemptAt: new Date().toISOString(),
      lastError: null,
    });
  }

  try {
    if (channel === "in_app") {
      // The in-app channel used to emit a socket event only. Nothing was stored, so the bell and the Notifications page (which
      // read stored rows) never showed these messages and a user who was offline never saw them at all. Store the row first,
      // then wake any open session. The delivery idempotency key above guarantees one row per event.
      if (userId) {
        const row = await create("notifications", {
          user: userId,
          title: subject || metadata.title || "KAYARD.KE notification",
          message: message || text || "",
          type: inAppTypeFor(eventType),
          read: false,
          ...(safeInAppLink(metadata?.link) ? { link: safeInAppLink(metadata.link) } : {}),
        });

        const io = getIO();
        if (io) {
          const payload = {
            _id: row?.id,
            id: row?.id,
            userId,
            title: row?.title,
            message: row?.message,
            type: row?.type,
            read: false,
            createdAt: row?.createdAt || row?.created_at,
            ...(row?.link ? { link: row.link } : {}),
          };

          io.to(`user_${userId}`).emit("notification", payload);
          io.to(String(userId)).emit("notification", payload);
        }
      }

      return delivery;
    }

    let result;

    if (channel === "email") {
      result = await sendRawEmail({ to: recipient, subject, html, text });
      if (!result?.success) throw new Error(result?.error || "Email provider rejected delivery");
    } else if (channel === "sms") {
      result = await sendSMS(recipient, message || text || "");
      if (!result) throw new Error("SMS provider rejected delivery");
    } else {
      result = await sendWhatsApp(recipient, message || text || "");
    }

    const updated = await updateDelivery(delivery.id, {
      status: "sent",
      providerMessageId: result?.sid || result?.messageId || result?.id || null,
      sentAt: new Date().toISOString(),
      lastError: null,
    });

    logInfo("Communication accepted by provider", { deliveryId: delivery.id, channel, provider });
    return updated;
  } catch (error) {
    logError("Communication delivery failed", error, { deliveryId: delivery.id, channel, provider });

    const retryCount = Number(delivery.retryCount || 0) + 1;
    const retryable = retryCount <= 3;
    const delayMs = Math.min(60 * 60 * 1000, Math.pow(2, retryCount) * 60 * 1000);

    return updateDelivery(delivery.id, {
      status: retryable ? "failed" : "dead_letter",
      lastError: error.message,
      failedAt: new Date().toISOString(),
      retryCount,
      nextRetryAt: retryable ? new Date(Date.now() + delayMs).toISOString() : null,
    });
  }
};

export const sendUserCommunication = async ({
  userId,
  channels = ["in_app"],
  eventType,
  category = "transactional",
  templateCode,
  title,
  message,
  subject = title,
  html,
  metadata = {},
  deliveryId = null,
  idempotencyKey = null,
}) => {
  const user = await findById("users", userId, "id,email,phone");
  if (!user) throw new Error("User not found");

  const results = [];
  const eventIdentity = metadata?.idempotencyKey || metadata?.eventId || metadata?.sourceEventId || metadata?.paymentId || metadata?.escrowId || metadata?.applicationId || metadata?.inspectionId || metadata?.bookingId || metadata?.bidId || metadata?.carId || metadata?.sellerId || metadata?.dealerId;

  for (const channel of channels) {
    // Optional providers must be capability-aware. Missing SMS/WhatsApp
    // credentials should not create failed deliveries for unrelated
    // notifications while those integrations are intentionally inactive.
    if ((channel === "sms" || channel === "whatsapp") && !providerConfigured(channel)) {
      logInfo("Communication channel skipped because provider is not configured", { channel });
      continue;
    }

    if (channel === "email" && !providerConfigured(channel)) {
      logInfo("Email channel skipped because Brevo is not configured", { channel });
      continue;
    }

    if (channel === "in_app") {
      results.push(await deliver({
        userId,
        channel,
        eventType,
        category,
        templateCode,
        subject: title,
        message,
        metadata,
        idempotencyKey: eventIdentity ? `${eventType}:${eventIdentity}:${userId}:${channel}` : null,
      }));
    } else if (channel === "email" && user.email) {
      results.push(await deliver({
        userId,
        channel,
        eventType,
        category,
        templateCode,
        recipient: user.email,
        subject,
        html: html || `<p>${escapeHtml(message)}</p>`,
        text: message,
        metadata,
        idempotencyKey: eventIdentity ? `${eventType}:${eventIdentity}:${userId}:${channel}` : null,
      }));
    } else if ((channel === "sms" || channel === "whatsapp") && user.phone) {
      results.push(await deliver({
        userId,
        channel,
        eventType,
        category,
        templateCode,
        recipient: user.phone,
        message,
        text: message,
        metadata,
        idempotencyKey: eventIdentity ? `${eventType}:${eventIdentity}:${userId}:${channel}` : null,
      }));
    }
  }

  return results;
};

export const handleProviderStatus = async ({ provider, providerMessageId, status, error = null, providerEventId = null, metadata = {} }) => {
  if (!providerMessageId) return null;

  return withLock(`communication-webhook:${provider}:${providerMessageId}`, async () => {
    const db = await import("../db/index.js");
    const delivery = await db.findOne("communication_deliveries", { providerMessageId, provider });
    if (!delivery) return null;

    const normalized = String(status || "").toLowerCase();
    const nextStatus = TERMINAL.has(normalized)
      ? normalized
      : normalized === "accepted" || normalized === "queued"
        ? "queued"
        : normalized === "sending"
          ? "sending"
          : "failed";

    const hashedEventId = providerEventId ? hashExternalId(provider, providerEventId) : null;
    if (hashedEventId && delivery.providerEventId === hashedEventId) return delivery;
    if (!DELIVERY_TRANSITIONS[delivery.status]?.has(nextStatus)) return delivery;

    return updateDelivery(delivery.id, {
      status: nextStatus,
      provider,
      providerEventId: hashedEventId || delivery.providerEventId,
      deliveredAt: nextStatus === "delivered" ? new Date().toISOString() : delivery.deliveredAt,
      lastError: error || delivery.lastError,
      metadata: { ...(delivery.metadata || {}), webhook: metadata },
    });
  });
};

export const maskRecipient = redactAddress;
export default { deliver, sendUserCommunication, recordDelivery, updateDelivery, handleProviderStatus };
