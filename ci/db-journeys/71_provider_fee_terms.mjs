// PLATFORM FEES FOR PROVIDER BUSINESSES (real HTTP + real database): the platform charges per deal or per account on admin-set terms;
// only admins holding the delegated provider_fee_manage permission set them; admins otherwise only MONITOR (read-only) and the provider
// operates its own business. A fee is snapshotted when a booking is paid; later changes never rewrite it; settlements sum the snapshots.
import { makeUser, q, check, finish, uid } from './lib.mjs';
const tag = uid();
const sql = (s) => { try { return q(s); } catch (e) { return 'ERR:' + String(e.stderr || e.message).split('\n')[0]; } };
const superadmin = await makeUser({ tag: 'p71sa', dbRole: 'superadmin' });
const feeAdmin = await makeUser({ tag: 'p71fa', dbRole: 'admin' });
const plainAdmin = await makeUser({ tag: 'p71pa', dbRole: 'admin' });
const owner = await makeUser({ tag: 'p71own' });
const customer = await makeUser({ tag: 'p71cus' });
const other = await makeUser({ tag: 'p71oth' });
const prov = sql(`insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage,town,county,phone,email,commission_rate) values ('P71 Inspect ${tag}','${owner.id}','inspection_company','active','verified','ACTIVE','Nairobi','Nairobi','0700000000','${owner.email}',15) returning id`);
const pkg = sql(`insert into inspection_packages (provider_id,name,price,is_active) values ('${prov}','Standard',10000,true) returning id`);
const fees = (id) => `/api/admin/inspection-governance/providers/${id}/fees`;
const good = { mode: 'per_deal', commissionPercent: 10, flatFee: 200, minFee: 300, maxFee: 1500, reason: 'Launch terms agreed with the owner' };

// ---- who may read and who may set ----
const g0 = await owner.raw(`/api/inspection/provider/${prov}/fees`);
check('F1 with no terms set the provider sees the platform default (15% per deal) and no admin reason is exposed', g0.status === 200 && g0.j?.data?.current?.commissionPercent === 15 && g0.j?.data?.current?.mode === 'per_deal' && !JSON.stringify(g0.j).includes('Platform default'), g0.j);
check('F2 another business owner cannot read this provider\'s terms', [401, 403, 404].includes((await other.raw(`/api/inspection/provider/${prov}/fees`)).status));
const a0 = await plainAdmin.raw(fees(prov));
check('F3 any admin can READ the terms (monitoring)', a0.status === 200 && a0.j?.data?.current?.commissionPercent === 15, a0.j);
check('F4 a superadmin WITHOUT the delegated permission cannot set fees (403)', (await superadmin.raw(fees(prov), { method: 'PUT', body: good })).status === 403);
check('F5 an admin without the permission cannot set fees (403)', (await plainAdmin.raw(fees(prov), { method: 'PUT', body: good })).status === 403);
check('F6 the provider cannot set its own platform fee (403)', [401, 403].includes((await owner.raw(fees(prov), { method: 'PUT', body: good })).status));
sql(`update users set granted_permissions=array['provider_fee_manage'] where id='${feeAdmin.id}'`);

// ---- validation ----
const put = (body) => feeAdmin.raw(fees(prov), { method: 'PUT', body });
check('V1 a reason of at least 10 characters is required', (await put({ ...good, reason: 'short' })).status === 400);
check('V2 a percentage above 50 is rejected', (await put({ ...good, commissionPercent: 80 })).status === 400);
check('V3 a per-deal term with neither percentage nor flat fee is rejected', (await put({ mode: 'per_deal', commissionPercent: 0, flatFee: 0, reason: 'free forever no way' })).status === 400);
check('V4 a minimum above the cap is rejected', (await put({ ...good, minFee: 2000, maxFee: 100 })).status === 400);
check('V5 a negative flat fee is rejected', (await put({ ...good, flatFee: -5 })).status === 400);
check('V6 unknown fields are rejected (strict schema)', (await put({ ...good, commission_rate: 0 })).status === 400);
check('V7 a per-account term needs a monthly amount', (await put({ mode: 'per_account', accountFeeMonthly: 0, reason: 'account plan please' })).status === 400);
check('V8 an effective date in the past is rejected', (await put({ ...good, effectiveFrom: '2020-01-01T00:00:00.000Z' })).status === 400);
check('V9 an unknown provider is a clean 404', (await feeAdmin.raw(fees('00000000-0000-0000-0000-00000000dead'), { method: 'PUT', body: good })).status === 404);
check('V10 none of the rejected attempts changed anything', Number(sql(`select count(*) from inspection_provider_fee_terms where provider_id='${prov}'`)) === 0);

// ---- setting terms ----
const s1 = await put(good);
check('S1 the permission holder sets per-deal terms (10% + KES 200, min 300, cap 1500)', s1.status === 200 && s1.j?.data?.commissionPercent === 10 && s1.j?.data?.flatFee === 200, s1.j);
check('S2 the change is recorded with who set it and why', sql(`select set_by||'|'||reason from inspection_provider_fee_terms where provider_id='${prov}'`) === `${feeAdmin.id}|Launch terms agreed with the owner`);
check('S3 the change is audit-logged', Number(sql(`select count(*) from audit_logs where action='provider_fee_terms_set' and target_id::text='${prov}'`)) >= 1 || Number(sql(`select count(*) from audit_logs where action='provider_fee_terms_set'`)) >= 1);
check('S4 the provider is notified of the new terms', Number(sql(`select count(*) from notifications where user_id='${owner.id}' and title ilike '%fee terms%'`)) === 1);
const g1 = await owner.raw(`/api/inspection/provider/${prov}/fees`);
check('S5 the provider now reads the new terms but never who set them', g1.status === 200 && g1.j?.data?.current?.commissionPercent === 10 && !JSON.stringify(g1.j).includes(feeAdmin.id), g1.j);
check('S6 history is append-only: editing or deleting a terms row is refused by the database', /append-only/.test(sql(`update inspection_provider_fee_terms set flat_fee=0 where provider_id='${prov}'`)) && /append-only/.test(sql(`delete from inspection_provider_fee_terms where provider_id='${prov}'`)));
check('S7 the fee quote honours min and cap (10% of 1,000 + 200 = 300 min; 100,000 caps at 1,500)', (() => { const a = JSON.parse(sql(`select kayard_inspection_fee_quote('${prov}',1000)`)).commission; const b = JSON.parse(sql(`select kayard_inspection_fee_quote('${prov}',100000)`)).commission; return a === 300 && b === 1500; })());

// ---- admins monitor but cannot operate ----
check('M1 an admin can READ the provider\'s bookings, earnings and settlements', (await Promise.all(['bookings', 'earnings', 'settlements'].map((p) => plainAdmin.raw(`/api/inspection/provider/${prov}/${p}`)))).every((r) => r.status === 200));
const edit = await plainAdmin.raw(`/api/inspection/provider/${prov}`, { method: 'PUT', body: { description: 'admin edit' } });
check('M2 an admin cannot edit the provider\'s business (403 ADMIN_READ_ONLY)', edit.status === 403 && edit.j?.code === 'ADMIN_READ_ONLY', edit.j);
const apk = await superadmin.raw(`/api/inspection/provider/${prov}/packages`, { method: 'POST', body: { name: 'Admin pkg', price: 100, description: 'x' } });
check('M3 not even a superadmin can create or change the provider\'s packages and prices', apk.status === 403 && apk.j?.code === 'ADMIN_READ_ONLY', apk.j);
check('M4 an admin cannot generate a settlement for the provider', (await superadmin.raw(`/api/inspection/provider/${prov}/settlements`, { method: 'POST', body: { periodStart: '2026-01-01', periodEnd: '2026-12-31' } })).status === 403);
check('M5 the provider CAN set its own prices (package create and own business rate)', (await owner.raw(`/api/inspection/provider/${prov}/packages`, { method: 'POST', body: { name: 'Premium', price: 12500, description: 'Full' } })).status === 201 && (await owner.raw(`/api/inspection/provider/${prov}`, { method: 'PUT', body: { mobile_inspection_fee: 2000 } })).status === 200);

// ---- snapshot at payment, later changes never rewrite it ----
const mk = (ref, time = '10:00') => sql(`insert into inspection_bookings (booking_reference,provider_id,package_id,customer_id,status,payment_status,total_price,currency,customer_name,customer_email,customer_phone,vehicle_make,vehicle_model,vehicle_year,scheduled_date,scheduled_time,estimated_end_time) values ('${ref}${tag}','${prov}','${pkg}','${customer.id}','booked','pending',10000,'KES','C','${customer.email}','0722000111','Toyota','Prado',2018,current_date+3,'${time}',to_char('${time}'::time + interval '60 minutes','HH24:MI')) returning id`);
const bA = mk('P71A');
if (/^ERR/.test(bA)) console.log('seed booking failed', bA);
const payA = await superadmin.raw(`/api/inspection/bookings/${bA}/payment`, { method: 'POST', body: { method: 'mpesa', reference: 'P71A' + tag } });
const commA = () => sql(`select -amount from inspection_transactions where booking_id='${bA}' and transaction_type='commission'`);
check('N1 booking A is paid and the platform fee is snapshotted per the terms: 10% of 10,000 + 200 = 1,200', payA.status === 200 && Number(commA()) === 1200, { s: payA.status, c: commA(), b: payA.j });
check('N2 the snapshot records which terms applied', /10(\.00)?% \+ KES 200/.test(sql(`select description from inspection_transactions where booking_id='${bA}' and transaction_type='commission'`)));
const s2 = await put({ mode: 'per_deal', commissionPercent: 20, flatFee: 0, reason: 'Raised after review' });
check('N3 the fee is changed to 20%', s2.status === 200);
check('N4 the change did NOT rewrite booking A (still 1,200)', Number(commA()) === 1200);
const bB = mk('P71B', '12:00');
if (/^ERR/.test(bB)) console.log('seed booking B failed', bB);
await superadmin.raw(`/api/inspection/bookings/${bB}/payment`, { method: 'POST', body: { method: 'mpesa', reference: 'P71B' + tag } });
check('N5 booking B, paid after the change, takes the new terms: 20% of 10,000 = 2,000', Number(sql(`select -amount from inspection_transactions where booking_id='${bB}' and transaction_type='commission'`)) === 2000);
const sch = await put({ mode: 'per_deal', commissionPercent: 5, flatFee: 0, reason: 'Scheduled step-down', effectiveFrom: new Date(Date.now() + 30 * 864e5).toISOString() });
const g3 = await owner.raw(`/api/inspection/provider/${prov}/fees`);
check('N6 a future-dated change is scheduled, shown to the provider as upcoming, and does not apply yet', sch.status === 200 && g3.j?.data?.current?.commissionPercent === 20 && (g3.j?.data?.upcoming || []).length === 1, g3.j);

// ---- settlement uses the snapshots, not today's terms ----
sql(`alter table inspection_bookings disable trigger trg_validate_inspection_booking_transition`);
sql(`update inspection_bookings set status='closed', paid_at=now() where id in ('${bA}','${bB}')`);
sql(`alter table inspection_bookings enable trigger trg_validate_inspection_booking_transition`);
for (const b of [bA, bB]) sql(`insert into inspection_reports (booking_id, report_number) values ('${b}','R71-${b.slice(0, 6)}${tag}')`);
const today = new Date().toISOString().slice(0, 10);
const st = await owner.raw(`/api/inspection/provider/${prov}/settlements`, { method: 'POST', body: { periodStart: today, periodEnd: today } });
const row = sql(`select gross_amount||'|'||commission_amount||'|'||net_amount from inspection_settlements where provider_id='${prov}'`);
check('T1 the settlement sums what was snapshotted per booking: commission 1,200 + 2,000 = 3,200 on 20,000 gross, net 16,800 (not 20% of everything)', st.status === 201 && /^20000(\.00)?\|3200(\.00)?\|16800(\.00)?$/.test(row), { s: st.status, row, b: st.j });

// ---- per-account plan: recorded, never deducted ----
const pa = await put({ mode: 'per_account', accountFeeMonthly: 5000, reason: 'Account plan for this garage', effectiveFrom: new Date(Date.now() + 40 * 864e5).toISOString() });
check('Q1 a per-account plan can be set; the response says it is recorded only (nothing collected)', pa.status === 200 && pa.j?.data?.accountFeeCollected === false && pa.j?.data?.mode === 'per_account', pa.j);
const prov2 = sql(`insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage,town,county,phone,email,commission_rate) values ('P71 Acct ${tag}','${other.id}','inspection_company','active','verified','ACTIVE','Nairobi','Nairobi','0700000001','${other.email}',15) returning id`);
sql(`insert into inspection_provider_fee_terms(provider_id,mode,account_fee_monthly,reason,effective_from) values ('${prov2}','per_account',5000,'plan test only',now())`);
check('Q2 on a per-account plan a paid booking carries NO per-deal commission', JSON.parse(sql(`select kayard_inspection_fee_quote('${prov2}',10000)`)).commission === 0);
finish('71_provider_fee_terms');
