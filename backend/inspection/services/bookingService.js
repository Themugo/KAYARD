// ============================================================
// KAYARD INSPECTION MARKETPLACE - BOOKING SERVICE
// ============================================================

import db from './dbAdapter.js';
import { appointmentInterval, formatMinute, packageDuration, slotConflicts } from './appointmentIntegrity.js';
import { validateServiceCoverage } from './serviceCoverage.js';
import { bookingReplayIdentity, bookingReplayMatches, bookingCreationResponse } from './bookingReplay.js';
import { getSupabase } from '../../utils/supabase.js';
import { notifyBookingCreated, notifyInspectorAssigned } from './inspectionNotify.js';
import { AppError } from '../../utils/AppError.js';
import { logInfo, logError } from '../../utils/logger.js';
import { incrementCounter } from '../../config/metrics.js';
import { assertStaffAssignable } from './workforceService.js';
import { assignBooking as assignBookingAuthoritative } from './organizationService.js';
import { isEligibleProviderRow } from './providerDiscoveryService.js';
import { capacityFor, assertHasCapacity, noCapacityMessage, NO_CAPACITY_CODE } from '../../professionals/capacity.js';

/**
 * Generate booking reference
 */
const generateBookingReference = () => {
  const prefix = 'KAYARD';
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${timestamp}-${random}`;
};

/**
 * Booking Service - Handles inspection bookings
 */
// ---- Scheduling rules (Kenya has no DST: EAT is a fixed UTC+3, so the offset is explicit and never depends on the server's timezone) ----
const EAT = '+03:00';
const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export function nairobiNow(now = new Date()) {
  const shifted = new Date(now.getTime() + 3 * 3600e3);
  return { date: shifted.toISOString().slice(0, 10), time: shifted.toISOString().slice(11, 16) };
}
/** Throws AppError(400) unless date+time is a future, 30-minute-aligned slot inside the business's published hours for that weekday. */
export function assertBookableSlot(provider, date, time, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date)) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time))) throw new AppError('Choose a valid date and time', 400);
  const calendarDate = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(calendarDate.getTime()) || calendarDate.toISOString().slice(0, 10) !== date) throw new AppError('Choose a valid calendar date', 400);
  const at = Date.parse(`${date}T${time}:00${EAT}`);
  if (!Number.isFinite(at)) throw new AppError('Choose a valid date and time', 400);
  if (at <= now.getTime()) throw new AppError('Choose a date and time in the future', 400);
  if (Number(time.slice(3)) % 30 !== 0) throw new AppError('Inspections start on the hour or half hour', 400);
  const today = nairobiNow(now).date;
  if (date === today && provider.same_day_available === false) throw new AppError('This business does not take same-day bookings', 400);
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
  if ((dow === 0 || dow === 6) && provider.weekend_available === false) throw new AppError('This business does not inspect on weekends', 400);
  const hours = provider.business_hours?.[DAY_NAMES[dow]];
  if (!hours?.enabled || !hours.open || !hours.close) throw new AppError('This business is not available on that day', 400);
  if (time < hours.open || time >= hours.close) throw new AppError(`This business is open ${hours.open}-${hours.close} on that day`, 400);
}

class BookingService {
  /** Non-reserving, authenticated selection preflight. Final creation still
   * revalidates all inputs and handles conflicts at INSERT time. */
  async validateSelection(providerId, selection) {
    const pkg = await db.findById('inspection_packages', selection.packageId);
    if (!pkg || !pkg.is_active || String(pkg.provider_id) !== String(providerId)) throw new AppError('Package is no longer available from this provider', 409, { code: 'PACKAGE_UNAVAILABLE' });
    const provider = await db.findById('inspection_providers', providerId);
    if (!isEligibleProviderRow(provider)) throw new AppError('Provider is no longer eligible', 409, { code: 'PROVIDER_UNAVAILABLE' });
    await assertHasCapacity(provider);
    let branch = null;
    if (selection.branchId) {
      branch = await db.findOne('inspection_branches', { id: selection.branchId, provider_id: provider.id });
      if (!branch || branch.status !== 'active') throw new AppError('Selected branch is not available', 409, { code: 'BRANCH_UNAVAILABLE' });
    }
    if (selection.staffId) await assertStaffAssignable(provider.id, selection.staffId);
    const coverageError = validateServiceCoverage(provider, selection, branch);
    if (coverageError) throw new AppError('This location cannot be verified against the provider’s configured service area', 409, { code: coverageError });
    assertBookableSlot(provider, selection.scheduledDate, selection.scheduledTime);
    const weekday = DAY_NAMES[new Date(`${selection.scheduledDate}T12:00:00Z`).getUTCDay()];
    const interval = appointmentInterval(selection.scheduledTime, pkg.estimated_duration_minutes, provider.business_hours[weekday].close);
    if (!interval) throw new AppError('Package duration does not fit this appointment', 409, { code:'APPOINTMENT_DURATION_UNAVAILABLE' });
    const bookings = await db.find('inspection_bookings', {provider_id:provider.id,scheduled_date:selection.scheduledDate,status:{$nin:['cancelled','no_show']}});
    if (slotConflicts(interval,bookings)) throw new AppError('This appointment is no longer available',409,{code:'APPOINTMENT_CONFLICT'});
    if (pkg.price == null || pkg.price === '' || !Number.isFinite(Number(pkg.price)) || Number(pkg.price) < 0) throw new AppError('Package price unavailable',409,{code:'PACKAGE_PRICE_UNAVAILABLE'});
    return { providerId:provider.id, packageId:pkg.id, scheduledDate:selection.scheduledDate, scheduledTime:selection.scheduledTime, estimatedEndTime:formatMinute(interval.end), reserved:false };
  }

  /**
   * Create a new booking
   */
  async createBooking(bookingData, customerId) {
    if (!customerId) throw new AppError('Authentication required', 401);
    const identity = bookingReplayIdentity(bookingData);
    const replay = async () => {
      const existing = await db.findOne('inspection_bookings', { customer_id: customerId, booking_request_key: identity.key });
      if (!existing) return null;
      if (!bookingReplayMatches(existing, identity)) throw new AppError('This request identifier was already used with different details', 409, { code: 'BOOKING_REQUEST_CHANGED' });
      return bookingCreationResponse(existing);
    };
    const previous = await replay();
    if (previous) return previous;
    // Validate package exists
    const pkg = await db.findById('inspection_packages', bookingData.packageId);
    if (!pkg || !pkg.is_active) {
      throw new AppError('Inspection package not found', 404);
    }

    // Get provider
    const provider = await db.findById('inspection_providers', pkg.provider_id);
    if (!provider || provider.status !== 'active' || provider.verification_status !== 'verified') {
      throw new AppError('Provider not available', 400);
    }
    // R17: the booking must be against a publicly eligible business (lifecycle + canonical model, same predicate as discovery) that can
    // actually put an eligible professional on the work. Fails closed, before any slot or payment is created.
    if (!isEligibleProviderRow(provider)) throw new AppError('Provider not available', 400);
    await assertHasCapacity(provider);

    // Public bookings are only allowed against a currently active, verified
    // provider. The package/provider relationship above is authoritative; the
    // browser cannot redirect a booking to another provider.

    // Enforce the provider's published service model. Do not silently accept a
    // mobile booking when mobile inspection is disabled, or a workshop booking
    // when no workshop service is published.
    if (bookingData.isMobile && !provider.offers_mobile) {
      throw new AppError('Mobile inspection is not available from this provider', 400);
    }
    if (bookingData.isMobile === false && !provider.has_workshop) {
      throw new AppError('Workshop inspection is not available from this provider', 400);
    }

    // Stage 5F.16: an optional branch choice must be an ACTIVE branch of THIS provider (the composite FK makes any other value
    // impossible at the database; this check turns it into a clear 400 instead of a constraint failure).
    let branchId = null;
    let branch = null;
    if (bookingData.branchId) {
      branch = await db.findOne('inspection_branches', { id: bookingData.branchId, provider_id: provider.id });
      if (!branch || branch.status !== 'active') throw new AppError('Selected branch is not available', 400);
      branchId = branch.id;
    }

    if (bookingData.staffId) {
      // R17: a customer-chosen inspector is an ASSIGNMENT. It passes the same eligibility contract as every other path
      // (same business, confirmed + active + available, inspecting role, APPROVED + UNEXPIRED inspector profile).
      await assertStaffAssignable(provider.id, bookingData.staffId);
    }

    const coverageError = validateServiceCoverage(provider, bookingData, branch);
    if (coverageError) throw new AppError('The selected location cannot be verified against the provider’s configured service area', 409, { code: coverageError });

    assertBookableSlot(provider, bookingData.scheduledDate, bookingData.scheduledTime);
    const weekday = DAY_NAMES[new Date(`${bookingData.scheduledDate}T12:00:00Z`).getUTCDay()];
    const interval = appointmentInterval(bookingData.scheduledTime, pkg.estimated_duration_minutes, provider.business_hours[weekday].close);
    if (!interval) throw new AppError('The selected package cannot fit within published business hours', 409, { code: 'APPOINTMENT_DURATION_UNAVAILABLE' });

    // Check availability
    const slotFilters = {
      provider_id: provider.id,
      scheduled_date: bookingData.scheduledDate,
      status: { $nin: ['cancelled', 'no_show'] },
    };
    // The existing unique index reserves a provider-wide slot, regardless of staff.

    const existingBookings = await db.find('inspection_bookings', slotFilters);
    if (slotConflicts(interval, existingBookings)) {
      const recovered = await replay();
      if (recovered) return recovered;
      throw new AppError('Time slot not available for the selected duration', 409, { code: 'APPOINTMENT_CONFLICT' });
    }

    // Calculate price
    let mobileFee = 0;
    if (bookingData.isMobile && provider.mobile_inspection_fee) {
      mobileFee = provider.mobile_inspection_fee;
    }

    // Monetary authority stays server-side: package price and mobile fee are
    // resolved from the canonical provider/package records. Client input
    // cannot reduce the payable amount.
    const basePrice = Number(pkg.price);
    if (pkg.price == null || pkg.price === "" || !Number.isFinite(basePrice) || basePrice < 0) {
      throw new AppError('Inspection package price is invalid', 500);
    }
    if (!Number.isFinite(mobileFee) || mobileFee < 0) {
      throw new AppError('Provider mobile inspection fee is invalid', 500);
    }
    const totalPrice = basePrice + mobileFee;

    // Create booking
    const booking = {
      booking_reference: generateBookingReference(),
      booking_request_key: identity.key,
      booking_request_hash: identity.fingerprint,
      provider_id: pkg.provider_id,
      branch_id: branchId,
      package_id: pkg.id,
      inspection_type: pkg.inspection_type,
      customer_id: customerId,
      customer_name: bookingData.customerName,
      customer_email: bookingData.customerEmail,
      customer_phone: bookingData.customerPhone,
      vehicle_make: bookingData.vehicleMake,
      vehicle_model: bookingData.vehicleModel,
      vehicle_year: bookingData.vehicleYear,
      vehicle_registration: bookingData.vehicleRegistration,
      vehicle_vin: bookingData.vehicleVin,
      vehicle_type: bookingData.vehicleType,
      inspection_country: bookingData.country || provider.country,
      inspection_county: bookingData.county,
      inspection_town: bookingData.town,
      inspection_address: bookingData.inspectionAddress,
      inspection_latitude: bookingData.latitude,
      inspection_longitude: bookingData.longitude,
      is_mobile: bookingData.isMobile !== false,
      seller_name: bookingData.sellerName,
      seller_phone: bookingData.sellerPhone,
      seller_is_dealer: bookingData.sellerIsDealer || false,
      scheduled_date: bookingData.scheduledDate,
      scheduled_time: bookingData.scheduledTime,
      estimated_end_time: formatMinute(interval.end),
      // The migration verifies this range against the canonical package and enforces
      // exclusion under concurrency. An unmigrated schema rejects this write.
      appointment_window: `[${interval.start},${interval.end})`,
      assigned_staff_id: bookingData.staffId,
      status: 'booked',
      customer_notes: bookingData.notes,
      base_price: basePrice,
      mobile_fee: mobileFee,
      discount: 0,
      total_price: totalPrice,
      currency: pkg.currency || 'KES',
      payment_status: 'pending',
      created_at: new Date(),
      updated_at: new Date(),
    };

    let result;
    try {
      result = await db.create('inspection_bookings', booking);
    } catch (error) {
      if (['23505', '23P01'].includes(error?.code)) {
        const recovered = await replay();
        if (recovered) return recovered;
        throw new AppError('Time slot not available', 409, { code: 'APPOINTMENT_CONFLICT' });
      }
      throw error;
    }

    // Initial status history is inserted by the database trigger in the same
    // transaction as the booking. No post-insert history failure can masquerade
    // as a failed booking. Only the first successful insertion notifies.
    try { await notifyBookingCreated(result.id); } catch (error) { logError('Booking notification failed after creation', { bookingId: result.id, error: error?.message }); }
    logInfo('Booking created', { bookingId: result.id, reference: booking.booking_reference });
    incrementCounter('inspection_booking_created');

    return bookingCreationResponse(result);
  }

  /**
   * Get booking by ID
   */
  async getBookingById(bookingId) {
    const booking = await db.findById('inspection_bookings', bookingId);
    if (!booking) {
      throw new AppError('Booking not found', 404);
    }
    return booking;
  }

  /**
   * Get booking by reference
   */
  async getBookingByReference(reference, customerId) {
    if (!customerId || typeof reference !== 'string' || !/^[A-Za-z0-9-]{1,100}$/.test(reference)) {
      throw new AppError('Booking not found', 404);
    }
    const booking = await db.findOne('inspection_bookings', { booking_reference: reference, customer_id: customerId });
    if (!booking) {
      throw new AppError('Booking not found', 404);
    }
    return booking;
  }

  /**
   * Get booking details (for customer/provider view)
   */
  async getBookingDetails(bookingId, userType = 'customer', actorId = null) {
    const booking = await this.getBookingById(bookingId);

    if (userType === 'customer' && (!actorId || String(booking.customer_id) !== String(actorId))) {
      throw new AppError('You do not have access to this booking', 403);
    }

    // Get package info
    const pkg = await db.findById('inspection_packages', booking.package_id);

    // Get provider info
    const provider = await db.findById('inspection_providers', booking.provider_id);

    // Get assigned staff
    let staff = null;
    if (booking.assigned_staff_id) {
      staff = await db.findById('inspection_staff', booking.assigned_staff_id);
    }

    // Get report if exists
    let report = null;
    if (booking.status === 'report_generated' || booking.status === 'customer_reviewed' || booking.status === 'closed') {
      report = await db.findOne('inspection_reports', { booking_id: bookingId });
    }

    // Format response based on user type
    const baseInfo = {
      id: booking.id,
      reference: booking.booking_reference,
      status: booking.status,
      scheduledDate: booking.scheduled_date,
      scheduledTime: booking.scheduled_time,
      estimatedEndTime: booking.estimated_end_time,
      inspectionType: booking.inspection_type,
      isMobile: booking.is_mobile,
      totalPrice: booking.total_price,
      currency: booking.currency,
      paymentStatus: booking.payment_status,
      createdAt: booking.created_at,
    };

    if (userType === 'customer') {
      return {
        ...baseInfo,
        vehicle: {
          make: booking.vehicle_make,
          model: booking.vehicle_model,
          year: booking.vehicle_year,
          registration: booking.vehicle_registration,
        },
        location: {
          county: booking.inspection_county,
          town: booking.inspection_town,
          address: booking.inspection_address,
          latitude: booking.inspection_latitude,
          longitude: booking.inspection_longitude,
        },
        seller: {
          name: booking.seller_name,
          phone: booking.seller_phone,
          isDealer: booking.seller_is_dealer,
        },
        provider: {
          id: provider.id,
          name: provider.company_name,
          logo: provider.logo_url,
          phone: provider.phone,
        },
        inspector: staff ? {
          id: staff.id,
          name: `${staff.first_name} ${staff.last_name}`,
          photo: staff.photo_url,
        } : null,
        package: pkg ? {
          id: pkg.id,
          name: pkg.name,
          description: pkg.description,
          duration: pkg.estimated_duration_minutes,
        } : null,
        report: report ? {
          id: report.id,
          number: report.report_number,
          overallScore: report.overall_score,
          overallCondition: report.overall_condition,
          // Report assets are served only by the authenticated report endpoint.
        } : null,
      };
    } else {
      return {
        ...baseInfo,
        customer: {
          id: booking.customer_id,
          name: booking.customer_name,
          email: booking.customer_email,
          phone: booking.customer_phone,
        },
        vehicle: {
          make: booking.vehicle_make,
          model: booking.vehicle_model,
          year: booking.vehicle_year,
          registration: booking.vehicle_registration,
          vin: booking.vehicle_vin,
        },
        location: {
          county: booking.inspection_county,
          town: booking.inspection_town,
          address: booking.inspection_address,
          latitude: booking.inspection_latitude,
          longitude: booking.inspection_longitude,
        },
        seller: {
          name: booking.seller_name,
          phone: booking.seller_phone,
          isDealer: booking.seller_is_dealer,
        },
        inspector: staff ? {
          id: staff.id,
          name: `${staff.first_name} ${staff.last_name}`,
          role: staff.role,
          photo: staff.photo_url,
        } : null,
        package: pkg,
        report,
        internalNotes: booking.internal_notes,
      };
    }
  }

  /**
   * Update booking status
   */
  async updateBookingStatus(bookingId, newStatus, userId, staffId = null, notes = null, providerId = null) {
    const booking = await this.getBookingById(bookingId);
    if (providerId && String(booking.provider_id) !== String(providerId)) {
      throw new AppError('Booking does not belong to this provider', 403);
    }

    // Stage 5F.16: assignment is NOT a generic status change. It carries eligibility, branch-scope, payment and concurrency rules
    // that live in kayard_org_booking_assign, so it is only reachable through assignInspector().
    if (newStatus === 'inspector_assigned') {
      throw new AppError('Use the assignment endpoint to assign an inspector', 400);
    }

    const validTransitions = {
      'booked': ['confirmed', 'cancelled'],
      'confirmed': ['inspector_assigned', 'cancelled'],
      'inspector_assigned': ['travelling', 'cancelled'],
      'travelling': ['inspection_started', 'no_show'],
      'inspection_started': ['inspection_complete'],
      'inspection_complete': ['report_generated'],
      // report_generated -> customer_reviewed -> closed are CUSTOMER/system steps (review, acceptance, 7-day auto-close). A provider can never
      // close its own job: closing unlocks settlement.
    };

    const allowed = validTransitions[booking.status] || [];
    if (!allowed.includes(newStatus)) {
      throw new AppError(`Cannot transition from ${booking.status} to ${newStatus}`, 400);
    }

    const updates = {
      status: newStatus,
      status_changed_at: new Date(),
      updated_at: new Date(),
    };

    // Update timestamps based on status
    switch (newStatus) {
      case 'confirmed':
        updates.confirmed_at = new Date();
        break;
      case 'inspection_started':
        updates.started_at = new Date();
        break;
      case 'cancelled':
        updates.cancelled_at = new Date();
        break;
    }

    if (notes) {
      updates.internal_notes = notes;
    }

    await db.update('inspection_bookings', bookingId, updates);

    // Add status history
    await this.addStatusHistory(bookingId, booking.status, newStatus, userId, staffId, notes);

    logInfo('Booking status updated', { bookingId, oldStatus: booking.status, newStatus });
    incrementCounter('inspection_status_change', { from: booking.status, to: newStatus });

    return this.getBookingById(bookingId);
  }

  /**
   * Add status history entry
   */
  async addStatusHistory(bookingId, fromStatus, toStatus, userId, staffId = null, notes = null) {
    const entry = {
      booking_id: bookingId,
      from_status: fromStatus,
      to_status: toStatus,
      changed_by: userId,
      staff_id: staffId,
      notes,
      created_at: new Date(),
    };

    return db.create('inspection_status_history', entry);
  }

  /**
   * Assign inspector to booking
   */
  async assignInspector(bookingId, staffId, userId, providerId = null) {
    const booking = await this.getBookingById(bookingId);
    if (providerId && String(booking.provider_id) !== String(providerId)) {
      throw new AppError('Booking does not belong to this provider', 403);
    }
    // Stage 5F.16: one transactional, DB-authorised path (actor standing + branch scope + inspector eligibility + payment gate +
    // row lock + audit). The legacy in-app status check and two-step write are replaced by it.
    await assignBookingAuthoritative(userId, bookingId, staffId);
    try { const st = await db.findById('inspection_staff', staffId); await notifyInspectorAssigned(bookingId, st?.user_id); } catch { /* notification is best-effort */ }
    return this.getBookingById(bookingId);
  }

  /**
   * The customer accepts the delivered inspection. Closing is what makes a booking settlement-eligible, and it is blocked by an open dispute.
   */
  async acceptInspection(bookingId, userId) {
    const booking = await this.getBookingById(bookingId);
    if (String(booking.customer_id) !== String(userId)) throw new AppError('You do not have access to this booking', 403);
    const { data, error } = await getSupabase().rpc('kayard_close_inspection_booking_atomic', { p_booking_id: bookingId, p_actor_id: userId, p_auto: false });
    if (error) throw new AppError(error.message || 'Could not close the inspection', 409);
    return { ...(data || {}), booking: await this.getBookingById(bookingId) };
  }

  /**
   * Cancel booking
   */
  async cancelBooking(bookingId, reason, userId) {
    const booking = await this.getBookingById(bookingId);
    if (String(booking.customer_id) !== String(userId)) {
      throw new AppError('You do not have access to this booking', 403);
    }

    if (['closed', 'cancelled', 'no_show'].includes(booking.status)) {
      throw new AppError('Cannot cancel booking in current status', 400);
    }

    // Customer self-service cancellation is deliberately limited to unpaid
    // bookings. The inspection refund RPC currently performs ledger accounting
    // and marks a refund completed; it does not call a payment-provider refund
    // API or verify an external refund callback. Never cancel a paid booking
    // while merely calculating and returning a notional refund amount.
    if (booking.payment_status !== 'pending') {
      throw new AppError(
        'This booking has a payment record and cannot be cancelled through self-service. Contact KAYARD.KE Support for a reviewed refund.',
        409,
        { paymentStatus: booking.payment_status || null, refundInitiated: false }
      );
    }

    // Conditional write prevents a stale cancellation from overwriting a payment
    // that has already settled. The payment RPC also needs its own terminal-
    // status guard (added in the companion migration) for the opposite ordering.
    const cancelledRows = await db.updateMany('inspection_bookings', {
      id: bookingId,
      payment_status: 'pending',
      status: { $nin: ['closed', 'cancelled', 'no_show'] },
    }, {
      status: 'cancelled',
      cancellation_reason: reason,
      status_changed_at: new Date(),
      cancelled_at: new Date(),
      updated_at: new Date(),
    });

    if (!cancelledRows.length) {
      throw new AppError(
        'The booking changed while cancellation was being processed. Refresh the booking and contact KAYARD.KE Support if payment was made.',
        409,
        { refundInitiated: false }
      );
    }

    await this.addStatusHistory(bookingId, booking.status, 'cancelled', userId, null, 'Unpaid booking cancelled; no refund was due');

    return {
      booking: await this.getBookingById(bookingId),
      refundAmount: 0,
      refundPercentage: 0,
      refundStatus: 'not_applicable_unpaid_booking',
    };
  }

  /**
   * Get customer bookings
   */
  async getCustomerBookings(customerId, filters = {}) {
    const query = { customer_id: customerId };

    if (filters.status) {
      query.status = filters.status;
    }

    if (filters.upcoming) {
      query.scheduled_date = { $gte: new Date().toISOString().split('T')[0] };
      query.status = { $nin: ['cancelled', 'closed'] };
    }

    const bookings = await db.find('inspection_bookings', query, {
      sort: { scheduled_date: -1, scheduled_time: -1 }
    });

    return Promise.all(bookings.map(b => this.getBookingDetails(b.id, 'customer', customerId)));
  }

  /**
   * Get provider bookings
   */
  async getInspectorBookings(userId, filters = {}) {
    // Stage 5F.16: only LIVE memberships count (confirmed + active, on an active branch). An ended, suspended or pending
    // membership no longer exposes work, and a person with memberships in several organizations sees all of their own assignments.
    const memberships = await db.find('inspection_staff', { user_id: userId, is_active: true, affiliation_status: 'confirmed' }, { limit: 50 });
    const branchIds = [...new Set(memberships.filter((m) => m.branch_id).map((m) => m.branch_id))];
    const liveBranches = new Set();
    for (const id of branchIds) { const br = await db.findById('inspection_branches', id); if (br && br.status === 'active') liveBranches.add(id); }
    const staff = memberships.filter((m) => !m.branch_id || liveBranches.has(m.branch_id));
    if (!staff.length) return { items: [], total: 0, page: 1, limit: 20, totalPages: 0 };

    const query = { assigned_staff_id: { $in: staff.map((m) => m.id) } };
    if (filters.status) query.status = filters.status;
    if (filters.date) query.scheduled_date = filters.date;

    const page = Math.max(1, parseInt(filters.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(filters.limit, 10) || 20));
    const skip = (page - 1) * limit;
    const bookings = await db.find('inspection_bookings', query, {
      sort: { scheduled_date: 1, scheduled_time: 1 }, skip, limit,
    });
    const total = await db.count('inspection_bookings', query);

    return {
      items: await Promise.all(bookings.map((booking) => this.getBookingDetails(booking.id, 'provider'))),
      total, page, limit, totalPages: Math.ceil(total / limit),
      staff: { id: staff[0].id, role: staff[0].role, firstName: staff[0].first_name, lastName: staff[0].last_name },
    };
  }

  async getProviderBookings(providerId, filters = {}) {
    const query = { provider_id: providerId };

    if (filters.status) {
      query.status = filters.status;
    }

    if (filters.date) {
      query.scheduled_date = filters.date;
    }

    if (filters.fromDate) {
      query.scheduled_date = { ...query.scheduled_date, $gte: filters.fromDate };
    }

    if (filters.toDate) {
      query.scheduled_date = { ...query.scheduled_date, $lte: filters.toDate };
    }

    if (filters.staffId) {
      query.assigned_staff_id = filters.staffId;
    }

    const page = parseInt(filters.page) || 1;
    const limit = parseInt(filters.limit) || 20;
    const skip = (page - 1) * limit;

    const bookings = await db.find('inspection_bookings', query, {
      sort: { scheduled_date: 1, scheduled_time: 1 },
      skip,
      limit,
    });

    const total = await db.count('inspection_bookings', query);

    const items = await Promise.all(bookings.map(b => this.getBookingDetails(b.id, 'provider')));

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get available time slots for a date
   */
  async getAvailableSlots(providerId, date, staffId = null, packageId = null) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new AppError('Choose a valid calendar date', 400);
    const parsed = new Date(`${date}T12:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new AppError('Choose a valid calendar date', 400);
    const provider = await db.findById('inspection_providers', providerId);
    if (!isEligibleProviderRow(provider)) {   // R16B: slots are public; an unpublished/unverified/unclassified business has none
      throw new AppError('Provider not found', 404);
    }
    // R17: a listed business with no eligible professional must never advertise a bookable slot.
    if ((await capacityFor(provider.id)) <= 0) {
      return { slots: [], available: false, code: NO_CAPACITY_CODE, message: noCapacityMessage(provider.business_type) };
    }

    // Get business hours for the day
    const dayOfWeek = DAY_NAMES[new Date(`${date}T12:00:00Z`).getUTCDay()];
    const businessHours = provider.business_hours?.[dayOfWeek];

    if (!businessHours?.enabled) {
      return { slots: [], message: 'Provider not available on this day' };
    }

    // A selected package gives precise duration. Before selection, show only
    // starts that can fit every configured active package (a conservative preview).
    const packages = await db.find('inspection_packages', { provider_id: providerId, is_active: true });
    const eligible = packageId ? packages.filter(pkg => String(pkg.id) === String(packageId)) : packages;
    if (!eligible.length || eligible.some(pkg => packageDuration(pkg.estimated_duration_minutes) == null)) {
      return { date, slots: [], available: false, code: 'PACKAGE_DURATION_UNAVAILABLE', message: 'No compatible package duration is available' };
    }
    const duration = Math.max(...eligible.map(pkg => packageDuration(pkg.estimated_duration_minutes)));

    // Get existing bookings for the date
    const existingBookings = await db.find('inspection_bookings', {
      provider_id: providerId,
      scheduled_date: date,
      status: { $nin: ['cancelled', 'no_show'] }
    });

    // Use the same rules as booking creation; align starts to the clock, not opening minutes.
    const slots = [];
    const now = new Date();
    for (let minute = 0; minute < 1440; minute += 30) {
      const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
      try { assertBookableSlot(provider, date, time, now); } catch (error) {
        if (error instanceof AppError) continue;
        throw error;
      }
      const interval = appointmentInterval(time, duration, businessHours.close);
      if (!interval) continue;
      slots.push({ time, available: !slotConflicts(interval, existingBookings), isPast: false });
    }

    return {
      date,
      slots,
      workingHours: businessHours,
    };
  }
}

export const bookingService = new BookingService();
export default bookingService;
