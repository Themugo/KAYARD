import { describe, expect, it } from 'vitest';
import { isSellIntentSection, sellDestinationFor } from '../../utils/sellDestination';

describe('homepage Sell a Car destination by account type', () => {
  it('keeps personal accounts (and the signed-out default) on the personal listing section', () => {
    expect(sellDestinationFor('user', 'create-listing')).toEqual({ kind: 'personal' });
    expect(sellDestinationFor(undefined, 'my-vehicles')).toEqual({ kind: 'personal' });
  });
  it('sends dealers to New Listing (or inventory) in the business workspace', () => {
    expect(sellDestinationFor('dealer', 'create-listing')).toEqual({ kind: 'dealer', section: 'inventory', mode: 'new' });
    expect(sellDestinationFor('dealer', 'my-vehicles')).toEqual({ kind: 'dealer', section: 'inventory' });
  });
  it('treats every staff role as staff, never as a personal seller', () => {
    for (const role of ['superadmin', 'admin', 'moderator', 'marketing', 'technical_support', 'hr', 'accounts', 'escrow_officer', 'ad_manager']) {
      expect(sellDestinationFor(role, 'create-listing').kind).toBe('staff');
    }
  });
  it('leaves inspectors on their own dashboard', () => {
    expect(sellDestinationFor('ghost_checker', 'create-listing')).toEqual({ kind: 'other' });
  });
  it('only the two seller sections count as sell intent', () => {
    expect(isSellIntentSection('create-listing')).toBe(true);
    expect(isSellIntentSection('my-vehicles')).toBe(true);
    expect(isSellIntentSection('overview')).toBe(false);
    expect(isSellIntentSection(null)).toBe(false);
  });
});
