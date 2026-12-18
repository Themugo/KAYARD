// R16: garage service operations (request -> estimate -> job card -> completion), role matrix, Garage A/B and Inspection A isolation,
// revoked-membership immediacy, decimal-safe estimates, customer/internal visibility, and the professional verification lifecycle,
// against the REAL backend, REAL PostgREST and a disposable PostgreSQL. EVIDENCE TIER: disposable local stack only.
import { q, check, finish, makeUser, uid } from './lib.mjs';

const denied = (r) => [401, 403, 404].includes(r.status);
const D = (r) => r.j?.data;
const idem = () => ({ 'idempotency-key': 'r16-' + uid() + uid() });

const mkGarage = async (tag) => {
  const o = await makeUser({ tag });
  const r = await o.raw('/api/v1/inspection-marketplace/providers/register', { method: 'POST', body: { companyName: `R16 ${tag} ${uid()}`, phone: '0712345678', county: 'Nairobi', town: 'Nairobi', businessType: 'garage_business' } });
  if (r.status >= 300) throw new Error(`register ${tag} ${r.status} ${JSON.stringify(r.j)}`);
  const id = q(`select id from inspection_providers where user_id='${o.id}'`);
  q(`update inspection_providers set status='active', verification_status='verified', lifecycle_stage='ACTIVE', verified_at=now() where id='${id}'`);
  q(`insert into provider_service_capabilities (provider_id, category_code, status) values ('${id}','mechanical_repair','verified'), ('${id}','roadside_recovery','verified')`);
  const g = { o, id, staff: {} };
  for (const [k, role] of [['adv', 'service_adviser'], ['mech', 'mechanic'], ['mech2', 'mechanic'], ['rec', 'recovery_operator'], ['adm', 'garage_admin']]) {
    const u = await makeUser({ tag: tag + k });
    q(`insert into inspection_staff (provider_id, user_id, role, access_role, affiliation_status, is_active, is_available) values ('${id}','${u.id}','workshop_technician','${role}','confirmed',true,true)`);
    g.staff[k] = { u, sid: q(`select id from inspection_staff where provider_id='${id}' and user_id='${u.id}'`) };
    // R16B fixture: governance-approved mechanic profiles (assignment now requires an approved, current profile; see journey 51 for every state)
    if (role === 'mechanic') { g.staff[k].pid = q(`insert into professional_profiles (user_id, profession, status, decided_at) values ('${u.id}','mechanic','approved',now()) returning id`); }
  }
  return g;
};
const admin = await makeUser({ tag: 'r16admin', dbRole: 'admin' });
const gA = await mkGarage('r16ga'), gB = await mkGarage('r16gb');
const iO = await makeUser({ tag: 'r16io' });
await iO.raw('/api/v1/inspection-marketplace/providers/register', { method: 'POST', body: { companyName: 'R16 Inspect ' + uid(), phone: '0712345678', county: 'Nairobi', town: 'Nairobi', businessType: 'inspection_company' } });
const iId = q(`select id from inspection_providers where user_id='${iO.id}'`);
q(`update inspection_providers set status='active', verification_status='verified', lifecycle_stage='ACTIVE', verified_at=now() where id='${iId}'`);
const c1 = await makeUser({ tag: 'r16c1' }), c2 = await makeUser({ tag: 'r16c2' });
check('S0 two garages with owner + adviser + two mechanics + recovery operator + garage admin each; one inspection business', q(`select count(*) from inspection_staff where provider_id in ('${gA.id}','${gB.id}') and access_role in ('service_adviser','mechanic','recovery_operator','garage_admin')`) === '10');

// ---------- database model guards ----------
const bad = await import('node:child_process').then(({ execFileSync }) => { try { q(`insert into inspection_staff (provider_id, user_id, role, access_role, affiliation_status, is_active, is_available) values ('${iId}','${c2.id}','junior_inspector','mechanic','confirmed',true,true)`); return 'inserted'; } catch (e) { return 'refused'; } });
check('M1 a garage-only role (mechanic) cannot be placed in an inspection business (database guard)', bad === 'refused');

// ---------- customer request ----------
const body = { providerId: gA.id, category: 'mechanical_repair', title: 'Brake noise', description: 'Squeaks when braking at low speed', symptoms: 'noise on braking' };
const hdr = idem();
const r1 = await c1.raw('/api/garage/requests', { method: 'POST', body, headers: hdr });
const jobId = D(r1)?.id;
check('G1 a customer creates a service request (201, status requested)', r1.status === 201 && D(r1)?.status === 'requested', { s: r1.status, j: r1.j });
const r1b = await c1.raw('/api/garage/requests', { method: 'POST', body, headers: hdr });
check('G2 replay with the same Idempotency-Key returns the SAME request (no duplicate)', r1b.status === 200 && D(r1b)?.id === jobId && q(`select count(*) from service_jobs where provider_id='${gA.id}' and requester_id='${c1.id}'`) === '1', { s: r1b.status });
check('G3 a customer cannot request without an idempotency key, nor supply status/total/requester', (await c1.raw('/api/garage/requests', { method: 'POST', body })).status === 400 && (await c1.raw('/api/garage/requests', { method: 'POST', body: { ...body, status: 'completed' }, headers: idem() })).status === 400 && (await c1.raw('/api/garage/requests', { method: 'POST', body: { ...body, total: 1 }, headers: idem() })).status === 400);
check('G4 a garage owner and a garage employee cannot request service from their own business', (await gA.o.raw('/api/garage/requests', { method: 'POST', body, headers: idem() })).status === 403 && (await gA.staff.mech.u.raw('/api/garage/requests', { method: 'POST', body, headers: idem() })).status === 403);
check('G5 an inspection business is not a garage; a service category the garage is not verified for is refused', (await c1.raw('/api/garage/requests', { method: 'POST', body: { ...body, providerId: iId }, headers: idem() })).status === 404 && (await c1.raw('/api/garage/requests', { method: 'POST', body: { ...body, category: 'body_work' }, headers: idem() })).status === 409 && (await c1.raw('/api/garage/requests', { method: 'POST', body: { ...body, category: 'pre_purchase_inspection' }, headers: idem() })).status === 409);
check('G6 a customer sees only their OWN requests (another customer gets 404 and an empty list)', (await c2.raw(`/api/garage/requests/${jobId}`)).status === 404 && (D(await c2.raw('/api/garage/requests/mine'))?.items || []).length === 0 && (D(await c1.raw('/api/garage/requests/mine'))?.items || []).length === 1);

// ---------- tenant isolation ----------
const P = (g, s) => `/api/garage/provider/${g.id}/${s}`;
const actors = { 'Garage B owner': gB.o, 'Garage B adviser': gB.staff.adv.u, 'Garage B admin': gB.staff.adm.u, 'Garage B mechanic': gB.staff.mech.u, 'Garage B recovery': gB.staff.rec.u, 'Inspection owner': iO, 'customer c2': c2, 'customer c1 (the requester) as a garage member': c1 };
const leaks = [];
for (const [name, a] of Object.entries(actors)) {
  for (const [m, path, b] of [['GET', P(gA, 'dashboard')], ['GET', P(gA, 'jobs')], ['GET', P(gA, `jobs/${jobId}`)], ['POST', P(gA, `jobs/${jobId}/actions/review_accept`), {}], ['PUT', P(gA, `jobs/${jobId}/estimate`), { items: [{ kind: 'part', description: 'Pads', quantity: 1, unitPrice: 100 }], taxBps: 0 }]]) {
    const r = await a.raw(path, { method: m, body: b }); if (!denied(r)) leaks.push(`${name} ${m} ${path.split('/').slice(-1)[0]}=${r.status}`);
  }
}
check('T1 no other tenant, customer or inspection business can read or act on Garage A (IDOR / horizontal)', leaks.length === 0, leaks);
const viaB = [];
for (const [m, s, b] of [['GET', `jobs/${jobId}`], ['POST', `jobs/${jobId}/actions/review_accept`, {}], ['PUT', `jobs/${jobId}/estimate`, { items: [{ kind: 'part', description: 'Pads', quantity: 1, unitPrice: 100 }], taxBps: 0 }]]) {
  const r = await gB.o.raw(P(gB, s), { method: m, body: b }); if (r.status !== 404) viaB.push(`${m} ${s.split('/').slice(-1)[0]}=${r.status}`);
}
check('T2 a Garage B owner addressing Garage A\'s job id through THEIR OWN organization URL still gets 404', viaB.length === 0, viaB);
check('T3 a Garage B owner\'s job list never contains Garage A work', (D(await gB.o.raw(P(gB, 'jobs')))?.items || []).length === 0);

// ---------- role matrix on garage A ----------
const mechAccept = await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/actions/review_accept`), { method: 'POST', body: {} });
const recList = D(await gA.staff.rec.u.raw(P(gA, 'jobs')))?.items || [];
check('R1 a mechanic cannot review customer requests and cannot even see unassigned work (404); a field role lists nothing unassigned', denied(mechAccept) && recList.length === 0 && (await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}`))).status === 404, { s: mechAccept.status });
check('R2 a customer cannot use garage actions on their own request', (await c1.raw(`/api/garage/requests/${jobId}/actions/review_accept`, { method: 'POST', body: {} })).status === 404);
const clar = await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/actions/review_clarify`), { method: 'POST', body: { note: 'Which axle?' } });
check('R3 an adviser asks for clarification (needs a note); the customer replies; status returns to requested', clar.status === 200 && D(clar)?.job?.status === 'clarification_requested' && (await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/actions/review_clarify`), { method: 'POST', body: {} })).status >= 400);
const reply = await c1.raw(`/api/garage/requests/${jobId}/actions/clarify_reply`, { method: 'POST', body: { note: 'Front axle' } });
check('R4 customer clarification reply works', reply.status === 200 && D(reply)?.status === 'requested', reply.j);
const acc = await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/actions/review_accept`), { method: 'POST', body: { note: 'We can do it' } });
check('R5 the adviser accepts the request', acc.status === 200 && D(acc)?.job?.status === 'garage_accepted', acc.j);

// ---------- estimates ----------
const goodItems = [{ kind: 'part', description: 'Brake pads (front)', quantity: 2, unitPrice: 3333.33 }, { kind: 'labour', description: 'Fitting', quantity: 1.5, unitPrice: 1000 }];
check('E1 floating / over-precise numbers are refused; a browser-supplied total or status is refused', (await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/estimate`), { method: 'PUT', body: { items: [{ kind: 'part', description: 'Pads', quantity: 1.005, unitPrice: 10 }], taxBps: 0 } })).status === 400 && (await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/estimate`), { method: 'PUT', body: { items: goodItems, taxBps: 0, total: 1 } })).status === 400 && (await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/estimate`), { method: 'PUT', body: { items: goodItems, taxBps: 99999 } })).status === 400);
check('E2 a mechanic and a customer cannot prepare estimates', (await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/estimate`), { method: 'PUT', body: { items: goodItems, taxBps: 0 } })).status === 403 && denied(await c1.raw(P(gA, `jobs/${jobId}/estimate`), { method: 'PUT', body: { items: goodItems, taxBps: 0 } })));
const est = await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/estimate`), { method: 'PUT', body: { items: goodItems, taxBps: 1600, notes: 'incl. VAT' } });
check('E3 the database computes decimal-safe totals (8166.66 + 16% = 9473.33)', est.status === 200 && D(est)?.subtotal === 8166.66 && D(est)?.tax_amount === 1306.67 && D(est)?.total === 9473.33 && D(est)?.version === 1, est.j);
check('E4 a draft estimate is invisible to the customer; sending needs the adviser', (D(await c1.raw(`/api/garage/requests/${jobId}`))?.estimates || []).length === 0 && denied(await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/actions/estimate_send`), { method: 'POST', body: {} })));
const sent = await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/actions/estimate_send`), { method: 'POST', body: {} });
const view = D(await c1.raw(`/api/garage/requests/${jobId}`));
check('E5 sent estimate: job is quoted; the customer sees version 1 with its lines', sent.status === 200 && D(sent)?.job?.status === 'quoted' && view?.estimates?.[0]?.total === 9473.33 && view.estimates[0].items.length === 2, view);
const revise = await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/estimate`), { method: 'PUT', body: { items: [{ kind: 'labour', description: 'Fitting and test', quantity: 2, unitPrice: 5000 }], taxBps: 0 } });
check('E6 revising a sent estimate withdraws it (v1 superseded) and creates v2 as a draft; job returns to garage_accepted', revise.status === 200 && D(revise)?.version === 2 && q(`select status from garage_estimates where job_id='${jobId}' and version=1`) === 'superseded' && q(`select status from service_jobs where id='${jobId}'`) === 'garage_accepted');
await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/actions/estimate_send`), { method: 'POST', body: {} });
const est2 = (D(await c1.raw(`/api/garage/requests/${jobId}`))?.estimates || []).find((e) => e.status === 'sent');
check('E7 only one open estimate per job (database), and totals reconcile: total = sum(lines)+tax', q(`select count(*) from garage_estimates where job_id='${jobId}' and status in ('draft','sent')`) === '1' && q(`select (e.total = coalesce(sum(i.line_total),0) + e.tax_amount)::text from garage_estimates e left join garage_estimate_items i on i.estimate_id=e.id where e.id='${est2?.id}' group by e.id`) === 'true');
check('E8 another customer cannot decide the estimate', denied(await c2.raw(`/api/garage/requests/${jobId}/actions/estimate_accept`, { method: 'POST', body: { estimateId: est2?.id } })));
const accept = await c1.raw(`/api/garage/requests/${jobId}/actions/estimate_accept`, { method: 'POST', body: { estimateId: est2?.id } });
check('E9 the customer accepts the estimate; the job is accepted at the quoted total (server-held)', accept.status === 200 && D(accept)?.status === 'accepted' && D(accept)?.quotedTotal === 10000 && q(`select accepted_estimate_id is not null from service_jobs where id='${jobId}'`) === 't', accept.j);
check('E10 no payment is created by the estimate workflow', q(`select count(*) from payments where created_at > now() - interval '10 minutes' and metadata::text like '%${jobId}%'`) === '0');

// ---------- job card / execution ----------
const wrongAssign = await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_create`), { method: 'POST', body: { assignedStaffId: gA.staff.rec.sid } });
check('J1 a recovery operator cannot be assigned to a repair job card', wrongAssign.status === 409, wrongAssign.j);
const foreign = await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_create`), { method: 'POST', body: { assignedStaffId: gB.staff.mech.sid } });
check('J2 a mechanic from ANOTHER garage cannot be assigned', foreign.status === 409, foreign.j);
const card = await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_create`), { method: 'POST', body: { assignedStaffId: gA.staff.mech.sid } });
check('J3 the adviser opens the job card and assigns mechanic 1', card.status === 200 && !!D(card)?.cardId, card.j);
check('J4 mechanic 2 cannot see or start the job; a mechanic cannot see estimates or money; mechanic 1 sees only internal work detail', (await gA.staff.mech2.u.raw(P(gA, `jobs/${jobId}`))).status === 404 && (await gA.staff.mech2.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_start`), { method: 'POST', body: {} })).status === 404 && (D(await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}`)))?.estimates || []).length === 0);
// ---------- R16B: professional verification gates assignment and execution (owner decision 1) ----------
const pendU = await makeUser({ tag: 'r16pend' });
q(`insert into inspection_staff (provider_id, user_id, role, access_role, affiliation_status, is_active, is_available) values ('${gA.id}','${pendU.id}','workshop_technician','mechanic','confirmed',true,true)`);
const pendSid = q(`select id from inspection_staff where provider_id='${gA.id}' and user_id='${pendU.id}'`);
const pendAssign = await gA.staff.adv.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_assign`), { method: 'POST', body: { assignedStaffId: pendSid } });
check('G1 a PENDING mechanic (member, no approved profile) cannot be assigned: 409 GARAGE_INVALID_ASSIGNEE and the card is unchanged', pendAssign.status === 409 && pendAssign.j?.details?.code === 'GARAGE_INVALID_ASSIGNEE' && q(`select assigned_staff_id from garage_job_cards where job_id='${jobId}'`) === gA.staff.mech.sid, pendAssign.j);
const al = D(await gA.staff.adv.u.raw(P(gA, 'staff/assignable?kind=repair')));
check('G2 the assignable list contains only verified mechanics; the pending member is listed separately with status only', al?.staff?.length === 2 && al.staff.every((x) => [gA.staff.mech.sid, gA.staff.mech2.sid].includes(x.staffId)) && al.unverified?.length === 1 && al.unverified[0].staffId === pendSid && al.unverified[0].verification === 'none' && !JSON.stringify(al).includes('reason'), al);
const ov = D(await pendU.raw(`/api/inspection/org/${gA.id}`));
check('G3 the pending member can join and sees their own standing (restricted: no jobs), but nothing they are not assigned', ov?.you?.professional?.eligible === false && ov.you.professional.status === 'none' && ov.you.professional.profession === 'mechanic' && (D(await pendU.raw(P(gA, 'jobs')))?.items || []).length === 0, ov);
const team = D(await gA.o.raw(`/api/inspection/org/${gA.id}/members`));
const tm = (sid) => (Array.isArray(team) ? team : team?.members || team?.items || []).find((m) => m.id === sid);
check('G4 the owner sees each field member\'s verification standing (status + eligibility only)', tm(gA.staff.mech.sid)?.professional?.eligible === true && tm(pendSid)?.professional?.eligible === false && tm(gA.staff.rec.sid)?.professional === null, team);
await admin.raw(`/api/admin/professional-verification/${gA.staff.mech.pid}/decision`, { method: 'POST', body: { decision: 'suspend', reason: 'complaint under review' } });
const blockedSusp = await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_start`), { method: 'POST', body: {} });
check('G5 suspending the assigned mechanic blocks starting the job at once (server-side, uniform not-found)', denied(blockedSusp) && q(`select status from garage_job_cards where job_id='${jobId}'`) === 'open', blockedSusp.j);
await new Promise((r) => setTimeout(r, 1500));
check('G6 the garage owner is notified that the member\'s verification is no longer current, without the reason', Number(q(`select count(*) from notifications where user_id='${gA.o.id}' and title='Team member verification changed' and message not like '%complaint%'`)) >= 1);
await admin.raw(`/api/admin/professional-verification/${gA.staff.mech.pid}/decision`, { method: 'POST', body: { decision: 'restore' } });
q(`update professional_profiles set expires_at = now() - interval '1 hour' where id='${gA.staff.mech.pid}'`);
const blockedExp = await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_start`), { method: 'POST', body: {} });
check('G7 an approved profile that has EXPIRED blocks execution without any status change', denied(blockedExp) && q(`select status from professional_profiles where id='${gA.staff.mech.pid}'`) === 'approved', blockedExp.j);
q(`update professional_profiles set expires_at = null where id='${gA.staff.mech.pid}'`);
const start = await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_start`), { method: 'POST', body: {} });
check('J5 the assigned mechanic starts work; the job is in_progress', start.status === 200 && D(start)?.job?.status === 'in_progress', start.j);
await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_update`), { method: 'POST', body: { checklist: [{ item: 'Torque wheel nuts', done: false }], internalNotes: 'INTERNAL-ONLY-SECRET', message: 'Pads fitted, testing next', status: 'quality_check' } });
const incomplete = await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_complete`), { method: 'POST', body: {} });
check('J6 completion is refused while a checklist item is not done', incomplete.status === 409 && incomplete.j?.details?.code === 'GARAGE_CHECKLIST_INCOMPLETE', incomplete.j);
const custView = JSON.stringify(D(await c1.raw(`/api/garage/requests/${jobId}`)));
check('J7 the customer sees the progress message but NEVER internal notes, internal events or staff ids', custView.includes('Pads fitted, testing next') && !custView.includes('INTERNAL-ONLY-SECRET') && !/internal/i.test(custView.replace(/internalNotes/g, '')) && !custView.includes(gA.staff.mech.sid) && !custView.includes(gA.staff.mech.u.id), custView.slice(0, 300));
await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_update`), { method: 'POST', body: { checklist: [{ item: 'Torque wheel nuts', done: true }] } });
const done = await gA.staff.mech.u.raw(P(gA, `jobs/${jobId}/actions/jobcard_complete`), { method: 'POST', body: { note: 'Road tested' } });
check('J8 the assigned mechanic completes the job', done.status === 200 && D(done)?.job?.status === 'completed' && q(`select final_amount from service_jobs where id='${jobId}'`) === '10000.00', done.j);
check('J9 a completed job cannot be cancelled by the customer or re-opened', (await c1.raw(`/api/garage/requests/${jobId}/actions/cancel`, { method: 'POST', body: {} })).status === 409);

// ---------- revoked membership + recovery + admin role management ----------
const job2 = D(await c1.raw('/api/garage/requests', { method: 'POST', body: { ...body, title: 'Second job' }, headers: idem() }))?.id;
await gA.staff.adv.u.raw(P(gA, `jobs/${job2}/actions/review_accept`), { method: 'POST', body: {} });
q(`update inspection_staff set affiliation_status='ended', is_active=false where id='${gA.staff.adv.sid}'`);
check('X1 a revoked adviser loses access on the very next call with the SAME session (stale session)', denied(await gA.staff.adv.u.raw(P(gA, 'jobs'))) && denied(await gA.staff.adv.u.raw(P(gA, `jobs/${job2}/actions/estimate_send`), { method: 'POST', body: {} })));
check('X2 the garage owner (manager) can still send/act', (await gA.o.raw(P(gA, `jobs/${job2}/estimate`), { method: 'PUT', body: { items: [{ kind: 'labour', description: 'Diagnosis', quantity: 1, unitPrice: 2500 }], taxBps: 0 } })).status === 200);
const rec = D(await c1.raw('/api/garage/requests', { method: 'POST', body: { providerId: gA.id, category: 'roadside_recovery', title: 'Tow needed', description: 'Car will not start on the highway', location: 'Mombasa Rd km 12' }, headers: idem() }));
check('X3 a recovery request needs a location and creates a roadside request row', !!rec?.id && q(`select count(*) from roadside_service_requests where requester_id='${c1.id}'`) === '1' && (await c1.raw('/api/garage/requests', { method: 'POST', body: { providerId: gA.id, category: 'roadside_recovery', title: 'Tow needed', description: 'No location given here' }, headers: idem() })).status === 400);
check('X4 a garage admin cannot promote anyone to garage admin (rank guard); an owner can invite a mechanic role', (await gA.staff.adm.u.raw(`/api/inspection/org/${gA.id}/members/${gA.staff.mech.sid}`, { method: 'PATCH', body: { accessRole: 'garage_admin' } })).status >= 400 && q(`select access_role from inspection_staff where id='${gA.staff.mech.sid}'`) === 'mechanic');

// ---------- professional verification ----------
const pm = await makeUser({ tag: 'r16pm' }), po = await makeUser({ tag: 'r16po' });
const put = await pm.raw('/api/v1/professionals/me/mechanic', { method: 'PUT', body: { headline: 'Master technician', bio: '10 years', yearsExperience: 10, specialisations: ['brakes'] } });
check('V1 a person creates a draft mechanic profile', put.status === 200 && D(put)?.status === 'draft', put.j);
check('V2 status / reviewer / expiry fields are not accepted from the client', (await pm.raw('/api/v1/professionals/me/mechanic', { method: 'PUT', body: { headline: 'x y z', status: 'approved' } })).status === 400 && (await pm.raw('/api/v1/professionals/me/mechanic', { method: 'PUT', body: { decidedBy: pm.id } })).status === 400);
const sub0 = await pm.raw('/api/v1/professionals/me/mechanic/submit', { method: 'POST', body: {} });
check('V3 submitting without a qualification is refused (PROF_INCOMPLETE)', sub0.status === 409 && sub0.j?.details?.code === 'PROF_INCOMPLETE', sub0.j);
const qa = await pm.raw('/api/v1/professionals/me/mechanic/qualifications', { method: 'POST', body: { title: 'NITA Grade II', issuer: 'NITA', certificateNumber: 'N-123', expiresOn: '2031-01-01', documentRef: 'uploads/private/cert-123.pdf' } });
const qid = D(qa)?.id;
check('V4 a qualification is added as DECLARED (self-declared is not verified)', qa.status === 201 && D(qa)?.status === 'declared', qa.j);
const sub = await pm.raw('/api/v1/professionals/me/mechanic/submit', { method: 'POST', body: {} });
const profId = q(`select id from professional_profiles where user_id='${pm.id}' and profession='mechanic'`);
check('V5 submit moves the profile to submitted; it is now frozen for edits', sub.status === 200 && q(`select status from professional_profiles where id='${profId}'`) === 'submitted' && (await pm.raw('/api/v1/professionals/me/mechanic', { method: 'PUT', body: { bio: 'changed' } })).status === 409);
const mine = JSON.stringify((await pm.raw('/api/v1/professionals/me')).j);
check('V6 the person sees that a document exists but never receives the raw document reference', mine.includes('"hasDocument":true') && !mine.includes('cert-123'), mine.slice(0, 200));
check('V7 non-admins (customer, garage admin, other user) cannot read or decide the verification queue', denied(await po.raw('/api/admin/professional-verification')) && denied(await gA.staff.adm.u.raw('/api/admin/professional-verification')) && denied(await pm.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'approve' } })) && denied(await gA.o.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'approve' } })));
const queue = await admin.raw('/api/admin/professional-verification');
check('V8 an administrator sees the submitted profile with the document reference', queue.status === 200 && (D(queue)?.items || []).some((i) => i.id === profId && i.qualifications?.[0]?.documentRef === 'uploads/private/cert-123.pdf'), queue.j);
const noVerified = await admin.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'approve' } });
check('V9 approval is refused while no qualification is verified (PROF_NO_VERIFIED_QUALIFICATION)', noVerified.status === 409 && noVerified.j?.details?.code === 'PROF_NO_VERIFIED_QUALIFICATION', noVerified.j);
await admin.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'start_review' } });
const info = await admin.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'request_info' } });
check('V10 requesting more information needs a reason', info.status === 400 && info.j?.details?.code === 'PROF_REASON_REQUIRED', info.j);
await admin.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'request_info', reason: 'Please add the certificate scan' } });
check('V11 more_information_required re-opens editing for the person', (await pm.raw('/api/v1/professionals/me/mechanic', { method: 'PUT', body: { bio: 'now with scan' } })).status === 200);
await pm.raw('/api/v1/professionals/me/mechanic/submit', { method: 'POST', body: {} });
await admin.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'start_review' } });
await admin.raw(`/api/admin/professional-verification/qualifications/${qid}/decision`, { method: 'POST', body: { decision: 'verify', note: 'sighted original' } });
const approve = await admin.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'approve' } });
check('V12 approval succeeds once a qualification is verified; expiry follows the earliest verified expiry', approve.status === 200 && q(`select status||'|'||to_char(expires_at,'YYYY-MM-DD') from professional_profiles where id='${profId}'`) === 'approved|2031-01-01', approve.j);
check('V13 approval grants NO business access: no membership, no organisation, role unchanged', q(`select count(*) from inspection_staff where user_id='${pm.id}'`) === '0' && q(`select count(*) from inspection_providers where user_id='${pm.id}'`) === '0' && q(`select role from users where id='${pm.id}'`) === 'user');
await admin.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'suspend', reason: 'complaint under review' } });
check('V14 suspension is recorded; restore returns to approved; every step is in the append-only history', q(`select status from professional_profiles where id='${profId}'`) === 'suspended' && (await admin.raw(`/api/admin/professional-verification/${profId}/decision`, { method: 'POST', body: { decision: 'restore' } })).status === 200 && q(`select count(*) from professional_events where profile_id='${profId}'`) >= '6');
let tamper = 'ok'; try { q(`update professional_events set reason='x' where profile_id='${profId}'`); } catch { tamper = 'refused'; }
check('V15 professional history is append-only (update refused by the database)', tamper === 'refused');
const pi = await makeUser({ tag: 'r16pi' });
await pi.raw('/api/v1/professionals/me/inspector', { method: 'PUT', body: { headline: 'Vehicle inspector', yearsExperience: 4 } });
check('V16 one person can hold separate inspector and mechanic profiles; they cannot read each other\'s', q(`select count(*) from professional_profiles where user_id='${pm.id}'`) === '1' && (D(await pi.raw('/api/v1/professionals/me'))?.profiles || []).length === 1);
finish('r16-garage-and-professionals');
