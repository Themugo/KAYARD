import { jest, describe, it, beforeEach, expect } from '@jest/globals';

const from = jest.fn();
const recordBuyerContactIntent = jest.fn();
jest.unstable_mockModule('../../utils/supabase.js', () => ({ getSupabase: () => ({ from }) }));
jest.unstable_mockModule('../../utils/logger.js', () => ({ logError: jest.fn(), logInfo: jest.fn() }));
jest.unstable_mockModule('../../services/leadService.js', () => ({ recordBuyerContactIntent }));
const { recordListingInterest } = await import('../../services/listingCommunication.service.js');

const CAR = '00000000-0000-4000-8000-000000000001';
const SELLER = '00000000-0000-4000-8000-000000000002';
const BUYER = '00000000-0000-4000-8000-000000000003';
const EVENT = '00000000-0000-4000-8000-000000000004';
let car, seller, writes;
const response = () => ({ statusCode: 200, body: null, set: jest.fn(), status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });

beforeEach(() => {
  recordBuyerContactIntent.mockReset().mockResolvedValue({ lead: { id: 'lead-1' }, duplicate: false });
  car = { id: CAR, dealer_id: SELLER, status: 'available', approved: true, deleted_at: null, public_whatsapp_number: null };
  seller = { id: SELLER, role: 'user', status: 'approved', access_state: 'active', phone: '0712345678', phone_verified: false };
  writes = []; from.mockReset();
  from.mockImplementation(table => {
    const q = {
      select: () => q, eq: () => q, is: () => q,
      maybeSingle: async () => ({ data: table === 'cars' ? car : seller, error: null }),
      upsert: async (data, options) => { writes.push([table, data, options]); return { error: null }; },
    };
    return q;
  });
});

const call = (user, kind = 'call_intent') => recordListingInterest({ params: { id: CAR }, user, body: { eventId: EVENT, kind } }, response());

describe('signed-in call and WhatsApp enquiries reach the seller lead record', () => {
  it('links a signed-in buyer call intent to the existing lead pipeline for this vehicle and seller', async () => {
    const res = response();
    await recordListingInterest({ params: { id: CAR }, user: { id: BUYER }, body: { eventId: EVENT, kind: 'call_intent' } }, res);
    expect(res.body).toEqual({ success: true, leadRecorded: true });
    expect(recordBuyerContactIntent).toHaveBeenCalledWith({ buyerId: BUYER, dealerId: SELLER, vehicleId: CAR, channel: 'call', eventId: EVENT });
    // The anonymous event row never carries the buyer.
    expect(writes[0][1].user_id).toBeNull();
  });
  it('maps WhatsApp intent to the whatsapp channel', async () => {
    await call({ id: BUYER }, 'whatsapp_intent');
    expect(recordBuyerContactIntent).toHaveBeenCalledWith(expect.objectContaining({ channel: 'whatsapp' }));
  });
  it('keeps guests anonymous: no lead, no identity', async () => {
    const res = response();
    await recordListingInterest({ params: { id: CAR }, body: { eventId: EVENT, kind: 'call_intent' } }, res);
    expect(res.body).toEqual({ success: true, leadRecorded: false });
    expect(recordBuyerContactIntent).not.toHaveBeenCalled();
  });
  it('never creates a lead from saving a vehicle, or for the seller\'s own listing', async () => {
    await call({ id: BUYER }, 'guest_saved');
    await call({ id: SELLER });
    expect(recordBuyerContactIntent).not.toHaveBeenCalled();
  });
  it('does not create a lead for an ineligible seller or an unavailable vehicle', async () => {
    seller.status = 'pending';
    await call({ id: BUYER });
    expect(recordBuyerContactIntent).not.toHaveBeenCalled();
    seller.status = 'approved'; car.status = 'sold';
    await call({ id: BUYER });
    expect(recordBuyerContactIntent).not.toHaveBeenCalled();
  });
  it('does not record a contact lead without an authorized usable destination', async () => {
    seller.phone = null;
    await call({ id: BUYER }, 'whatsapp_intent');
    seller.phone = 'invalid';
    await call({ id: BUYER }, 'call_intent');
    expect(recordBuyerContactIntent).not.toHaveBeenCalled();
  });
  it('a lead failure never blocks the buyer from calling', async () => {
    recordBuyerContactIntent.mockRejectedValue(new Error('db down'));
    const res = response();
    await recordListingInterest({ params: { id: CAR }, user: { id: BUYER }, body: { eventId: EVENT, kind: 'call_intent' } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ success: true, leadRecorded: false });
  });
});
