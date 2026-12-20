import { describe, it, expect } from 'vitest';
import { mapBackendRoleToFrontend } from '../../context/AuthContext';

/**
 * KAYARD Phase 2 - dedicated regression test for this phase's explicitly
 * named critical issue: "Do NOT map individual_seller -> buyer or
 * collapse distinct backend roles into unrelated frontend roles."
 *
 * Prior to this phase, mapBackendRoleToFrontend collapsed
 * individual_seller into 'buyer' and superadmin into 'admin' - both
 * real, distinct backend roles with genuinely different permissions
 * (docs/ROLE_MATRIX.md). This test file exists so that collapse can
 * never silently reappear without a test failing.
 */

describe('mapBackendRoleToFrontend - role identity preservation (Phase 2 fix)', () => {
  it('maps the retired identities (individual_seller, broker, buyer) to the single Personal Account role, and never to a privileged one', () => {
    for (const retired of ['individual_seller', 'broker', 'buyer']) {
      expect(mapBackendRoleToFrontend(retired)).toBe('user');
    }
    expect(mapBackendRoleToFrontend('individual_seller')).not.toBe('dealer');
    expect(mapBackendRoleToFrontend('individual_seller')).not.toBe('admin');
  });

  it('does NOT collapse superadmin into admin - the same class of problem, found while fixing the named one', () => {
    expect(mapBackendRoleToFrontend('superadmin')).toBe('superadmin');
    expect(mapBackendRoleToFrontend('superadmin')).not.toBe('admin');
  });

  it('preserves every real backend staff role distinctly, none collapsing into another', () => {
    const staffRoles = [
      'ghost_checker', 'moderator', 'ad_manager', 'marketing',
      'escrow_officer', 'technical_support', 'hr', 'accounts',
    ];
    const mapped = staffRoles.map(mapBackendRoleToFrontend);
    // Every mapped value is identical to its input (true 1:1 preservation)
    staffRoles.forEach((role, i) => expect(mapped[i]).toBe(role));
    // And no two distinct roles collapsed into the same output
    expect(new Set(mapped).size).toBe(staffRoles.length);
  });

  it('preserves dealer and admin as before (these were never collapsed, confirming no regression)', () => {
    expect(mapBackendRoleToFrontend('dealer')).toBe('dealer');
    expect(mapBackendRoleToFrontend('admin')).toBe('admin');
  });

  it('keeps the backend "user" role as "user": ONE personal account, no separate frontend "buyer" role (a legacy "buyer" string maps to it)', () => {
    expect(mapBackendRoleToFrontend('user')).toBe('user');
    expect(mapBackendRoleToFrontend('buyer')).toBe('user');
  });

  it('fails closed to the personal account (least-privileged) for a genuinely unrecognized role string, never granting elevated access', () => {
    expect(mapBackendRoleToFrontend('some_future_unknown_role')).toBe('user');
  });
});
