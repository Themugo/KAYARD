import { jest, describe, it, beforeEach, expect } from '@jest/globals';

const rpc = jest.fn(), findById = jest.fn(), create = jest.fn(), update = jest.fn(), findAll = jest.fn(), timeline = jest.fn();
jest.unstable_mockModule('../../utils/supabase.js', () => ({ getSupabase: () => ({ rpc, from: jest.fn() }) }));
jest.unstable_mockModule('../../db/index.js', () => ({ findById, create, update, findAll, remove: jest.fn(), findOne: jest.fn(), updateMany: jest.fn(), count: jest.fn(), aggregate: jest.fn() }));
jest.unstable_mockModule('../../services/notification.service.js', () => ({ sendNotification: jest.fn() }));
jest.unstable_mockModule('../../services/dealershipNotifications.service.js', () => ({ notifyDealership: jest.fn() }));
jest.unstable_mockModule('../../services/leadTimelineService.js', () => ({ addTimelineEvent: timeline, getLeadTimeline: jest.fn() }));
jest.unstable_mockModule('../../services/privateSellerAuctionEligibility.service.js', () => ({ evaluateEligibilityBatch: jest.fn() }));
jest.unstable_mockModule('../../utils/logger.js', () => ({ logInfo: jest.fn(), logError: jest.fn() }));
const { recordBuyerContactIntent, findOpenLeadForListing, findOrCreateLeadFromChat } = await import('../../services/leadService.js');

const B = 'buyer', S = 'seller', V = 'car', CHAT = 'chat-1';
let leads, activities;
beforeEach(() => {
  jest.clearAllMocks();
  leads = []; activities = [];
  findAll.mockImplementation(async (table) => table === 'leads' ? leads : activities);
  findById.mockImplementation(async (table) => table === 'cars' ? { id: V, dealer_id: S, price: 100, title: 'Car' } : table === 'chats' ? { id: CHAT, participants: [B, S], car: V } : null);
  rpc.mockImplementation(async (_n, a) => { const lead = { id: 'lead-new', source: a.p_source, stage: 'new' }; leads = [lead]; return { data: { lead, created: true }, error: null }; });
  update.mockImplementation(async (_t, id, d) => ({ id, ...d }));
  timeline.mockResolvedValue({});
});

describe('one open lead per buyer, seller and vehicle across call, WhatsApp and chat', () => {
  it('creates a phone lead when none exists and logs an honest intent event', async () => {
    const r = await recordBuyerContactIntent({ buyerId: B, dealerId: S, vehicleId: V, channel: 'call', eventId: 'e1' });
    expect(rpc).toHaveBeenCalledWith('kayard_create_lead_atomic', expect.objectContaining({ p_buyer: B, p_dealer: S, p_vehicle: V, p_source: 'phone', p_source_reference: null }));
    expect(r.duplicate).toBe(false);
    const [, type, actor, actorType, text] = timeline.mock.calls.at(-1);
    expect([type, actor, actorType]).toEqual(['contact_intent', B, 'buyer']);
    expect(text).toMatch(/not a confirmed call/);
  });
  it('reuses the existing open lead for repeated attempts instead of creating another', async () => {
    leads = [{ id: 'lead-1', source: 'whatsapp', stage: 'contacted', archived: false }];
    const r = await recordBuyerContactIntent({ buyerId: B, dealerId: S, vehicleId: V, channel: 'call', eventId: 'e2' });
    expect(r.lead.id).toBe('lead-1');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('does not log the same client event twice', async () => {
    leads = [{ id: 'lead-1', source: 'phone', stage: 'new', archived: false }];
    activities = [{ metadata: { eventId: 'e3' } }];
    const r = await recordBuyerContactIntent({ buyerId: B, dealerId: S, vehicleId: V, channel: 'call', eventId: 'e3' });
    expect(r.duplicate).toBe(true);
    expect(timeline).not.toHaveBeenCalled();
  });
  it('ignores sold, lost and archived leads so a new enquiry can start fresh', async () => {
    leads = [{ id: 'a', stage: 'sold' }, { id: 'b', stage: 'lost' }, { id: 'c', stage: 'new', archived: true }];
    expect(await findOpenLeadForListing(B, S, V)).toBeNull();
  });
  it('rejects unsupported channels', async () => {
    await expect(recordBuyerContactIntent({ buyerId: B, dealerId: S, vehicleId: V, channel: 'sms' })).rejects.toThrow();
  });
  it('chat adopts an existing phone/WhatsApp lead rather than opening a parallel one', async () => {
    leads = [{ id: 'lead-1', source: 'phone', stage: 'new', archived: false }];
    const lead = await findOrCreateLeadFromChat(CHAT);
    expect(rpc).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith('leads', 'lead-1', expect.objectContaining({ source: 'chat', sourceReference: CHAT }));
    expect(lead.id).toBe('lead-1');
    expect(timeline.mock.calls.at(-1)[1]).toBe('chat_started');
  });
  it('chat still creates its own lead when there is nothing to adopt', async () => {
    await findOrCreateLeadFromChat(CHAT);
    expect(rpc).toHaveBeenCalledWith('kayard_create_lead_atomic', expect.objectContaining({ p_source: 'chat', p_source_reference: CHAT }));
  });
});

describe('concurrent enquiries converge on one lead (database cannot yet enforce uniqueness)', () => {
  // Simulates the hosted (old) RPC: every call inserts a new row. All callers pass the initial "nothing open" check first.
  const racingDb = () => {
    let n = 0; const store = [];
    rpc.mockImplementation(async (_name, a) => {
      n += 1; const lead = { id: `lead-${n}`, source: a.p_source, stage: 'new', archived: false, createdAt: `2027-01-01T00:00:0${n}Z` };
      store.push(lead); return { data: { lead, created: true }, error: null };
    });
    update.mockImplementation(async (_t, id, d) => { Object.assign(store.find((l) => l.id === id), d); return store.find((l) => l.id === id); });
    findAll.mockImplementation(async (table) => (table === 'leads' ? store.map((l) => ({ ...l })) : []));
    return store;
  };

  it('three simultaneous call/WhatsApp/chat enquiries leave exactly one open lead, and all callers receive it', async () => {
    const store = racingDb();
    // Force every caller past the initial existence check before any insert lands.
    let gate = 0; const realImpl = findAll.getMockImplementation();
    findAll.mockImplementation(async (t, o) => { if (t === 'leads' && gate < 3) { gate += 1; return []; } return realImpl(t, o); });
    const [a, b, c] = await Promise.all([
      recordBuyerContactIntent({ buyerId: B, dealerId: S, vehicleId: V, channel: 'call', eventId: 'r1' }),
      recordBuyerContactIntent({ buyerId: B, dealerId: S, vehicleId: V, channel: 'whatsapp', eventId: 'r2' }),
      findOrCreateLeadFromChat(CHAT),
    ]);
    const open = store.filter((l) => !l.archived);
    expect(open).toHaveLength(1);
    expect(open[0].id).toBe('lead-1');
    expect([a.lead.id, b.lead.id, c.id ?? c.lead?.id]).toEqual(['lead-1', 'lead-1', 'lead-1']);
    expect(store.filter((l) => l.archived).map((l) => l.id).sort()).toEqual(['lead-2', 'lead-3']);
  });

  it('never archives or alters a lead it did not create', async () => {
    const store = racingDb();
    store.push({ id: 'lead-0', source: 'chat', stage: 'new', archived: false, createdAt: '2026-12-31T00:00:00Z' });
    let first = true; const realImpl = findAll.getMockImplementation();
    findAll.mockImplementation(async (t, o) => { if (t === 'leads' && first) { first = false; return []; } return realImpl(t, o); });
    const r = await recordBuyerContactIntent({ buyerId: B, dealerId: S, vehicleId: V, channel: 'call', eventId: 'r3' });
    expect(r.lead.id).toBe('lead-0');
    expect(store.find((l) => l.id === 'lead-0').archived).toBe(false);
    expect(store.find((l) => l.id === 'lead-1').archived).toBe(true);
  });

  it('auction and escrow leads for the same car are not treated as an enquiry', async () => {
    leads = [{ id: 'au', source: 'auction', stage: 'new', archived: false }];
    expect(await findOpenLeadForListing(B, S, V)).toBeNull();
  });
});
