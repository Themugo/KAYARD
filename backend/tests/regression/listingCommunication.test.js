import { jest, describe, it, beforeEach, expect } from '@jest/globals';

const from = jest.fn();
jest.unstable_mockModule('../../utils/supabase.js', () => ({ getSupabase: () => ({ from }) }));
const { contactOptions, normalizeContactPhone, interestEventId, recordListingInterest, setListingWhatsApp, getListingContactOptions } = await import('../../services/listingCommunication.service.js');

const CAR = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const OTHER = '00000000-0000-4000-8000-000000000003';
const EVENT = '00000000-0000-4000-8000-000000000004';
let car, seller, writes, filters, missingWhatsAppColumn;
const response = () => ({ statusCode: 200, body: null, set: jest.fn(), status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

beforeEach(() => {
  car = { id: CAR, dealer_id: OWNER, status: 'available', approved: true, deleted_at: null, public_whatsapp_number: null };
  seller = { id: OWNER, role: 'dealer', status: 'approved', access_state: 'active', phone: '0712345678', phone_verified: true };
  writes = []; filters = []; missingWhatsAppColumn = false;
  from.mockReset();
  from.mockImplementation(table => {
    let fields;
    const q = {
      select: (value) => { fields=value; return q; },
      eq: (field, value) => { filters.push([table, field, value]); return q; },
      is: () => q,
      update: (data) => { writes.push([table, data]); return q; },
      maybeSingle: async () => table === 'cars' && missingWhatsAppColumn && fields?.includes('public_whatsapp_number')
        ? { data:null,error:{ code:'42703',message:'column cars.public_whatsapp_number does not exist' } }
        : { data: table === 'cars' ? (missingWhatsAppColumn ? {...car,public_whatsapp_number:undefined} : car) : seller, error: null },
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
  it('returns the authorized public call number, not an assumed WhatsApp number', () => {
    expect(contactOptions(car, seller)).toEqual({ sellerId: OWNER, phone: '254712345678', whatsapp: null });
    car.public_whatsapp_number = '254712345678';
    expect(contactOptions(car, seller).whatsapp).toBe('254712345678');
    expect(contactOptions(car, { ...seller, phone_verified: false }).whatsapp).toBeNull();
    expect(contactOptions(car, { ...seller, phone: '0712345679' }).whatsapp).toBeNull();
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
  it('never publishes an arbitrary client phone or lets another seller change the listing', async () => {
    const denied = response();
    await setListingWhatsApp({params:{id:CAR},user:{id:OTHER},body:{enabled:true}},denied);
    expect(denied.statusCode).toBe(403);
    expect(writes).toEqual([]);
    const enabled = response();
    await setListingWhatsApp({params:{id:CAR},user:{id:OWNER},body:{enabled:true,phone:'254799999999'}},enabled);
    expect(enabled.body).toEqual({success:true,whatsapp:'254712345678'});
    expect(writes).toContainEqual(['cars',{public_whatsapp_number:'254712345678'}]);
    expect(filters).toContainEqual(['cars','dealer_id',OWNER]);
    const disabled = response();
    await setListingWhatsApp({params:{id:CAR},user:{id:OWNER},body:{enabled:false}},disabled);
    expect(disabled.body.whatsapp).toBeNull();
  });
  it('requires verified phone and caches no public contact response', async () => {
    seller.phone_verified = false;
    const denied = response();
    await setListingWhatsApp({params:{id:CAR},user:{id:OWNER},body:{enabled:true}},denied);
    expect(denied.statusCode).toBe(400);
    expect(writes).toEqual([]);
    const contact = response();
    await getListingContactOptions({params:{id:CAR}},contact);
    expect(contact.set).toHaveBeenCalledWith('Cache-Control','no-store');
    expect(contact.body.data.whatsapp).toBeNull();
  });
  it('keeps authorized telephone contact working before the opt-in schema is activated', async () => {
    missingWhatsAppColumn = true;
    const contact = response();
    await getListingContactOptions({params:{id:CAR}},contact);
    expect(contact.body.data).toEqual({sellerId:OWNER,phone:'254712345678',whatsapp:null});
    const update = response();
    await setListingWhatsApp({params:{id:CAR},user:{id:OWNER},body:{enabled:true}},update);
    expect(update.statusCode).toBe(503);
    expect(writes).toHaveLength(0);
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
});
