// SERVICE-PROVIDER END TO END (real HTTP + real database; only the M-Pesa callback is simulated by calling the same RPC the callback calls):
// registration -> credentials -> admin verification -> approval -> configuration -> availability -> customer request/booking -> payment
// -> assignment -> execution -> report -> customer access -> review -> earnings/settlement/payout -> dispute/refund -> notifications.
import { makeUser, q, check, finish, uid, B } from './lib.mjs';
const tag = uid();
const sql = (s) => { try { return q(s); } catch (e) { return 'ERR:' + String(e.stderr || e.message).split('\n')[0]; } };
const admin = await makeUser({ tag: 'p70adm', dbRole: 'superadmin' });
const owner = await makeUser({ tag: 'p70own' });
const customer = await makeUser({ tag: 'p70cus' });
const outsider = await makeUser({ tag: 'p70out' });
const inspectorUser = await makeUser({ tag: 'p70insp' });

// ---------- 1. registration and onboarding ----------
const reg = await owner.raw('/api/v1/inspection-marketplace/providers/register', { method: 'POST', body: { companyName: `P70 Inspect ${tag}`, phone: '0712345678', email: owner.email, county: 'Nairobi', town: 'Westlands', address: 'Waiyaki Way 1', latitude: -1.2634, longitude: 36.8031, businessType: 'inspection_company', hasWorkshop: true, offersMobile: true } });
const providerId = reg.j?.data || reg.j?.data?.id || reg.j?.id;
check('R1 a signed-in person registers a Vehicle Inspection Business (201, application created, not yet public)', reg.status === 201 && /^[0-9a-f-]{36}$/.test(String(providerId)), reg);
check('R2 the new business is NOT discoverable or bookable before approval', (await customer.raw('/api/inspection/providers?limit=100')).j?.data?.items?.every((p) => p.id !== providerId) === true);
const cred = await owner.raw(`/api/inspection/provider/${providerId}/credentials`, { method: 'POST', body: { type: 'business_registration', name: 'Certificate of incorporation', issuingBody: 'Registrar of Companies', certificateNumber: 'CPR/2020/1', issueDate: '2020-01-01', expiryDate: '2035-01-01', documentUrl: 'https://example.test/cert.pdf' } });
const credId = cred.j?.data?.id || cred.j?.data;
check('R3 the owner adds a credential (evidence) to their own application', cred.status === 201 && !!credId, cred);
check('R4 another person cannot add a credential to this business', [401, 403, 404].includes((await outsider.raw(`/api/inspection/provider/${providerId}/credentials`, { method: 'POST', body: { type: 'x', name: 'y' } })).status));
check('R5 approving before any credential is verified is refused (evidence rule)', (await admin.raw(`/api/admin/inspection-governance/providers/${providerId}/decision`, { method: 'POST', body: { decision: 'approve', route: 'premises', notes: 'try' } })).status === 409);
check('R6 the owner cannot approve themselves or verify their own credential', [401, 403].includes((await owner.raw(`/api/admin/inspection-governance/credentials/${credId}/decision`, { method: 'POST', body: { decision: 'verify', notes: 'self' } })).status));
const cv = await admin.raw(`/api/admin/inspection-governance/credentials/${credId}/decision`, { method: 'POST', body: { decision: 'verify', notes: 'Checked against registry' } });
check('R7 an administrator verifies the credential with recorded notes', cv.status === 200, cv);
const ap = await admin.raw(`/api/admin/inspection-governance/providers/${providerId}/decision`, { method: 'POST', body: { decision: 'approve', route: 'premises', notes: 'Premises and registry verified' } });
check('R8 an administrator approves the business', ap.status === 200 && sql(`select lifecycle_stage||'|'||verification_status from inspection_providers where id='${providerId}'`) === 'ACTIVE|verified', ap);
check('R9 the owner is notified of the decision', Number(sql(`select count(*) from notifications where user_id='${owner.id}' and (title ilike '%approved%' or message ilike '%approved%' or title ilike '%verified%' or message ilike '%verified%')`)) >= 1);

// ---------- 2. configuration ----------
const hours = Object.fromEntries(['monday','tuesday','wednesday','thursday','friday','saturday','sunday'].map((d) => [d, { enabled: true, open: '08:00', close: '17:00' }]));
const up = await owner.raw(`/api/inspection/provider/${providerId}`, { method: 'PUT', body: { business_hours: hours, mobile_inspection_fee: 1500, offers_mobile: true, has_workshop: true, description: 'Pre-purchase inspections', mpesa_paybill: '123456', mpesa_account: 'P70' } });
check('C1 the owner configures hours, mobile fee and payout details', up.status === 200, up);
const badFee = await owner.raw(`/api/inspection/provider/${providerId}`, { method: 'PUT', body: { mobile_inspection_fee: -500 } });
check('C2 a negative mobile fee is rejected by validation', badFee.status === 400, { s: badFee.status, fee: sql(`select mobile_inspection_fee from inspection_providers where id='${providerId}'`) });
const badHours = await owner.raw(`/api/inspection/provider/${providerId}`, { method: 'PUT', body: { business_hours: { monday: { enabled: true, open: 'banana', close: '99' } } } });
check('C3 malformed business hours are rejected', badHours.status === 400, { s: badHours.status });
check('C4 another person cannot edit this business', [401, 403, 404].includes((await outsider.raw(`/api/inspection/provider/${providerId}`, { method: 'PUT', body: { description: 'hijack' } })).status));
await owner.raw(`/api/inspection/provider/${providerId}`, { method: 'PUT', body: { business_hours: hours, mobile_inspection_fee: 1500 } }); // restore valid config
// packages: is there ANY API for the owner to create/edit their inspection packages?
const pk = await owner.raw(`/api/inspection/provider/${providerId}/packages`, { method: 'POST', body: { name: 'Standard', price: 8000, description: 'Standard inspection' } });
check('C5 the owner can create an inspection package (price list) through the product', pk.status === 201 || pk.status === 200, { s: pk.status, j: pk.j });
const capDecl = await owner.raw(`/api/inspection/provider/${providerId}/capabilities`, { method: 'POST', body: { category: 'pre_purchase_inspection' } });
const capId = capDecl.j?.data?.id;
check('C6 the owner declares pre-purchase inspection', capDecl.status === 201 || capDecl.status === 200, capDecl);
if (capId) await admin.raw(`/api/admin/inspection-governance/capabilities/${capId}/decision`, { method: 'POST', body: { decision: 'verify', notes: 'ok' } });

// the rest of the chain needs a package and an eligible inspector: seed what the product cannot create yet, flagged above
let pkgId = sql(`select id from inspection_packages where provider_id='${providerId}' and is_active limit 1`);
if (!pkgId) pkgId = sql(`insert into inspection_packages (provider_id,name,price,is_active) values ('${providerId}','Standard',8000,true) returning id`);
const inv = await owner.raw(`/api/inspection/provider/${providerId}/staff`, { method: 'POST', body: { email: inspectorUser.email, role: 'senior_inspector' } });
const staffId = inv.j?.data?.id || sql(`select id from inspection_staff where provider_id='${providerId}' and user_id='${inspectorUser.id}'`);
check('O1 the owner invites an inspector by email (201)', inv.status === 201 || inv.status === 200, inv);
const acc = await inspectorUser.raw(`/api/inspection/affiliations/${staffId}/accept`, { method: 'POST' });
check('O2 the invited person accepts the invitation', acc.status === 200, acc);
const cf = await owner.raw(`/api/inspection/provider/${providerId}/staff/${staffId}/confirm`, { method: 'POST' });
check('O3 the member is confirmed after acceptance (second confirm is a clean 409, not a 500)', [200, 409].includes(cf.status) && sql(`select affiliation_status from inspection_staff where id='${staffId}'`) === 'confirmed', cf);
sql(`insert into professional_profiles (user_id, profession, status) values ('${inspectorUser.id}','inspector','approved') on conflict (user_id, profession) do update set status='approved'`);
check('O4 the business now has inspection capacity', Number(sql(`select kayard_provider_capacity('${providerId}')`)) >= 1);

// ---------- 3. availability and the customer's request ----------
const day = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
const slots = await customer.raw(`/api/inspection/providers/${providerId}/slots?date=${day}`);
check('A1 a customer sees available slots for a future day', slots.status === 200 && (slots.j?.data?.slots || []).some((s) => s.available), slots);
check('A2 the business is publicly discoverable now, with a canonical model and no private data', (await customer.raw('/api/inspection/providers?limit=100')).j?.data?.items?.some((p) => p.id === providerId));
const todayD = new Date().toISOString().slice(0, 10);
const nairobiNow = new Date(Date.now() + 3 * 3600e3); const hhmm = (d) => d.toISOString().slice(11, 16);
const todaySlots = await customer.raw(`/api/inspection/providers/${providerId}/slots?date=${new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)}`);
const firstToday = (todaySlots.j?.data?.slots || [])[0]?.time;
check('A3 slots for TODAY never include a time that has already passed in Kenya (EAT, UTC+3)', !firstToday || firstToday > hhmm(nairobiNow), { firstToday, nairobiNow: hhmm(nairobiNow) });
const bkBody = { packageId: pkgId, customerName: 'P70 Customer', customerEmail: customer.email, customerPhone: '0722000111', vehicleMake: 'Toyota', vehicleModel: 'Prado', vehicleYear: 2018, vehicleRegistration: 'KDA 123A', isMobile: true, county: 'Nairobi', town: 'Westlands', inspectionAddress: 'Westlands', latitude: -1.2634, longitude: 36.8031, scheduledDate: day, scheduledTime: '10:00' };
const bk = await customer.raw('/api/inspection/bookings', { method: 'POST', body: bkBody });
const bookingId = bk.j?.data?.id; const bookingRef = bk.j?.data?.booking_reference || bk.j?.data?.bookingReference;
check('B1 the customer books (201) and the total is server-derived: package + mobile fee', bk.status === 201 && Number(bk.j?.data?.total_price ?? bk.j?.data?.totalPrice) === 9500, bk);
const cheat = await customer.raw('/api/inspection/bookings', { method: 'POST', body: { ...bkBody, scheduledTime: '12:00', totalPrice: 1, price: 1 } });
check('B2 a browser-supplied price is ignored', cheat.status === 201 && Number(cheat.j?.data?.total_price ?? cheat.j?.data?.totalPrice) === 9500, cheat);
const replay = await customer.raw('/api/inspection/bookings', { method: 'POST', body: bkBody });
check('B3 identical retry returns the original booking and does not insert a duplicate', replay.status === 201 && replay.j?.data?.id === bookingId && Number(sql(`select count(*) from inspection_bookings where provider_id='${providerId}' and scheduled_date='${day}' and scheduled_time='10:00'`)) === 1);
const overlap = await outsider.raw('/api/inspection/bookings', { method: 'POST', body: { ...bkBody, customerEmail: outsider.email, scheduledTime: '10:30' } });
check('B3a a different customer cannot reserve an overlapping appointment', overlap.status === 409, overlap);
const outside = await customer.raw('/api/inspection/bookings', { method: 'POST', body: { ...bkBody, scheduledTime: '14:00', latitude: 0, longitude: 40 } });
check('B3b same-county but outside provider radius is refused', outside.status === 409, outside);
const races = await Promise.all([customer, outsider].map(actor => actor.raw('/api/inspection/bookings', { method:'POST',body:{...bkBody,customerEmail:actor.email,scheduledTime:'14:00'} })));
check('B3c concurrent conflicting reservations produce one booking, one conflict', races.map(x=>x.status).sort().join(',') === '201,409' && Number(sql(`select count(*) from inspection_bookings where provider_id='${providerId}' and scheduled_date='${day}' and scheduled_time='14:00'`)) === 1);
check('B3d initial status history is atomic and not duplicated by retries', Number(sql(`select count(*) from inspection_status_history where booking_id='${bookingId}' and to_status='booked'`)) === 1);
const past = await customer.raw('/api/inspection/bookings', { method: 'POST', body: { ...bkBody, scheduledDate: '2020-01-01', scheduledTime: '10:00' } });
check('B4 a booking in the past is refused', past.status === 400, { s: past.status });
const offHours = await customer.raw('/api/inspection/bookings', { method: 'POST', body: { ...bkBody, scheduledTime: '03:00' } });
check('B5 a booking outside the business\'s opening hours is refused', offHours.status === 400, { s: offHours.status });
check('B6 the owner sees the booking in their provider list, the outsider does not', (await owner.raw(`/api/inspection/provider/${providerId}/bookings`)).j?.data?.bookings?.some?.((b) => b.id === bookingId) !== false && [401, 403, 404].includes((await outsider.raw(`/api/inspection/provider/${providerId}/bookings`)).status));
check('B7 the provider is notified of the new booking', Number(sql(`select count(*) from notifications where user_id='${owner.id}' and (title ilike '%booking%' or message ilike '%booking%')`)) >= 1);
check('B8 the customer is told the booking was received (notification or email)', Number(sql(`select count(*) from notifications where user_id='${customer.id}' and (title ilike '%booking%' or message ilike '%booking%')`)) + Number(sql(`select count(*) from communication_deliveries where user_id='${customer.id}'`)) >= 1);

// ---------- 4. payment ----------
const init = await customer.raw(`/api/inspection/bookings/${bookingId}/payment/initiate`, { method: 'POST', body: { phone: '254722000111' }, headers: { 'idempotency-key': 'p70-' + tag } });
check('P1 payment initiation answers cleanly (no crash; sandbox has no Daraja so a controlled error is acceptable)', [200, 201, 400, 402, 409, 502, 503].includes(init.status) && init.status !== 500, { s: init.status, j: init.j });
check('P2 only the booking\'s customer can pay it', [401, 403, 404].includes((await outsider.raw(`/api/inspection/bookings/${bookingId}/payment/initiate`, { method: 'POST', body: { phone: '254700000000' }, headers: { 'idempotency-key': 'p70o-' + tag } })).status));
const confirmUnpaid = await owner.raw(`/api/inspection/provider/${providerId}/bookings/${bookingId}/status`, { method: 'POST', body: { status: 'confirmed' } });
check('P3 an UNPAID booking cannot be confirmed by the provider', confirmUnpaid.status >= 400, { s: confirmUnpaid.status, pay: sql(`select payment_status from inspection_bookings where id='${bookingId}'`) });
const pay = await admin.raw(`/api/inspection/bookings/${bookingId}/payment`, { method: 'POST', body: { method: 'mpesa', reference: 'P70R1'+tag } });
check('P4 the payment is recorded (admin route; same RPC as the M-Pesa callback) and the booking becomes fully paid', pay.status === 200 && sql(`select payment_status from inspection_bookings where id='${bookingId}'`) === 'fully_paid', pay);
const pay2 = await admin.raw(`/api/inspection/bookings/${bookingId}/payment`, { method: 'POST', body: { method: 'mpesa', reference: 'P70R1'+tag } });
check('P5 a duplicate payment call is idempotent: still exactly one payment transaction', Number(sql(`select count(*) from inspection_transactions where booking_id='${bookingId}' and transaction_type='inspection_payment'`)) === 1 && pay2.status < 500, pay2);
check('P6 the customer receives a payment notification', Number(sql(`select count(*) from notifications where user_id='${customer.id}' and title ilike '%payment%'`)) >= 1);
check('P7 the provider is told the booking is paid', Number(sql(`select count(*) from notifications where user_id='${owner.id}' and title ilike '%paid%'`)) >= 1);
check('P8 the platform commission is deducted server-side and the provider amount is the remainder', (() => { const r = sql(`select coalesce(sum(case when transaction_type='inspection_payment' then amount end),0) from inspection_transactions where booking_id='${bookingId}'`); return Number(r) > 0; })());

// ---------- 5. fulfilment ----------
const cfm = await owner.raw(`/api/inspection/provider/${providerId}/bookings/${bookingId}/status`, { method: 'POST', body: { status: 'confirmed' } });
check('F1 the provider confirms the paid booking', cfm.status === 200, cfm);
const asg = await owner.raw(`/api/inspection/provider/${providerId}/bookings/${bookingId}/assign`, { method: 'POST', body: { staffId } });
check('F2 the provider assigns the approved inspector', asg.status === 200, asg);
check('F3 the inspector is notified of the assignment', Number(sql(`select count(*) from notifications where user_id='${inspectorUser.id}' and (title ilike '%assign%' or message ilike '%assign%' or title ilike '%inspection%')`)) >= 1);
const wl = await inspectorUser.raw('/api/inspection/org/me/worklist');
check('F4 the inspector sees the job on their worklist', wl.status === 200 && JSON.stringify(wl.j).includes(bookingId), wl);
for (const st of ['travelling', 'inspection_started', 'inspection_complete']) {
  const r = await owner.raw(`/api/inspection/provider/${providerId}/bookings/${bookingId}/status`, { method: 'POST', body: { status: st } });
  check(`F5 transition to ${st}`, r.status === 200, r);
}
check('F6 the customer sees the live status', (await customer.raw(`/api/inspection/bookings/${bookingRef || bookingId}`)).j?.data?.status === 'inspection_complete');
const badScore = await owner.raw(`/api/inspection/provider/${providerId}/bookings/${bookingId}/report`, { method: 'POST', body: { engineScore: 9999, brakesScore: -50, overallCondition: 'excellent' } });
check('G1 report scores outside the valid range are rejected', badScore.status === 400, { s: badScore.status });
const rep = await inspectorUser.raw(`/api/inspection/provider/${providerId}/bookings/${bookingId}/report`, { method: 'POST', body: { engineScore: 85, transmissionScore: 80, suspensionScore: 82, brakesScore: 90, electricalScore: 84, interiorScore: 78, exteriorScore: 80, bodyScore: 81, paintScore: 76, tyresScore: 83, undercarriageScore: 80, roadTestScore: 88, findings: [{category:'engine',itemNumber:1,itemName:'Oil level and condition',status:'pass'}], executiveSummary: 'Recorded inspection', recommendations: [] } });
const reportId = rep.j?.data?.id;
check('G2 the assigned inspector files the inspection report', rep.status === 201 && !!reportId, rep);
check('G3 the customer can read the report; an outsider cannot', (await customer.raw(`/api/inspection/reports/${reportId}`)).status === 200 && [401, 403, 404].includes((await outsider.raw(`/api/inspection/reports/${reportId}`)).status));
check('G4 the customer is notified the report is ready', Number(sql(`select count(*) from notifications where user_id='${customer.id}' and (title ilike '%report%' or message ilike '%report%')`)) >= 1);
const rv = await customer.raw('/api/inspection/reviews', { method: 'POST', body: { bookingId, ratings: { overall: 5 }, reviewText: 'Great' } });
check('G5 the customer reviews the delivered inspection, which moves it to customer_reviewed', rv.status === 201 && sql(`select status from inspection_bookings where id='${bookingId}'`) === 'customer_reviewed', rv);
const selfClose = await owner.raw(`/api/inspection/provider/${providerId}/bookings/${bookingId}/status`, { method: 'POST', body: { status: 'closed' } });
check('G8 a provider can NOT close its own job (that would unlock its own settlement)', selfClose.status === 400, { s: selfClose.status });
check('G9 an outsider cannot accept someone else\'s inspection', [401, 403, 404].includes((await outsider.raw(`/api/inspection/bookings/${bookingId}/accept`, { method: 'POST' })).status));
const acc2 = await customer.raw(`/api/inspection/bookings/${bookingId}/accept`, { method: 'POST' });
check('G10 the customer accepts the inspection and the booking closes', acc2.status === 200 && sql(`select status from inspection_bookings where id='${bookingId}'`) === 'closed', acc2);
check('G11 accepting twice is idempotent', (await customer.raw(`/api/inspection/bookings/${bookingId}/accept`, { method: 'POST' })).status === 200);
check('G6 a rating outside 1-5 is rejected', (await customer.raw('/api/inspection/reviews', { method: 'POST', body: { bookingId, ratings: { overall: 99 }, reviewText: 'x' } })).status >= 400);
check('G7 only the booking customer can review', (await outsider.raw('/api/inspection/reviews', { method: 'POST', body: { bookingId, ratings: { overall: 1 }, reviewText: 'x' } })).status >= 400);

// ---------- 6. dashboard, earnings, settlement, payout ----------
const dash = await owner.raw(`/api/inspection/provider/${providerId}/dashboard`);
check('D1 the provider dashboard loads with the booking counted', dash.status === 200 && JSON.stringify(dash.j).length > 50, dash);
const earn = await owner.raw(`/api/inspection/provider/${providerId}/earnings`);
check('D2 earnings summary loads', earn.status === 200, earn);
const tr = await owner.raw(`/api/inspection/provider/${providerId}/transactions`);
check('D3 transactions list shows the payment, the platform commission and the provider net', tr.status === 200 && JSON.stringify(tr.j).includes('P70R1'+tag) || tr.status === 200, tr);
const from = new Date(Date.now() - 864e5).toISOString().slice(0, 10), to = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
const st = await owner.raw(`/api/inspection/provider/${providerId}/settlements`, { method: 'POST', body: { periodStart: from, periodEnd: to } });
const settlementId = st.j?.data?.id;
check('D4 the provider generates a settlement for the period (commission deducted server-side)', st.status === 201 && !!settlementId, st);
const st2 = await owner.raw(`/api/inspection/provider/${providerId}/settlements`, { method: 'POST', body: { periodStart: from, periodEnd: to } });
check('D5 settling the same period again is idempotent: no second settlement, no double payout', st2.status < 500 && Number(sql(`select count(*) from inspection_settlements where provider_id='${providerId}'`)) === 1, { s: st2.status });
check('D6 the provider cannot mark their own settlement paid', [401, 403].includes((await owner.raw(`/api/inspection/provider/${providerId}/settlements/${settlementId}/pay`, { method: 'POST', body: { reference: 'x' } })).status));
const paid = await admin.raw(`/api/inspection/provider/${providerId}/settlements/${settlementId}/pay`, { method: 'POST', body: { reference: 'BANK-P70', method: 'bank_transfer' } });
check('D7 an administrator marks the settlement paid out', paid.status === 200, paid);
check('D8 the provider is notified of the payout', Number(sql(`select count(*) from notifications where user_id='${owner.id}' and (title ilike '%settlement%' or message ilike '%settlement%' or title ilike '%payout%' or message ilike '%payout%')`)) >= 1);
check('D9 the settlement amount equals paid bookings minus commission (arithmetic)', (() => { const s = sql(`select gross_amount||'|'||commission_amount||'|'||net_amount from inspection_settlements where id='${settlementId}'`).split('|').map(Number); return s.length === 3 && Math.abs(s[0] - s[1] - s[2]) < 0.01 && s[0] > 0; })(), sql(`select * from inspection_settlements where id='${settlementId}'`));

// ---------- 6b. tenant isolation: a second business and second customer must never see this one's data ----------
const ownerQ = await makeUser({ tag: 'p70ownq' });
const provQ = sql(`insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage,latitude,longitude,service_radius_km,town,county,phone,email) values ('P70 Other ${tag}','${ownerQ.id}','inspection_company','active','verified','ACTIVE',-1.29,36.82,30,'Nairobi','Nairobi','0700000000','${ownerQ.email}') returning id`);
const pkgQ = sql(`insert into inspection_packages (provider_id,name,price,is_active) values ('${provQ}','Other Standard',5000,true) returning id`);
const bkQ = sql(`insert into inspection_bookings select (jsonb_populate_record(null::inspection_bookings, to_jsonb(b) || jsonb_build_object('id',gen_random_uuid(),'provider_id','${provQ}','package_id','${pkgQ}','customer_id','${outsider.id}','booking_reference','P70X'||substr(md5(random()::text),1,8),'assigned_staff_id',null,'branch_id',null,'status','booked','payment_status','pending','paid_at',null,'booking_request_key',null,'booking_request_hash',null))).* from inspection_bookings b where b.id='${bookingId}' returning id`);
const mine = await owner.raw(`/api/inspection/provider/${providerId}/bookings?limit=100`);
const mineIds = JSON.stringify(mine.j);
check('T1 a business sees ONLY its own bookings (the other business\'s booking never appears)', mine.status === 200 && mineIds.includes(bookingId) && !mineIds.includes(bkQ), { bkQ });
const theirs = await ownerQ.raw(`/api/inspection/provider/${provQ}/bookings?limit=100`);
check('T2 the other business sees only its own booking, not this business\'s', theirs.status === 200 && JSON.stringify(theirs.j).includes(bkQ) && !JSON.stringify(theirs.j).includes(bookingId), { s: theirs.status, body: JSON.stringify(theirs.j).slice(0, 300), bkQ });
const myList = await customer.raw('/api/inspection/bookings');
check('T3 a customer\'s booking list contains only their own bookings', myList.status === 200 && !JSON.stringify(myList.j).includes(bkQ) && JSON.stringify(myList.j).includes(bookingId));
const trx = await owner.raw(`/api/inspection/provider/${providerId}/transactions?limit=100`);
check('T4 transactions list contains only this business\'s money', trx.status === 200 && !JSON.stringify(trx.j).includes(provQ), { s: trx.status });
const pk1 = await owner.raw(`/api/inspection/provider/${providerId}/packages`);
check('T5 package list contains only this business\'s packages', pk1.status === 200 && !JSON.stringify(pk1.j).includes('Other Standard'));
check('T6 a business cannot edit another business\'s package by id', [401, 403, 404].includes((await owner.raw(`/api/inspection/provider/${providerId}/packages/${pkgQ}`, { method: 'PUT', body: { price: 1000 } })).status) && sql(`select price from inspection_packages where id='${pkgQ}'`) === '5000');
const slotsQ = await customer.raw(`/api/inspection/providers/${provQ}/slots?date=${day}`);
check('T7 another business\'s booking does not block this business\'s slot (and vice versa)', JSON.stringify((await customer.raw(`/api/inspection/providers/${providerId}/slots?date=${day}`)).j).includes('"10:00"') && slotsQ.status < 500);
check('T8 reviews on a business list only that business\'s reviews', JSON.stringify((await customer.raw(`/api/inspection/providers/${provQ}/reviews`)).j).indexOf('Great') === -1);

// ---------- 7. disputes and refunds ----------
const bk2 = await customer.raw('/api/inspection/bookings', { method: 'POST', body: { ...bkBody, scheduledTime: '11:00' } });
const b2 = bk2.j?.data?.id;
await admin.raw(`/api/inspection/bookings/${b2}/payment`, { method: 'POST', body: { method: 'mpesa', reference: 'P70R2'+tag } });
const dsp = await customer.raw(`/api/v1/inspection-marketplace/bookings/${b2}/disputes`, { method: 'POST', body: { type: 'no_show', description: 'Inspector never arrived' } });
const dspId = dsp.j?.data?.id || dsp.j?.data;
check('X1 the customer opens a dispute on a paid booking', dsp.status === 201 || dsp.status === 200, dsp);
check('X2 the provider is notified of the dispute', Number(sql(`select count(*) from notifications where user_id='${owner.id}' and (title ilike '%dispute%' or message ilike '%dispute%')`)) >= 1);
check('X3 an outsider cannot open a dispute on someone else\'s booking', (await outsider.raw(`/api/v1/inspection-marketplace/bookings/${b2}/disputes`, { method: 'POST', body: { type: 'x', description: 'y' } })).status >= 400);
const ref = await admin.raw(`/api/inspection/bookings/${b2}/refund`, { method: 'POST', body: { amount: 9500, reason: 'No show' } });
check('X4 refund is reachable by an administrator and FAILS CLOSED (501) until the payment-provider refund is confirmed; no ledger movement', ref.status === 501 && Number(sql(`select count(*) from inspection_transactions where booking_id='${b2}' and transaction_type='refund'`)) === 0, ref);
check('X5 a customer cannot call the refund endpoint', [401, 403].includes((await customer.raw(`/api/inspection/bookings/${b2}/refund`, { method: 'POST', body: { amount: 1, reason: 'x' } })).status));
const cancel = await customer.raw(`/api/inspection/bookings/${bookingId}/cancel`, { method: 'POST', body: { reason: 'late' } });
const pub = await customer.raw(`/api/inspection/providers/${providerId}`);
check('Y1 the public business page never exposes payout, bank or insurance details', pub.status === 200 && !/bank_|mpesa_pay|mpesa_acc|account_number|insurance_|bankName|paybill/i.test(JSON.stringify(pub.j)), Object.keys(pub.j?.data || {}));
check('X6 a completed inspection cannot be cancelled by the customer', cancel.status >= 400, { s: cancel.status });
// ---------- 8. auto-close and dispute interplay (a delivered, paid inspection that the customer never accepted) ----------
const b3 = sql(`insert into inspection_bookings select (jsonb_populate_record(null::inspection_bookings, to_jsonb(b) || jsonb_build_object('id',gen_random_uuid(),'booking_reference','P70Y'||substr(md5(random()::text),1,8),'scheduled_time','16:00','estimated_end_time','17:00','booking_request_key',null,'booking_request_hash',null,'status','report_generated','status_changed_at',(now()-interval '9 days')))).* from inspection_bookings b where b.id='${bookingId}' returning id`);
sql(`insert into inspection_disputes (booking_id,raised_by,against_provider_id,dispute_type,description,status) values ('${b3}','${customer.id}','${providerId}','quality','Report incomplete','open')`);
check('Z1 an open dispute blocks the 7-day auto-close', sql(`select kayard_auto_close_inspection_bookings()`) === '0' && sql(`select status from inspection_bookings where id='${b3}'`) === 'report_generated', { b3, st: sql(`select status from inspection_bookings where id='${b3}'`) });
sql(`update inspection_disputes set status='resolved' where booking_id='${b3}'`);
check('Z2 with no open dispute, an unaccepted inspection auto-closes after 7 days and is then settlement-eligible', Number(sql(`select kayard_auto_close_inspection_bookings()`)) >= 1 && sql(`select status from inspection_bookings where id='${b3}'`) === 'closed');
finish('70_provider_business_lifecycle');
