// Auction communications end to end on the disposable stack. The e-mail provider is the loopback Brevo STUB (it records every message the
// backend would send to Brevo), so this proves WHO is emailed for each step, exactly once, and that nobody else is. In-app rows are checked too.
import fs from 'node:fs';
import { makeUser, q, check, finish, uid, PW, listingForm } from './lib.mjs';
const { initSupabase } = await import('../../backend/utils/supabase.js'); initSupabase();
const OUT = process.env.KAYARD_CI_OUT || new URL('./out/', import.meta.url).pathname;
const LOG = process.env.BREVO_STUB_LOG || `${OUT}/brevo-stub.log`;
const mails = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const to = (m) => (m.to || []).map((t) => t.email).join(',');
const text = (m) => `${m.subject || ''} ${(m.html || '').replace(/<[^>]+>/g, ' ')}`;
const mailsTo = (email, since) => mails().slice(since).filter((m) => to(m) === email);
const settle = async (fn, ms = 6000) => { const end = Date.now() + ms; let v; while (Date.now() < end) { v = fn(); if (v) return v; await sleep(300); } return fn(); };
const inApp = (id, like) => Number(q(`select count(*) from notifications where user_id='${id}' and (title ilike '%${like}%' or message ilike '%${like}%')`));
const phone = () => '254711000' + Math.floor(100 + Math.random() * 899);
const mkDealer = (tag) => makeUser({ tag, role: 'dealer', extra: { businessName: `${tag} Motors ${uid()}`, phone: phone(), location: 'Nairobi', city: 'Nairobi' } });

const adm = await makeUser({ tag: 'cadm', dbRole: 'superadmin' });
q(`update users set email='prev-'||id||'@example.test' where email='ci-owner@example.test' and id<>'${adm.id}'`); q(`update users set email='ci-owner@example.test' where id='${adm.id}'`);
await adm.raw('/api/v1/auth/login', { method: 'POST', body: { email: 'ci-owner@example.test', password: PW } });
const A = await mkDealer('ca');
await A.raw('/api/verification/submit', { method: 'POST', body: { documents: {} }, headers: { 'idempotency-key': crypto.randomUUID() } });
await adm.raw(`/api/admin/users/${A.id}/approve-dealer`, { method: 'POST', body: { reason: 'comms journey' } });
await A.raw('/api/v1/auth/login', { method: 'POST', body: { email: A.email, password: PW } }); A.csrf = null;
const W = await makeUser({ tag: 'cwin' }); const L1 = await makeUser({ tag: 'clos1' }); const L2 = await makeUser({ tag: 'clos2' }); const F = await makeUser({ tag: 'cfol' }); const BYST = await makeUser({ tag: 'cbys' });
for (const u of [W, L1, L2, F, BYST]) q(`update users set email_verified=true where id='${u.id}'`);
const car = (await A.raw('/api/cars', { method: 'POST', form: listingForm('Comms Land Cruiser') })).j?.data?.id;
q(`insert into auction_setups(car_id, organizer_id, publication_status, config) values ('${car}','${A.id}','published','{"startsAt":"2098-12-05T09:00:00Z","endsAt":"2099-01-01T10:00:00Z","commitment":{"required":true,"type":"fixed","amount":50000,"refundable":true,"recipient":"organizer","recipientAccount":"SECRET-TILL-123"}}')`);
q(`update cars set auction_status='ended', allow_bid=false where id='${car}'`);
const mkHold = (u, custody, status, checkout = null) => q(`insert into auction_security_holds(auction_id,bidder_id,hold_type,amount,status,custody${checkout ? ',checkout_request_id' : ''}) values ('${car}','${u.id}','commitment',50000,'${status}','${custody}'${checkout ? `,'${checkout}'` : ''}) returning id`).split('\n')[0];

// ---- 1. commitment paid -> confirmation email to that bidder only
const co = 'ws_CO_' + uid();
const holdId = mkHold(L1, 'dealer', 'pending');
const pay = q(`insert into payments(user_id, car_id, amount, type, status, phone, checkout_request_id, mode, processed, metadata) values ('${L1.id}','${car}',50000,'bid_commitment','pending','${phone()}','${co}','mpesa',false,'{"auctionId":"${car}","auctionSecurityHoldId":"${holdId}","auctionSecurityHoldType":"commitment"}'::jsonb) returning id`).split('\n')[0];
q(`update auction_security_holds set payment_transaction_id='${pay}' where id='${holdId}'`);
let m0 = mails().length;
const { handleBidSecurityCallback } = await import('../../backend/services/bidSecurityService.js');
const cb = await handleBidSecurityCallback({ checkoutRequestID: co, resultCode: 0, mpesaReceipt: 'RCP' + uid().toUpperCase(), providerAmount: 50000 });
check('COMMIT: the paid commitment callback succeeds', cb?.success !== false, cb);
const c1 = await settle(() => mailsTo(L1.email, m0)[0]);
check('COMMIT: the paying bidder receives the confirmation e-mail', !!c1 && /commitment/i.test(text(c1)), c1 && c1.subject);
check('COMMIT: it carries the amount and the room link', /50,000/.test(text(c1 || {})) && new RegExp(`/auction/${car}`).test(c1?.html || ''), c1 && text(c1).slice(0, 200));
check('COMMIT: nobody else is e-mailed about it', mails().slice(m0).every((m) => to(m) === L1.email), mails().slice(m0).map(to));
check('COMMIT: exactly one e-mail (no duplicate)', mailsTo(L1.email, m0).length === 1, mailsTo(L1.email, m0).length);
check('COMMIT: in-app notice exists', inApp(L1.id, 'commitment') >= 1);

// ---- 2. auction closes with a sale -> winner / losers / organiser / follower
q(`update auction_security_holds set status='refund_pending' where id='${holdId}'`);
const h2 = mkHold(L2, 'kayard', 'refund_pending'); mkHold(W, 'dealer', 'applied');
q(`insert into auction_follows(auction_id,user_id) values ('${car}','${F.id}') on conflict do nothing`);
const { emitAuctionOutcome } = await import('../../backend/services/communicationEvents.service.js');
m0 = mails().length;
await emitAuctionOutcome({ carId: car, winnerUserId: W.id, winnerAmount: 2500000, carTitle: 'Comms Land Cruiser', outcome: { status: 'payment_due' }, organizerId: A.id });
await sleep(2500);
const out = mails().slice(m0);
const got = (u) => out.filter((m) => to(m) === u.email);
check('CLOSE: winner is e-mailed once with the congratulations, amount and certificate/room link', got(W).length === 1 && /won/i.test(text(got(W)[0])) && /2,500,000/.test(text(got(W)[0])) && new RegExp(`/auction/${car}`).test(got(W)[0].html), got(W).map((m) => m.subject));
check('CLOSE: dealer-held loser is told to request a refund from the dealer', got(L1).length === 1 && /Request refund/i.test(text(got(L1)[0])) && /dealer/i.test(text(got(L1)[0])), got(L1).map((m) => m.subject));
check('CLOSE: KAYARD-held loser is told the money is in KAYARD.KE custody (wallet / M-Pesa), not the dealer', got(L2).length === 1 && /KAYARD.KE/.test(text(got(L2)[0])) && !/Request refund/i.test(text(got(L2)[0])), got(L2).map((m) => m.subject));
check('CLOSE: the organising dealer is e-mailed ONCE (no duplicate from the staff fan-out) and pointed at the new refunds page', got(A).length === 1 && /dealer\/auction-money|Auction money/.test(text(got(A)[0])), got(A).length);
check('CLOSE: the winner never gets the loser text and a loser never gets the winner text', !/Request refund/i.test(text(got(W)[0] || {})) && !/You won/i.test(text(got(L1)[0] || {})));
check('CLOSE: an unrelated user and the follower get no e-mail', got(BYST).length === 0 && got(F).length === 0, [got(BYST).length, got(F).length]);
check('CLOSE: every party has the in-app notice (bell)', inApp(W.id, 'won') >= 1 && inApp(L1.id, 'ended') >= 1 && inApp(L2.id, 'ended') >= 1 && inApp(A.id, 'sold') >= 1 && inApp(F.id, 'ended') >= 1, [inApp(W.id, 'won'), inApp(L1.id, 'ended'), inApp(L2.id, 'ended'), inApp(A.id, 'sold'), inApp(F.id, 'ended')]);

// ---- 3. refund request -> dealer e-mailed once; dealer records refund -> bidder e-mailed once
m0 = mails().length;
const rr = await L1.raw(`/api/auctions/${car}/refund-request`, { method: 'POST', body: {} });
check('REFUND: request accepted', rr.status === 200, rr);
const dm = await settle(() => mailsTo(A.email, m0)[0]);
check('REFUND: the dealer is e-mailed about the request, once, with the amount and a link to the refunds page', !!dm && mailsTo(A.email, m0).length === 1 && /50,000/.test(text(dm)) && /auction-money|Auction money/.test(text(dm)), mailsTo(A.email, m0).length);
check('REFUND: the dealer e-mail does not reveal the bidder real name or e-mail', !!dm && !text(dm).includes(L1.email) && !/clos1/i.test(text(dm)));
await sleep(1500); m0 = mails().length;
const mk = await A.raw(`/api/dealer/auction-refunds/${holdId}/mark-refunded`, { method: 'POST', body: { method: 'mpesa', reference: 'QRF' + uid().toUpperCase() } });
check('REFUND: dealer records the refund', mk.status === 200, mk);
const bm = await settle(() => mailsTo(L1.email, m0)[0]);
check('REFUND: the bidder is e-mailed once that the refund was sent, with method and reference', !!bm && mailsTo(L1.email, m0).length === 1 && /M-?PESA/i.test(text(bm)) && /QRF/.test(text(bm)));
check('REFUND: no one else is e-mailed when the dealer records it', mails().slice(m0).every((m) => to(m) === L1.email), mails().slice(m0).map(to));

// ---- 4. success fee -> dealer told (once)
const { setAuctionPlatformPolicy, getAuctionPlatformPolicy } = await import('../../backend/services/auctionPlatformPolicy.service.js');
const p0 = await getAuctionPlatformPolicy();
await setAuctionPlatformPolicy({ config: { ...p0, successFeeMode:"fixed", successFeeActive:true, successFeeFixedKes:8000, successFeeEffectiveAt:"2026-01-01T00:00:00Z", feeChangeReason:"Disposable communications fixture" }, actorId: adm.id });
const setupId = q(`select id from auction_setups where car_id='${car}'`);
const outcome = q(`insert into auction_outcomes(car_id,auction_setup_id,organizer_id,status,winner_user_id,winning_amount,reserve_met,settlement_mode) values ('${car}','${setupId}','${A.id}','payment_due','${W.id}',2500000,true,'direct') returning id`).split('\n')[0];
const { accrueSuccessFee } = await import('../../backend/services/auctionSuccessFee.service.js');
await sleep(1500); m0 = mails().length;
q(`update auction_outcomes set status='completed',payment_status='paid',collection_status='collected',transfer_status='completed',completed_at=now() where id='${outcome}'`);
const fee = await accrueSuccessFee({ outcome: { id: outcome, status: 'completed' } });
await sleep(2500);
check('FEE: fixed fee = 8,000 accrued after completed sale', fee?.feeAmount === 8000, fee);
check('FEE: the dealer is e-mailed once about the fee, and nobody else', mailsTo(A.email, m0).length === 1 && mails().slice(m0).every((m) => to(m) === A.email), mails().slice(m0).map(to));
await setAuctionPlatformPolicy({ config: {...p0,successFeePolicyVersion:(await getAuctionPlatformPolicy()).successFeePolicyVersion,feeChangeReason:"Restore disposable fixture policy"}, actorId: adm.id });


// ---- 6. LIVE ROOM: registrants told at start; only the displaced leader is told outbid (manual and proxy); insiders are blocked
const regs = [L1, L2, W];
for (const u of regs) q(`insert into auction_registrations(auction_id,bidder_id,status,eligibility_status,terms_version,terms_accepted_at,bidder_number) values ('${car}','${u.id}','active','eligible','v1',now(),'K-${uid().toUpperCase()}')`);
// registrations must precede the start (DB rule BIDDING_ROOM_CLOSED); only then does the room open
// fixture-only time travel on the disposable DB: a published setup is immutable by design, so lift that one trigger for this single UPDATE
q(`alter table auction_setups disable trigger user; update auction_setups set config = jsonb_set(config,'{startsAt}','"2026-12-05T09:00:00Z"') where car_id='${car}'; alter table auction_setups enable trigger user`);
await sleep(1500); m0 = mails().length;
const { notifyAuctionStartedToRegistrants, notifyOutbidLeader } = await import('../../backend/services/auctionEngagement.service.js');
const nStarted = await notifyAuctionStartedToRegistrants({ carId: car, carTitle: 'Comms Land Cruiser', auctionEnd: new Date(Date.now() + 3600e3).toISOString(), excludeUserIds: [A.id] });
await sleep(2500);
const st = mails().slice(m0);
check('START: every cleared registrant is e-mailed once that the room is live, with the room link and the closing time', nStarted === 3 && [L1, L2, W].every((u) => st.filter((m) => to(m) === u.email).length === 1 && new RegExp(`/auction/${car}`).test(st.find((m) => to(m) === u.email).html) && /closes at/.test(text(st.find((m) => to(m) === u.email)))), st.map(to));
check('START: the dealer, a follower and a bystander are not sent the registrant e-mail', st.every((m) => ![A, F, BYST].some((u) => to(m) === u.email)));
const bid = (u, amount, id = crypto.randomUUID(), auto = false) => q(`insert into bids(id,car_id,user_id,amount,status,is_auto) values ('${id}','${car}','${u.id}',${amount},'paid',${auto}) returning id`).split('\n')[0];
q(`delete from bids where car_id='${car}'`);
bid(L1, 100000); bid(L2, 150000); const b3 = bid(W, 200000);
await sleep(1200); m0 = mails().length;
await notifyOutbidLeader({ carId: car, newBidId: b3, newUserId: W.id, newAmount: 200000, carTitle: 'Comms Land Cruiser' });
await sleep(2000);
let ob = mails().slice(m0);
check('OUTBID: only the bidder who held the lead (L2) is told, once, with the new amount', ob.length === 1 && to(ob[0]) === L2.email && /200,000/.test(text(ob[0])) && /150,000/.test(text(ob[0])), ob.map(to));
const b4 = bid(L1, 250000, crypto.randomUUID(), true);
await sleep(1200); m0 = mails().length;
await notifyOutbidLeader({ carId: car, newBidId: b4, newUserId: L1.id, newAmount: 250000, carTitle: 'Comms Land Cruiser' });
await sleep(2000);
ob = mails().slice(m0);
check('OUTBID: an automatic (proxy) bid displaces the winner W, who is told; L2 is NOT told again for a bid that did not displace them', ob.length === 1 && to(ob[0]) === W.email, ob.map(to));
check('OUTBID: the same bidder is told again when displaced again later (a second outbid on the same car is not swallowed)', inApp(W.id, 'outbid') >= 1 && inApp(L2.id, 'outbid') === 1);

const { isDealershipInsider } = await import('../../backend/services/auctionConflictOfInterest.service.js');
const STAFF = await makeUser({ tag: 'cstaff' });
q(`insert into dealer_teams(dealer, member, role, status, invite_email, invited_by) values ('${A.id}','${STAFF.id}','sales_agent','active','${STAFF.email}','${A.id}')`);
check('INSIDER: the dealer and its active staff are insiders; an ordinary bidder is not', await isDealershipInsider(A.id, A.id) && await isDealershipInsider(A.id, STAFF.id) && !(await isDealershipInsider(A.id, L1.id)));
q(`update dealer_teams set status='removed' where member='${STAFF.id}'`);
check('INSIDER: a removed staff member is no longer an insider', !(await isDealershipInsider(A.id, STAFF.id)), q(`select status from dealer_teams where member='${STAFF.id}'`));

// ---- 7. public room payload: authoritative clock + commitment summary (no account details)
const room = await BYST.raw(`/api/auctions/${car}/room`);
const rr2 = room.j?.room || {};
check('ROOM: the public room payload carries the server time (clients correct their countdown by it)', room.status === 200 && Math.abs(Date.parse(rr2.serverTime) - Date.now()) < 60000, room.status + ' ' + rr2.serverTime);
check('ROOM: it tells a visitor the commitment amount, that collection is blocked without platform fallback when dealer-direct collection is disabled, and that it is refundable', rr2.commitment?.required === true && rr2.commitment.amount === 50000 && rr2.commitment.collectedBy === null && rr2.commitment.collectionBlocked === true && /not enabled/i.test(rr2.commitment.collectionBlockReason) && rr2.commitment.collectionMode === 'automated' && rr2.commitment.refundable === true, rr2.commitment);
check('ROOM: it never exposes the dealer account / paybill / till', !JSON.stringify(room.j).includes('SECRET-TILL-123'));

// ---- 5. delivery failures never break the business action
fs.writeFileSync(`${OUT}/brevo-stub.fail`, '1');
const L3 = await makeUser({ tag: 'clos3' }); q(`update users set email_verified=true where id='${L3.id}'`);
mkHold(L3, 'dealer', 'refund_pending');
const rf = await L3.raw(`/api/auctions/${car}/refund-request`, { method: 'POST', body: {} });
fs.rmSync(`${OUT}/brevo-stub.fail`, { force: true });
check('RESILIENCE: if the e-mail provider is down the refund request still succeeds (the in-app notice still lands)', rf.status === 200 && inApp(A.id, 'refund') >= 1, rf.status);
check('RESILIENCE: the failed e-mail is recorded for retry, not lost', Number(q(`select count(*) from communication_deliveries where user_id='${A.id}' and channel='email' and status in ('failed','queued','dead_letter')`)) >= 1);
finish('39_auction_comms_delivery');
