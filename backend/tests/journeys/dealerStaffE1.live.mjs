// Slice E1 — dealer staff reliability. LOCAL-LIVE against the local API (:5055) and local Postgres. Never point at a hosted database.
import crypto from "node:crypto";
import { Client, sql, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`.toLowerCase(), ph = () => "07" + Math.floor(10000000 + Math.random() * 89999999);
const J = JSON.stringify, T = "/api/dealer-platform/team";
const status = (rs) => rs.map((r) => r.status).sort().join(",");
async function dealer(tag, st = "approved") {
  const c = new Client(tag), e = em(tag);
  await c.call("POST", "/api/v1/auth/register", { name: "Dealer " + tag, email: e, password: PW, phone: ph(), role: "dealer", businessName: `E1 ${tag} ${RUN}`, location: "Nairobi" });
  sql(`update users set email_verified=true, status='${st}' where email='${e}'`); await c.login(e, PW);
  return { c, e, id: sql(`select id from users where email='${e}'`) };
}
async function person(tag) {
  const c = new Client(tag), e = em(tag);
  await c.call("POST", "/api/v1/auth/register", { name: "Person " + tag, email: e, password: PW, phone: ph() });
  sql(`update users set email_verified=true, status='approved' where email='${e}'`); await c.login(e, PW);
  return { c, e, id: sql(`select id from users where email='${e}'`) };
}
const rows = (dealerId, email) => Number(sql(`select count(*) from dealer_teams where dealer='${dealerId}' and invite_email='${email}'`));
const setToken = (rowId) => { const t = crypto.randomBytes(32).toString("hex"); sql(`update dealer_teams set invite_token_hash='${crypto.createHash("sha256").update(t).digest("hex")}' where id='${rowId}'`); return t; };

const A = await dealer("a"), B = await dealer("b"), P = await dealer("p", "pending");
console.log("## E1-1 creation, duplicates and concurrency");
let r = await A.c.call("POST", `${T}/invite`, { email: em("s1") }); const s1 = r.body?.data;
check("E1-01", "approved dealer creates an invitation (201)", r.status === 201 && s1?.status === "invited", `status=${r.status}`);
check("E1-02", "e-mail not configured: response says NOT sent and state is resend_required", r.body?.email?.sent === false && r.body?.email?.state === "resend_required" && s1?.invitationState === "resend_required", J(r.body?.email));
check("E1-03", "delivery failure is persisted on the invitation (failed + reason)", sql(`select invite_delivery_state||'|'||coalesce(invite_delivery_reason,'') from dealer_teams where id='${s1.id}'`).startsWith("failed|"));
check("E1-04", "no token or hash is returned to the client", !/inviteTokenHash|invite_token_hash|"token"/i.test(J(r.body)));
r = await A.c.call("POST", `${T}/invite`, { email: em("s1") });
check("E1-05", "duplicate invitation is a controlled 409 INVITATION_ALREADY_EXISTS with the existing row", r.status === 409 && r.body?.code === "INVITATION_ALREADY_EXISTS" && r.body?.data?.id === s1.id, `status=${r.status} ${r.body?.code}`);
let rs = await Promise.all([1, 2, 3, 4, 5].map(() => A.c.call("POST", `${T}/invite`, { email: em("race") })));
check("E1-06", "5 simultaneous invitations: exactly one 201, the rest 409, no 500", status(rs) === "201,409,409,409,409" && rows(A.id, em("race")) === 1, status(rs));
rs = await Promise.all([A, B].map((d) => d.c.call("POST", `${T}/invite`, { email: em("shared") })));
check("E1-07", "same email invited by two different dealers at once: both succeed independently", status(rs) === "201,201" && rows(A.id, em("shared")) === 1 && rows(B.id, em("shared")) === 1, status(rs));
rs = await Promise.all([1, 2, 3].map((i) => A.c.call("POST", `${T}/invite`, { email: em("dbl" + i) })));
check("E1-08", "parallel invitations to different emails all succeed", status(rs) === "201,201,201", status(rs));
for (const [id, body, code] of [["E1-09a", { email: "nope" }, 400], ["E1-09b", { email: A.e }, 400], ["E1-09c", { email: em("x"), role: "does_not_exist" }, 400]]) { r = await A.c.call("POST", `${T}/invite`, body); check(id, `invalid input -> ${code}`, r.status === code, `status=${r.status}`); }

console.log("## E1-2 approval gate and isolation");
r = await P.c.call("POST", `${T}/invite`, { email: em("pend") });
check("E1-10", "PENDING dealer cannot invite (403 DEALER_NOT_APPROVED), nothing created", r.status === 403 && r.body?.code === "DEALER_NOT_APPROVED" && rows(P.id, em("pend")) === 0, `status=${r.status} ${r.body?.code}`);
sql(`insert into dealer_teams (dealer, role, permissions, status, invite_email, invited_by, employment_status) values ('${P.id}','basic_staff','{}','invited','${em("pre")}','${P.id}','invited')`);
const preId = sql(`select id from dealer_teams where dealer='${P.id}' limit 1`);
for (const [id, m, path, body] of [["E1-11a", "POST", `${T}/${preId}/resend`, {}], ["E1-11b", "POST", `${T}/${preId}/cancel`, {}], ["E1-11c", "PUT", `${T}/${preId}`, { role: "sales_agent" }], ["E1-11d", "DELETE", `${T}/${preId}`], ["E1-11e", "POST", `${T}/roles`, { label: "X" }]]) {
  r = await P.c.call(m, path, body); check(id, `pending dealer ${m} ${path.replace(preId, ":id")} refused (403 DEALER_NOT_APPROVED)`, r.status === 403 && r.body?.code === "DEALER_NOT_APPROVED", `status=${r.status}`);
}
r = await P.c.call("GET", T); check("E1-12", "pending dealer may still READ its roster (200)", r.status === 200, `status=${r.status}`);
const SD = await dealer("sd"); sql(`update users set status='suspended' where id='${SD.id}'`);
r = await SD.c.call("POST", `${T}/invite`, { email: em("susp") }); check("E1-13", "SUSPENDED dealer cannot invite (not 2xx) and nothing is created", r.status >= 400 && r.status < 500 && rows(SD.id, em("susp")) === 0, `status=${r.status}`);
const U = await person("u"); r = await U.c.call("POST", `${T}/invite`, { email: em("pers") }); check("E1-14", "personal account refused (403)", r.status === 403, `status=${r.status}`);
for (const [id, m, path, body] of [["E1-15a", "POST", `${T}/${s1.id}/resend`, {}], ["E1-15b", "POST", `${T}/${s1.id}/cancel`, {}], ["E1-15c", "PUT", `${T}/${s1.id}`, { role: "sales_agent" }], ["E1-15d", "DELETE", `${T}/${s1.id}`]]) {
  r = await B.c.call(m, path, body); check(id, `dealer B cannot ${m} dealer A's member (404)`, r.status === 404, `status=${r.status}`);
}
r = await B.c.call("GET", T); check("E1-16", "dealer B's roster never contains dealer A's rows", !J(r.body).includes(s1.id));
r = await A.c.call("GET", "/api/admin/users"); check("E1-17", "dealer cannot reach admin routes (403)", r.status === 403, `status=${r.status}`);
r = await fetch("http://localhost:5055" + T + "/invite", { method: "POST", headers: { "content-type": "application/json", cookie: A.c.cookieHeader() }, body: J({ email: em("csrf") }) }); check("E1-18", "CSRF header required (403)", r.status === 403, `status=${r.status}`);

console.log("## E1-3 cancel, expire, re-invite");
r = await A.c.call("POST", `${T}/invite`, { email: em("c1") }); const c1 = r.body.data; const tokC = setToken(c1.id);
r = await A.c.call("POST", `${T}/${c1.id}/cancel`, { reason: "Wrong person" });
check("E1-19", "cancel a pending invitation (200, state cancelled)", r.status === 200 && r.body?.data?.invitationState === "cancelled", `status=${r.status}`);
check("E1-20", "cancel records time and reason; employment event written", sql(`select (invite_cancelled_at is not null)::text||'|'||invite_cancel_reason from dealer_teams where id='${c1.id}'`) === "true|Wrong person" && Number(sql(`select count(*) from dealer_employment_events where team_id='${c1.id}' and event_type='invitation_cancelled'`)) === 1);
r = await A.c.call("POST", `${T}/${c1.id}/cancel`, {}); check("E1-21", "cancelling twice is a controlled 409", r.status === 409, `status=${r.status}`);
r = await A.c.call("POST", `${T}/${c1.id}/resend`, {}); check("E1-22", "a cancelled invitation cannot be resent (409)", r.status === 409, `status=${r.status}`);
const CP = await person("cp"); sql(`update users set email='${em("c1")}' where id='${CP.id}'`); await CP.c.login(em("c1"), PW);
r = await CP.c.call("POST", `${T}/accept`, { token: tokC }); check("E1-23", "accepting a cancelled link is refused (410 INVITATION_CANCELLED)", r.status === 410 && r.body?.code === "INVITATION_CANCELLED", `status=${r.status} ${r.body?.code}`);
r = await A.c.call("POST", `${T}/invite`, { email: em("c1") }); check("E1-24", "re-invite after cancellation (201), same row reused, state back to pending", r.status === 201 && r.body?.data?.id === c1.id && rows(A.id, em("c1")) === 1 && sql(`select invite_cancelled_at is null from dealer_teams where id='${c1.id}'`) === "t", `status=${r.status}`);
r = await A.c.call("POST", `${T}/invite`, { email: em("x1") }); const x1 = r.body.data; sql(`update dealer_teams set invite_expires_at = now() - interval '1 hour' where id='${x1.id}'`);
r = await A.c.call("GET", T); const listed = (r.body?.data?.items || []).find((i) => i.id === x1.id);
check("E1-25", "expired invitation is reported as expired in the roster", listed?.invitationState === "expired", J(listed?.invitationState));
const tokX = setToken(x1.id); const XP = await person("xp"); sql(`update users set email='${em("x1")}' where id='${XP.id}'`); await XP.c.login(em("x1"), PW);
r = await XP.c.call("POST", `${T}/accept`, { token: tokX }); check("E1-26", "accepting an expired invitation is refused (410 INVITATION_EXPIRED)", r.status === 410 && r.body?.code === "INVITATION_EXPIRED", `status=${r.status} ${r.body?.code}`);
rs = await Promise.all([1, 2, 3].map(() => A.c.call("POST", `${T}/invite`, { email: em("x1") })));
check("E1-27", "re-invite after expiry: concurrent attempts give exactly one 201, others 409, one row", status(rs) === "201,409,409" && rows(A.id, em("x1")) === 1, status(rs));

console.log("## E1-4 acceptance");
r = await A.c.call("POST", `${T}/invite`, { email: em("m1") }); const m1 = r.body.data; const tokM = setToken(m1.id);
const wrong = await person("wrong"); r = await wrong.c.call("POST", `${T}/accept`, { token: tokM });
check("E1-28", "wrong account cannot accept (403 INVITATION_EMAIL_MISMATCH) and the invitation is NOT consumed", r.status === 403 && r.body?.code === "INVITATION_EMAIL_MISMATCH" && sql(`select status from dealer_teams where id='${m1.id}'`) === "invited", `status=${r.status}`);
const M = await person("mtmp"); sql(`update users set email='${em("m1")}' where id='${M.id}'`); await M.c.login(em("m1"), PW);
const usersBefore = Number(sql(`select count(*) from users`));
rs = await Promise.all([M.c.call("POST", `${T}/accept`, { token: tokM }), M.c.call("POST", `${T}/accept`, { token: tokM })]);
check("E1-29", "two simultaneous accepts: exactly one succeeds (200), other is a controlled 409", status(rs) === "200,409", status(rs));
check("E1-30", "acceptance creates no new user and exactly one active membership", Number(sql(`select count(*) from users`)) === usersBefore && Number(sql(`select count(*) from dealer_teams where dealer='${A.id}' and member='${M.id}' and status='active'`)) === 1);
r = await M.c.call("POST", `${T}/accept`, { token: tokM }); check("E1-31", "token reuse refused (409 INVITATION_ALREADY_ACCEPTED)", r.status === 409 && r.body?.code === "INVITATION_ALREADY_ACCEPTED", `status=${r.status}`);
r = await M.c.call("POST", `${T}/accept`, { token: "f".repeat(64) }); check("E1-32", "unknown token refused (404), no detail leaked", r.status === 404, `status=${r.status}`);

console.log("## E1-5 permissions, suspension, removal");
r = await M.c.call("POST", `${T}/invite`, { email: em("byb") }); check("E1-33", "Basic Staff member cannot invite (403)", r.status === 403, `status=${r.status}`);
r = await M.c.call("PUT", `${T}/${m1.id}`, { permissions: { canManageTeam: true } }); check("E1-34", "staff cannot change their own permissions (403)", r.status === 403, `status=${r.status}`);
r = await A.c.call("PUT", `${T}/${m1.id}`, { permissions: { canManageTeam: true } }); check("E1-35", "owner grants canManageTeam explicitly (200)", r.status === 200, `status=${r.status}`);
r = await M.c.call("POST", `${T}/invite`, { email: em("byb"), role: "manager" }); check("E1-36", "delegate cannot invite a manager (403 owner-only)", r.status === 403, `status=${r.status} ${r.body?.code}`);
r = await M.c.call("PUT", `${T}/${m1.id}`, { role: "manager" }); check("E1-37", "delegate cannot promote themselves (403)", r.status === 403, `status=${r.status}`);
r = await M.c.call("DELETE", `${T}/${A.id}`); check("E1-38", "the dealer OWNER cannot be addressed through the team API (404)", r.status === 404, `status=${r.status}`);
check("E1-39", "owner account untouched by team activity", sql(`select role||'|'||status from users where id='${A.id}'`) === "dealer|approved");
const o = await A.c.call("POST", `${T}/employment`, {}); // route shape guard
r = await A.c.call("POST", `${T}/${m1.id}/employment`, { action: "suspend" }); check("E1-40", "suspend without a reason is refused (400 REASON_REQUIRED)", r.status === 400 && r.body?.code === "REASON_REQUIRED", `status=${r.status}`);
r = await A.c.call("POST", `${T}/${m1.id}/employment`, { action: "suspend", reason: "Under review" }); check("E1-41", "suspend with a reason (200)", r.status === 200 && r.body?.data?.status === "suspended", `status=${r.status}`);
r = await M.c.call("GET", `${T}/me`); check("E1-42", "suspended member loses dealer access on the very next request (403)", r.status === 403, `status=${r.status}`);
r = await A.c.call("POST", `${T}/${m1.id}/employment`, { action: "reinstate" }); check("E1-43", "restore (200)", r.status === 200 && r.body?.data?.status === "active", `status=${r.status}`);
r = await M.c.call("GET", `${T}/me`); check("E1-44", "restored member has access again (200)", r.status === 200, `status=${r.status}`);
r = await A.c.call("DELETE", `${T}/${m1.id}`); check("E1-45", "removing an employee without a reason is refused (400)", r.status === 400 && r.body?.code === "REASON_REQUIRED", `status=${r.status}`);
r = await A.c.call("DELETE", `${T}/${m1.id}`, { reason: "Left the dealership" }); check("E1-46", "removal with a reason (200)", r.status === 200 && r.body?.data?.status === "removed", `status=${r.status}`);
r = await M.c.call("GET", `${T}/me`); check("E1-47", "removed member has no dealer access (403)", r.status === 403, `status=${r.status}`);
check("E1-48", "removal is NOT account deletion: the personal account still exists and can sign in", sql(`select count(*) from users where id='${M.id}'`) === "1" && (await new Client("re").login(em("m1"), PW)) !== false);
check("E1-49", "employment history recorded for invite/accept/suspend/reinstate/terminate", Number(sql(`select count(distinct event_type) from dealer_employment_events where team_id='${m1.id}'`)) >= 5, sql(`select string_agg(event_type,',') from dealer_employment_events where team_id='${m1.id}'`));
check("E1-50", "audit rows exist for creation and cancellation without any token material", Number(sql(`select count(*) from audit_logs where action in ('dealer_team_invitation_created','dealer_team_invitation_cancelled') and entity_id='${c1.id}'`)) >= 2 && !/[0-9a-f]{64}/.test(sql(`select coalesce(string_agg(details::text,' '),'') from audit_logs where entity_id in ('${c1.id}','${x1.id}','${m1.id}')`)));
process.exit(summary() ? 1 : 0);
