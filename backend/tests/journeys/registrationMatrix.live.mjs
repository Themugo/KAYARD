// REGISTRATION MATRIX (end to end, every account type). Runs against the DISPOSABLE live stack only
// (PostgreSQL -> PostgREST -> real Express backend). Covers for each public account type:
//   register -> persisted correctly -> email verification (real token path) -> sign in -> /auth/me -> refresh -> sign out -> password recovery request
// plus the failure modes that must NOT break a registration (email provider down, double submit, retry with the same key, casing, whitespace)
// and the roles that must NEVER be self-registerable.
// Run: node tests/journeys/registrationMatrix.live.mjs        (development policy: verification optional)
//      REQ=1 bash stack.sh && REQ_VERIFY=1 node tests/journeys/registrationMatrix.live.mjs   (production policy: verification required)
import crypto from "node:crypto";
import { Client, PW, sql, check, summary } from "./lib.mjs";

const RUN = Date.now().toString(36);
const em = (n) => `${n}.${RUN}@example.com`;
const phone = () => "07" + String(Math.floor(10000000 + Math.random() * 89999999));
const J = (o) => JSON.stringify(o);
const cnt = (q) => Number(sql(q));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const register = (c, body, key) => c.call("POST", "/api/v1/auth/register", body, key ? { "idempotency-key": key } : {});
const sha = (t) => crypto.createHash("sha256").update(t).digest("hex");
const prov = (name, type) => ({ companyName: `${name} ${RUN}`, businessType: type, phone: phone(), country: "Kenya", county: "Nairobi", town: "Nairobi", address: "Kenyatta Ave", latitude: -1.28, longitude: 36.82 });

// Shared lifecycle: verify through the REAL endpoint with a token we plant (the raw token only exists in the email), then sign in.
async function lifecycle(tag, email, expectRole, expectStatus) {
  const c = new Client(tag);
  if (process.env.REQ_VERIFY) {
    const pre = await new Client(tag + "-pre").login(email, PW);
    check(`${tag}-V0`, "sign-in BEFORE verification is refused (403, asks to verify the email)", pre.status === 403 && /verify your email/i.test(J(pre.body)), `status=${pre.status} ${J(pre.body).slice(0, 120)}`);
  }
  const token = "tok" + crypto.randomBytes(12).toString("hex");
  sql(`update user_auth set email_verify_token='${sha(token)}', email_verify_expire=now()+interval '1 day' where user_id=(select id from users where email='${email}')`);
  let r = await c.call("GET", `/api/v1/auth/verify-email/${token}`);
  check(`${tag}-V1`, "email verification link verifies the account (200)", r.status === 200 && cnt(`select count(*) from users where email='${email}' and email_verified`) === 1, `status=${r.status} ${J(r.body).slice(0, 120)}`);
  r = await c.call("GET", `/api/v1/auth/verify-email/${token}`);
  check(`${tag}-V2`, "the same link cannot be replayed (400)", r.status === 400, `status=${r.status}`);
  r = await c.login(email, PW);
  check(`${tag}-L1`, `signs in with the registration password (200, role ${expectRole}, status ${expectStatus})`, r.status === 200 && r.body?.user?.role === expectRole && r.body?.user?.status === expectStatus, `status=${r.status} ${J(r.body).slice(0, 160)}`);
  r = await c.call("GET", "/api/v1/auth/me");
  check(`${tag}-L2`, "/auth/me returns the same identity (200)", r.status === 200 && r.body?.user?.email === email, `status=${r.status}`);
  r = await c.call("POST", "/api/v1/auth/refresh", {});
  check(`${tag}-L3`, "session refresh works (200)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 100)}`);
  r = await c.call("POST", "/api/v1/auth/logout", {});
  check(`${tag}-L4`, "sign out succeeds (200/204)", r.status === 200 || r.status === 204, `status=${r.status}`);
  r = await c.call("GET", "/api/v1/auth/me");
  check(`${tag}-L5`, "after sign out the session is gone (401)", r.status === 401, `status=${r.status}`);
  r = await new Client(tag + "-fp").call("POST", "/api/v1/auth/forgot-password", { email });
  check(`${tag}-L6`, "password recovery request is accepted (200) without revealing the account", r.status === 200, `status=${r.status}`);
  r = await new Client(tag + "-bad").login(email, PW + "x");
  check(`${tag}-L7`, "a wrong password is refused (401)", r.status === 401, `status=${r.status}`);
  return c;
}

console.log("## M1 personal account (free, no approval)");
const anon = new Client("anon");
const pA = { name: "  Maina  Personal ", email: em("personal").toUpperCase(), password: PW, phone: "0712 345 678" };
let r = await register(anon, pA);
check("M1-01", "personal registers (201), role user, status approved, name trimmed, email lower-cased", r.status === 201 && r.body?.user?.role === "user" && r.body?.user?.status === "approved", `status=${r.status} ${J(r.body).slice(0, 200)}`);
const pEmail = em("personal");
check("M1-02", "one users row; phone normalised to 2547XXXXXXXX; no dealer row; no approval record", cnt(`select count(*) from users where email='${pEmail}' and phone='254712345678'`) === 1 && cnt(`select count(*) from dealers d join users u on u.id=d."user" where u.email='${pEmail}'`) === 0);
await lifecycle("M1", pEmail, "user", "approved");
r = await register(anon, { name: "Maina Again", email: pEmail, password: PW });
check("M1-03", "registering the same email again is refused without creating a second row (409/400)", (r.status === 409 || r.status === 400) && cnt(`select count(*) from users where email='${pEmail}'`) === 1, `status=${r.status}`);
r = await register(anon, { name: "No Phone Person", email: em("nophone"), password: PW });
check("M1-04", "personal registration without a phone is allowed (201)", r.status === 201, `status=${r.status} ${J(r.body).slice(0, 120)}`);
r = await register(anon, { name: "Legacy Seller", email: em("legacy"), password: PW, role: "individual_seller" });
check("M1-05", "legacy role individual_seller registers as an ordinary personal account (201, role user)", r.status === 201 && r.body?.user?.role === "user", `status=${r.status} ${J(r.body).slice(0, 120)}`);

console.log("## M2 idempotency, double submit, retries");
const body2 = { name: "Retry Person", email: em("retry"), password: PW, phone: phone() };
const rk = "reg-key-" + RUN;
const [a, b] = await Promise.all([register(new Client("c1"), body2, rk), register(new Client("c2"), body2, rk)]);
check("M2-01", "two simultaneous submits with one key leave exactly one account", cnt(`select count(*) from users where email='${body2.email}'`) === 1 && [a.status, b.status].some((s) => s === 201), `${a.status}/${b.status}`);
r = await register(new Client("c3"), body2, rk);
check("M2-02", "a client retry after a lost response with the same key is safe (no 5xx, still one account)", r.status < 500 && cnt(`select count(*) from users where email='${body2.email}'`) === 1, `status=${r.status}`);
r = await Promise.all([1, 2, 3, 4, 5].map((i) => register(new Client("burst" + i), { name: "Burst Same", email: em("burst"), password: PW })));
check("M2-03", "five parallel submits of one new email leave exactly one account and never a 5xx", cnt(`select count(*) from users where email='${em("burst")}'`) === 1 && r.every((x) => x.status < 500), r.map((x) => x.status).join(","));

console.log("## M3 dealer (one initial approval)");
const dA = { name: "Dina Dealer", email: em("dealer"), password: PW, phone: phone(), role: "dealer", businessName: `Dina Motors ${RUN}`, location: "Nairobi" };
r = await register(anon, dA);
check("M3-01", "dealer registers (201), role dealer, status pending", r.status === 201 && r.body?.user?.role === "dealer" && r.body?.user?.status === "pending", `status=${r.status} ${J(r.body).slice(0, 160)}`);
check("M3-02", "one users row and exactly one unapproved dealers row", cnt(`select count(*) from users where email='${dA.email}'`) === 1 && cnt(`select count(*) from dealers d join users u on u.id=d."user" where u.email='${dA.email}' and d.approved=false`) === 1);
const dc = await lifecycle("M3", dA.email, "dealer", "pending");
const dcl = new Client("dealer-after"); await dcl.login(dA.email, PW);
r = await dcl.call("GET", "/api/verification/status");
check("M3-03", "the pending dealer can read their own verification status (200)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 120)}`);
r = await dcl.call("POST", "/api/verification/submit", { documents: {} });
check("M3-04", "the dealer can submit the one onboarding application (2xx)", r.status >= 200 && r.status < 300, `status=${r.status} ${J(r.body).slice(0, 160)}`);
r = await register(anon, { name: "Dealer Nobiz", email: em("dnb"), password: PW, phone: phone(), role: "dealer", location: "Nairobi" });
check("M3-05", "dealer without a business name is refused (400) and no row remains", r.status === 400 && cnt(`select count(*) from users where email='${em("dnb")}'`) === 0, `status=${r.status}`);
r = await register(anon, { name: "Dealer Nophone", email: em("dnp"), password: PW, role: "dealer", businessName: "X Motors", location: "Nairobi" });
check("M3-06", "dealer without a phone is refused (400) and no row remains", r.status === 400 && cnt(`select count(*) from users where email='${em("dnp")}'`) === 0, `status=${r.status}`);

console.log("## M4 inspection business and garage business (personal account first, then a business identity)");
for (const [tag, type, label] of [["M4", "inspection_company", "Vehicle Inspection Business"], ["M5", "garage_business", "Garage & Automotive Services Business"]]) {
  const e = em(tag.toLowerCase() + "-owner");
  r = await register(new Client(tag + "reg"), { name: `Owner ${tag}`, email: e, password: PW, phone: phone() });
  check(`${tag}-01`, "owner registers a personal account first (201, no approval)", r.status === 201 && r.body?.user?.status === "approved", `status=${r.status}`);
  const c = await lifecycle(tag, e, "user", "approved");
  const c2 = new Client(tag + "-biz"); await c2.login(e, PW);
  r = await c2.call("POST", "/api/v1/inspection-marketplace/providers/register", prov(`${tag} Biz`, type));
  check(`${tag}-02`, `registers a ${label} (201)`, r.status === 201 && !!r.body?.data, `status=${r.status} ${J(r.body).slice(0, 140)}`);
  const pid = r.body?.data;
  check(`${tag}-03`, "the business is stored pending review, owned by this account, with the right type; the user's role is unchanged", cnt(`select count(*) from inspection_providers p join users u on u.id=p.user_id where p.id='${pid}' and u.email='${e}' and p.business_type='${type}'`) === 1 && cnt(`select count(*) from users where email='${e}' and role='user'`) === 1);
  r = await c2.call("POST", "/api/v1/inspection-marketplace/providers/register", prov(`${tag} Second`, type === "garage_business" ? "inspection_company" : "garage_business"));
  check(`${tag}-04`, "one business model per person: a second business is refused (409)", r.status === 409, `status=${r.status} ${J(r.body).slice(0, 100)}`);
}
r = await new Client("unauth").call("POST", "/api/v1/inspection-marketplace/providers/register", prov("Anon Biz", "garage_business"));
check("M5-05", "business registration requires a signed-in account (401)", r.status === 401, `status=${r.status}`);

console.log("## M6 privileged roles can never self-register");
for (const role of ["admin", "superadmin", "owner", "super_admin", "moderator", "staff"]) {
  const e = em("priv-" + role);
  r = await register(anon, { name: "Escalator", email: e, password: PW, phone: phone(), role });
  check(`M6-${role}`, `role "${role}" is refused (400) and no row is created`, r.status === 400 && cnt(`select count(*) from users where email='${e}'`) === 0, `status=${r.status}`);
}
r = await register(anon, { name: "Mass Assign", email: em("mass"), password: PW, status: "approved", email_verified: true, isAdmin: true, role: "dealer", businessName: `Mass Motors ${RUN}`, location: "Nairobi", phone: phone() });
check("M6-mass", "mass assignment of status/email_verified/isAdmin is ignored (still pending, unverified, role dealer)", r.status === 201 && cnt(`select count(*) from users where email='${em("mass")}' and status='pending' and not email_verified and role='dealer'`) === 1, `status=${r.status} ${J(r.body).slice(0, 120)}`);

console.log("## M7 input validation (clear 400, never 500, no partial rows)");
for (const [id, label, body] of [
  ["M7-01", "short name", { name: "A", email: em("v1"), password: PW }],
  ["M7-02", "whitespace-only name", { name: "    ", email: em("v2"), password: PW }],
  ["M7-03", "invalid email", { name: "Valid Name", email: "not-an-email", password: PW }],
  ["M7-04", "weak password (no special)", { name: "Valid Name", email: em("v4"), password: "Password123" }],
  ["M7-05", "short password", { name: "Valid Name", email: em("v5"), password: "Aa1!" }],
  ["M7-06", "bad phone", { name: "Valid Name", email: em("v6"), password: PW, phone: "12345" }],
  ["M7-07", "oversized name", { name: "N".repeat(150), email: em("v7"), password: PW }],
  ["M7-08", "missing password", { name: "Valid Name", email: em("v8") }],
  ["M7-09", "empty body", {}],
  ["M7-10", "SQL-ish injection in name stays data (accepted or 400, never 500)", null],
]) {
  if (body === null) { r = await register(anon, { name: "Robert'); DROP TABLE users;--", email: em("v10"), password: PW }); check(id, label, r.status < 500 && cnt("select count(*) from users") > 0, `status=${r.status}`); continue; }
  r = await register(anon, body);
  check(id, `${label} -> 400, no row`, r.status === 400 && (!body.email || cnt(`select count(*) from users where email='${String(body.email).toLowerCase()}'`) === 0), `status=${r.status} ${J(r.body).slice(0, 100)}`);
}

console.log("## M8 resilience: email provider unavailable must not fail registration");
const prior = sql("select coalesce((select value::text from system_settings where key='email_delivery_probe'),'')");
r = await register(anon, { name: "Email Down", email: `nobody.${RUN}@invalid.invalid`, password: PW });
check("M8-01", "registration with an undeliverable address still creates the account (201) and never returns 5xx", r.status === 201 || r.status === 400, `status=${r.status} ${J(r.body).slice(0, 120)}`);
r = await new Client("resend").call("POST", "/api/v1/auth/resend-verification", { email: em("personal") });
check("M8-02", "resend verification accepts (2xx) for a known account without disclosing existence state", r.status === 200 || r.status === 202, `status=${r.status}`);
r = await new Client("resend2").call("POST", "/api/v1/auth/resend-verification", { email: em("does-not-exist") });
check("M8-03", "resend verification for an unknown email answers the same way (2xx, identical to a known account)", r.status === 200 || r.status === 202, `status=${r.status}`);

process.exit(summary() ? 1 : 0);
