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
