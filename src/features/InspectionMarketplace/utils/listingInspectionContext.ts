import type { Vehicle } from '../../../types';

/** Only the existing public listing reference goes into navigation; no contact/location data is put in the URL. */
export function inspectionListingHref(id: string): string {
  const params = new URLSearchParams({nav:'inspection-marketplace',service:'inspection',inspectionVehicle:id});
  return '/?' + params.toString();
}
export interface ListingInspectionContext {
  vehicleId: string;
  reference: string;
  make: string;
  model: string;
  year: number;
  sellerId: string;
  sellerName: string;
  sellerIsDealer: boolean;
  location: string;
  county: string;
}
export function listingInspectionContext(vehicle: Vehicle): ListingInspectionContext {
  return {
    vehicleId: vehicle.id, reference: vehicle.id.slice(0,8),
    make: vehicle.make || '', model: vehicle.model || '', year: Number(vehicle.year) || 0,
    sellerId: vehicle.sellerId || '', sellerName: vehicle.sellerName === 'Unknown Seller' ? '' : vehicle.sellerName || '',
    sellerIsDealer: vehicle.sellerType === 'Verified Dealer',
    location: vehicle.location || '', county: vehicle.county || '',
  };
}
