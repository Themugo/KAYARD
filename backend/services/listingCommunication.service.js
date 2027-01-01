// Public vehicle contact options and anonymous interest, using existing cars/users/events.
import { createHash } from "node:crypto";
import { getSupabase } from "../utils/supabase.js";
import { PUBLIC_VEHICLE_POLICY } from "../utils/publicVehicleProjection.js";
import { formatPhone } from "../utils/format.js";
import { logError } from "../utils/logger.js";

const sellerRoles = new Set(["dealer", "user", "individual_seller"]);
const restrictedStates = new Set(["suspended", "banned", "deactivated", "deleted"]);
const kinds = new Set(["guest_saved", "guest_removed", "call_intent", "whatsapp_intent"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeContactPhone(value) {
  const local = formatPhone(String(value || "").replace(/[\s()-]/g, ""));
  if (local) return local;
  const raw = String(value || "").trim();
  if (!/^(?:\+|00)?[0-9 ()-]+$/.test(raw)) return null;
  let digits = raw.replace(/[^0-9]/g, "");
  if (raw.startsWith("00")) digits = digits.slice(2);
  if (/^[71]\d{8}$/.test(digits)) digits = "254" + digits;
  if (digits.startsWith("254")) return /^254[71]\d{8}$/.test(digits) ? digits : null;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export function contactOptions(car, seller) {
  if (!car || car.status !== "available" || car.deleted_at || car.approved === false ||
      !seller || car.dealer_id !== seller.id || !sellerRoles.has(seller.role) ||
      seller.status !== "approved" || restrictedStates.has(seller.status) || seller.is_banned || seller.deleted_at || seller.deactivated_at ||
      (seller.access_state && seller.access_state !== "active")) return null;
  const phone = PUBLIC_VEHICLE_POLICY.exposeSellerPhoneOnDetail ? normalizeContactPhone(seller.phone) : null;
  // WhatsApp defaults to the seller's registered number. KAYARD cannot know whether a number has WhatsApp (a feature phone, for
  // example); WhatsApp itself ends the flow in that case and the buyer can still call or chat on KAYARD.
  return { sellerId: seller.id, phone, whatsapp: phone };
}

async function resolveContact(id, sb) {
  const { data: car, error } = await sb.from("cars").select("id,dealer_id,status,approved,deleted_at").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!car || car.deleted_at) return null;
  const { data: seller, error: sellerError } = await sb.from("users")
    .select("id,role,status,access_state,phone,is_banned,deleted_at,deactivated_at").eq("id", car.dealer_id).maybeSingle();
  if (sellerError) throw sellerError;
  const options = contactOptions(car, seller);
  return options ? { car, seller, options } : null;
}

export async function getListingContactOptions(req, res) {
  const result = await resolveContact(req.params.id, getSupabase());
  if (!result) return res.status(404).json({ success: false, message: "Vehicle contact is not available" });
  res.set("Cache-Control", "no-store");
  return res.json({ success: true, data: result.options });
}

/** Stable retry identifier, derived only from a random event ID and public listing context.
 * No user, device, session, IP or phone number is persisted. */
export function interestEventId(eventId, carId, kind) {
  const hex = createHash("sha256").update(`${eventId}:${carId}:${kind}`).digest("hex").slice(0, 32);
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-8${hex.slice(17,20)}-${hex.slice(20)}`;
}

export async function recordListingInterest(req, res) {
  const { eventId, kind } = req.body || {};
  if (typeof eventId !== "string" || !uuid.test(eventId) || !kinds.has(kind)) {
    return res.status(400).json({ success: false, message: "Invalid interest event" });
  }
  const sb = getSupabase();
  const { data: car, error } = await sb.from("cars").select("id,dealer_id,status,approved,deleted_at").eq("id", req.params.id).maybeSingle();
  if (error) throw error;
  // Match the contact-options approval boundary even if a legacy row is marked available.
  if (!car || car.deleted_at || car.approved === false || !["available", "sold"].includes(car.status) || !car.dealer_id) {
    return res.status(404).json({ success: false, message: "Car not found" });
  }
  // Existing events table and its primary key are the concurrency/idempotency boundary.
  const { error: writeError } = await sb.from("events").upsert({
    id: interestEventId(eventId, car.id, kind),
    user_id: null,
    event_type: `listing_${kind}`,
    target_id: car.id,
    data: { sellerId: car.dealer_id },
  }, { onConflict: "id", ignoreDuplicates: true });
  if (writeError) throw writeError;
  // A signed-in buyer who explicitly chose Call or WhatsApp is an enquiry, not anonymous interest: link it to the seller's existing
  // lead record. Guests stay anonymous (no identity is stored). Failure here never blocks the buyer from calling or messaging.
  let leadRecorded = false;
  const buyerId = req.user?.id ? String(req.user.id) : null;
  if (buyerId && (kind === "call_intent" || kind === "whatsapp_intent") && car.status === "available" && String(car.dealer_id) !== buyerId) {
    try {
      const contact = await resolveContact(car.id, sb); // same seller/listing eligibility as the contact options
      if (contact && (kind === "call_intent" ? contact.options.phone : contact.options.whatsapp)) {
        const { recordBuyerContactIntent } = await import("./leadService.js");
        await recordBuyerContactIntent({ buyerId, dealerId: String(car.dealer_id), vehicleId: car.id, channel: kind === "call_intent" ? "call" : "whatsapp", eventId });
        leadRecorded = true;
      }
    } catch (leadError) {
      logError("Contact intent could not be linked to a lead", leadError, { carId: car.id, kind });
    }
  }
  return res.json({ success: true, leadRecorded });
}
