// Slice F1 — admin dealer queue: draft vs reviewable, duplicate flag, friendly refusal. LOCAL-LIVE only (:5055).
import { Client, sql, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`;
const phone = "07" + Math.floor(10000000 + Math.random() * 89999999);
async function dealer(tag, ph) {
  const c = new Client(tag), e = em(tag);
  await c.call("POST", "/api/v1/auth/register", { name: "F1 " + tag, email: e, password: PW, phone: ph, role: "dealer", businessName: `F1 ${tag} ${RUN}`, location: "Nairobi" });
  sql(`update users set email_verified=true where email='${e}'`);
  return { e, id: sql(`select id from users where email='${e}'`) };
}
const D1 = await dealer("d1", phone), D2 = await dealer("d2", phone), D3 = await dealer("d3", "07" + Math.floor(10000000 + Math.random() * 89999999));
sql(`update users set status='pending' where id in ('${D1.id}','${D2.id}','${D3.id}')`);
// D3 has a real submission: profile + verification with submitted_at.
const dl3 = sql(`select id from dealers where "user"='${D3.id}'`);
sql(`insert into dealer_verifications (id,"user",dealer,verification_status,submitted_at,documents) values (gen_random_uuid(),'${D3.id}','${dl3}','pending',now(),'{}'::jsonb) on conflict ("user") do update set submitted_at=now()`);
const admin = new Client("adm"), ae = em("adm");
await admin.call("POST", "/api/v1/auth/register", { name: "Admin F1", email: ae, password: PW, phone: "07" + Math.floor(10000000 + Math.random() * 89999999) });
sql(`update users set email_verified=true, status='approved', role='admin' where email='${ae}'`); await admin.login(ae, PW);
let r = await admin.call("GET", `/api/admin/users?role=dealer&pendingApproval=true&limit=100`);
const list = r.body?.data || r.body?.users || [];
const by = (id) => list.find((u) => (u._id || u.id) === id);
check("F1-01", "admin list returns 200", r.status === 200, `status=${r.status}`);
check("F1-02", "unsubmitted dealer has stage=draft", by(D1.id)?.application?.stage === "draft", JSON.stringify(by(D1.id)?.application?.stage));
check("F1-03", "submitted dealer is not draft", by(D3.id)?.application?.stage !== "draft", JSON.stringify(by(D3.id)?.application?.stage));
check("F1-04", "two accounts sharing a phone are each flagged possibleDuplicateAccounts>=1 (flag only, no block)", by(D1.id)?.application?.possibleDuplicateAccounts >= 1 && by(D2.id)?.application?.possibleDuplicateAccounts >= 1);
check("F1-05", "unshared phone is not flagged", !(by(D3.id)?.application?.possibleDuplicateAccounts > 0));
check("F1-06", "summary exposes pendingSubmitted and notSubmitted", r.body?.summary && "pendingSubmitted" in r.body.summary && "notSubmitted" in r.body.summary, JSON.stringify(r.body?.summary));
r = await admin.call("POST", `/api/admin/users/${D1.id}/approve-dealer`, { reason: "attempt on unsubmitted" });
console.log("approve-attempt:", r.status, JSON.stringify(r.body).slice(0, 200));
check("F1-07", "server still refuses approving an unsubmitted dealer (409, stable code) and changes nothing", r.status === 409 && sql(`select status from users where id='${D1.id}'`) === "pending");
summary();
