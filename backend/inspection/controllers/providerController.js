// ============================================================
// KAYARD INSPECTION MARKETPLACE - CONTROLLERS
// ============================================================

import asyncHandler from '../../middleware/asyncHandler.js';
import { response } from '../../utils/response.js';
import { AppError } from '../../utils/AppError.js';
import { providerService, bookingService, reportService, settlementService } from '../services/index.js';
import providerMarketplaceService from '../services/providerMarketplaceService.js';
import db from '../services/dbAdapter.js';
import { initiatePayment } from '../../services/paymentService.js';
import { isEligibleProviderRow } from '../services/providerDiscoveryService.js';

/**
 * ============================================================
 * PROVIDER CONTROLLERS
 * ============================================================
 */

// Search providers
export const searchProviders = asyncHandler(async (req, res) => {
  // Raw query is handed to the discovery service, which whitelists, validates
  // and ignores any client-supplied status / verified values.
  const providers = await providerService.searchProviders(req.query || {});
  response.success(res, providers);
});

// Get provider profile (public)
export const getProviderProfile = asyncHandler(async (req, res) => {
  const profile = await providerService.getProviderProfile(req.params.providerId);
  response.success(res, profile);
});

// Get provider dashboard (provider view)
export const getProviderDashboard = asyncHandler(async (req, res) => {
  const dashboard = await providerService.getProviderDashboard(req.params.providerId);
  response.success(res, dashboard);
});

// Create provider
export const createProvider = asyncHandler(async (req, res) => {
  const provider = await providerService.createProvider(req.body, req.user.id);
  response.created(res, provider);
});

// Update provider
export const updateProvider = asyncHandler(async (req, res) => {
  const provider = await providerService.updateProvider(req.params.providerId, req.body);
  response.success(res, provider);
});

export const listOwnPackages = asyncHandler(async (req, res) => {
  response.success(res, await providerService.listOwnPackages(req.params.providerId));
});
export const createPackage = asyncHandler(async (req, res) => {
  response.created(res, await providerService.createPackage(req.params.providerId, req.body));
});
export const updatePackage = asyncHandler(async (req, res) => {
  response.success(res, await providerService.updatePackage(req.params.providerId, req.params.packageId, req.body));
});
export const archivePackage = asyncHandler(async (req, res) => {
  response.success(res, await providerService.archivePackage(req.params.providerId, req.params.packageId));
});

// Get provider earnings
export const getProviderEarnings = asyncHandler(async (req, res) => {
  const earnings = await providerService.getEarningsSummary(
    req.params.providerId,
    req.query.period || 'monthly'
  );
  response.success(res, earnings);
});

// Add credential
export const addCredential = asyncHandler(async (req, res) => {
  const credential = await providerService.addCredential(req.params.providerId, req.body);
  response.created(res, credential);
});

/**
 * ============================================================
 * BOOKING CONTROLLERS
 * ============================================================
 */

// Create booking
export const createBooking = asyncHandler(async (req, res) => {
  const booking = await bookingService.createBooking(req.body, req.user.id);
  response.created(res, booking);
});

// Get booking by reference
export const getBooking = asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const booking = await bookingService.getBookingByReference(req.params.reference, req.user.id);
  const details = await bookingService.getBookingDetails(booking.id, 'customer', req.user.id);
  response.success(res, details);
});

// Get customer bookings
export const getCustomerBookings = asyncHandler(async (req, res) => {
  const filters = {
    status: req.query.status,
    upcoming: req.query.upcoming === 'true',
  };
  const bookings = await bookingService.getCustomerBookings(req.user.id, filters);
  response.success(res, { bookings });
});

// Get provider bookings
export const getProviderBookings = asyncHandler(async (req, res) => {
  const provider = req.provider || await providerService.getProviderById(req.params.providerId);
  if (!provider) {
    response.notFound(res, 'Provider not found');
    return;
  }

  const result = await bookingService.getProviderBookings(provider.id, req.query);
  response.success(res, result);
});

// Update booking status
export const updateBookingStatus = asyncHandler(async (req, res) => {
  const { status, notes } = req.body;
  const booking = await bookingService.updateBookingStatus(
    req.params.bookingId,
    status,
    req.user.id,
    req.body.staffId,
    notes,
    req.params.providerId
  );
  response.success(res, booking);
});

// Assign inspector
export const assignInspector = asyncHandler(async (req, res) => {
  const { staffId } = req.body;
  const booking = await bookingService.assignInspector(
    req.params.bookingId,
    staffId,
    req.user.id,
    req.params.providerId
  );
  response.success(res, booking);
});

// Cancel booking
export const acceptInspection = asyncHandler(async (req, res) => {
  response.success(res, await bookingService.acceptInspection(req.params.bookingId, req.user.id));
});

export const cancelBooking = asyncHandler(async (req, res) => {
  const { reason } = req.body;
  const result = await bookingService.cancelBooking(
    req.params.bookingId,
    reason,
    req.user.id
  );
  response.success(res, result);
});

// Private selection check; never reserve or create a booking.
export const validateSelection = asyncHandler(async (req, res) => {
  const result = await bookingService.validateSelection(req.params.providerId, req.body);
  res.setHeader('Cache-Control', 'private, no-store');
  response.success(res, result);
});

// Get available slots
export const getAvailableSlots = asyncHandler(async (req, res) => {
  const { date, staffId, packageId } = req.query;
  if (packageId != null && typeof packageId !== "string") throw new AppError("Invalid package", 400);
  const slots = await bookingService.getAvailableSlots(req.params.providerId, date, staffId, packageId);
  response.success(res, slots);
});

/**
 * ============================================================
 * REPORT CONTROLLERS
 * ============================================================
 */

// Create report
export const createReport = asyncHandler(async (req, res) => {
  const report = await reportService.createReport(
    req.params.bookingId,
    req.body,
    req.user.id,
    req.params.providerId
  );
  response.created(res, report);
});

// Get report
export const getReport = asyncHandler(async (req, res) => {
  const report = await reportService.getReportDetails(req.params.reportId, {
    userId: req.user.id,
    role: req.user.role,
  });
  res.setHeader('Cache-Control', 'private, no-store');
  response.success(res, report);
});

// Get report by share token
export const getReportByShareToken = asyncHandler(async (req, res) => {
  throw new AppError('Public report sharing is unavailable pending privacy verification', 403);
});

// Generate PDF
export const generatePDF = asyncHandler(async (req, res) => {
  const result = await reportService.generatePDF(req.params.reportId, { providerId: req.params.providerId, userId: req.user.id, role: req.user.role });
  res.setHeader('Cache-Control', 'private, no-store');
  res.type('application/pdf').send(result);
});

export const downloadPDF = asyncHandler(async (req, res) => {
  const access = { userId: req.user.id, role: req.user.role };
  const pdf = await reportService.generatePDF(req.params.reportId, access);
  res.setHeader('Cache-Control', 'private, no-store');
  res.attachment('inspection-report.pdf').type('application/pdf').send(pdf);
});

// Share report
export const shareReport = asyncHandler(async (req, res) => {
  throw new AppError('Public report sharing is unavailable pending privacy verification', 403);
});

// Revoke share
export const revokeReportShare = asyncHandler(async (req, res) => {
  await reportService.revokeShare(req.params.reportId, { providerId: req.params.providerId, userId: req.user.id, role: req.user.role });
  response.success(res, { message: 'Share revoked' });
});

// Get inspection categories
export const getInspectionCategories = asyncHandler(async (req, res) => {
  const categories = reportService.getInspectionCategories();
  response.success(res, { categories });
});

/**
 * ============================================================
 * PAYMENT & SETTLEMENT CONTROLLERS
 * ============================================================
 */

// Initiate the real M-Pesa payment for an inspection booking. The amount is
// derived from the booking; the browser cannot choose the amount. The payment
// callback later invokes the canonical inspection financial RPC.
export const initiateInspectionPayment = asyncHandler(async (req, res) => {
  const booking = await bookingService.getBookingById(req.params.bookingId);
  if (String(booking.customer_id) !== String(req.user.id)) {
    throw new AppError('You do not have access to this booking', 403);
  }
  if (booking.payment_status === 'fully_paid') {
    return response.success(res, { paymentStatus: 'fully_paid', bookingId: booking.id });
  }
  const result = await initiatePayment({
    userId: req.user.id,
    carId: null,
    type: 'inspection',
    amount: Number(booking.total_price),
    phone: req.body.phone,
    metadata: { bookingId: booking.id, bookingReference: booking.booking_reference },
  });
  response.success(res, result);
});

// Process payment (service-controlled callback/reconciliation path)
export const processPayment = asyncHandler(async (req, res) => {
  const result = await settlementService.processPayment(req.params.bookingId, { ...req.body, userId: req.user.id });
  response.success(res, result);
});

// Process refund
export const processRefund = asyncHandler(async (req, res) => {
  const result = await settlementService.processRefund(
    req.params.bookingId,
    req.body,
    req.user.id
  );
  response.success(res, result);
});

// Generate settlement
export const generateSettlement = asyncHandler(async (req, res) => {
  const { periodStart, periodEnd } = req.body;
  const result = await settlementService.generateSettlement(
    req.params.providerId,
    periodStart,
    periodEnd,
    req.user.id
  );
  response.created(res, result);
});


export const markSettlementPaid = asyncHandler(async (req, res) => {
  const result = await settlementService.markSettlementPaid(
    req.params.settlementId,
    req.body,
    req.user.id
  );
  response.success(res, result);
});


// Get transactions
export const getTransactions = asyncHandler(async (req, res) => {
  const result = await settlementService.getProviderTransactions(
    req.params.providerId,
    req.query
  );
  response.success(res, result);
});

// Get settlements
export const getSettlements = asyncHandler(async (req, res) => {
  const result = await settlementService.getProviderSettlements(
    req.params.providerId,
    req.query
  );
  response.success(res, { settlements: result });
});

// Get earnings summary
export const getEarningsSummary = asyncHandler(async (req, res) => {
  const result = await settlementService.getEarningsSummary(
    req.params.providerId,
    req.query.period || 'monthly'
  );
  response.success(res, result);
});

/**
 * ============================================================
 * REVIEW CONTROLLERS
 * ============================================================
 */

// Submit review
export const submitReview = asyncHandler(async (req, res) => {
  const { bookingId, ratings, reviewText } = req.body || {};
  if (!bookingId || !ratings || !Number.isFinite(Number(ratings.overall))) {
    return response.error ? response.error(res, 'bookingId and ratings.overall are required', 400) : res.status(400).json({ success: false, message: 'bookingId and ratings.overall are required' });
  }

  const result = await providerMarketplaceService.submitReview(bookingId, req.user.id, Number(ratings.overall), reviewText);
  response.created(res, result);
});

// Get provider reviews
export const getProviderReviews = asyncHandler(async (req, res) => {
  // R16B: public reviews belong to an ELIGIBLE business only, and expose the review itself, never the reviewer, booking or staff identity.
  const provider = await db.findById('inspection_providers', req.params.providerId);
  if (!isEligibleProviderRow(provider)) return response.success(res, { reviews: [] });
  const rows = await db.find('inspection_reviews', {
    provider_id: req.params.providerId,
    is_published: true
  }, {
    sort: { created_at: -1 },
    limit: Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 50)
  });
  const reviews = (rows || []).map((r) => ({ id: r.id, rating: r.rating ?? r.overall_rating ?? null, comment: r.comment ?? r.review_text ?? null, createdAt: r.created_at }));
  response.success(res, { reviews });
});

export default {
  // Provider
  searchProviders,
  getProviderProfile,
  getProviderDashboard,
  createProvider,
  updateProvider,
  listOwnPackages,
  createPackage,
  updatePackage,
  archivePackage,
  getProviderEarnings,
  addCredential,
  // Booking
  createBooking,
  getBooking,
  getCustomerBookings,
  getProviderBookings,
  updateBookingStatus,
  assignInspector,
  cancelBooking,
  acceptInspection,
  getAvailableSlots,
  // Report
  createReport,
  getReport,
  getReportByShareToken,
  generatePDF,
  shareReport,
  revokeReportShare,
  getInspectionCategories,
  // Payment
  initiateInspectionPayment,
  processPayment,
  processRefund,
  generateSettlement,
  markSettlementPaid,
  getTransactions,
  getSettlements,
  getEarningsSummary,
  // Review
  submitReview,
  getProviderReviews,
};
