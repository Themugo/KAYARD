import type { SupportCategory } from '../../services/supportApi';

// Public labels and category mappings mirror the existing supportPolicy vocabulary.
// Authenticated configuration replaces these options when available.
export const SUPPORT_CATEGORIES: SupportCategory[] = [
  { value: 'marketplace', label: 'Buying or listing a vehicle', reference: 'vehicle' },
  { value: 'seller', label: 'Selling or my listings', reference: 'vehicle' },
  { value: 'auction', label: 'Auctions and bidding', reference: 'auction' },
  { value: 'inspection', label: 'Inspections', reference: 'inspection' },
  { value: 'service_provider', label: 'Automotive service providers', reference: 'inspection' },
  { value: 'escrow', label: 'Escrow and payment protection', reference: 'escrow' },
  { value: 'financing', label: 'Financing', reference: null },
  { value: 'transfer', label: 'Ownership transfer', reference: 'vehicle' },
  { value: 'account', label: 'My account and verification', reference: null },
  { value: 'technical', label: 'Something is not working', reference: null },
  { value: 'general', label: 'Something else', reference: null },
];

export type HelpCategory = 'all' | 'marketplace' | 'auctions' | 'inspections' | 'services' | 'escrow' | 'financing' | 'transfer' | 'account' | 'technical' | 'general';
export const CASE_FROM_FAQ: Partial<Record<HelpCategory, string>> = {
  marketplace: 'marketplace', auctions: 'auction', inspections: 'inspection', services: 'service_provider',
  escrow: 'escrow', financing: 'financing', transfer: 'transfer', account: 'account', technical: 'technical', general: 'general',
};
export const categoryTitle = (value: string) => SUPPORT_CATEGORIES.find(c => c.value === value)?.label || value;
