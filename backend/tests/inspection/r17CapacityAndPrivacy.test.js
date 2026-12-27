// R17: business VISIBILITY is not operational CAPACITY (owner policy), and public provider payloads never carry private professional data.
import { jest } from '@jest/globals';
import { createFakeSupabase } from '../helpers/fakeSupabase.js';

let fake;
let capacities = {};          // providerId -> capacity returned by the (mocked) database function
let rpcCalls = [];
let rpcFails = false;
const dbMock = { find: jest.fn(), findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() };
jest.unstable_mockModule('../../utils/supabase.js', () => ({ getSupabase: () => fake, isSupabaseConnected: () => true }));
jest.unstable_mockModule('../../utils/logger.js', () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));
jest.unstable_mockModule('../../inspection/services/dbAdapter.js', () => ({ default: dbMock }));

const disc = await import('../../inspection/services/providerDiscoveryService.js');
const { providerService } = await import('../../inspection/services/providerService.js');
const { bookingService } = await import('../../inspection/services/bookingService.js');
const cap = await import('../../professionals/capacity.js');

const rpc = async (_s, name, args) => {
  rpcCalls.push([name, args]);
  if (rpcFails) return { data: null, error: { message: 'down' } };
  if (name === 'kayard_provider_capacities') return { data: Object.fromEntries(args.p_providers.map((id) => [id, capacities[id] || 0])), error: null };
  return { data: null, error: { message: 'unexpected rpc ' + name } };
};
const live = (id, business_type, o = {}) => ({ id, user_id: 'owner-' + id, company_name: id, business_type, status: 'active', verification_status: 'verified', lifecycle_stage: 'ACTIVE', county: 'Nairobi', town: 'Nairobi', total_reviews: 0, average_rating: 0, reviews_count: 0, email: 'biz@example.test', phone: '+254700000000', ...o });
const seed = (rows) => { fake = createFakeSupabase({ inspection_providers: rows, provider_service_capabilities: [], inspection_staff: [{ id: 'st1', provider_id: 'insp-full', user_id: 'secret-user-id', first_name: 'Private', last_name: 'Person', affiliation_status: 'confirmed', is_active: true }], professional_profiles: [], professional_qualifications: [] }, { rpc }); };
beforeEach(() => { Object.values(dbMock).forEach((m) => m.mockReset()); capacities = {}; rpcCalls = []; rpcFails = false; });

// Booking now enforces the business's published opening hours (journey 70), so booking fixtures publish a full week.
const OPEN_ALL_WEEK = Object.fromEntries(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map((d) => [d, { enabled: true, open: '08:00', close: '18:00' }]));

describe('visibility is separate from capacity', () => {
  test.each([['inspection_company', 'insp-zero', 'insp-full'], ['garage_business', 'gar-zero', 'gar-full']])('%s: a verified business with ZERO eligible professionals stays listed but is not accepting; one with capacity is', async (bt, zero, full) => {
    seed([live(zero, bt), live(full, bt)]);
    capacities = { [full]: 3 };
    const res = await disc.searchEligibleProviders({});
    const byId = Object.fromEntries(res.items.map((i) => [i.id, i]));
    expect(Object.keys(byId).sort()).toEqual([full, zero].sort());       // visibility unchanged
    expect(byId[zero].availability.acceptingAssignments).toBe(false);
    expect(byId[zero].availability.message).toMatch(/no verified (inspector|mechanic) available/);
    expect(byId[full].availability).toEqual({ acceptingAssignments: true, message: null });
    expect(JSON.stringify(res)).not.toMatch(/"(capacity|eligibleProfessionals|count)"/);   // a boolean only, never a headcount
  });
  test('search asks the database ONCE per page (one shared calculation, no per-row recomputation)', async () => {
    seed([live('a', 'inspection_company'), live('b', 'garage_business'), live('c', 'inspection_company')]);
    await disc.searchEligibleProviders({});
    expect(rpcCalls.filter(([n]) => n === 'kayard_provider_capacities')).toHaveLength(1);
  });
  test('FAILS CLOSED: if the capacity function errors, nobody is advertised as available', async () => {
    seed([live('insp-full', 'inspection_company')]);
    capacities = { 'insp-full': 5 }; rpcFails = true;
    const res = await disc.searchEligibleProviders({});
    expect(res.items).toHaveLength(1);                                    // still listed
    expect(res.items[0].availability.acceptingAssignments).toBe(false);   // but never claimed available
    expect(await cap.capacityFor('insp-full')).toBe(0);
  });
  test('an ineligible business is still not listed at all, regardless of capacity', async () => {
    seed([live('s', 'inspection_company', { status: 'suspended' }), live('u', 'garage_business', { verification_status: 'unverified' }), live('c', 'inspection_company', { lifecycle_stage: 'INACTIVE' }), live('w', 'dealer')]);
    capacities = { s: 9, u: 9, c: 9, w: 9 };
    expect((await disc.searchEligibleProviders({})).items).toHaveLength(0);
  });
  test('profile: listed with zero capacity says so; with capacity says available', async () => {
    seed([live('insp-zero', 'inspection_company'), live('insp-full', 'inspection_company')]);
    capacities = { 'insp-full': 1 };
    dbMock.findById.mockImplementation(async (_t, id) => fake.__tables?.inspection_providers?.find((r) => r.id === id) || live(id, 'inspection_company'));
    dbMock.find.mockResolvedValue([]);
    const zero = await providerService.getProviderProfile('insp-zero');
    expect(zero.availability.acceptingAssignments).toBe(false);
    const full = await providerService.getProviderProfile('insp-full');
    expect(full.availability.acceptingAssignments).toBe(true);
  });
});

describe('slots and bookings never advertise or accept work nobody eligible can do', () => {
  test('slots: zero capacity => no slots, explicit code; never "confirmed"', async () => {
    seed([]);
    dbMock.findById.mockResolvedValue(live('insp-zero', 'inspection_company', { business_hours: { monday: { enabled: true, open: '09:00', close: '17:00' } } }));
    const r = await bookingService.getAvailableSlots('insp-zero', '2026-12-07');
    expect(r.slots).toEqual([]);
    expect(r.available).toBe(false);
    expect(r.code).toBe('PROVIDER_NO_CAPACITY');
    expect(r.message).toMatch(/no verified inspector/);
  });
  test('slots: with capacity the normal slot logic runs (not the no-capacity branch)', async () => {
    seed([]); capacities = { 'insp-full': 2 };
    dbMock.findById.mockResolvedValue(live('insp-full', 'inspection_company', { business_hours: { monday: { enabled: true, open: '09:00', close: '10:00' } } }));
    // Availability is duration-aware: with an active package of known duration the normal slot logic runs.
    dbMock.find.mockImplementation(async (t) => (t === 'inspection_packages' ? [{ id: 'pk', provider_id: 'insp-full', is_active: true, estimated_duration_minutes: 30 }] : []));
    const r = await bookingService.getAvailableSlots('insp-full', '2099-12-07');
    expect(r.code).toBeUndefined();
    expect(Array.isArray(r.slots)).toBe(true);
  });
  const pkg = { id: 'pk', provider_id: 'x', is_active: true, price: 100 };
  test('createBooking: zero capacity => 409 PROVIDER_NO_CAPACITY before any slot or payment', async () => {
    seed([]);
    dbMock.findById.mockImplementation(async (t) => (t === 'inspection_packages' ? { ...pkg, provider_id: 'insp-zero' } : live('insp-zero', 'inspection_company', { offers_mobile: true, has_workshop: true, business_hours: OPEN_ALL_WEEK })));
    await expect(bookingService.createBooking({ packageId: 'pk', isMobile: true, scheduledDate: '2099-01-01', scheduledTime: '10:00' }, 'cust')).rejects.toMatchObject({ statusCode: 409, details: expect.objectContaining({ code: 'PROVIDER_NO_CAPACITY' }) });
    expect(dbMock.create).not.toHaveBeenCalled();
  });
  test('createBooking: a non-ACTIVE lifecycle / unclassified business is refused like discovery would (400)', async () => {
    seed([]); capacities = { x: 5 };
    dbMock.findById.mockImplementation(async (t) => (t === 'inspection_packages' ? pkg : live('x', 'inspection_company', { lifecycle_stage: 'VERIFIED' })));
    await expect(bookingService.createBooking({ packageId: 'pk', isMobile: true, scheduledDate: '2099-01-01', scheduledTime: '10:00' }, 'cust')).rejects.toMatchObject({ statusCode: 400 });
    dbMock.findById.mockImplementation(async (t) => (t === 'inspection_packages' ? pkg : live('x', null)));
    await expect(bookingService.createBooking({ packageId: 'pk', isMobile: true, scheduledDate: '2099-01-01', scheduledTime: '10:00' }, 'cust')).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('a customer-chosen inspector is an assignment and passes the eligibility contract', () => {
  const pkg = { id: 'pk', provider_id: 'insp', is_active: true, price: 100 };
  const book = () => bookingService.createBooking({ packageId: 'pk', isMobile: true, staffId: 'st-x', scheduledDate: '2099-01-01', scheduledTime: '10:00' }, 'cust');
  const wire = (staff, profiles) => {
    fake = createFakeSupabase({ professional_profiles: profiles }, { rpc });
    capacities = { insp: 3 };
    dbMock.findOne.mockResolvedValue(null);
    dbMock.findById.mockImplementation(async (t) => ({ inspection_packages: pkg, inspection_providers: live('insp', 'inspection_company', { offers_mobile: true, has_workshop: true, business_hours: OPEN_ALL_WEEK }),
      inspection_staff: staff, users: { id: 'u-x', role: 'user' } })[t]);
  };
  const baseStaff = { id: 'st-x', provider_id: 'insp', user_id: 'u-x', affiliation_status: 'confirmed', is_active: true, is_available: true, access_role: 'inspector' };
  test('no professional profile => refused 409 PROF_NOT_VERIFIED, nothing created', async () => {
    wire(baseStaff, []);
    await expect(book()).rejects.toMatchObject({ statusCode: 409, details: expect.objectContaining({ code: 'PROF_NOT_VERIFIED' }) });
    expect(dbMock.create).not.toHaveBeenCalled();
  });
  test.each(['pending', 'draft', 'rejected', 'suspended', 'revoked', 'expired'])('a %s profile is refused', async (status) => {
    wire(baseStaff, [{ user_id: 'u-x', profession: 'inspector', status, expires_at: null }]);
    await expect(book()).rejects.toMatchObject({ statusCode: 409 });
  });
  test('an approved but past-expiry profile is refused', async () => {
    wire(baseStaff, [{ user_id: 'u-x', profession: 'inspector', status: 'approved', expires_at: '2000-01-01T00:00:00Z' }]);
    await expect(book()).rejects.toMatchObject({ statusCode: 409 });
  });
  test('a finance / non-inspecting member is refused even with an approved profile', async () => {
    wire({ ...baseStaff, access_role: 'finance' }, [{ user_id: 'u-x', profession: 'inspector', status: 'approved', expires_at: null }]);
    await expect(book()).rejects.toMatchObject({ statusCode: 409 });
  });
  test('a member of ANOTHER business is refused', async () => {
    wire({ ...baseStaff, provider_id: 'other-business' }, [{ user_id: 'u-x', profession: 'inspector', status: 'approved', expires_at: null }]);
    await expect(book()).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('public payloads never disclose private professional data (negative tests)', () => {
  // Keys that must never appear anywhere in a public provider payload. `individual` (boolean) and team.confirmedMembers (aggregate) are the only person-related facts.
  const FORBIDDEN = /^(user_?id|owner_?id|staff|staff_?id|staffIds?|first_?name|last_?name|professional.*|qualification.*|application.*|credential_?document.*|document_?url|id_?number|verification_?notes?|review_?note|decision_?reason|audit.*|password.*|token.*|capacity|eligibleProfessionals)$/i;
  const walk = (v, path = '$', out = []) => {
    if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, out));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (FORBIDDEN.test(k)) out.push(`${path}.${k}`); walk(x, `${path}.${k}`, out); }
    return out;
  };
  test('search items and profile contain no forbidden keys and none of the seeded private values', async () => {
    seed([live('insp-full', 'inspection_company', { business_hours: {} })]);
    capacities = { 'insp-full': 1 };
    const res = await disc.searchEligibleProviders({});
    expect(walk(res)).toEqual([]);
    dbMock.findById.mockResolvedValue(live('insp-full', 'inspection_company'));
    dbMock.find.mockResolvedValue([]);
    const profile = await providerService.getProviderProfile('insp-full');
    expect(walk(profile)).toEqual([]);
    const blob = JSON.stringify([res, profile]);
    for (const secret of ['secret-user-id', 'Private', 'owner-insp-full']) expect(blob).not.toContain(secret);
  });
  test('the capacity module only ever publishes a boolean and a fixed sentence', () => {
    expect(cap.publicAvailability(7, 'inspection_company')).toEqual({ acceptingAssignments: true, message: null });
    expect(Object.keys(cap.publicAvailability(0, 'garage_business')).sort()).toEqual(['acceptingAssignments', 'message']);
  });
});
