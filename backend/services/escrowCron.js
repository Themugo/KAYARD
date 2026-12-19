// backend/services/escrowCron.js - Production v2.0 (State Machine)
// ─────────────────────────────────────────────────────────────
// Runs hourly. Auto-releases funded escrows after N days if
// buyer hasn't confirmed vehicle and seller hasn't confirmed
// delivery. Sends warnings at N-2 days and notifications to
// both parties. Uses escrow.transitionTo() for atomic state
// machine transitions.
//
// ENV:
//   ESCROW_AUTO_RELEASE_DAYS=N    (fallback ONLY when no valid persisted release policy exists)
//   ESCROW_CRON_ENABLED=true     (default: true)
//   ESCROW_AUTO_RELEASE_ENABLED=false (default: false) - automatic release of funds is OFF unless an owner explicitly sets "true"
//     (FIN-1: until now it was off only by accident, because the warnings query failed and aborted the run before release).
// ─────────────────────────────────────────────────────────────

import { getIO } from "../utils/io.js";
import { logInfo, logWarn, logError } from "../utils/logger.js";
import { addNotificationJob } from "../queues/notificationQueue.js";
import { STATES } from "./escrowStateMachine.js";
import { findAll, findOne, create, update } from "../db/index.js";
import { autoReleaseEscrow } from "./escrow.service.js";
import { resolveEscrowReleasePolicy } from "./escrowReleasePolicy.service.js";
import { escrowDueAt } from "../utils/escrowReleaseTerms.js";
import { isSupabaseConnected } from "../utils/supabase.js";

// The release period is NOT read from the environment here any more: see services/escrowReleasePolicy.service.js
// (persisted policy first, ESCROW_AUTO_RELEASE_DAYS only as a fallback). Funded escrows are judged by their own recorded terms.
// DELIVERED_DISPUTE_WINDOW_DAYS is a separate, pre-existing window that starts when delivery is confirmed; it is not the release period.
const DELIVERED_DISPUTE_WINDOW_DAYS = 3;
const ENABLED = process.env.ESCROW_CRON_ENABLED !== "false";
const QUEUE_MODE = process.env.QUEUE_MODE === "true";
const AUTO_RELEASE_ENABLED = process.env.ESCROW_AUTO_RELEASE_ENABLED === "true";

const notify = async (userId, title, message, type = "escrow") => {
  try {
    if (QUEUE_MODE) {
      await addNotificationJob({ userId, title, message, type, channels: ["push"] });
      return;
    }
    const notif = await create("notifications", { user: userId, title, message, type });
    getIO()?.to(`user_${userId}`).emit("notification", notif);
  } catch (e) {
    logError("Notify failed", e);
  }
};

// NOTE: the delivered-state filters below query `deliveredAt`. They used to
// query `deliveryConfirmedAt`, a column that does not exist; PostgREST rejects
// that, findAll() throws, and the throw aborted runDisputeWarnings() before
// runAutoRelease() was ever reached, so neither ran.
// ── AUTO-RELEASE ────────────────────────────────────────────
const runAutoRelease = async () => {
  const policy = await resolveEscrowReleasePolicy();
  const RELEASE_DAYS = policy.releaseDays;
  const deliverCutoff = new Date(Date.now() - DELIVERED_DISPUTE_WINDOW_DAYS * 86_400_000).toISOString();

  const fundedAll = await findAll("escrows", { filters: { status: [STATES.FUNDED, STATES.VEHICLE_CONFIRMED] } });
  const funded = fundedAll.filter((e) => escrowDueAt(e, RELEASE_DAYS).getTime() <= Date.now());
  const delivered = await findAll("escrows", {
    filters: { status: STATES.DELIVERED, deliveredAt: { $lte: deliverCutoff } },
  });
  const stale = [...funded, ...delivered];

  if (stale.length === 0) return;

  logInfo("EscrowCron: stale escrows", { count: stale.length, days: RELEASE_DAYS });

  for (const escrow of stale) {
    try {
      // Auto-release logic: transition to released if possible
      if (escrow.status !== STATES.FUNDED && escrow.status !== STATES.VEHICLE_CONFIRMED && escrow.status !== STATES.DELIVERED) continue;
      const car = escrow.car ? await findOne("cars", { id: escrow.car }) : null;
      const carTitle = car?.title || "the vehicle";

      const seller = escrow.seller ? await findOne("users", { id: escrow.seller }) : null;
      const buyer = escrow.buyer ? await findOne("users", { id: escrow.buyer }) : null;

      await autoReleaseEscrow(escrow.id);

      if (seller) {
        await notify(seller.id, "💰 Escrow Released",
          `Payment for ${carTitle} has been automatically released to your account after ${RELEASE_DAYS} days.`);
      }
      if (buyer) {
        await notify(buyer.id, "✅ Escrow Closed",
          `Your escrow for ${carTitle} was automatically released after ${RELEASE_DAYS} days. Deal complete.`);
      }

      // Parties only (this was a broadcast to every connected socket, with the amount).
      for (const userId of [escrow.buyer, escrow.seller].filter(Boolean)) {
        getIO()?.to(`user_${userId}`).emit("escrowReleased", { escrowId: escrow.id, amount: escrow.amount, autoReleased: true });
      }
      logInfo("Auto-released escrow", { escrowId: escrow.id, amount: escrow.amount });
    } catch (err) {
      logError("Auto-release failed", err, { escrowId: escrow.id });
    }
  }
};

// ── DISPUTE WARNINGS ────────────────────────────────────────
const runDisputeWarnings = async () => {
  const RELEASE_DAYS = (await resolveEscrowReleasePolicy()).releaseDays;
  const deliverWarningDate = new Date(Date.now() - 1 * 86_400_000).toISOString();

  const fundedAll = await findAll("escrows", {
    filters: { status: [STATES.FUNDED, STATES.VEHICLE_CONFIRMED], warningSent: { $ne: true } },
  });
  const funded = fundedAll.filter((e) => escrowDueAt(e, RELEASE_DAYS).getTime() - 2 * 86_400_000 <= Date.now());
  const delivered = await findAll("escrows", {
    filters: { status: STATES.DELIVERED, deliveredAt: { $lte: deliverWarningDate }, warningSent: { $ne: true } },
  });
  const approaching = [...funded, ...delivered];

  for (const escrow of approaching) {
    try {
      await update("escrows", escrow.id, { warningSent: true });
      const car = escrow.car ? await findOne("cars", { id: escrow.car }) : null;
      const carTitle = car?.title || "a vehicle";
      const buyer = escrow.buyer ? await findOne("users", { id: escrow.buyer }) : null;
      const seller = escrow.seller ? await findOne("users", { id: escrow.seller }) : null;

      if (escrow.status === STATES.DELIVERED) {
        if (buyer) {
          await notify(buyer.id, "⚠️ Escrow Auto-Release Tomorrow",
            `Delivery for ${carTitle} was confirmed. Funds will auto-release tomorrow unless you raise a dispute.`);
        }
        if (seller) {
          await notify(seller.id, "⚠️ Escrow Auto-Release Tomorrow",
            `Funds for ${carTitle} will auto-release tomorrow.`);
        }
        getIO()?.to("admins").emit("notification", {
          title: "Escrow Approaching Auto-Release (DELIVERED)",
          message: `Escrow #${escrow.id.toString().slice(-8)} for ${carTitle} (KES ${escrow.amount}) was delivered and will auto-release tomorrow.`,
          type: "escrow",
        });
      } else {
        if (buyer) {
          await notify(buyer.id, "⚠️ Escrow Expiring Soon",
            `Your escrow for ${carTitle} will auto-release in 2 days. Have you inspected the vehicle? Contact admin if you have an issue.`);
        }
        if (seller) {
          await notify(seller.id, "⚠️ Escrow Expiring Soon",
            `Escrow for ${carTitle} will auto-release in 2 days. Ensure delivery is confirmed.`);
        }
        getIO()?.to("admins").emit("notification", {
          title: "Escrow Approaching Auto-Release",
          message: `Escrow #${escrow.id.toString().slice(-8)} for ${carTitle} (KES ${escrow.amount}) releases in 2 days.`,
          type: "escrow",
        });
      }

      logInfo("Warning sent", { escrowId: escrow.id });
    } catch (err) {
      logError("Warning failed", err, { escrowId: escrow.id });
    }
  }
};

// ── START ───────────────────────────────────────────────────
let _cronHandle = null;

export const startEscrowCron = () => {
  if (!ENABLED) {
    logWarn("EscrowCron disabled (ESCROW_CRON_ENABLED=false)");
    return;
  }

  if (!isSupabaseConnected()) {
    logWarn("EscrowCron skipped: Supabase not connected");
    return;
  }

  const INTERVAL_MS = 60 * 60 * 1000;

  const run = async () => {
    // The two phases are independent: a failure in warnings must not decide whether funds move, and funds only move
    // when the owner has explicitly enabled automatic release.
    try {
      await runDisputeWarnings();
    } catch (err) {
      logError("EscrowCron warnings phase failed (FIN-1: escrows.warningSent is not mapped; see fieldMap.js)", err);
    }
    if (!AUTO_RELEASE_ENABLED) {
      logInfo("EscrowCron auto-release skipped (ESCROW_AUTO_RELEASE_ENABLED is not true)");
      return;
    }
    try {
      await runAutoRelease();
    } catch (err) {
      logError("EscrowCron auto-release phase failed", err);
    }
  };

  run();
  _cronHandle = setInterval(run, INTERVAL_MS);
  logInfo("EscrowCron started", { releasePolicy: "resolved per run from persisted policy; env is fallback only" });
  return _cronHandle;
};

export const stopEscrowCron = () => {
  if (_cronHandle) clearInterval(_cronHandle);
};
