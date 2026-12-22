// Provider configuration validation and booking schedule rules (found by journey 70).
import { jest } from '@jest/globals';
jest.unstable_mockModule('../../utils/logger.js', () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));
jest.unstable_mockModule('../../config/metrics.js', () => ({ incrementCounter: jest.fn() }));
const dbMock = { find: jest.fn(), findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() };
jest.unstable_mockModule('../../inspection/services/dbAdapter.js', () => ({ default: dbMock }));
const { assertBookableSlot, nairobiNow } = await import('../../inspection/services/bookingService.js');
const { providerUpdateSchema, inspectionPackageSchema, inspectionReportSchema } = await import('../../validation/providerMarketplace.schema.js');
const { providerService } = await import('../../inspection/services/providerService.js');

const week = (o = {}) => Object.fromEntries(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((d) => [d, { enabled: true, open: '08:00', close: '17:00', ...o }]));
const provider = (o = {}) => ({ business_hours: week(), weekend_available: true, same_day_available: true, ...o });
// 2030-01-07 is a Monday. "now" is fixed at 2030-01-07 09:00 East Africa Time (= 06:00 UTC).
const NOW = new Date('2030-01-07T06:00:00Z');
const bad = (p, d, t) => { try { assertBookableSlot(p, d, t, NOW); return null; } catch (e) { return e; } };

describe('assertBookableSlot (East Africa Time, fixed UTC+3)', () => {
  test('a future slot inside opening hours is accepted', () => expect(bad(provider(), '2030-01-08', '10:00')).toBeNull());
  test('a slot earlier today in Kenya is refused even though the UTC clock says it is still earlier', () => {
    expect(nairobiNow(NOW)).toEqual({ date: '2030-01-07', time: '09:00' });
    expect(bad(provider(), '2030-01-07', '08:30')?.statusCode).toBe(400);
    expect(bad(provider(), '2030-01-07', '09:30')).toBeNull();
  });
  test('past dates are refused', () => expect(bad(provider(), '2020-01-01', '10:00')?.statusCode).toBe(400));
  test('outside opening hours, on a closed day, or off the half-hour grid is refused', () => {
    expect(bad(provider(), '2030-01-08', '07:30')?.message).toMatch(/open 08:00-17:00/);
    expect(bad(provider(), '2030-01-08', '17:00')?.statusCode).toBe(400);
    expect(bad(provider({ business_hours: week({ enabled: false }) }), '2030-01-08', '10:00')?.message).toMatch(/not available/);
    expect(bad(provider(), '2030-01-08', '10:15')?.statusCode).toBe(400);
  });
  test('a business with no published hours cannot be booked (same rule as the slot list)', () => expect(bad(provider({ business_hours: null }), '2030-01-08', '10:00')?.statusCode).toBe(400));
  test('same-day and weekend switches are honoured', () => {
    expect(bad(provider({ same_day_available: false }), '2030-01-07', '12:00')?.message).toMatch(/same-day/);
    expect(bad(provider({ weekend_available: false }), '2030-01-12', '10:00')?.message).toMatch(/weekends/);
  });
  test('garbage input never throws a non-400', () => {
    expect(bad(provider(), 'tomorrow', '10:00')?.statusCode).toBe(400);
    expect(bad(provider(), '2030-01-08', '25:99')?.statusCode).toBe(400);
  });
});

describe('providerUpdateSchema', () => {
  test('accepts a sound configuration', () => expect(providerUpdateSchema.safeParse({ business_hours: week(), mobile_inspection_fee: 1500, mpesa_paybill: '123456', bank_account_number: '0123-4567' }).success).toBe(true));
  test.each([
    [{ mobile_inspection_fee: -1 }], [{ mobile_inspection_fee: 'free' }], [{ business_hours: { monday: { enabled: true, open: 'banana', close: '99' } } }],
    [{ business_hours: { monday: { enabled: true, open: '17:00', close: '08:00' } } }], [{ business_hours: { funday: { enabled: true, open: '08:00', close: '09:00' } } }],
    [{ status: 'active' }], [{ verification_status: 'verified' }], [{ commission_rate: 0 }], [{ lifecycle_stage: 'ACTIVE' }], [{ mpesa_paybill: '12' }], [{ latitude: 123 }],
  ])('rejects %j', (body) => expect(providerUpdateSchema.safeParse(body).success).toBe(false));
});

describe('inspectionPackageSchema and report schema', () => {
  test('price floor and ceiling', () => {
    expect(inspectionPackageSchema.safeParse({ name: 'A', price: 8000 }).success).toBe(true);
    expect(inspectionPackageSchema.safeParse({ name: 'A', price: 100 }).success).toBe(false);
    expect(inspectionPackageSchema.safeParse({ name: 'A', price: -5 }).success).toBe(false);
    expect(inspectionPackageSchema.safeParse({ name: 'A', price: 8000, providerId: 'x' }).success).toBe(false);
  });
  test('report scores are 0-100 and at least one is required', () => {
    expect(inspectionReportSchema.safeParse({ engineScore: 85 }).success).toBe(true);
    expect(inspectionReportSchema.safeParse({ engineScore: 9999 }).success).toBe(false);
    expect(inspectionReportSchema.safeParse({ brakesScore: -1 }).success).toBe(false);
    expect(inspectionReportSchema.safeParse({ summary: 'x' }).success).toBe(false);
  });
});

describe('package service guards', () => {
  beforeEach(() => Object.values(dbMock).forEach((m) => m.mockReset()));
  test('an unverified business cannot publish packages', async () => {
    dbMock.findById.mockResolvedValue({ id: 'p', lifecycle_stage: 'UNDER_REVIEW' });
    await expect(providerService.createPackage('p', { name: 'A', price: 5000 })).rejects.toMatchObject({ statusCode: 409 });
  });
  test('a duplicate name and the 20-package cap are refused', async () => {
    dbMock.findById.mockResolvedValue({ id: 'p', lifecycle_stage: 'ACTIVE' });
    dbMock.find.mockResolvedValue([{ name: 'Standard' }]);
    await expect(providerService.createPackage('p', { name: 'standard', price: 5000 })).rejects.toMatchObject({ statusCode: 409 });
    dbMock.find.mockResolvedValue(Array.from({ length: 20 }, (_, i) => ({ name: 'n' + i })));
    await expect(providerService.createPackage('p', { name: 'Another', price: 5000 })).rejects.toMatchObject({ statusCode: 409 });
  });
  test('updating a package that belongs to another business is a 404', async () => {
    dbMock.findOne.mockResolvedValue(null);
    await expect(providerService.updatePackage('p', 'k-of-other', { price: 1 })).rejects.toMatchObject({ statusCode: 404 });
    expect(dbMock.findOne).toHaveBeenCalledWith('inspection_packages', { id: 'k-of-other', provider_id: 'p' });
    expect(dbMock.update).not.toHaveBeenCalled();
  });
  test('a package is created active, in KES, with the server-chosen provider', async () => {
    dbMock.findById.mockResolvedValue({ id: 'p', lifecycle_stage: 'ACTIVE' });
    dbMock.find.mockResolvedValue([]);
    dbMock.create.mockImplementation(async (_t, row) => ({ id: 'k', ...row }));
    const row = await providerService.createPackage('p', { name: 'Standard', price: 8000 });
    expect(row).toMatchObject({ provider_id: 'p', price: 8000, currency: 'KES', is_active: true });
  });
});
