// R16B (owner decision 2): public Auto Services discovery is BUSINESS-focused.
//   * only eligible, verified, ACTIVE businesses of the two canonical models are ever published;
//   * individual inspectors and mechanics are never published on their own (no names, ids, profiles, credentials of a person);
//   * a future opt-in directory would need explicit consent + privacy controls: nothing in the public code path may read professional data.
import { jest } from '@jest/globals';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFakeSupabase } from '../helpers/fakeSupabase.js';

let fake;
const dbMock = { find: jest.fn(), findById: jest.fn(), findOne: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() };
jest.unstable_mockModule('../../utils/supabase.js', () => ({ getSupabase: () => fake, isSupabaseConnected: () => true }));
jest.unstable_mockModule('../../utils/logger.js', () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));
jest.unstable_mockModule('../../inspection/services/dbAdapter.js', () => ({ default: dbMock }));

const disc = await import('../../inspection/services/providerDiscoveryService.js');
const { providerService } = await import('../../inspection/services/providerService.js');
const { bookingService } = await import('../../inspection/services/bookingService.js');
const org = await import('../../inspection/services/organizationService.js');
const { getProviderReviews } = await import('../../inspection/controllers/providerController.js');
const { listActiveInspectors } = await import('../../controllers/inspectorApplicationController.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const live = (id, business_type, o = {}) => ({ id, user_id: 'owner-' + id, company_name: id, business_type, status: 'active', verification_status: 'verified', lifecycle_stage: 'ACTIVE', county: 'Nairobi', town: 'Nairobi', total_reviews: 0, average_rating: 0, reviews_count: 0, ...o });
beforeEach(() => Object.values(dbMock).forEach((m) => m.mockReset()));

describe('only the two canonical business models are published', () => {
  const rows = () => [live('insp', 'inspection_company'), live('garage', 'garage_business'), live('nullrow', null), live('dealer', 'dealer'), live('individual_mechanic', 'individual_mechanic'), live('roadside', 'roadside_recovery'),
    live('pending-garage', 'garage_business', { status: 'pending', verification_status: 'unverified', lifecycle_stage: 'UNDER_REVIEW' }), live('suspended', 'inspection_company', { status: 'suspended', lifecycle_stage: 'SUSPENDED' }), live('unverified', 'garage_business', { verification_status: 'unverified' })];
  test('search returns only eligible, verified, ACTIVE businesses of the two models', async () => {
    fake = createFakeSupabase({ inspection_providers: rows(), provider_service_capabilities: [], inspection_staff: [] });
    const res = await disc.searchEligibleProviders({});
    const ids = (res.providers || res.items || res).map((p) => p.id).sort();
    expect(ids).toEqual(['garage', 'insp']);
  });
  test.each([['inspection_company', true], ['garage_business', true], [null, false], [undefined, false], ['dealer', false], ['individual_mechanic', false], ['individual_inspector', false], ['roadside_recovery', false]])('isEligibleProviderRow(%s) -> %s', (bt, ok) => {
    expect(disc.isEligibleProviderRow(live('x', bt))).toBe(ok);
  });
  test.each([['pending', { status: 'pending' }], ['unverified', { verification_status: 'unverified' }], ['not ACTIVE', { lifecycle_stage: 'VERIFIED' }], ['suspended', { status: 'suspended' }]])('a %s business is not eligible', (_n, o) => {
    expect(disc.isEligibleProviderRow(live('x', 'garage_business', o))).toBe(false);
  });
  test('the public profile of an unclassified or ineligible business is a 404', async () => {
    for (const row of [live('p', null), live('p', 'dealer'), live('p', 'garage_business', { lifecycle_stage: 'UNDER_REVIEW' })]) {
      dbMock.findById.mockResolvedValue(row); await expect(providerService.getProviderProfile('p')).rejects.toThrow(/not available/);
    }
  });
  test('public slots of an ineligible business are a 404, not a schedule', async () => {
    for (const row of [null, live('p', null), live('p', 'garage_business', { verification_status: 'unverified' })]) { dbMock.findById.mockResolvedValue(row); await expect(bookingService.getAvailableSlots('p', '2026-12-07')).rejects.toThrow(/not found/); }
  });
  test('public branches of an ineligible business are empty (including a non-ACTIVE lifecycle)', async () => {
    for (const row of [live('p', 'garage_business', { lifecycle_stage: 'VERIFIED' }), live('p', null), live('p', 'inspection_company', { status: 'suspended' })]) {
      fake = createFakeSupabase({ inspection_providers: [row], inspection_branches: [{ id: 'b1', provider_id: 'p', name: 'HQ', status: 'active', is_head_office: true }] });
      expect(await org.listPublicBranches('p')).toEqual([]);
    }
    fake = createFakeSupabase({ inspection_providers: [live('p', 'garage_business')], inspection_branches: [{ id: 'b1', provider_id: 'p', name: 'HQ', status: 'active', is_head_office: true }] });
    expect((await org.listPublicBranches('p')).length).toBe(1);
  });
  test('the active-inspector list is the Vehicle Inspection model only', async () => {
    fake = createFakeSupabase({ inspection_providers: rows() });
    const res = { json: jest.fn(), status: jest.fn(() => res) }; await listActiveInspectors({}, res);
    expect(res.json.mock.calls[0][0].inspectors.map((i) => i.id)).toEqual(['insp']);
  });
});

describe('no individual professional is published', () => {
  const privateFields = ['user_id', 'userId', 'staff_id', 'staffId', 'professional', 'qualification', 'certificate', 'ghost_checker', 'owner-', 'first_name', 'last_name', 'reviewer_id', 'booking_id'];
  test('search payload carries no person, staff or professional data; the only per-person hint is a boolean', async () => {
    fake = createFakeSupabase({
      inspection_providers: [live('garage', 'garage_business')],
      provider_service_capabilities: [{ provider_id: 'garage', category_code: 'mechanical_repair', status: 'verified', all_makes: true, vehicle_makes: [], powertrains: [], serves_roadside_location: false, staff_id: 'staff-secret-1' }],
      inspection_staff: [{ id: 'staff-secret-1', provider_id: 'garage', is_active: true, affiliation_status: 'confirmed', first_name: 'Wanjiru', last_name: 'Kamau', user_id: 'user-secret-1' }],
      professional_profiles: [{ user_id: 'user-secret-1', profession: 'mechanic', status: 'approved', headline: 'Master technician' }],
    });
    const out = JSON.stringify(await disc.searchEligibleProviders({}));
    for (const k of [...privateFields, 'staff-secret', 'user-secret', 'Wanjiru', 'Kamau', 'Master technician']) expect(out).not.toContain(k);
    expect(disc.publicCapability({ category_code: 'x', status: 'verified', staff_id: 'staff-secret-1' }).individual).toBe(true);
    expect(JSON.stringify(disc.publicCapability({ category_code: 'x', status: 'verified', staff_id: 'staff-secret-1' }))).not.toContain('staff-secret');
  });
  test('the public profile shows only a confirmed-member COUNT, never members', async () => {
    dbMock.findById.mockResolvedValue(live('p', 'inspection_company'));
    dbMock.find.mockImplementation(async (table) => table === 'inspection_staff' ? [{ id: 's1', affiliation_status: 'confirmed', is_active: true, first_name: 'Otieno', last_name: 'Achieng', user_id: 'u9' }] : []);
    const p = await providerService.getProviderProfile('p');
    expect(p.team).toEqual({ confirmedMembers: 1 });
    const out = JSON.stringify(p); for (const k of ['Otieno', 'Achieng', 'u9', 'professional']) expect(out).not.toContain(k);
  });
  test('public reviews expose the review only: no reviewer, booking or staff identity; an ineligible business has none', async () => {
    const res = () => { const r = { body: null }; r.status = () => r; r.json = (b) => { r.body = b; return r; }; return r; };
    dbMock.findById.mockResolvedValue(live('p', 'garage_business'));
    dbMock.find.mockResolvedValue([{ id: 'r1', provider_id: 'p', booking_id: 'bk-secret', reviewer_id: 'rv-secret', staff_id: 'st-secret', rating: 5, comment: 'Great', is_published: true, created_at: '2026-11-01' }]);
    const a = res(); await getProviderReviews({ params: { providerId: 'p' }, query: {} }, a, (e) => { throw e; });
    expect(a.body.data.reviews).toEqual([{ id: 'r1', rating: 5, comment: 'Great', createdAt: '2026-11-01' }]);
    expect(JSON.stringify(a.body)).not.toMatch(/secret/);
    dbMock.findById.mockResolvedValue(live('p', null)); const b = res(); await getProviderReviews({ params: { providerId: 'p' }, query: {} }, b, (e) => { throw e; });
    expect(b.body.data.reviews).toEqual([]);
  });
  test('the review limit is bounded', async () => {
    dbMock.findById.mockResolvedValue(live('p', 'garage_business')); dbMock.find.mockResolvedValue([]);
    const r = { status: () => r, json: () => r }; await getProviderReviews({ params: { providerId: 'p' }, query: { limit: '100000' } }, r, (e) => { throw e; });
    expect(dbMock.find.mock.calls[0][2].limit).toBe(50);
  });
});

describe('guard: public code paths never read professional (individual) data', () => {
  const read = (rel) => fs.readFileSync(path.join(here, '..', '..', rel), 'utf8');
  test.each([
    'inspection/services/providerDiscoveryService.js', 'inspection/services/providerService.js', 'inspection/controllers/providerController.js',
    'inspection/routes/inspectionRoutes.js', 'inspection/routes/providerMarketplaceRoutes.js',
  ])('%s does not touch professional profiles, qualifications or events', (rel) => {
    expect(read(rel)).not.toMatch(/professional_profiles|professional_qualifications|professional_events|professionals\/(service|standing)/);
  });
  test('the professional routes are authenticated person-only routes: every route requires auth', () => {
    const src = read('professionals/professionalRoutes.js');
    expect(src).toMatch(/router\.use\(requireAuth|requireAuth/);
    expect(src).not.toMatch(/router\.get\(['"]\/(public|directory|search|list)/);
  });
  test('there is no public professional-directory route anywhere in the server wiring', () => {
    const server = read('server.js');
    expect(server).not.toMatch(/\/api\/(public\/)?(professionals|inspectors|mechanics)['"]/);
    expect(server).toMatch(/\/api\/v1\/professionals/);
  });
});
