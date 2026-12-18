// Governance Slice 2 — application revisions, owner withdrawal/resubmission, one actionable application per business. LOCAL-LIVE only (:5055).
import { Client, sql, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `s2-${t}-${RUN}@example.test`;
const ph = () => "07" + Math.floor(10000000 + Math.random() * 89999999);
async function dealer(tag) {
  const c = new Client(tag), e = em(tag);
  await c.call("POST", "/api/v1/auth/register", { name: "S2 " + tag, email: e, password: PW, phone: ph(), role: "dealer", businessName: `S2 ${tag} ${RUN}`, location: "Nairobi" });
  sql(`update users set email_verified=true where email='${e}'`);
  const l = await c.login(e, PW);
  return { c, e, id: sql(`select id from users where email='${e}'`), loginStatus: l.status };
}
const submit = (d, extra = {}) => d.c.call("PUT", "/api/dealer/onboarding", { businessName: `S2 ${d.e.split("-")[1]} ${RUN}`, location: "Nairobi", ...extra });
const app = (id, n) => sql(`select state from registration_applications where user_id='${id}' and kind='dealer' and attempt_no=${n}`);
const revs = (id) => sql(`select count(*)||'/'||count(*) filter (where superseded_at is null) from registration_application_revisions where application_id in (select id from registration_applications where user_id='${id}' and kind='dealer')`);

const D = await dealer("d"), D2 = await dealer("d2");
sql(`update users set status='pending' where id in ('${D.id}','${D2.id}')`);
const admin = new Client("adm"), ae = em("adm");
await admin.call("POST", "/api/v1/auth/register", { name: "Admin S2", email: ae, password: PW, phone: ph() });
sql(`update users set email_verified=true, status='approved', role='admin' where email='${ae}'`); await admin.login(ae, PW);
check("S2L-00", "dealer sessions established", D.loginStatus === 200 && D2.loginStatus === 200, `${D.loginStatus}/${D2.loginStatus}`);

let r = await submit(D);
check("S2L-01", "owner submits through the real onboarding route (200)", r.status === 200, `status=${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
check("S2L-02", "submission is mirrored as application attempt 1 = pending_review with revision 1", app(D.id, 1) === "pending_review" && revs(D.id) === "1/1", `${app(D.id, 1)} ${revs(D.id)}`);
r = await D.c.call("GET", "/api/dealer/application-history");
check("S2L-03", "owner history: current pending_review, withdrawable, 1 revision", r.status === 200 && r.body?.current?.state === "pending_review" && r.body?.canWithdraw === true && r.body?.current?.revisions?.length === 1, JSON.stringify(r.body).slice(0, 200));
r = await submit(D, { bio: "updated bio" });
check("S2L-04", "re-submission while pending: same application, revision 2, revision 1 superseded", app(D.id, 1) === "pending_review" && revs(D.id) === "2/1", revs(D.id));

r = await D.c.call("POST", "/api/dealer/application/withdraw", { reason: "I want to change my details" });
check("S2L-05", "owner withdraws (200, changed)", r.status === 200 && r.body?.changed === true && r.body?.to === "withdrawn", JSON.stringify(r.body).slice(0, 200));
check("S2L-06", "application is withdrawn and the verification is back to not-submitted", app(D.id, 1) === "withdrawn" && sql(`select submitted_at is null from dealer_verifications where "user"='${D.id}'`) === "t");
r = await D.c.call("GET", "/api/dealer/application-history");
check("S2L-07", "history shows withdrawn and no longer withdrawable", r.body?.current?.state === "withdrawn" && r.body?.canWithdraw === false);
r = await admin.call("POST", `/api/admin/users/${D.id}/approve-dealer`, { reason: "try approving a withdrawn application" });
check("S2L-08", "admin cannot approve a withdrawn application (409) and nothing changes", r.status === 409 && sql(`select status from users where id='${D.id}'`) === "pending" && app(D.id, 1) === "withdrawn", `status=${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
r = await admin.call("GET", `/api/admin/users?role=dealer&pendingApproval=true&limit=100`);
const row = (r.body?.data || r.body?.users || []).find((u) => (u._id || u.id) === D.id);
check("S2L-09", "withdrawn application is not actionable in the admin queue (stage draft)", row?.application?.stage === "draft", JSON.stringify(row?.application?.stage));
r = await D.c.call("POST", "/api/dealer/application/withdraw", {});
check("S2L-10", "withdraw is idempotent (200, changed:false)", r.status === 200 && r.body?.changed === false);
r = await admin.call("POST", "/api/dealer/application/withdraw", { userId: D.id, ownerId: D.id });
check("S2L-11", "an administrator cannot withdraw on the owner's behalf (403)", r.status === 403, `status=${r.status}`);

r = await submit(D);
check("S2L-12", "owner re-applies: NEW attempt 2 pending_review for the same business; attempt 1 stays withdrawn", app(D.id, 1) === "withdrawn" && app(D.id, 2) === "pending_review" && sql(`select count(distinct business_id) from registration_applications where user_id='${D.id}' and kind='dealer'`) === "1", `${app(D.id, 1)} ${app(D.id, 2)}`);
r = await D2.c.call("POST", "/api/dealer/application/withdraw", { userId: D.id, ownerId: D.id, reason: "someone else withdrawing for D" });
check("S2L-13", "another dealer cannot withdraw D's application (id comes from the session, not the body)", app(D.id, 2) === "pending_review" && r.status !== 200, `status=${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
r = await D.c.call("GET", "/api/dealer/application-history");
check("S2L-14", "history shows both attempts in order", r.body?.attempts?.length === 2 && r.body.attempts[0].state === "withdrawn" && r.body.attempts[1].state === "pending_review", JSON.stringify(r.body?.attempts?.map((a) => a.state)));
r = await admin.call("POST", `/api/admin/users/${D.id}/approve-dealer`, { reason: "approve after the owner re-applied" });
check("S2L-15", "the re-applied application can be approved (200) and attempt 2 becomes approved", r.status === 200 && app(D.id, 2) === "approved", `status=${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);
r = await D.c.call("POST", "/api/dealer/application/withdraw", {});
check("S2L-16", "an approved application cannot be withdrawn (409, stable code)", r.status === 409 && r.body?.code === "DEALER_APPLICATION_NOT_WITHDRAWABLE", `status=${r.status} ${JSON.stringify(r.body).slice(0, 160)}`);

// approve vs withdraw race, repeated on fresh applications: exactly one wins every time and the stored state is never contradictory
const outcomes = []; let consistent = true;
for (let i = 0; i < 6; i++) {
  const E = await dealer("e" + i);
  sql(`update users set status='pending' where id='${E.id}'`);
  await submit(E);
  const [a, w] = await Promise.all([
    admin.call("POST", `/api/admin/users/${E.id}/approve-dealer`, { reason: "race approve against withdraw" }),
    E.c.call("POST", "/api/dealer/application/withdraw", { reason: "race withdraw against approve" }),
  ]);
  const final = app(E.id, 1), vs = sql(`select verification_status from dealer_verifications where "user"='${E.id}'`);
  const ok = (a.status === 200 && w.status === 409 && final === "approved" && vs === "approved") || (w.status === 200 && a.status === 409 && final === "withdrawn" && vs === "pending");
  outcomes.push(`approve=${a.status}/withdraw=${w.status}->${final}`); if (!ok) consistent = false;
}
console.log("race outcomes:", outcomes.join(" | "));
check("S2L-17", "approve vs withdraw race x6: exactly one wins every time and the stored state is consistent", consistent, outcomes.join(" | "));
summary();
