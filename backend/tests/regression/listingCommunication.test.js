import { jest, describe, it, beforeEach, expect } from '@jest/globals';

const from = jest.fn();
jest.unstable_mockModule('../../utils/supabase.js', () => ({ getSupabase: () => ({ from }) }));
const { contactOptions, normalizeContactPhone, interestEventId, recordListingInterest, getListingContactOptions } = await import('../../services/listingCommunication.service.js');

const CAR = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const OTHER = '00000000-0000-4000-8000-000000000003';
const EVENT = '00000000-0000-4000-8000-000000000004';
let car, seller, writes, filters;
const response = () => ({ statusCode: 200, body: null, set: jest.fn(), status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

beforeEach(() => {
  car = { id: CAR, dealer_id: OWNER, status: 'available', approved: true, deleted_at: null, public_whatsapp_number: null };
  seller = { id: OWNER, role: 'dealer', status: 'approved', access_state: 'active', phone: '0712345678', phone_verified: true };
  writes = []; filters = [];
  from.mockReset();
  from.mockImplementation(table => {
    let fields;
    const q = {
      select: (value) => { fields=value; return q; },
      eq: (field, value) => { filters.push([table, field, value]); return q; },
      is: () => q,
      update: (data) => { writes.push([table, data]); return q; },
      maybeSingle: async () => ({ data: table === 'cars' ? car : seller, error: null }),
      upsert: async (data, options) => { writes.push([table, data, options]); return { error: null }; },
    };
    return q;
  });
});

describe('public listing communication authorization', () => {
  it('normalizes a supported international published number without accepting malformed extensions', () => {
    expect(normalizeContactPhone('+44 7700 900000')).toBe('447700900000');
    expect(normalizeContactPhone('00254 712 345 678')).toBe('254712345678');
    expect(normalizeContactPhone('(0712) 345-678')).toBe('254712345678');
    expect(normalizeContactPhone('0712345678 ext 2')).toBeNull();
    expect(normalizeContactPhone('+254 000 000 000')).toBeNull();
  });
  it('uses the registered number for both call and WhatsApp by default, with no opt-in or verification step', () => {
    expect(contactOptions(car, seller)).toEqual({ sellerId: OWNER, phone: '254712345678', whatsapp: '254712345678' });
    // A feature phone or an unverified number is not special-cased: WhatsApp itself ends the flow if the number is not on WhatsApp.
    expect(contactOptions(car, { ...seller, phone_verified: false }).whatsapp).toBe('254712345678');
    expect(contactOptions(car, { ...seller, phone: '+44 7700 900000' }).whatsapp).toBe('447700900000');
  });
  it('offers neither channel when the seller has no usable number, and never substitutes another number', () => {
    expect(contactOptions(car, { ...seller, phone: null })).toEqual({ sellerId: OWNER, phone: null, whatsapp: null });
    expect(contactOptions(car, { ...seller, phone: 'not a number' })).toEqual({ sellerId: OWNER, phone: null, whatsapp: null });
  });
  it.each(['draft','hidden','reserved','sold'])('refuses contact for %s listing', status => {
    expect(contactOptions({ ...car, status }, seller)).toBeNull();
  });
  it('refuses mismatched, rejected, banned, deleted and unapproved records', () => {
    for (const override of [{id: OTHER},{status:'pending'},{is_banned:true},{deleted_at:'now'},{access_state:'suspended'},{role:'admin'}]) {
      expect(contactOptions(car, { ...seller, ...override })).toBeNull();
    }
    expect(contactOptions({ ...car, approved: false }, seller)).toBeNull();
    expect(contactOptions({ ...car, deleted_at: 'now' }, seller)).toBeNull();
  });
  it('serves the contact record uncached and without any WhatsApp schema dependency', async () => {
    const contact = response();
    await getListingContactOptions({params:{id:CAR}},contact);
    expect(contact.set).toHaveBeenCalledWith('Cache-Control','no-store');
    expect(contact.body.data).toEqual({sellerId:OWNER,phone:'254712345678',whatsapp:'254712345678'});
    expect(filters.every(([, field]) => field !== 'public_whatsapp_number')).toBe(true);
  });
  it('anonymous interest has stable retry identity, no visitor identity and an authoritative seller', async () => {
    const req = { params:{id:CAR}, user:{id:OTHER}, body:{eventId:EVENT,kind:'guest_saved',userId:OTHER,sellerId:OTHER,ip:'private'} };
    await recordListingInterest(req,response());
    await recordListingInterest(req,response());
    expect(writes[0]).toEqual(writes[1]);
    expect(writes[0]).toEqual(['events', {id:interestEventId(EVENT,CAR,'guest_saved'),user_id:null,event_type:'listing_guest_saved',target_id:CAR,data:{sellerId:OWNER}}, {onConflict:'id',ignoreDuplicates:true}]);
    expect(interestEventId(EVENT,CAR,'guest_removed')).not.toBe(writes[0][1].id);
    const invalid = response();
    await recordListingInterest({...req,body:{eventId:EVENT,kind:'fake_lead'}},invalid);
    expect(invalid.statusCode).toBe(400);
    expect(writes).toHaveLength(2);
  });
  it.each(['draft', 'pending', 'hidden', 'reserved'])('does not record interest for a %s listing', async status => {
    car.status = status;
    const res = response();
    await recordListingInterest({ params: { id: CAR }, body: { eventId: EVENT, kind: 'guest_saved' } }, res);
    expect(res.statusCode).toBe(404);
    expect(writes).toHaveLength(0);
  });
  it.each([{ approved: false }, { deleted_at: 'now' }, { dealer_id: null }])('does not write interest when listing is ineligible: %j', async override => {
    Object.assign(car, override);
    const res = response();
    await recordListingInterest({ params: { id: CAR }, body: { eventId: EVENT, kind: 'guest_saved' } }, res);
    expect(res.statusCode).toBe(404);
    expect(writes).toHaveLength(0);
  });
  it('does not write interest for a missing listing or malformed event', async () => {
    const req = { params: { id: CAR }, body: { eventId: 'malformed', kind: 'guest_saved' } };
    const malformed = response();
    await recordListingInterest(req, malformed);
    expect(malformed.statusCode).toBe(400);
    expect(from).not.toHaveBeenCalled();
    car = null;
    const missing = response();
    await recordListingInterest({ ...req, body: { eventId: EVENT, kind: 'guest_saved' } }, missing);
    expect(missing.statusCode).toBe(404);
    expect(writes).toHaveLength(0);
  });
  it.each(['guest_saved', 'guest_removed', 'call_intent', 'whatsapp_intent'])('keeps anonymous %s scoped to an authoritative listing and never creates a lead', async kind => {
    const res = response();
    const body = { eventId: EVENT, kind, buyerId: OTHER, userId: OTHER, sellerId: OTHER, vehicleId: OTHER, identity: 'untrusted' };
    await recordListingInterest({ params: { id: CAR }, body }, res);
    expect(res.body).toEqual({ success: true, leadRecorded: false });
    expect(writes).toEqual([['events', { id: interestEventId(EVENT, CAR, kind), user_id: null, event_type: `listing_${kind}`, target_id: CAR, data: { sellerId: OWNER } }, { onConflict: 'id', ignoreDuplicates: true }]]);
    expect(from.mock.calls.map(([table]) => table)).toEqual(['cars', 'events']);
  });
});
