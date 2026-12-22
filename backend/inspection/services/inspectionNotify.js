// Best-effort in-app notifications for the inspection business relationship. NEVER throws and never blocks the money/state change that
// triggered it: a failed notification is logged, the booking/payment/settlement outcome stands.
import db from './dbAdapter.js';
import { logError } from '../../utils/logger.js';

async function send(user, title, message, link, data = {}) {
  if (!user) return null;
  try {
    const { createNotification } = await import('../../controllers/notificationController.js');
    return await createNotification({ user, title, message, type: 'inspection', link, data });
  } catch (err) {
    logError('Inspection notification failed', { error: err.message, title });
    return null;
  }
}

async function parties(bookingId) {
  try {
    const booking = await db.findById('inspection_bookings', bookingId);
    if (!booking) return {};
    const provider = booking.provider_id ? await db.findById('inspection_providers', booking.provider_id) : null;
    return { booking, provider, customerId: booking.customer_id, ownerId: provider?.user_id };
  } catch (err) {
    logError('Inspection notification lookup failed', { error: err.message, bookingId });
    return {};
  }
}
const ref = (b) => b?.booking_reference || String(b?.id || '').slice(0, 8);

export async function notifyBookingCreated(bookingId) {
  const { booking, customerId, ownerId } = await parties(bookingId);
  if (!booking) return;
  const when = `${booking.scheduled_date} ${booking.scheduled_time}`;
  await send(ownerId, 'New inspection booking', `Booking ${ref(booking)} for ${booking.vehicle_make || ''} ${booking.vehicle_model || ''} on ${when}. It is confirmed once the customer pays.`, '/inspection/provider/bookings', { bookingId });
  await send(customerId, 'Inspection booking received', `Your booking ${ref(booking)} on ${when} is reserved. Pay to confirm it.`, `/inspection/bookings/${bookingId}`, { bookingId });
}
export async function notifyBookingPaid(bookingId) {
  const { booking, customerId, ownerId } = await parties(bookingId);
  if (!booking) return;
  await send(customerId, 'Payment received', `We received your payment for inspection ${ref(booking)}. The business will confirm and assign an inspector.`, `/inspection/bookings/${bookingId}`, { bookingId });
  await send(ownerId, 'Booking paid', `Booking ${ref(booking)} is paid. Confirm it and assign an inspector.`, '/inspection/provider/bookings', { bookingId });
}
export async function notifyInspectorAssigned(bookingId, staffUserId) {
  const { booking, customerId } = await parties(bookingId);
  if (!booking) return;
  await send(staffUserId, 'Inspection assigned to you', `You are assigned to booking ${ref(booking)} on ${booking.scheduled_date} ${booking.scheduled_time}.`, '/inspection/provider/bookings', { bookingId });
  await send(customerId, 'Inspector assigned', `An inspector has been assigned to your booking ${ref(booking)}.`, `/inspection/bookings/${bookingId}`, { bookingId });
}
export async function notifyReportReady(bookingId) {
  const { booking, customerId } = await parties(bookingId);
  if (booking) await send(customerId, 'Your inspection report is ready', `The report for booking ${ref(booking)} is ready to view.`, `/inspection/bookings/${bookingId}`, { bookingId });
}
export async function notifyDisputeOpened(bookingId, actorId) {
  const { booking, customerId, ownerId } = await parties(bookingId);
  if (!booking) return;
  const other = String(actorId) === String(customerId) ? ownerId : customerId;
  await send(other, 'Inspection dispute opened', `A dispute was opened on booking ${ref(booking)}. Our team will review it; you can add evidence.`, `/inspection/bookings/${bookingId}`, { bookingId });
}
export async function notifyRefund(bookingId, amount) {
  const { booking, customerId, ownerId } = await parties(bookingId);
  if (!booking) return;
  await send(customerId, 'Inspection refund', `A refund of KES ${amount} was recorded for booking ${ref(booking)}.`, `/inspection/bookings/${bookingId}`, { bookingId });
  await send(ownerId, 'Inspection refund recorded', `A refund of KES ${amount} was recorded against booking ${ref(booking)}.`, '/inspection/provider/bookings', { bookingId });
}
export async function notifySettlementPaid(result) {
  try {
    // The payout RPC returns only { settlementId, status }, so the settlement row is read back for the provider and the amount.
    const id = result?.settlementId || result?.id;
    const settlement = id ? await db.findById('inspection_settlements', id) : null;
    if (!settlement || result?.idempotent) return;
    const provider = settlement.provider_id ? await db.findById('inspection_providers', settlement.provider_id) : null;
    await send(provider?.user_id, 'Settlement paid out', `Your settlement of KES ${settlement.net_amount} has been paid out.`, '/inspection/provider/earnings', { settlementId: settlement.id });
  } catch (err) { logError('Settlement notification failed', { error: err.message }); }
}
export async function notifyProviderDecision(providerId, decision, notes) {
  try {
    const provider = await db.findById('inspection_providers', providerId);
    const titles = { approve: 'Your business was approved', reject: 'Your application was not approved', request_info: 'More information needed', suspend: 'Your business was suspended', reinstate: 'Your business was reinstated' };
    await send(provider?.user_id, titles[decision] || 'Application update', notes ? String(notes).slice(0, 300) : (titles[decision] || 'Your application was updated'), '/inspection/provider/onboarding', { providerId, decision });
  } catch (err) { logError('Decision notification failed', { error: err.message }); }
}

export async function notifyFeeTermsChanged(userId, summary, effectiveFrom) {
  try {
    await send(userId, 'Your platform fee terms changed', `${summary}${effectiveFrom ? ` Effective ${new Date(effectiveFrom).toISOString().slice(0, 10)}.` : ''} Bookings already paid keep the terms they were paid under.`, '/inspection/provider/earnings', {});
  } catch (err) { logError('Fee notification failed', { error: err.message }); }
}
