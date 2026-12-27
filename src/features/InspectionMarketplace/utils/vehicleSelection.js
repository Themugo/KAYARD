// Manual entry is supported: listing facets are suggestions, not a complete vehicle registry.
export const normalizeRegistration = value => typeof value === 'string' ? value.trim().replace(/ +/g, ' ').toUpperCase() : '';
export function vehicleErrors(vehicle, year = new Date().getFullYear()) {
  /** @type {Record<string, string>} */
  const errors = {};
  for (const [field, max] of [['vehicleMake', 80], ['vehicleModel', 120]]) {
    const value = vehicle[field];
    if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /[\x00-\x1f\x7f]/.test(value) || !/[\p{L}\p{N}]/u.test(value)) errors[field] = `Enter a valid ${field === 'vehicleMake' ? 'make' : 'model'} (up to ${max} characters).`;
  }
  if (!Number.isInteger(vehicle.vehicleYear) || vehicle.vehicleYear < 1886 || vehicle.vehicleYear > year + 1) errors.vehicleYear = `Enter a year from 1886 to ${year + 1}.`;
  const registration = normalizeRegistration(vehicle.vehicleRegistration);
  if (registration.length < 2 || registration.length > 40 || !/^[A-Z0-9][A-Z0-9 -]*[A-Z0-9]$/.test(registration)) errors.vehicleRegistration = 'Enter a registration using letters, numbers, spaces or hyphens.';
  return errors;
}
