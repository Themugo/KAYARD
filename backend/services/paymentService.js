// backend/services/paymentService.js — FIXED: emits socket events on confirmation
import { stkPush } from "./mpesaService.js";
import { sendDigitalReceipt } from "./receiptService.js";
import { getIO } from "../utils/io.js";
import { logWarn } from "../utils/logger.js";
import { recordPaymentEvent, recordPaymentAttempt } from "./paymentFinancialLifecycle.service.js";
import { findById, findOne, create, update } from "../db/index.js";
import { emitCommunication, COMMUNICATION_EVENTS } from "./communicationEvents.service.js";

const formatPhone = (phone) => {
  if (!phone) return null;
  phone = phone.toString().trim();
  if (phone.startsWith("0")) return "254" + phone.slice(1);
  if (phone.startsWith("+254")) return phone.slice(1);
  if (phone.startsWith("254")) return phone;
  return null;
};

// ── INITIATE ─────────────────────────────────────────────────
export const initiatePayment = async ({ userId, carId, type, amount, phone, metadata: suppliedMetadata = {} }) => {
  // Freeze the escrow decision at the moment the buyer is shown the price. The
  // settlement RPC (kayard_settle_purchase_payment_atomic) reads this instead of
  // the raw cars.escrow_enabled column, so the vehicle badge, the platform
  // switch and the seller's current capability (computeEffectiveEscrowEnabled)
  // are what decides whether a purchase is escrow-protected — not whatever the
  // column holds minutes later when the callback arrives.
  let metadata = suppliedMetadata;
  if (type === "purchase" && carId && metadata.escrowEligible === undefined) {
    const { getEffectiveEscrowForCar } = await import("./escrowCapability.service.js");
    const car = await findById("cars", carId, "escrowEnabled,dealer");
    const escrowEligible = car ? await getEffectiveEscrowForCar({ carEscrowEnabled: car.escrowEnabled, sellerId: car.dealer }) : false;
    metadata = { ...metadata, escrowEligible };
  }
  const formattedPhone = formatPhone(phone);
  if (!formattedPhone) return { success: false, message: "Invalid Safaricom number" };

  const existing = await findOne("payments", { user: userId, car: carId, status: "pending", type });
  if (existing) return { success: false, message: "Payment already in progress", payment: existing };

  // Create the authoritative payment record BEFORE calling M-Pesa.
  // Establish the authoritative local payment intent before touching M-Pesa.
  // This makes provider initiation recoverable and ensures a failed STK
  // request cannot leave an untracked external payment attempt.
  let payment;
  try {
    payment = await create("payments", {
      user: userId,
      car: carId,
      type,
      amount,
      referenceId: carId,
      referenceModel: "Car",
      phone: formattedPhone,
      status: "pending",
      processed: false,
      checkoutRequestId: null,
      mode: "mpesa",
      metadata,
    });
  } catch (error) {
    if (error?.code === "23505") {
      const raced = await findOne("payments", { user: userId, car: carId, status: "pending", type });
      if (raced) return { success: false, message: "Payment already in progress", payment: raced };
      if (type === "purchase" && carId) {
        const activeBuyer = await findOne("payments", { car: carId, status: "pending", type: "purchase" });
        if (activeBuyer) return { success: false, code: "PURCHASE_IN_PROGRESS", message: "Another purchase is already being processed for this vehicle" };
      }
    }
    throw error;
  }

  let stkRes;
  try {
    stkRes = await stkPush(formattedPhone, amount);
  } catch (error) {
    await update("payments", payment.id, { status: "failed", resultDesc: error.message || "M-Pesa STK initiation failed" }).catch((e) => logWarn("Failed to finalize STK initiation failure", { error: e.message, paymentId: payment.id }));
    throw error;
  }

  const checkoutID = stkRes?.CheckoutRequestID;
  if (!checkoutID) {
    await update("payments", payment.id, { status: "failed", resultDesc: "M-Pesa did not return a checkout request ID" });
    throw new Error("M-Pesa did not return a checkout request ID");
  }

  payment = await update("payments", payment.id, { checkoutRequestId: checkoutID });

  await create("mpesa_transactions", {
    checkoutRequestId: checkoutID,
    phone: formattedPhone,
    amount,
    status: payment.status,
    carId,
  }).catch((e) => console.warn("⚠️ Payment notification failed:", e.message));

  const attempt = await recordPaymentAttempt({ paymentId: payment.id, checkoutRequestId: checkoutID, status: "pending" }).catch((e) => {
    logWarn("Payment attempt audit record failed", { error: e.message, paymentId: payment.id });
    return null;
  });
  await recordPaymentEvent({ paymentId: payment.id, attemptId: attempt?.id || null, eventType: "stk_initiated", payload: { checkoutRequestId: checkoutID, amount, type, carId } }).catch((e) => logWarn("Payment initiation event audit failed", { error: e.message }));

  return {
    success: true,
    mode: "mpesa",
    checkoutID,
    checkoutRequestID: checkoutID,
    payment,
    message: "STK push sent, check your phone",
  };
};

// ── CONFIRM (fires socket events) ─────────────────────────────
export const confirmPayment = async ({ checkoutRequestID, receipt, amount }) => {
  const payment = await findOne("payments", { checkoutRequestId: checkoutRequestID });

  if (!payment) throw new Error("Payment record not found");
  if (payment.status === "success") return payment;

  if (Number(amount) !== Number(payment.amount)) {
    throw new Error(`Amount mismatch: expected ${payment.amount}, got ${amount}`);
  }

  if (payment.type === "escrow") {
    await update("payments", payment.id, { status: "failed", resultDesc: "Vehicle escrow cannot be funded through M-Pesa STK" });
    throw new Error("Vehicle escrow cannot be funded through M-Pesa STK");
  }

  const updatedPayment = await update("payments", payment.id, {
    status: "success",
    mpesaReceiptNumber: receipt,
    mpesaReceipt: receipt,
    paidAt: new Date().toISOString(),
  });

  const mpesaTxn = await findOne("mpesa_transactions", { checkoutRequestId: checkoutRequestID });
  if (mpesaTxn) {
    await update("mpesa_transactions", mpesaTxn.id, { status: "success", mpesaReceipt: receipt }).catch(
      (e) => console.warn("⚠️ Payment service notification failed:", e.message),
    );
  }

  // Canonical payment communication event. Receipt delivery is handled by the same gateway.
  try {
    const user = await findById("users", payment.user, "email,name,phone");
    if (user) await emitCommunication({
      userId: payment.user, eventType: COMMUNICATION_EVENTS.PAYMENT_SUCCESS, category: "transactional",
      title: "Payment confirmed",
      message: `Your KAYARD.KE payment of KES ${Number(payment.amount).toLocaleString("en-KE")} was confirmed.`,
      channels: ["in_app", "email"],
      metadata: { paymentId: payment.id, eventId: `confirmed-${payment.id}`, receipt, carId: payment.car || null },
    });
  } catch (e) { logWarn("Payment communication event failed", { error: e.message }); }

  // ── DIGITAL RECEIPT (email + SMS + WhatsApp) ──────────────
  try {
    const userDoc = await findById("users", payment.user, "email,name,phone");
    if (userDoc) {
      sendDigitalReceipt({
        amount: payment.amount,
        carTitle: payment.car?.toString() || "Vehicle",
        mpesaReceipt: receipt || String(payment.id).slice(-8),
        user: { email: userDoc.email, phone: userDoc.phone, id: payment.user }, // Phase 14.9: userDoc selects no id column
      }).catch((e) => logWarn("Digital receipt failed", { error: e.message }));
    }
  } catch (e) { logWarn("Digital receipt notification failed", { error: e.message }); }

  // If no escrow record exists (escrow disabled on car), mark car sold directly
  if (payment.car) {
    const car = await findById("cars", payment.car);
    if (car && !car.escrowEnabled) {
      await update("cars", car.id, { sold: true, status: "sold", isPaid: true, paymentStatus: "paid" });
    }
  }

  // ── EMIT: user gets real-time confirmation ──────────────────
  const io = getIO();
  if (io) {
    const payload = { checkoutID: checkoutRequestID, receipt, paymentId: payment.id };
    io.to(`user_${payment.user}`).emit("paymentSuccess", payload);
    if (payment.car) io.to(String(payment.car)).emit("paymentSuccess", payload);
  }

  return updatedPayment;
};

// ── FAIL ──────────────────────────────────────────────────────
export const failPayment = async (checkoutRequestID, resultDesc = "") => {
  const payment = await findOne("payments", { checkoutRequestId: checkoutRequestID });

  if (!payment || payment.status === "success") return;

  const updated = await update("payments", payment.id, { status: "failed", resultDesc });

  const mpesaTxn = await findOne("mpesa_transactions", { checkoutRequestId: checkoutRequestID });
  if (mpesaTxn) {
    await update("mpesa_transactions", mpesaTxn.id, { status: "failed" }).catch((e) =>
      console.warn("⚠️ Payment service notification failed:", e.message),
    );
  }

  const io = getIO();
  if (io) {
    const payload = { checkoutID: checkoutRequestID, reason: resultDesc };
    io.to(`user_${payment.user}`).emit("paymentFailed", payload);
    if (payment.car) io.to(String(payment.car)).emit("paymentFailed", payload);
  }
};
