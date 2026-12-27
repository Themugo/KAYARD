// Coverage is evaluated from provider configuration and the requested service
// point. County matching is never sufficient. This does not geocode addresses
// or guarantee road access/travel time.
const normalise = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLowerCase() : '';
function numeric(value, min, max) {
  if (value == null || value === '' || typeof value === 'boolean' || (typeof value !== 'number' && typeof value !== 'string')) return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}
function point(lat, lng) {
  const a = numeric(lat, -90, 90), b = numeric(lng, -180, 180);
  return a == null || b == null ? null : [a, b];
}
export function distanceKm(from, to) {
  const a = point(...from), b = point(...to);
  if (!a || !b) return null;
  const rad = value => value * Math.PI / 180;
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat/2)**2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng/2)**2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function validateServiceCoverage(provider, location, branch = null) {
  if (!normalise(location.county) || !normalise(location.town) || !normalise(location.inspectionAddress)) return 'LOCATION_REQUIRED';
  if (location.country && normalise(location.country) !== normalise(provider.country)) return 'OUTSIDE_SERVICE_COUNTRY';
  const facility = branch || provider;
  if (location.isMobile !== false) {
    if (provider.offers_mobile !== true) return 'MOBILE_UNAVAILABLE';
    const radius = numeric(provider.service_radius_km, 0, 500);
    const distance = distanceKm([provider.latitude, provider.longitude], [location.latitude, location.longitude]);
    if (radius == null || radius <= 0 || distance == null) return 'COVERAGE_UNVERIFIED';
    return distance <= radius ? null : 'OUTSIDE_SERVICE_RADIUS';
  }
  if (provider.has_workshop !== true) return 'WORKSHOP_UNAVAILABLE';
  // A workshop visit must use the configured location, not a customer-entered
  // address in the same county. A branch must have been resolved by the caller.
  return ['county', 'town', 'address'].every(key => normalise(facility[key]) &&
    normalise(facility[key]) === normalise(location[key === 'address' ? 'inspectionAddress' : key]))
    ? null : 'WORKSHOP_LOCATION_MISMATCH';
}
