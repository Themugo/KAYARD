import { z } from 'zod';

const uuid = z.string().uuid();
const text = (max) => z.string().trim().min(1).max(max);
const nullableText = (max) => z.string().trim().min(1).max(max).nullable().optional();
const jsonObject = z.record(z.string(), z.unknown());

export const providerProfileSchema = z.object({
  companyName: text(160).optional(),
  phone: text(40).optional(),
  country: text(80).optional(),
  county: text(120).optional(),
  town: text(120).optional(),
  address: text(240).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  serviceTypes: z.array(text(80)).max(20).optional(),
}).passthrough();

export const nearbyProviderQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lon: z.coerce.number().finite().min(-180).max(180),
  serviceType: nullableText(80),
  radiusKm: z.coerce.number().finite().gt(0).max(500).default(50),
});

export const reportIdParamsSchema = z.object({ reportId: uuid });
export const bookingIdParamsSchema = z.object({ bookingId: uuid });
export const disputeIdParamsSchema = z.object({ disputeId: uuid });
export const jobIdParamsSchema = z.object({ jobId: uuid });
export const requestIdParamsSchema = z.object({ requestId: uuid });

export const purchaseReportSchema = z.object({
  paymentReference: text(160),
});

export const disputeBodySchema = z.object({
  type: text(80),
  description: text(4000),
});

export const disputeEvidenceSchema = z.object({
  type: text(80),
  evidence: jsonObject.default({}),
});

export const serviceJobTransitionSchema = z.object({
  status: z.enum(['requested', 'quoted', 'accepted', 'scheduled', 'in_progress', 'completed', 'cancelled', 'disputed', 'refunded']),
  reason: nullableText(2000),
});

export const adminInspectionDisputeResolutionSchema = z.object({
  decision: text(80),
  refundAmount: z.coerce.number().finite().nonnegative().nullable().optional(),
  reason: nullableText(4000),
});

export const adminServiceJobDisputeResolutionSchema = z.object({
  decision: text(80),
  reason: nullableText(4000),
});

export const inspectionPaymentSchema = z.object({
  method: z.enum(['mpesa', 'card', 'bank_transfer', 'cash']),
  reference: text(160),
});

export const inspectionPaymentInitiateSchema = z.object({
  phone: text(30),
});

// Customer booking input is deliberately limited to scheduling, customer,
// vehicle and location data. Monetary fields (price, mobile fee, discount and
// total) are never accepted from the browser. Zod's object schema strips any
// unknown fields before the controller receives the body.
export const inspectionBookingSchema = z.object({
  requestId: uuid.optional(),
  packageId: uuid,
  customerName: text(160),
  customerEmail: z.string().trim().email().max(240),
  customerPhone: text(40),
  vehicleMake: text(80).refine(v => !/[\x00-\x1f\x7f]/.test(v) && /[\p{L}\p{N}]/u.test(v), "Invalid vehicle make"),
  vehicleModel: text(120).refine(v => !/[\x00-\x1f\x7f]/.test(v) && /[\p{L}\p{N}]/u.test(v), "Invalid vehicle model"),
  vehicleYear: z.number().int().min(1886).max(new Date().getFullYear() + 1),
  vehicleRegistration: text(40).transform(v => v.replace(/ +/g, " ").toUpperCase()).refine(v => /^[A-Z0-9][A-Z0-9 -]*[A-Z0-9]$/.test(v), "Invalid vehicle registration"),
  vehicleVin: nullableText(80),
  vehicleType: nullableText(80),
  country: nullableText(80),
  county: nullableText(120),
  town: nullableText(120),
  inspectionAddress: nullableText(400),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  isMobile: z.boolean().default(true),
  sellerName: nullableText(160),
  sellerPhone: nullableText(40),
  sellerIsDealer: z.boolean().default(false),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scheduledTime: z.string().regex(/^\d{2}:\d{2}(?::\d{2})?$/),
  staffId: uuid.optional(),
  branchId: uuid.optional(),
  notes: z.string().trim().max(4000).optional(),
});

// Private, read-only preflight: validate a selection without creating or holding a booking.
export const inspectionSelectionSchema = inspectionBookingSchema.pick({
  packageId:true, county:true, town:true, inspectionAddress:true, country:true,
  latitude:true, longitude:true, isMobile:true, scheduledDate:true, scheduledTime:true, staffId:true, branchId:true,
});

// ---- Provider self-service configuration (owner-side). Strict: unknown keys are refused, money and time are range-checked. ----
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24h)');
const dayHours = z.object({ enabled: z.boolean(), open: hhmm.optional(), close: hhmm.optional() }).strict()
  .refine((d) => !d.enabled || (d.open && d.close && d.open < d.close), 'open must be before close when a day is enabled');
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
export const businessHoursSchema = z.object(Object.fromEntries(DAYS.map((d) => [d, dayHours.optional()]))).strict();
export const providerUpdateSchema = z.object({
  company_name: text(160).optional(), trading_name: nullableText(160), email: z.string().trim().email().max(254).optional(),
  phone: text(40).optional(), whatsapp: nullableText(40), website: z.string().trim().url().max(300).nullable().optional(),
  county: text(120).optional(), town: text(120).optional(), address: text(300).optional(),
  latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(),
  service_radius_km: z.number().min(0).max(500).optional(), description: z.string().trim().max(4000).nullable().optional(),
  has_workshop: z.boolean().optional(), offers_mobile: z.boolean().optional(),
  mobile_inspection_fee: z.number().min(0).max(1000000).optional(),
  weekend_available: z.boolean().optional(), same_day_available: z.boolean().optional(),
  languages: z.array(text(40)).max(20).optional(), vehicle_types: z.array(text(40)).max(30).optional(), inspection_types: z.array(text(60)).max(30).optional(),
  commercial_vehicles: z.boolean().optional(), electric_vehicles: z.boolean().optional(), luxury_vehicles: z.boolean().optional(),
  business_hours: businessHoursSchema.optional(), payment_methods: z.array(text(40)).max(10).optional(),
  bank_name: nullableText(120), bank_account_name: nullableText(160), bank_account_number: z.string().trim().regex(/^[0-9A-Za-z-]{4,34}$/, 'Invalid account number').nullable().optional(),
  mpesa_paybill: z.string().trim().regex(/^\d{4,10}$/, 'Paybill/till must be 4-10 digits').nullable().optional(), mpesa_account: nullableText(60),
  insurance_policy: nullableText(120), insurance_expires_at: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  registration_number: nullableText(80), tax_id: nullableText(80),
}).strict();

export const inspectionPackageSchema = z.object({
  name: text(120), description: z.string().trim().max(1000).nullable().optional(),
  inspectionType: z.string().trim().min(1).max(60).optional(),
  price: z.number().min(500, 'Minimum package price is KES 500').max(1000000),
  currency: z.literal('KES').optional(),
  estimatedDurationMinutes: z.number().int().min(15).max(600).optional(),
  isActive: z.boolean().optional(),
}).strict();
export const inspectionPackageUpdateSchema = inspectionPackageSchema.partial().strict();

// Inspection report payload: every category score is 0-100 (the same scale as inspection_reports.overall_score and its CHECK).
const score100 = z.number().min(0).max(100).optional();
export const inspectionReportSchema = z.object({
  engineScore: score100, transmissionScore: score100, suspensionScore: score100, brakesScore: score100, electricalScore: score100,
  interiorScore: score100, exteriorScore: score100, bodyScore: score100, paintScore: score100, tyresScore: score100,
  undercarriageScore: score100, roadTestScore: score100,
  findings: z.array(z.object({}).passthrough()).max(500).optional(),
}).passthrough().refine((r) => Object.keys(r).some((k) => /Score$/.test(k)), 'Provide at least one category score');
