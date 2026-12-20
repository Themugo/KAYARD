// Payment communication contract on the disposable stack. The provider confirmation is SIMULATED and delivered to the REAL handleMpesaCallback
// (this is NOT Daraja evidence); e-mail goes to the loopback Brevo STUB (provider acceptance only, NOT mailbox delivery).
//  - verified success: buyer in-system notice (+ e-mail when verified), DEALER registered e-mail + in-system notice, once
//  - duplicate callbacks / retries: no second receipt;  failed / mismatched payment: no success receipt, no dealer receipt
//  - provider down: payment stays final, the e-mail failure is recorded; no duplicate after recovery
//  - tenant isolation: another dealer, and staff without earnings access, receive nothing
import fs from 'node:fs';
import { makeUser, q, check, finish, uid } from './lib.mjs';
if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(process.env.SUPABASE_URL || '')) throw new Error('Refusing to run: SUPABASE_URL must be a loopback PostgREST');
const { initSupabase } = await import('../../backend/utils/supabase.js'); initSupabase();
const { handleMpesaCallback } = await import('../../backend/services/paymentCallback.service.js');
const OUT = process.env.KAYARD_CI_OUT || new URL('./out/', import.meta.url).pathname;
const LOG = process.env.BREVO_STUB_LOG || `${OUT}/brevo-stub.log`, FAIL = `${OUT}/brevo-stub.fail`;
const mails = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const to = (m) => (m.to || []).map((t) => t.email).join(',');
const text = (m) => `${m.subject || ''} ${(m.html || '').replace(/<[^>]+>/g, ' ')}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const row = (sql) => q(sql).split('\n')[0];
const bell = (id, like) => Number(q(`select count(*) from notifications where user_id='${id}' and (title ilike '%${like}%' or message ilike '%${like}%')`));
const phone = () => '254711000' + Math.floor(100 + Math.random() * 899);
const mkDealer = async (tag) => { const d = await makeUser({ tag, role: 'dealer', extra: { businessName: `${tag} Motors ${uid()}`, phone: phone(), location: 'Nairobi', city: 'Nairobi' } }); q(`update users set status='approved', email_verified=true where id='${d.id}'`); q(`update dealers set approved=true, verified_at=now(), onboarding_complete=true where "user"='${d.id}'`); return d; };
const D = await mkDealer('rpa'); const D2 = await mkDealer('rpb');
const buyer = await makeUser({ tag: 'rpbuyer' }); q(`update users set email_verified=true where id='${buyer.id}'`);
const unverified = await makeUser({ tag: 'rpunv' }); q(`update users set email_verified=false where id='${unverified.id}'`);
const staffFin = await makeUser({ tag: 'rpfin' }); const staffSales = await makeUser({ tag: 'rpsales' });
q(`insert into dealer_teams(dealer,member,role,status,invite_email,invited_by,permissions) values ('${D.id}','${staffFin.id}','finance_officer','active','${staffFin.email}','${D.id}','{"canViewEarnings":true}'::jsonb)`);
q(`insert into dealer_teams(dealer,member,role,status,invite_email,invited_by,permissions) values ('${D.id}','${staffSales.id}','sales_agent','active','${staffSales.email}','${D.id}','{"canListCars":true}'::jsonb)`);
const mkCar = (title, dealer, price) => row(`insert into cars(title,brand,model,year,price,mileage,fuel,transmission,location_city,status,approved,dealer_id,sold,images,escrow_enabled) values ('${title}','Toyota','Prado',2019,${price},1,'Diesel','Automatic','Nairobi','available',true,'${dealer.id}',false,'{}',false) returning id`);
const startPayment = (u, carId, amount) => { const co = `ws_CO_${uid()}${uid()}`; const id = row(`insert into payments(user_id,car_id,type,amount,phone,status,checkout_request_id,metadata) values ('${u.id}','${carId}','purchase',${amount},'254712345678','pending','${co}','{"escrowEligible":false}') returning id`); return { id, co, amount, receipt: 'SIM' + uid().toUpperCase() }; };
const cbBody = (p, code = 0, amount = p.amount, merchant = 'm' + uid()) => ({ Body: { stkCallback: { MerchantRequestID: merchant, CheckoutRequestID: p.co, ResultCode: code, ResultDesc: code === 0 ? 'SIMULATED provider confirmation' : 'Request cancelled by user', ...(code === 0 ? { CallbackMetadata: { Item: [{ Name: 'Amount', Value: amount }, { Name: 'MpesaReceiptNumber', Value: p.receipt }, { Name: 'PhoneNumber', Value: 254712345678 }] } } : {}) } } });

// ---- 1. verified success
const car1 = mkCar('Receipt Prado One', D, 1850000); const p1 = startPayment(buyer, car1, 1850000);
let m0 = mails().length;
await handleMpesaCallback(cbBody(p1));
await sleep(2500);
let out = mails().slice(m0);
const dealerMails = out.filter((m) => to(m) === D.email), buyerMails = out.filter((m) => to(m) === buyer.email);
check('SUCCESS: the payment is recorded exactly once as success with the M-Pesa receipt', row(`select count(*) from payments where id='${p1.id}' and status='success' and mpesa_receipt='${p1.receipt}'`) === '1');
check('SUCCESS: the DEALER receives one e-mail at the registered business address', dealerMails.length === 1, out.map(to));
const dm = dealerMails[0] ? text(dealerMails[0]) : '';
check('SUCCESS: it carries the KAYARD reference, M-Pesa receipt, vehicle, dealer, amount, EAT time, purpose, status and balance', /KK-/.test(dm) && dm.includes(p1.receipt) && /Receipt Prado One/.test(dm) && /1,850,000/.test(dm) && /EAT/.test(dm) && /Vehicle purchase/.test(dm) && /Paid and verified/.test(dm) && /Outstanding balance/.test(dm) && /rpa Motors/.test(dm), dm.slice(0, 300));
check('SUCCESS: the DEALER has one durable in-system notice', bell(D.id, 'Payment received') === 1, bell(D.id, 'Payment received'));
check('SUCCESS: the BUYER has the in-system notice and one verified e-mail', bell(buyer.id, 'Payment confirmed') === 1 && buyerMails.length === 1, [bell(buyer.id, 'Payment confirmed'), buyerMails.length]);
check('SUCCESS: finance staff get the bell only (no e-mail); sales staff and the other dealer get nothing', bell(staffFin.id, 'Payment received') === 1 && bell(staffSales.id, 'Payment received') === 0 && bell(D2.id, 'Payment') === 0 && out.every((m) => [D.email, buyer.email].includes(to(m))), out.map(to));
check('SUCCESS: no KAYARD payment SMS is sent (M-Pesa sends its own)', Number(q(`select count(*) from communication_deliveries where channel in ('sms','whatsapp') and metadata->>'paymentId'='${p1.id}'`)) === 0);

// ---- 2. duplicates
await sleep(800); m0 = mails().length; const rowsBefore = Number(q(`select count(*) from communication_deliveries where metadata->>'paymentId'='${p1.id}'`));
await handleMpesaCallback(cbBody(p1)); await handleMpesaCallback(cbBody(p1, 0, p1.amount, 'another-merchant-id'));
await Promise.all([1, 2, 3].map(() => handleMpesaCallback(cbBody(p1, 0, p1.amount, 'conc' + uid())).catch(() => {})));
await sleep(2500);
check('DUPLICATE: repeated and concurrent callbacks add no e-mail and no delivery record', mails().length === m0 && Number(q(`select count(*) from communication_deliveries where metadata->>'paymentId'='${p1.id}'`)) === rowsBefore, [mails().length - m0]);
check('DUPLICATE: still one payment row, one dealer notice, one buyer notice', bell(D.id, 'Payment received') === 1 && bell(buyer.id, 'Payment confirmed') === 1 && row(`select count(*) from payments where checkout_request_id='${p1.co}'`) === '1');

// ---- 3. failed / cancelled
const car2 = mkCar('Receipt Failed Car', D, 900000); const p2 = startPayment(buyer, car2, 900000); m0 = mails().length;
await handleMpesaCallback(cbBody(p2, 1032)); await sleep(2000);
check('FAILED: marked failed, vehicle not sold, no success receipt to buyer or dealer', row(`select status from payments where id='${p2.id}'`) === 'failed' && row(`select sold from cars where id='${car2}'`) === 'f' && !mails().slice(m0).some((m) => /Payment received|payment receipt|Paid and verified/i.test(text(m))) && bell(D.id, 'Failed Car') === 0, mails().slice(m0).map((m) => m.subject));
check('FAILED: the buyer is told it failed (never "confirmed")', bell(buyer.id, 'Payment Failed') >= 1 && bell(buyer.id, 'Failed Car') === 0);
const car3 = mkCar('Receipt Mismatch Car', D, 700000); const p3 = startPayment(buyer, car3, 700000); m0 = mails().length;
await handleMpesaCallback(cbBody(p3, 0, 1)); await sleep(2000);
check('MISMATCH: amount mismatch is failed and produces no receipt', row(`select status from payments where id='${p3.id}'`) === 'failed' && !mails().slice(m0).some((m) => /Paid and verified/.test(text(m))), mails().slice(m0).map((m) => m.subject));

// ---- 4. provider down after a valid payment
const car4 = mkCar('Receipt Outage Car', D, 1200000); const p4 = startPayment(buyer, car4, 1200000);
fs.writeFileSync(FAIL, '1'); m0 = mails().length;
await handleMpesaCallback(cbBody(p4)); await sleep(2500);
fs.rmSync(FAIL, { force: true });
check('OUTAGE: the payment stays successful and the dealer in-system notice is durable even though e-mail failed', row(`select status from payments where id='${p4.id}'`) === 'success' && bell(D.id, 'Outage Car') === 1);
const failedRows = Number(q(`select count(*) from communication_deliveries where channel='email' and metadata->>'paymentId'='${p4.id}' and status in ('failed','queued')`));
check('OUTAGE: the failed e-mails are recorded for retry (dealer and buyer)', failedRows === 2, failedRows);
const { retryDelivery } = await import('../../backend/services/communicationControl.service.js').catch(() => ({}));
const ids = q(`select id from communication_deliveries where channel='email' and metadata->>'paymentId'='${p4.id}' and status in ('failed','queued')`).split('\n').filter(Boolean);
m0 = mails().length;
if (typeof retryDelivery === 'function') { for (const id of ids) await retryDelivery(id).catch(() => {}); await sleep(2500); for (const id of ids) await retryDelivery(id).catch(() => {}); await sleep(1500); }
const after = mails().slice(m0).filter((m) => !m.failed);
check('OUTAGE: after recovery each recipient gets exactly one receipt (a second retry sends nothing more)', typeof retryDelivery === 'function' && after.filter((m) => to(m) === D.email).length === 1 && after.filter((m) => to(m) === buyer.email).length === 1, after.map(to));
check('OUTAGE: no duplicate notices', bell(D.id, 'Outage Car') === 1 && bell(buyer.id, 'Outage Car') === 1);

// ---- 5. unverified buyer e-mail is never used
const car5 = mkCar('Receipt Unverified Car', D, 650000); const p5 = startPayment(unverified, car5, 650000); m0 = mails().length;
await handleMpesaCallback(cbBody(p5)); await sleep(2500);
check('UNVERIFIED BUYER: in-system notice only, no e-mail to the unverified address; the dealer is still e-mailed', bell(unverified.id, 'Payment confirmed') === 1 && !mails().slice(m0).some((m) => to(m) === unverified.email) && mails().slice(m0).some((m) => to(m) === D.email));
finish('40_payment_receipts');
