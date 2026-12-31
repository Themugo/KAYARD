import { z } from "zod";

// Car query validation schemas
export const carListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  keyword: z.string().optional(),
  brand: z.string().optional(),
  model: z.string().optional(),
  city: z.string().optional(),
  location: z.string().optional(),
  minPrice: z.coerce.number().positive().optional(),
  maxPrice: z.coerce.number().positive().optional(),
  yearMin: z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1).optional(),
  yearMax: z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1).optional(),
  year: z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1).optional(),
  body: z.string().optional(),
  bodyType: z.string().optional(),
  fuel: z.string().optional(),
  fuel_type: z.string().optional(),
  transmission: z.string().optional(),
  color: z.string().optional(),
  condition: z.string().optional(),
  mileageMin: z.coerce.number().positive().optional(),
  mileageMax: z.coerce.number().positive().optional(),
  county: z.string().optional(),
  status: z.enum(["active", "sold", "pending", "rejected"]).optional(),
  category: z.string().optional(),
  auctionStatus: z.enum(["draft", "live", "ended"]).optional(),
  featured: z.coerce.boolean().optional(),
  isPromoted: z.coerce.boolean().optional(),
  sort: z.string().optional(),
  sortBy: z.enum(["createdAt", "price", "views", "clicks"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  seller: z.string().optional(),
  ids: z.string().max(3699).refine(value => {
    const ids = value.split(",");
    return ids.length <= 100 && ids.every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));
  }, "Expected up to 100 comma-separated vehicle UUIDs").optional(),
  dealerType: z.enum(["dealer", "private"]).optional(),
  vin: z.string().optional(),
  engine: z.string().optional(),
  drivetrain: z.enum(["FWD", "RWD", "AWD", "4WD"]).optional(),
});


export const searchFacetsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  keyword: z.string().trim().max(100).optional(),
  brand: z.string().optional(),
  model: z.string().optional(),
  city: z.string().optional(),
  minPrice: z.coerce.number().positive().optional(),
  maxPrice: z.coerce.number().positive().optional(),
  yearMin: z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1).optional(),
  yearMax: z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1).optional(),
  body: z.string().optional(),
  bodyType: z.string().optional(),
  fuel: z.string().optional(),
  fuelType: z.string().optional(),
  transmission: z.string().optional(),
  color: z.string().optional(),
  condition: z.string().optional(),
  mileageMax: z.coerce.number().positive().optional(),
  dealerId: z.string().optional(),
});

export const carSearchQuerySchema = z.object({
  q: z.string().min(1).max(100).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  brand: z.string().optional(),
  model: z.string().optional(),
  minPrice: z.coerce.number().positive().optional(),
  maxPrice: z.coerce.number().positive().optional(),
  year: z.coerce.number().int().min(1900).max(new Date().getFullYear() + 1).optional(),
  county: z.string().optional(),
});

// User query validation schemas
export const userListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  role: z.enum(["user", "dealer", "admin", "superadmin", "ghost_checker", "moderator", "ad_manager", "marketing", "escrow_officer", "technical_support", "hr", "accounts"]).optional(),
  isEmailVerified: z.coerce.boolean().optional(),
  isVerified: z.coerce.boolean().optional(),
  sortBy: z.enum(["createdAt", "name", "email"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

// Dealer query validation schemas
export const dealerListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  county: z.string().optional(),
  isVerified: z.coerce.boolean().optional(),
  sortBy: z.enum(["createdAt", "name", "rating"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

// Analytics query validation schemas
export const analyticsQuerySchema = z.object({
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  period: z.enum(["day", "week", "month", "year"]).optional(),
  groupBy: z.enum(["day", "week", "month"]).optional(),
});

// Bid query validation schemas
export const bidListQuerySchema = z.object({
  carId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
  userId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(["createdAt", "amount"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

// Payment query validation schemas
export const paymentListQuerySchema = z.object({
  status: z.enum(["pending", "completed", "failed", "refunded"]).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(["createdAt", "amount"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

// Notification query validation schemas
export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  isRead: z.coerce.boolean().optional(),
  type: z.string().optional(),
});

// Review query validation schemas
export const reviewListQuerySchema = z.object({
  carId: z.string().uuid().optional(),
  dealerId: z.string().uuid().optional(),
  // Shared by public review-list endpoints and the admin moderation queue.
  // Only the admin service applies this filter; public endpoints continue to
  // expose approved reviews unless the caller is the review owner.
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(["createdAt", "rating"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

// Chat query validation schemas
export const chatListQuerySchema = z.object({
  includeThread: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  unreadOnly: z.coerce.boolean().optional(),
  // Admin moderation filters; optional so existing user-chat callers remain compatible.
  search: z.string().trim().max(120).optional(),
  isBlocked: z.enum(["true", "false"]).optional(),
});

// Message query validation schemas
export const messageListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
});

// Inspection query validation schemas
export const inspectionListQuerySchema = z.object({
  status: z.enum(["pending", "in-progress", "completed", "cancelled"]).optional(),
  carId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
  inspectorId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

// Escrow query validation schemas
export const escrowListQuerySchema = z.object({
  status: z.enum(["held", "released", "refunded", "disputed"]).optional(),
  carId: z.string().regex(/^[0-9a-f]{24}$/i).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(["createdAt", "amount"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

// Dispute query validation schemas
export const disputeListQuerySchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(["createdAt", "updatedAt"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

// Dealer subscription administration query validation.
export const subscriptionAdminQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  planId: z.string().trim().min(1).max(64).optional(),
  status: z.enum(["pending", "active", "expired", "cancelled"]).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
});
