import { emitCommunication, COMMUNICATION_EVENTS } from "./communicationEvents.service.js";
import { findById, findOne } from "../db/index.js";
import { logInfo, logWarn } from "../utils/logger.js";

// PAYMENT COMMUNICATION CONTRACT
//  * The customer pays by M-Pesa and receives Safaricom's own transaction SMS. KAYARD never sends a payment SMS pretending to be it.
//  * KAYARD sends the verified confirmation/receipt as: the buyer's in-system notice (plus e-mail when the buyer's address is verified),
//    and the DEALER's registered business e-mail plus their in-system notice (staff with earnings access get the bell only).
//  * A receipt is only issued AFTER the provider result was verified and settlement committed (see paymentCallback.service.js), and its
//    delivery key is the payment id, so a duplicate callback, a retry or an e-mail resend can never produce a second receipt.

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const kes = (n) => `KES ${Number(n || 0).toLocaleString("en-KE")}`;
const eat = (d) => new Date(d || Date.now()).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }) + " EAT";
const PURPOSE = { purchase: "Vehicle purchase", auction_win: "Auction balance payment", bid: "Bid confirmation fee", inspection: "Vehicle inspection", package_upgrade: "Dealer package" };
const DEALER_RECEIPT_TYPES = new Set(["purchase", "auction_win"]);

const receiptHtml = ({ heading, rows, nextSteps }) =>
  `<div style="font-family:Arial,sans-serif;padding:24px;max-width:560px"><h2 style="margin:0 0 12px">${esc(heading)}</h2>` +
  `<table style="border-collapse:collapse;width:100%">${rows.map(([k, v]) => `<tr><td style="padding:6px 8px;color:#64748b">${esc(k)}</td><td style="padding:6px 8px;font-weight:600">${esc(v)}</td></tr>`).join("")}</table>` +
  `<p style="margin-top:16px">${esc(nextSteps)}</p><p style="color:#94a3b8;font-size:12px">This confirmation was issued by KAYARD.KE after the M-Pesa result was verified. The M-Pesa SMS you receive comes from Safaricom.</p></div>`;

/**
 * Issue the receipts for ONE verified payment. `transaction` keeps the original shape (amount, carTitle, mpesaReceipt, user)
 * and may carry `payment` ({id,type,car,...}) and `dealerId` for the dealer side.
 */
export const sendDigitalReceipt = async (transaction) => {
  const userId = transaction.user?.id || transaction.user?._id || transaction.user;
  const payment = transaction.payment || null;
  const paymentId = payment?.id || transaction.id || null;
  const ref = transaction.mpesaReceipt || String(paymentId || "").slice(-8);
  const carTitle = transaction.carTitle || transaction.car?.title || "Vehicle";
  const when = eat(transaction.paidAt);
  const purpose = PURPOSE[payment?.type] || "Payment";
  const kayardRef = paymentId ? `KK-${String(paymentId).replace(/-/g, "").slice(0, 10).toUpperCase()}` : ref;
  const eventId = `receipt-${paymentId || ref}`;
  const outcomes = {};

  // ---- buyer: in-system notice always; e-mail only to a VERIFIED address
  try {
    const buyer = userId ? await findById("users", userId, "email,email_verified").catch(() => null) : null;
    const channels = ["in_app", ...(buyer?.email && (buyer.emailVerified ?? buyer.email_verified) ? ["email"] : [])];
    const dealerName = transaction.dealerName || null;
    const rows = [["KAYARD reference", kayardRef], ["M-Pesa receipt", ref], ["Description", carTitle], ...(dealerName ? [["Dealer", dealerName]] : []), ["Amount paid", kes(transaction.amount)], ["Date and time", when], ["Purpose", purpose], ["Status", "Paid and verified"], ["Outstanding balance", kes(transaction.outstandingBalance || 0)]];
    outcomes.buyer = await emitCommunication({
      userId, eventType: COMMUNICATION_EVENTS.RECEIPT_ISSUED, category: "transactional", title: "Payment confirmed",
      message: `Payment confirmed: ${kes(transaction.amount)} for ${carTitle}. KAYARD ref ${kayardRef}, M-Pesa receipt ${ref}, ${when}.`,
      channels, html: receiptHtml({ heading: "KAYARD.KE payment receipt", rows, nextSteps: "Open KAYARD.KE to follow the next step of your purchase." }),
      metadata: { paymentId, eventId, receipt: ref, carId: payment?.car || null, link: "/?nav=payments" },
    });
  } catch (error) {
    logWarn("Buyer receipt delivery failed", { error: error.message, userId });
  }

  // ---- dealer: registered business e-mail + in-system notice (only for payments that are the dealer's sale)
  const dealerId = transaction.dealerId || null;
  if (dealerId && DEALER_RECEIPT_TYPES.has(payment?.type)) {
    try {
      const rows = [["KAYARD reference", kayardRef], ["M-Pesa receipt", ref], ["Vehicle", carTitle], ["Dealer", transaction.dealerName || "Your dealership"], ["Amount paid", kes(transaction.amount)], ["Date and time", when], ["Purpose", purpose], ["Status", "Paid and verified"], ["Outstanding balance", kes(transaction.outstandingBalance || 0)]];
      outcomes.dealer = await emitCommunication({
        userId: dealerId, eventType: COMMUNICATION_EVENTS.RECEIPT_ISSUED, category: "transactional", title: `Payment received: ${carTitle}`,
        message: `A verified M-Pesa payment of ${kes(transaction.amount)} was received for ${carTitle}. KAYARD ref ${kayardRef}, M-Pesa receipt ${ref}, ${when}.`,
        channels: ["in_app", "email"], html: receiptHtml({ heading: "Payment received on KAYARD.KE", rows, nextSteps: "Open your dealer area to follow the settlement and handover of this vehicle." }),
        metadata: { paymentId, eventId: `${eventId}-dealer`, receipt: ref, carId: payment?.car || null, link: "/?nav=dealer-dashboard" },
      });
      const { notifyDealership } = await import("./dealershipNotifications.service.js");
      await notifyDealership(dealerId, { permission: "canViewEarnings", title: `Payment received: ${carTitle}`, message: `${kes(transaction.amount)} verified (M-Pesa ${ref}).`, type: "payment", skipOwner: true });
    } catch (error) {
      logWarn("Dealer receipt delivery failed", { error: error.message, dealerId });
    }
  }

  logInfo(`Receipt processing completed for ${ref}`);
  return outcomes;
};

/** Context for a receipt: listing title, dealer id and the dealer's business name (best effort; wording only). */
export const loadReceiptContext = async (payment) => {
  const ctx = { carTitle: "Vehicle", dealerId: null, dealerName: null };
  try {
    if (payment?.car) {
      const car = await findById("cars", payment.car, "title,dealer");
      ctx.carTitle = car?.title || ctx.carTitle;
      ctx.dealerId = car?.dealer || car?.dealerId || car?.dealer_id || null;
    }
    if (ctx.dealerId) {
      const [dealer, user] = await Promise.all([findOne("dealers", { user: ctx.dealerId }).catch(() => null), findById("users", ctx.dealerId, "name").catch(() => null)]);
      ctx.dealerName = dealer?.businessName || dealer?.business_name || user?.name || null;
    }
  } catch { /* receipt wording only */ }
  return ctx;
};
