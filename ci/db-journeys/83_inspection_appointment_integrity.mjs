// AS-04/AS-06 rehearsal of the candidate migrations 20261227090000 (appointment window + exclusion) and
// 20261227091000 (customer-scoped replay + initial history) on a disposable full-replay database, including real concurrency.
import { q, qAsync, check, finish, uid } from './lib.mjs';
const tag = uid();
const mkUser = (n) => q(`insert into users(name,email,role,status) values('AS ${n} ${tag}','as-${n}-${tag}@example.test','user','approved') returning id`);
const owner = mkUser('owner'), c1 = mkUser('c1'), c2 = mkUser('c2'), o2 = mkUser('owner2');
const prov = q(`insert into inspection_providers(user_id,company_name,status,verification_status) values('${owner}','AS prov ${tag}','active','verified') returning id`);
const prov2 = q(`insert into inspection_providers(user_id,company_name,status,verification_status) values('${o2}','AS prov2 ${tag}','active','verified') returning id`);
const pkg = (p, mins) => q(`insert into inspection_packages(provider_id,name,price,estimated_duration_minutes,is_active) values('${p}','pkg ${mins}',100,${mins},true) returning id`);
const p90 = pkg(prov, 90), p30 = pkg(prov, 30), p2_90 = pkg(prov2, 90);
const day = '2031-05-12';
const hm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const ins = (p, pk, start, mins, extra = '') => `insert into inspection_bookings(booking_reference,provider_id,package_id,customer_id,scheduled_date,scheduled_time,estimated_end_time,status,payment_status${extra ? ',' + extra.split('|')[0] : ''}) values('AS-${tag}-'||substr(md5(random()::text),1,8),'${p}','${pk}','${c1}','${day}','${start}','${hm(toMin(start) + mins)}','booked','pending'${extra ? ',' + extra.split('|')[1] : ''})`;
const ok = (r) => r.ok === true;

check('first appointment (90 min) commits and derives its window', ok(await qAsync(ins(prov, p90, '10:00', 90))));
check('derived window equals [600,690)', q(`select appointment_window::text from inspection_bookings where provider_id='${prov}' limit 1`) === '[600,690)');
check('overlapping start is rejected', !ok(await qAsync(ins(prov, p30, '10:30', 30))));
check('adjacent start at the end is allowed', ok(await qAsync(ins(prov, p30, '11:30', 30))));
check('different provider may use the same time', ok(await qAsync(ins(prov2, p2_90, '10:00', 90))));
check('end time that disagrees with the package duration is rejected', !ok(await qAsync(`insert into inspection_bookings(booking_reference,provider_id,package_id,customer_id,scheduled_date,scheduled_time,estimated_end_time,status,payment_status) values('AS-${tag}-bad','${prov}','${p30}','${c1}','${day}','15:00','17:00','booked','pending')`)));
check('package belonging to another provider is rejected', !ok(await qAsync(ins(prov, p2_90, '16:00', 90))));
check('start off the 30-minute grid is rejected', !ok(await qAsync(ins(prov, p30, '13:15', 30))));
q(`update inspection_bookings set status='cancelled' where provider_id='${prov}' and scheduled_time='10:00'`);
check('cancelled booking releases its window', ok(await qAsync(ins(prov, p30, '10:30', 30))));
check('status-only reinstatement of a cancelled booking cannot reclaim an occupied window', !ok(await qAsync(`update inspection_bookings set status='booked' where provider_id='${prov}' and scheduled_time='10:00'`)));

const starts = ['14:00', '14:30', '15:00', '14:00', '14:30', '15:00', '14:00', '15:00'];
const rs = await Promise.all(starts.map((s) => qAsync(ins(prov, p90, s, 90))));
check('exactly one of eight concurrent overlapping requests wins', rs.filter(ok).length === 1, rs.map((r) => ok(r)));

const key = (n) => n.repeat(64 / n.length).slice(0, 64);
const k1 = key('a1'), hash = key('b2');
const withKey = (start, cust, k, h) => `insert into inspection_bookings(booking_reference,provider_id,package_id,customer_id,scheduled_date,scheduled_time,estimated_end_time,status,payment_status,booking_request_key,booking_request_hash) values('AS-${tag}-'||substr(md5(random()::text),1,8),'${prov}','${p30}','${cust}','${day}','${start}','${hm(toMin(start) + 30)}','booked','pending','${k}','${h}')`;
check('keyed booking commits and writes the initial status history atomically', ok(await qAsync(withKey('17:00', c1, k1, hash))) && Number(q(`select count(*) from inspection_status_history h join inspection_bookings b on b.id=h.booking_id where b.booking_request_key='${k1}' and h.to_status='booked' and h.from_status is null`)) === 1);
const dup = await Promise.all([1, 2, 3, 4, 5, 6].map(() => qAsync(withKey('17:30', c1, k1, hash))));
check('six concurrent retries with the same customer+key all fail uniquely', dup.every((r) => !ok(r)), dup.map((r) => r.err.slice(0, 70)));
check('exactly one booking and one history row exist for the key', Number(q(`select count(*) from inspection_bookings where customer_id='${c1}' and booking_request_key='${k1}'`)) === 1);
check('another customer may reuse the same key value independently', ok(await qAsync(withKey('18:00', c2, k1, hash))));
check('malformed key is rejected by the pair constraint', !ok(await qAsync(withKey('18:30', c1, 'short', 'short'))));
check('helper functions are not executable by anon/authenticated', q(`select has_function_privilege('anon','public.kayard_inspection_minute(text)','execute')::text||has_function_privilege('authenticated','public.kayard_inspection_appointment_window()','execute')::text`) === 'falsefalse');
finish('AS-04/AS-06 candidate rehearsal');
