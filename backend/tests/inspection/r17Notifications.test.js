// R17: notification recipient / tenant / wording certification for professional verification (in-app, best effort).
import { jest } from '@jest/globals';
import { createFakeSupabase } from '../helpers/fakeSupabase.js';

let fake; let rpcImpl; const sent = [];
let failDelivery = false;
jest.unstable_mockModule('../../utils/supabase.js', () => ({ getSupabase: () => ({ ...fake, rpc: (...a) => rpcImpl(...a) }), isSupabaseConnected: () => true }));
jest.unstable_mockModule('../../utils/logger.js', () => ({ logInfo: jest.fn(), logWarn: jest.fn(), logError: jest.fn() }));
jest.unstable_mockModule('../../services/notification.service.js', () => ({ sendNotification: async (n) => { if (failDelivery) throw new Error('delivery down'); sent.push(n); return n; } }));
const pro = await import('../../professionals/professionalService.js');
const flush = async () => { for (let i = 0; i < 25; i++) await new Promise((r) => setImmediate(r)); };

const ids = { person: 'p-1', admin1: 'a-1', admin2: 'a-2', staffMember: 'u-staff', ownerA: 'own-A', ownerB: 'own-B', ownerGarage: 'own-G', profile: 'prof-1' };
const seed = (profileOver = {}) => createFakeSupabase({
  users: [{ id: ids.admin1, role: 'admin', status: 'approved' }, { id: ids.admin2, role: 'superadmin', status: 'approved' }, { id: 'dealer-1', role: 'dealer', status: 'approved' }, { id: 'susp-admin', role: 'admin', status: 'suspended' }, { id: ids.person, role: 'user', status: 'approved' }],
  professional_profiles: [{ id: ids.profile, user_id: ids.person, profession: 'inspector', status: 'submitted', ...profileOver }],
  inspection_providers: [
    { id: 'biz-A', user_id: ids.ownerA, company_name: 'A', business_type: 'inspection_company' },
    { id: 'biz-B', user_id: ids.ownerB, company_name: 'B', business_type: 'inspection_company' },   // the person is NOT a member here
    { id: 'biz-G', user_id: ids.ownerGarage, company_name: 'G', business_type: 'garage_business' }, // member, but as a service adviser (not the profession)
  ],
  inspection_staff: [
    { id: 's1', provider_id: 'biz-A', user_id: ids.person, access_role: 'inspector', affiliation_status: 'confirmed', is_active: true },
    { id: 's2', provider_id: 'biz-G', user_id: ids.person, access_role: 'service_adviser', affiliation_status: 'confirmed', is_active: true },
  ],
  professional_qualifications: [],
});
beforeEach(() => { sent.length = 0; failDelivery = false; fake = seed(); rpcImpl = async (name) => (name === 'kayard_assignments_needing_attention' ? { data: [], error: null } : { data: { ok: true }, error: null }); });
const to = (uid) => sent.filter((n) => n.userId === uid);

describe('submission', () => {
  test('only approved administrators are told; nobody else; no applicant data in the message', async () => {
    await pro.submitMine(ids.person, 'inspector'); await flush();
    expect(sent.map((n) => n.userId).sort()).toEqual([ids.admin1, ids.admin2].sort());
    expect(sent.every((n) => n.channels.length === 0 && n.type === 'system')).toBe(true);   // in-app only, durable via the notifications table
    expect(JSON.stringify(sent)).not.toMatch(/p-1|u-staff|Legacy|@/);
  });
});

describe('decisions reach only the right people', () => {
  test('approve: the professional and the owner of the business where they actually perform the profession; not unrelated owners', async () => {
    fake = seed({ status: 'under_review' });
    await pro.adminDecide(ids.admin1, ids.profile, 'approve', null); await flush();
    expect(to(ids.person)).toHaveLength(1);
    expect(to(ids.ownerA)).toHaveLength(1);
    expect(to(ids.ownerA)[0].message).toMatch(/can now be assigned inspection work/);
    expect(to(ids.ownerB)).toHaveLength(0);          // another tenant
    expect(to(ids.ownerGarage)).toHaveLength(0);     // member only as a service adviser
    expect(to(ids.admin1)).toHaveLength(0);
  });
  test('suspend with a reason: the person may see the reason; the business is told only the change in standing', async () => {
    const reason = 'TOP-SECRET-REASON licence forged';
    fake = seed({ status: 'suspended' });
    await pro.adminDecide(ids.admin1, ids.profile, 'suspend', reason); await flush();
    expect(to(ids.person)[0].message).toContain('TOP-SECRET-REASON');
    const biz = to(ids.ownerA)[0];
    expect(biz.message).toMatch(/no longer current/);
    expect(JSON.stringify(sent.filter((n) => n.userId !== ids.person))).not.toContain('TOP-SECRET-REASON');
    expect(biz.link).toBe('/?nav=inspections');
  });
  test('links are in-app deep links, never external', async () => {
    fake = seed({ status: 'under_review' });
    await pro.adminDecide(ids.admin1, ids.profile, 'approve', null); await flush();
    expect(sent.every((n) => /^\/\?nav=/.test(n.link))).toBe(true);
  });
  test('suspension while the person still holds active work additionally tells administrators to reassign', async () => {
    fake = seed({ status: 'suspended' });
    rpcImpl = async (name) => (name === 'kayard_assignments_needing_attention' ? { data: [{ kind: 'inspection_booking', work_id: 'bk', provider_id: 'biz-A', staff_id: 's1', user_id: ids.person, profession: 'inspector', work_status: 'inspector_assigned', profile_status: 'suspended', reason: 'suspended' }], error: null } : { data: { ok: true }, error: null });
    await pro.adminDecide(ids.admin1, ids.profile, 'suspend', 'x'); await flush();
    expect(sent.filter((n) => n.title === 'Active work needs reassigning').map((n) => n.userId).sort()).toEqual([ids.admin1, ids.admin2].sort());
    expect(JSON.stringify(sent.filter((n) => n.title === 'Active work needs reassigning'))).not.toMatch(/bk|biz-A|p-1/);   // no work or person identifiers in the text
  });
  test('no active work: administrators are not spammed', async () => {
    fake = seed({ status: 'suspended' });
    await pro.adminDecide(ids.admin1, ids.profile, 'suspend', 'x'); await flush();
    expect(sent.filter((n) => n.title === 'Active work needs reassigning')).toHaveLength(0);
  });
});

describe('delivery failure never undoes the decision', () => {
  test('a failing notification channel does not throw into the admin action', async () => {
    failDelivery = true; fake = seed({ status: 'under_review' });
    await expect(pro.adminDecide(ids.admin1, ids.profile, 'approve', null)).resolves.toBeDefined();
    await flush();
    expect(sent).toHaveLength(0);
  });
});
