// Real HTTP + database security contract for the one reviewed public interest route.
// All records below are synthetic, on the loopback-only disposable journey harness.
// No call, WhatsApp message, external contact or production interest event is sent.
import { Client, makeUser, q, check, finish, uid, B } from './lib.mjs';

const seller = await makeUser({ tag: 'seller84' });
const buyer = await makeUser({ tag: 'buyer84' });
const forged = await makeUser({ tag: 'forged84' });
// A real eligible seller contact; the fixed value is a disposable test fixture only.
q(`update users set status='approved', access_state='active', phone='254700000084' where id='${seller.id}'`);
const seed = (status = 'available', approved = true, deleted = false) => q(`
  insert into cars(title,brand,model,year,price,status,approved,dealer_id,deleted_at)
  values('Interest 84 ${uid()}','Toyota','Prado',2020,1500000,'${status}',${approved},'${seller.id}',${deleted ? 'now()' : 'null'})
  returning id`);
const car = seed();
const missing = crypto.randomUUID();
const blocked = [missing, seed('draft'), seed('pending'), seed('hidden'), seed('available', false), seed('available', true, true)];
const guest = new Client();
const path = (base, id = car) => `${base}/${id}/interest`;
const eventCount = id => Number(q(`select count(*) from events where target_id='${id}' and event_type like 'listing_%'`));
const leadCount = id => Number(q(`select count(*) from leads where vehicle='${id}'`));
const kinds = ['guest_saved', 'guest_removed', 'call_intent', 'whatsapp_intent'];
const spoof = { buyerId: forged.id, userId: forged.id, sellerId: forged.id, vehicleId: forged.id, identity: 'never persist me' };
const event = kind => ({ ...spoof, eventId: crypto.randomUUID(), kind });
const publicResponse = r => r.status === 200 && r.j?.success === true && r.j?.leadRecorded === false;
const post = (client, base, body, id = car) => client.raw(path(base, id), { method: 'POST', body });

const noCsrf = await fetch(B + path('/api/cars'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(event('guest_saved')) });
check('public interest still requires CSRF, and a rejected request stores nothing', noCsrf.status === 403 && eventCount(car) === 0, noCsrf.status);

for (const base of ['/api/cars', '/api/v1/cars']) {
  for (const kind of kinds) {
    const body = event(kind);
    const first = await post(guest, base, body);
    const retry = await post(guest, base, body);
    check(`${base}: anonymous ${kind} is accepted without a lead, including an exact retry`, publicResponse(first) && publicResponse(retry), [first.status, retry.status]);
  }
  for (const body of [{}, { eventId: 'not-a-uuid', kind: 'guest_saved' }, event('fake_lead')]) {
    const r = await post(guest, base, body);
    check(`${base}: malformed or unknown event is rejected`, r.status === 400, r.status);
  }
  for (const id of blocked) {
    const r = await post(guest, base, event('call_intent'), id);
    check(`${base}: unavailable listing is indistinguishable from missing and stores nothing`, r.status === 404 && eventCount(id) === 0 && leadCount(id) === 0, r.status);
  }
}
check('guest retries persist exactly eight anonymous events, no spoofed identity, authoritative seller only',
  eventCount(car) === 8 && q(`select count(*) from events where target_id='${car}' and user_id is null and data=jsonb_build_object('sellerId','${seller.id}'::text) and event_type in ('listing_guest_saved','listing_guest_removed','listing_call_intent','listing_whatsapp_intent')`) === '8');
check('neither anonymous saves nor anonymous contact intents create any lead', leadCount(car) === 0);

// A signed-in save and seller self-contact remain anonymous telemetry (not leads).
const save = await post(buyer, '/api/cars', event('guest_saved'));
const self = await post(seller, '/api/cars', event('call_intent'));
check('signed-in save and own-listing contact cannot manufacture a lead', publicResponse(save) && publicResponse(self) && leadCount(car) === 0, [save.status, self.status]);

// Explicit signed-in call and WhatsApp intent uses the real lead pipeline and the
// caller/listing ownership from the session and DB, not the body. Never send a message.
for (const [base, kind] of [['/api/cars', 'call_intent'], ['/api/v1/cars', 'whatsapp_intent']]) {
  const body = event(kind);
  const first = await post(buyer, base, body);
  const retry = await post(buyer, base, body);
  check(`${base}: signed-in ${kind} records the real buyer lead and accepts an exact retry`,
    first.status === 200 && retry.status === 200 && first.j?.leadRecorded === true && retry.j?.leadRecorded === true, [first.status, retry.status]);
}
check('both authenticated channels share exactly one open lead bound to the actual buyer and seller',
  leadCount(car) === 1 && q(`select count(*) from leads where vehicle='${car}' and buyer='${buyer.id}' and dealer='${seller.id}' and not archived`) === '1');
check('one truthful intent activity per channel, with the real actor and no spoofed actor',
  q(`select count(*) from lead_activities a join leads l on l.id=a.lead where l.vehicle='${car}' and a.type='contact_intent'`) === '2' &&
  q(`select count(distinct a.metadata->>'channel') from lead_activities a join leads l on l.id=a.lead where l.vehicle='${car}' and a.type='contact_intent' and a.actor='${buyer.id}' and a.actor_type='buyer' and a.metadata->>'channel' in ('call','whatsapp')`) === '2');
check('all interest rows remain anonymous, including signed-in intent and retries',
  eventCount(car) === 12 && q(`select count(*) from events where target_id='${car}' and user_id is null and data=jsonb_build_object('sellerId','${seller.id}'::text)`) === '12');
finish('84_listing_interest_authorization');
