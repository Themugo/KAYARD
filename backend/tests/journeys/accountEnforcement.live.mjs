// J11: account enforcement and session revocation. DISPOSABLE stack only.
import { Client, sql, seedStaff, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`.toLowerCase(), ph = () => "07" + Math.floor(10000000 + Math.random() * 89999999);
await seedStaff({ email: em("ad"), name: "Admin", role: "admin" }); await seedStaff({ email: em("sa"), name: "Super", role: "superadmin" }); await seedStaff({ email: em("sa2"), name: "Super2", role: "superadmin" });
const ad = new Client("ad"), sa = new Client("sa"); await ad.login(em("ad"), PW); await sa.login(em("sa"), PW);
console.log("## J11 account enforcement and session revocation");
const reg = async (t) => { const c = new Client(t); await c.call("POST", "/api/v1/auth/register", { name: t, email: em(t), password: PW, phone: ph() }); sql(`update users set email_verified=true where email='${em(t)}'`); await new Promise((r) => setTimeout(r, 300)); const l = await c.login(em(t), PW); return { c, id: sql(`select id from users where email='${em(t)}'`), l }; };
const U = await reg("pers");
let r = await U.c.call("GET", "/api/v1/auth/me"); check("J11-01", "personal user has a live session (me 200)", r.status === 200, `status=${r.status}`);
const stale = new Client("stale"); stale.jar = { ...U.c.jar };
r = await ad.call("POST", `/api/admin/users/${U.id}/toggle-ban`, { reason: "abuse report" }); check("J11-02", "admin bans a personal account (200)", r.status === 200, `status=${r.status} ${JSON.stringify(r.body).slice(0, 120)}`);
check("J11-03", "ban recorded on the account (is_banned = true)", sql(`select is_banned from users where id='${U.id}'`) === "t");
r = await stale.call("GET", "/api/v1/auth/me"); check("J11-04", "the already-open session is refused after the ban (401/403)", [401, 403].includes(r.status), `status=${r.status}`);
r = await stale.call("GET", "/api/notifications"); check("J11-05", "other authenticated API calls are refused too", [401, 403].includes(r.status), `status=${r.status}`);
const again = new Client("again"); r = await again.login(em("pers"), PW); check("J11-06", "a fresh login is refused while banned", [401, 403].includes(r.status), `status=${r.status}`);
r = await stale.call("POST", "/api/v1/auth/refresh", {}); check("J11-07", "token refresh is refused while banned", [401, 403].includes(r.status), `status=${r.status}`);
check("J11-08", "ban is audited with the acting admin and the target user id", Number(sql(`select count(*) from audit_logs where action='User banned' and actor_id=(select id from users where email='${em("ad")}') and details->>'targetUserId'='${U.id}'`)) === 1);
r = await ad.call("POST", `/api/admin/users/${U.id}/toggle-ban`, {}); check("J11-09", "admin lifts the ban (200)", r.status === 200, `status=${r.status}`);
r = await stale.call("GET", "/api/v1/auth/me"); check("J11-10", "the pre-ban session does NOT silently revive after the ban is lifted (token revoked)", [401, 403].includes(r.status), `status=${r.status}`);
r = await new Client("fresh").login(em("pers"), PW); check("J11-11", "a fresh login works again after reinstatement", r.status === 200, `status=${r.status}`);
// privilege / identity protection
r = await U.c.call("PUT", "/api/v1/auth/profile", { role: "superadmin", status: "approved", name: "Pers X" }).catch(() => ({ status: 0 })); const role = sql(`select role from users where id='${U.id}'`);
check("J11-12", "profile update cannot change role", role === "user", `role=${role} status=${r.status}`);
const sid2 = sql(`select id from users where email='${em("sa2")}'`);
r = await ad.call("POST", `/api/admin/users/${sid2}/toggle-ban`, {}); check("J11-13", "ordinary admin cannot ban a superadmin (403 IMMUTABLE_ACCOUNT)", r.status === 403, `status=${r.status}`);
r = await sa.call("POST", `/api/admin/users/${sid2}/toggle-ban`, {}); check("J11-14", "even a superadmin cannot ban another superadmin through the user route (immutable)", r.status === 403, `status=${r.status} ${r.body?.code}`);
r = await sa.call("DELETE", `/api/admin/users/${sid2}`); check("J11-15", "a superadmin account cannot be deleted through the user route", r.status >= 400 && sql(`select count(*) from users where id='${sid2}'`) === "1", `status=${r.status}`);
r = await ad.call("PUT", `/api/admin/users/${U.id}/deactivate`, {}); check("J11-16", "ordinary admin cannot deactivate accounts (superadmin-only)", r.status === 403, `status=${r.status}`);
// dealer suspension: session + login + refresh
const d = new Client("d"); await d.call("POST", "/api/v1/auth/register", { name: "Dee", email: em("dee"), password: PW, phone: ph(), role: "dealer", businessName: `Enf Motors ${RUN}`, location: "Nairobi" }); sql(`update users set email_verified=true where email='${em("dee")}'`); await new Promise((r) => setTimeout(r, 300)); await d.login(em("dee"), PW); await d.call("POST", "/api/verification/submit", { documents: {} });
const did = sql(`select id from users where email='${em("dee")}'`); const dstale = new Client("ds"); dstale.jar = { ...d.jar };
const dvid = sql(`select id from dealer_verifications where "user"='${did}'`); await ad.call("POST", `/api/verification/admin/${dvid}/approve`, {}); await d.login(em("dee"), PW); dstale.jar = { ...d.jar };
r = await sa.call("POST", `/api/verification/admin/${dvid}/suspend`, { suspensionReason: "fraud investigation" });
check("J11-17", "superadmin suspends the dealer (200)", r.status === 200, `status=${r.status} ${JSON.stringify(r.body).slice(0, 100)}`);
r = await dstale.call("GET", "/api/dealer/cars"); check("J11-18", "suspended dealer's open session is refused for dealer APIs (403)", r.status === 403, `status=${r.status} ${r.body?.code}`);
r = await new Client("dl").login(em("dee"), PW); check("J11-19", "suspended dealer can still sign in but only to see the suspension (login 200 or 403, never unrestricted)", [200, 403].includes(r.status), `status=${r.status}`);
process.exit(summary() ? 1 : 0);
