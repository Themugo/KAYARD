// Canonical provider-wide scheduling, using Kenya civil-time minutes.
// A booking reserves [start,end). No unconfigured travel buffer is invented.
export function minuteOfDay(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(?::00)?$/.test(value)) return null;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
}
export function packageDuration(value) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const duration = Number(value);
  return Number.isInteger(duration) && duration >= 15 && duration <= 600 ? duration : null;
}
export function appointmentInterval(time, duration, closingTime) {
  const start = minuteOfDay(time);
  const length = packageDuration(duration);
  const close = minuteOfDay(closingTime);
  if (start == null || length == null || close == null || start + length > close) return null;
  return { start, end: start + length };
}
export function formatMinute(minute) {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}
export function bookingInterval(booking) {
  const start = minuteOfDay(booking.scheduled_time);
  const end = minuteOfDay(booking.estimated_end_time);
  // Missing/invalid historic duration is not evidence of a 30-minute job.
  // Conservatively block this provider's day until the record is reconciled.
  return start != null && end != null && end > start
    ? { start, end }
    : { start: 0, end: 1440 };
}
export function overlaps(a, b) {
  return a.start < b.end && b.start < a.end;
}
export function slotConflicts(interval, bookings) {
  return bookings.some(booking => !['cancelled', 'no_show'].includes(booking.status) && overlaps(interval, bookingInterval(booking)));
}
