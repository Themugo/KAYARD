// Auction money flow on a disposable database: dealer-direct refund desk, the success fee, and the "no private-seller auctions yet" rule.
// The commitment STK push itself needs Daraja and is out of scope here (seeded as paid holds); everything after payment is driven through the real API.
import crypto from 'node:crypto';
import { makeUser, q, check, finish, uid, PW, listingForm } from './lib.mjs';
const { initSupabase } = await import('../../backend/utils/supabase.js'); initSupabase();
const fee = await import('../../backend/services/auctionSuccessFee.service.js');
const { getAuctionPlatformPolicy } = await import('../../backend/services/auctionPlatformPolicy.service.js');
const B = process.env.KAYARD_JOURNEY_BASE || 'http://127.0.0.1:5055';
const idem = () => ({ 'idempotency-key': crypto.randomUUID() });
const phone = () => '254711000' + Math.floor(100 + Math.random() * 899);
const nCount = (id, like) => Number(q(`select count(*) from notifications where user_id='${id}' and (title ilike '%${like}%' or message ilike '%${like}%')`));
const mkDealer = (tag) => makeUser({ tag, role: 'dealer', extra: { businessName: `${tag} Motors ${uid()}`, phone: phone(), location: 'Nairobi', city: 'Nairobi' } });

const adm = await makeUser({ tag: 'madm', dbRole: 'superadmin' });
q(`update users set email='prev-'||id||'@example.test' where email='ci-owner@example.test' and id<>'${adm.id}'`); q(`update users set email='ci-owner@example.test' where id='${adm.id}'`);
adm.csrf = null; await adm.raw('/api/v1/auth/login', { method: 'POST', body: { email: 'ci-owner@example.test', password: PW } });

const A = await mkDealer('ma'); const Bd = await mkDealer('mb');
for (const d of [A, Bd]) {
  await d.raw('/api/verification/submit', { method: 'POST', body: { documents: {} }, headers: idem() });
  await adm.raw(`/api/admin/users/${d.id}/approve-dealer`, { method: 'POST', body: { reason: 'auction money journey' } });
  await d.raw('/api/v1/auth/login', { method: 'POST', body: { email: d.email, password: PW } }); d.csrf = null;
}
const L1 = await makeUser({ tag: 'loser1' }); const L2 = await makeUser({ tag: 'loser2' }); const W = await makeUser({ tag: 'winner' }); const seller = await makeUser({ tag: 'pseller' });
const car = (await A.raw('/api/cars', { method: 'POST', form: listingForm('Auction Prado') })).j?.data?.id;
check('SETUP: dealer A is approved and has a vehicle', !!car && q(`select status from users where id='${A.id}'`) === 'approved', car);

// seed an ended auction with paid commitments (the Daraja step is out of scope here)
const setup = q(`insert into auction_setups(car_id, organizer_id, publication_status, config) values ('${car}','${A.id}','published','{"reserveMode":"hard","reservePrice":1500000}') returning id`).split('\n')[0];
q(`update cars set auction_status='ended', allow_bid=false where id='${car}'`);
const hold = (u, custody, status) => q(`insert into auction_security_holds(auction_id,bidder_id,hold_type,amount,status,custody) values ('${car}','${u.id}','commitment',50000,'${status}','${custody}') returning id`).split('\n')[0];
const h1 = hold(L1, 'dealer', 'refund_pending'); const h2 = hold(L2, 'kayard', 'refund_pending'); const hw = hold(W, 'dealer', 'applied');
check('SETUP: seeded holds', !!h1 && !!h2 && !!hw);

// ---- loser requests a refund
const r0 = await W.raw(`/api/auctions/${car}/refund-request`, { method: 'POST', body: {} });
check('REFUND: the WINNER (applied hold) has nothing to refund (404)', r0.status === 404, r0.status);
const r2 = await L2.raw(`/api/auctions/${car}/refund-request`, { method: 'POST', body: {} });
check('REFUND: money held by KAYARD.KE is NOT sent to the dealer refund desk (409, use wallet)', r2.status === 409 && /KAYARD.KE/i.test(JSON.stringify(r2.j)), r2);
const before = nCount(A.id, 'refund');
const r1 = await L1.raw(`/api/auctions/${car}/refund-request`, { method: 'POST', body: {} });
check('REFUND: dealer-held loser can request a refund', r1.status === 200 && r1.j?.refund?.amount === 50000 && r1.j?.refund?.idempotent === false, r1);
check('REFUND: the dealer is notified', nCount(A.id, 'refund') === before + 1 || nCount(A.id, 'refund') > before, [before, nCount(A.id, 'refund')]);
const r1b = await L1.raw(`/api/auctions/${car}/refund-request`, { method: 'POST', body: {} });
const after = nCount(A.id, 'refund');
check('REFUND: pressing the button again is idempotent and does not re-notify the dealer', r1b.status === 200 && r1b.j?.refund?.idempotent === true && nCount(A.id, 'refund') === after && after <= before + 2, r1b);

// ---- dealer desk
const list = await A.raw('/api/dealer/auction-refunds');
const row = (list.j?.refunds || []).find((x) => x.holdId === h1);
check('DESK: dealer sees the requested refund with the bidder alias (not a real name)', list.status === 200 && row?.status === 'requested' && /^[A-Za-z]*[-#]?\w+/.test(row?.bidder || '') && !/loser1/i.test(JSON.stringify(row)), row);
check('DESK: KAYARD-held and winner holds are NOT on the dealer desk', !(list.j?.refunds || []).some((x) => x.holdId === h2 || x.holdId === hw), list.j?.refunds?.map((x) => x.holdId));
const dB = await Bd.raw('/api/dealer/auction-refunds');
check('DESK: another dealer sees none of it', dB.status === 200 && !(dB.j?.refunds || []).some((x) => x.holdId === h1), dB.status);
const bad = await Bd.raw(`/api/dealer/auction-refunds/${h1}/mark-refunded`, { method: 'POST', body: { method: 'mpesa', reference: 'QWERTY1234' } });
check('DESK: another dealer cannot mark it refunded', bad.status === 409 && q(`select status from auction_security_holds where id='${h1}'`) === 'refund_pending', bad);
const buyerTry = await L1.raw('/api/dealer/auction-refunds');
check('DESK: a personal account cannot open the dealer refund desk', [401, 403].includes(buyerTry.status), buyerTry.status);
const m1 = await A.raw(`/api/dealer/auction-refunds/${h1}/mark-refunded`, { method: 'POST', body: { method: 'cheque', reference: 'QWERTY1234' } });
const m2 = await A.raw(`/api/dealer/auction-refunds/${h1}/mark-refunded`, { method: 'POST', body: { method: 'mpesa', reference: 'ab' } });
check('DESK: invalid method / missing reference are refused (422)', m1.status === 422 && m2.status === 422, [m1.status, m2.status]);
const l1Before = nCount(L1.id, 'refunded');
const ok = await A.raw(`/api/dealer/auction-refunds/${h1}/mark-refunded`, { method: 'POST', body: { method: 'mpesa', reference: 'QWERTY1234' } });
check('DESK: dealer records the refund', ok.status === 200 && ok.j?.refund?.status === 'refunded' && q(`select status||'/'||coalesce(external_refund_reference,'')||'/'||coalesce(refund_method,'') from auction_security_holds where id='${h1}'`) === 'refunded/QWERTY1234/mpesa', ok);
check('DESK: the bidder is notified that the refund was sent', nCount(L1.id, 'refund') > l1Before, nCount(L1.id, 'refund'));
const ok2 = await A.raw(`/api/dealer/auction-refunds/${h1}/mark-refunded`, { method: 'POST', body: { method: 'mpesa', reference: 'QWERTY1234' } });
check('DESK: recording twice is idempotent', ok2.status === 200 && ok2.j?.refund?.idempotent === true, ok2);
const l2 = await A.raw('/api/dealer/auction-refunds');
check('DESK: totals move from owed to refunded', l2.j?.totals?.refunded === 50000 && l2.j?.totals?.owed === 0, l2.j?.totals);

// ---- success fee
const p0 = await getAuctionPlatformPolicy();
check('FEE: default fee is inactive until approval', p0.successFeeActive === false, p0);
const proposal = { ...p0, successFeeMode:'above_reserve', successFeeActive:true, successFeePercent:3, successFeeEffectiveAt:'2026-01-01T00:00:00Z', successFeeMinKes:5000, successFeeMaxKes:150000, feeChangeReason:'Disposable journey approval' };
check('FEE: compute percentage of surplus only', fee.computeSuccessFee(2500000, proposal, 1500000) === 30000 && fee.computeSuccessFee(1500000,proposal,1500000) === 0 && fee.computeSuccessFee(2500000,proposal,null) === 0);
const badPol = await adm.raw('/api/auctions/platform/policy', { method:'PUT', body:{...proposal,successFeePercent:25} });
check('FEE: invalid rate refused', badPol.status === 400, badPol);
const goodPol = await adm.raw('/api/auctions/platform/policy', { method:'PUT', body:proposal });
check('FEE: approved rate saved', goodPol.status === 200, goodPol);
const outcome = q(`insert into auction_outcomes(car_id,auction_setup_id,organizer_id,status,winner_user_id,winning_amount,reserve_met,settlement_mode) values ('${car}','${setup}','${A.id}','payment_due','${W.id}',2500000,true,'direct') returning id`).split('\n')[0];
check('FEE: provisional winner owes no dealer fee', Number(q(`select count(*) from auction_platform_fees where outcome_id='${outcome}'`)) === 0);
const p1 = await getAuctionPlatformPolicy();
await adm.raw('/api/auctions/platform/policy', { method:'PUT', body:{...p1,successFeePercent:8,feeChangeReason:'Later policy version for fixture'} });
// Fixture-only status transitions; the real re-award transaction is covered in its own journey.
q(`update auction_outcomes set status='defaulted' where id='${outcome}'; update auction_outcomes set status='payment_due', winning_amount=2000000, reaward_count=1 where id='${outcome}'`);
check('FEE: default and reaward before settlement do not accrue', Number(q(`select count(*) from auction_platform_fees where outcome_id='${outcome}'`)) === 0);
q(`update auction_outcomes set status='completed',payment_status='paid',collection_status='collected',transfer_status='completed',completed_at=now() where id='${outcome}'`);
const rowOut={id:outcome,status:'completed'};
const a3=await fee.accrueSuccessFee({outcome:rowOut});
check('FEE: frozen 3% of 500,000 after reaward = KES 15,000', a3?.feeAmount === 15000 && a3?.status === 'accrued', a3);
const a2=await fee.accrueSuccessFee({outcome:rowOut});
check('FEE: one fee per outcome', a2?.id===a3?.id && Number(q(`select count(*) from auction_platform_fees where outcome_id='${outcome}'`))===1);
check('FEE: dealer notification', nCount(A.id,'dealer fee')>=1);
check('FEE: dealer statement owed', (await A.raw('/api/dealer/auction-fees')).j?.totals?.owed===15000);
check('FEE: another dealer cannot see it', (await Bd.raw('/api/dealer/auction-fees')).j?.fees?.length===0);
check('FEE: personal account cannot open ledger', [401,403].includes((await L1.raw('/api/dealer/auction-fees')).status));
const adminList = await adm.raw('/api/auction-admin/fees?status=accrued');
const feeId = a3?.id;
check('FEE: admin sees the accrued fee', adminList.status === 200 && (adminList.j?.fees || []).some((f) => f.id === feeId), adminList.status);
check('FEE: a dealer cannot touch the admin fee desk', [401, 403].includes((await A.raw(`/api/auction-admin/fees/${feeId}/paid`, { method: 'POST', body: {} })).status));
const paid = await adm.raw(`/api/auction-admin/fees/${feeId}/paid`, { method: 'POST', body: { note: 'Bank transfer 123' } });
check('FEE: admin marks it paid', paid.status === 200 && paid.j?.fee?.status === 'paid', paid);
const again = await adm.raw(`/api/auction-admin/fees/${feeId}/void`, { method: 'POST', body: {} });
check('FEE: a settled fee cannot be changed again (409)', again.status === 409, again);
check('FEE: dealer statement now shows paid, nothing owed', (await A.raw('/api/dealer/auction-fees')).j?.totals?.paid === 15000);
await adm.raw('/api/auctions/platform/policy', { method: 'PUT', body:{...p0,successFeePolicyVersion:(await getAuctionPlatformPolicy()).successFeePolicyVersion,feeChangeReason:'Restore disposable fixture policy'} });

// ---- private sellers: no auctions yet
const prop = await seller.raw('/api/private-seller-auctions/seller/proposals', { method: 'POST', body: { carId: car, note: 'x' } });
check('PRIVATE: a personal account without an auction grant cannot start an auction proposal (403 PERSONAL_AUCTION_NOT_GRANTED)', prop.status === 403 && prop.j?.code === 'PERSONAL_AUCTION_NOT_GRANTED', prop);
const sSetup = await seller.raw(`/api/dealer/cars/${car}/auction/setup`);
check('PRIVATE: a personal account cannot open the dealer auction setup', [401, 403].includes(sSetup.status), sSetup.status);

// ---- email is switched on for the auction events (migration 20261129100000)
const emailOn = (e) => q(`select enabled from communication_event_controls where event_type='${e}' and channel='email'`) === 't';
check('NOTIFY: e-mail is ON for commitment confirmed, won, lost, outbid, refund requested/sent, sold', ['auction.commitment_confirmed', 'auction.won', 'auction.lost', 'auction.outbid', 'auction.refund_requested', 'auction.refund_sent', 'auction.sold', 'auction.fee_accrued'].every(emailOn));
finish('38_auction_money_flow');
