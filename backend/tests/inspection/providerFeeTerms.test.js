import { jest } from '@jest/globals';
import { quoteFee } from '../../inspection/services/providerFeeService.js';
import { requireProviderOwnership } from '../../inspection/middleware/requireProviderOwnership.js';
import { requirePermission, hasPermission, PERMISSIONS } from '../../middleware/rbac.js';
import { DELEGATED_ONLY_PERMISSIONS, PERM } from '../../config/roles.js';

const deal = (o = {}) => ({ mode: 'per_deal', commissionPercent: 10, flatFee: 200, minFee: 300, maxFee: 1500, accountFeeMonthly: 0, ...o });
const res = () => { const r = { code: null, body: null }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };

describe('fee quote arithmetic (mirrors kayard_inspection_fee_quote)', () => {
  test('percent plus flat', () => expect(quoteFee(deal(), 10000)).toMatchObject({ commission: 1200, net: 8800 }));
  test('minimum applies', () => expect(quoteFee(deal(), 1000).commission).toBe(300));
  test('cap applies', () => expect(quoteFee(deal(), 100000).commission).toBe(1500));
  test('never above the booking amount', () => expect(quoteFee(deal({ minFee: 5000, maxFee: null }), 1000).net).toBe(0));
  test('per-account plan takes nothing per deal', () => expect(quoteFee({ mode: 'per_account', accountFeeMonthly: 5000 }, 10000)).toMatchObject({ commission: 0, net: 10000 }));
  test('no terms takes nothing here', () => expect(quoteFee(null, 500).commission).toBe(0));
});

describe('admins are read-only on provider businesses', () => {
  const call = async (role, method) => { const req = { user: { id: 'u', role }, method, params: { providerId: 'p' } }; const r = res(); const next = jest.fn(); await requireProviderOwnership(req, r, next); return { r, next }; };
  test.each(['admin', 'superadmin'])('%s may read', async (role) => { for (const m of ['GET', 'HEAD', 'OPTIONS']) expect((await call(role, m)).next).toHaveBeenCalledWith(); });
  test.each(['admin', 'superadmin'])('%s cannot write', async (role) => { for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) { const { r, next } = await call(role, m); expect(r.code).toBe(403); expect(r.body.code).toBe('ADMIN_READ_ONLY'); expect(next).not.toHaveBeenCalled(); } });
});

describe('provider_fee_manage is delegated-only', () => {
  test('registered as delegated-only', () => expect(DELEGATED_ONLY_PERMISSIONS).toContain(PERM.PROVIDER_FEE_MANAGE));
  test('superadmin does not hold it implicitly; the owner does; an assigned admin does', () => {
    expect(hasPermission({ role: 'superadmin' }, PERM.PROVIDER_FEE_MANAGE)).toBe(false);
    expect(hasPermission({ role: 'webhoist' }, PERM.PROVIDER_FEE_MANAGE)).toBe(true);
    expect(hasPermission({ role: 'admin', grantedPermissions: [PERM.PROVIDER_FEE_MANAGE] }, PERM.PROVIDER_FEE_MANAGE)).toBe(true);
    expect(hasPermission({ role: 'admin' }, PERM.PROVIDER_FEE_MANAGE)).toBe(false);
  });
  test('the route gate refuses a superadmin without the assignment', async () => {
    const r = res(); const next = jest.fn();
    await requirePermission(PERMISSIONS.PROVIDER_FEE_MANAGE)({ user: { id: 'u', role: 'superadmin' }, originalUrl: '/x', method: 'PUT' }, r, next);
    expect(r.code).toBe(403); expect(next).not.toHaveBeenCalled();
  });
  test('a superadmin still passes ordinary gates', async () => {
    const next = jest.fn(); await requirePermission(PERMISSIONS.MANAGE_USERS)({ user: { id: 'u', role: 'superadmin' } }, res(), next); expect(next).toHaveBeenCalled();
  });
});
