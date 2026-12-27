import type { SearchProvidersParams } from '../InspectionMarketplace/services/api';

export type ServiceFinderIntent = 'match' | 'inspection' | 'garage' | 'roadside' | 'all';
const INTENTS: readonly ServiceFinderIntent[] = ['match','inspection','garage','roadside','all'];
export function parseServiceIntent(value: string | null | undefined): ServiceFinderIntent {
  return INTENTS.find(intent => intent === value) || 'all';
}
export function serviceFinderHref(intent: ServiceFinderIntent): string {
  return '/?nav=inspection-marketplace' + (intent === 'all' ? '' : '&service=' + intent);
}
export function serviceFinderFilters(intent: ServiceFinderIntent): Partial<SearchProvidersParams> {
  switch (intent) {
    case 'match': return { category: 'pre_purchase_inspection', verifiedOnly: true };
    case 'inspection': return { category: 'pre_purchase_inspection' };
    case 'garage': return { workshopOnly: true };
    case 'roadside': return { category: 'roadside_recovery', atVehicleLocation: true };
    default: return {};
  }
}
