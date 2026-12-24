/** Keep the persisted title contract while deriving vehicle identity from make/model.
 * Legacy titles remain a fallback for incomplete historical projections. */
export function vehicleIdentity(brand?: string | null, model?: string | null): string {
  const make = String(brand ?? '').trim().replace(/\s+/g, ' ');
  const type = String(model ?? '').trim().replace(/\s+/g, ' ');
  if (!make || !type) return make || type;
  const lowerMake = make.toLowerCase();
  const lowerModel = type.toLowerCase();
  return lowerModel === lowerMake || lowerModel.startsWith(lowerMake + ' ') ? type : make + ' ' + type;
}
export function vehicleDisplayName(vehicle: { brand?: string | null; make?: string | null; model?: string | null; title?: string | null }): string {
  const brand = vehicle.brand || vehicle.make;
  const identity = vehicleIdentity(brand, vehicle.model);
  return brand?.trim() && vehicle.model?.trim() ? identity : vehicle.title?.trim() || identity || 'Vehicle';
}
