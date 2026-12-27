import { createHash } from 'node:crypto';

// Hash validated booking input, not caller-supplied price, ownership or status.
// The key is scoped to customer_id by the database. A supplied request UUID
// separates intentional new attempts; legacy clients get deterministic retry
// identity from identical normalized input.
const fields = [
  'packageId','customerName','customerEmail','customerPhone','vehicleMake','vehicleModel',
  'vehicleYear','vehicleRegistration','vehicleVin','vehicleType','country','county','town',
  'inspectionAddress','latitude','longitude','isMobile','sellerName','sellerPhone',
  'sellerIsDealer','scheduledDate','scheduledTime','staffId','branchId','notes',
];
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function bookingReplayIdentity(data) {
  const fingerprint = digest(fields.map(key => [key,data[key] ?? null]));
  return { fingerprint, key: data.requestId ? digest(['client',data.requestId]) : digest(['legacy',fingerprint]) };
}
export function bookingReplayMatches(row, identity) {
  return row?.booking_request_hash === identity.fingerprint;
}
export function bookingCreationResponse(row) {
  const { booking_request_key, booking_request_hash, appointment_window, bookingRequestKey, bookingRequestHash, appointmentWindow, ...result } = row;
  return result;
}
