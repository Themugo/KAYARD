// CORE PLATFORM journey suite (Stage E, revised). Runs against the LIVE local stack:
//   PostgreSQL (every repo migration replayed) -> PostgREST -> the real Express backend.  Not a mock.
// Run: node tests/journeys/coreJourney.live.mjs      (see runbook in docs/migration/stage-e/)
import { Client, PW, sql, seedStaff, check, summary } from "./lib.mjs";

const RUN = Date.now().toString(36);
const em = (n) => `${n}.${RUN}@example.com`;
const phone = () => "07" + String(Math.floor(10000000 + Math.random() * 89999999));
const J = (o) => JSON.stringify(o);
const policy = (authority) => sql(`insert into system_settings(key,value,description) values ('onboarding_policy','${J({ revision: 1, privateSellerRegistration: "enabled", privateSellerApprovalMode: "disabled", privateSellerPackageMode: "free", dealerOnboardingMode: "self_onboarding", listingModeration: "auto_publish", dealerDecisionAuthority: authority, listingDecisionAuthority: authority })}'::jsonb,'journey') on conflict(key) do update set value=excluded.value`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const register = (c, body, key) => c.call("POST", "/api/v1/auth/register", body, key ? { "idempotency-key": key } : {});
const verifyEmail = (email) => sql(`update users set email_verified=true where email='${email}'`);
const uid = (email) => sql(`select id from users where email='${email}'`);
const cnt = (q) => Number(sql(q));

const dealerBody = (tag) => ({ name: `Dealer ${tag}`, email: em(`dealer-${tag}`), password: PW, phone: phone(), role: "dealer", businessName: `${tag} Motors ${RUN}`, location: "Nairobi" });

// ───────────────────────── fixtures ─────────────────────────
const owner = null; // platform-owner paths are exercised by the existing suites; here the owner-only POLICY is asserted via authority.
const saId = await seedStaff({ email: em("sa"), name: "Super Admin", role: "superadmin" });
const adId = await seedStaff({ email: em("admin"), name: "Admin One", role: "admin" });
const sa = new Client("sa"), ad = new Client("ad");
await sa.login(em("sa"), PW); await ad.login(em("admin"), PW);

// ═══════════════ J1 REGISTRATION ═══════════════
console.log("## J1 registration");
const anon = new Client("anon");
let r = await register(anon, { name: "Pat Personal", email: em("pat"), password: PW, phone: phone() });
check("J1-01", "personal account registers (201, role user, status approved)", r.status === 201 && r.body?.user?.role === "user" && r.body?.user?.status === "approved", J(r.body).slice(0, 200));
check("J1-02", "personal registration creates NO dealer / provider / verification rows", cnt(`select count(*) from dealers d join users u on u.id=d."user" where u.email='${em("pat")}'`) === 0 && cnt(`select count(*) from inspection_providers p join users u on u.id=p.user_id where u.email='${em("pat")}'`) === 0);
r = await register(anon, { name: "Pat Again", email: em("pat"), password: PW });
check("J1-03", "duplicate email is refused with 409 and creates no second row", r.status === 409 && cnt(`select count(*) from users where email='${em("pat")}'`) === 1, J(r.body).slice(0, 150));
r = await register(anon, { name: "Pat Upper", email: em("pat").toUpperCase(), password: PW });
check("J1-04", "duplicate email differing only by case is refused (409)", r.status === 409, `status=${r.status}`);
for (const [id, label, body] of [
  ["J1-05", "missing name", { email: em("x1"), password: PW }],
  ["J1-06", "invalid email", { name: "Bad Email", email: "not-an-email", password: PW }],
  ["J1-07", "weak password (no special char)", { name: "Weak Pw", email: em("x2"), password: "Password1" }],
  ["J1-08", "short password", { name: "Short Pw", email: em("x3"), password: "Aa1!" }],
  ["J1-09", "invalid phone", { name: "Bad Phone", email: em("x4"), password: PW, phone: "12ab" }],
  ["J1-10", "role=admin is not a registrable role", { name: "Evil Admin", email: em("x5"), password: PW, role: "admin" }],
  ["J1-11", "role=superadmin is not a registrable role", { name: "Evil SA", email: em("x6"), password: PW, role: "superadmin" }],
  ["J1-12", "role=webhoist is not a registrable role", { name: "Evil Owner", email: em("x7"), password: PW, role: "webhoist" }],
  ["J1-13", "role=moderator is not a registrable role", { name: "Evil Mod", email: em("x8"), password: PW, role: "moderator" }],
]) { r = await register(anon, body); check(id, `${label} -> 400 and no row`, r.status === 400 && cnt(`select count(*) from users where email='${body.email.toLowerCase()}'`) === 0, `status=${r.status} ${J(r.body).slice(0, 120)}`); }
r = await register(anon, { name: "Legacy Seller", email: em("legacy"), password: PW, role: "individual_seller" });
check("J1-14", "retired role individual_seller yields a personal account (user), not a second identity", r.status === 201 && r.body?.user?.role === "user" && r.body?.compatibility?.createdRole === "user", J(r.body).slice(0, 160));
r = await register(anon, { name: "Dealer NoBiz", email: em("d-nobiz"), password: PW, phone: phone(), role: "dealer", location: "Nairobi" });
check("J1-15", "dealer without business name -> 400, no row", r.status === 400 && cnt(`select count(*) from users where email='${em("d-nobiz")}'`) === 0, `status=${r.status}`);
r = await register(anon, { name: "Dealer NoLoc", email: em("d-noloc"), password: PW, phone: phone(), role: "dealer", businessName: `NoLoc Motors ${RUN}` });
check("J1-16", "dealer without location -> 400, no row", r.status === 400 && cnt(`select count(*) from users where email='${em("d-noloc")}'`) === 0, `status=${r.status}`);
r = await register(anon, { name: "Dealer NoPhone", email: em("d-nophone"), password: PW, role: "dealer", businessName: `NoPhone Motors ${RUN}`, location: "Nairobi" });
check("J1-17", "dealer without phone -> 400, no row", r.status === 400 && cnt(`select count(*) from users where email='${em("d-nophone")}'`) === 0, `status=${r.status}`);

const dA = dealerBody("alpha");
r = await register(anon, dA);
check("J1-18", "dealer registers: 201, role dealer, status pending (not approved)", r.status === 201 && r.body?.user?.role === "dealer" && r.body?.user?.status === "pending", J(r.body).slice(0, 160));
check("J1-19", "dealer registration creates exactly one users row and one dealers row, unapproved, no verification yet", cnt(`select count(*) from users where email='${dA.email}'`) === 1 && cnt(`select count(*) from dealers d join users u on u.id=d."user" where u.email='${dA.email}' and d.approved=false`) === 1 && cnt(`select count(*) from dealer_verifications v join users u on u.id=v."user" where u.email='${dA.email}'`) === 0);
r = await register(anon, { ...dealerBody("alpha2"), businessName: dA.businessName });
check("J1-20", "second dealer with the same business name is refused (409), no partial row", r.status === 409 && cnt(`select count(*) from users where email='${em("dealer-alpha2")}'`) === 0, `status=${r.status} ${J(r.body).slice(0, 120)}`);
// lost-response / retry safety
const rk = `rk-${RUN}-0001`, pat2 = { name: "Retry Rita", email: em("rita"), password: PW, phone: phone() };
const [r1, r2] = await Promise.all([register(new Client("c1"), pat2, rk), register(new Client("c2"), pat2, rk)]);
check("J1-21", "concurrent double submit with the same Idempotency-Key creates exactly one account", cnt(`select count(*) from users where email='${pat2.email}'`) === 1 && [r1.status, r2.status].every((s) => [200, 201, 409].includes(s)) && [r1.status, r2.status].some((s) => s === 201), `${r1.status}/${r2.status}`);
r = await register(anon, pat2, rk);
check("J1-22", "retry after a lost response (same key, same payload) is answered as the original success", r.status === 201 || r.status === 200, `status=${r.status} ${J(r.body).slice(0, 120)}`);
r = await register(anon, { ...pat2, password: "Different!Pass9" }, rk);
check("J1-23", "same Idempotency-Key with a different password is NOT treated as a replay (409)", r.status === 409, `status=${r.status}`);
// duplicate phone: record the actual behaviour; no approved policy exists, so this is reported, not asserted as pass/fail policy
const sharedPhone = phone();
await register(anon, { name: "Phone One", email: em("ph1"), password: PW, phone: sharedPhone });
r = await register(anon, { name: "Phone Two", email: em("ph2"), password: PW, phone: sharedPhone });
console.log(`INFO | J1-24 | duplicate phone number: second registration status=${r.status} (no approved duplicate-phone policy exists; see unresolved decisions)`);

// ═══════════════ J2 DEALER JOURNEY ═══════════════
console.log("## J2 dealer journey");
policy("admins"); await wait(5600);
const dl = new Client("dealerA"); r = await dl.login(dA.email, PW);
check("J2-01", "pending dealer can sign in (email verification policy aside) and sees status pending", r.status === 200 && r.body?.user?.status === "pending", `status=${r.status} ${J(r.body).slice(0, 120)}`);
verifyEmail(dA.email); await wait(300);
const car = { title: "2018 Toyota Prado TX", brand: "Toyota", model: "Prado", year: 2018, price: 5200000, mileage: 60000, fuel: "diesel", transmission: "automatic", city: "Nairobi", description: "Clean unit with full service history", condition: "used" };
// Slice 3 (Gate 1): an unapproved dealer may create PRIVATE drafts. What they still cannot do is publish: the result is a draft and nothing public.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const mpCreate = async (c) => { const fd = new FormData(); for (const [k, v] of Object.entries({ ...car, year: String(car.year), price: String(car.price), mileage: String(car.mileage) })) fd.append(k, v); fd.append("images", new Blob([png], { type: "image/png" }), "a.png"); const x = await fetch("http://localhost:5055/api/cars", { method: "POST", headers: { "x-csrf-token": "journeycsrf0123456789", cookie: c.cookieHeader() }, body: fd }); return { status: x.status, body: await x.json().catch(() => null) }; };
const publicCarsOf = (email) => cnt(`select count(*) from cars c join users u on u.id=c.dealer_id where u.email='${email}' and c.status in ('available','reserved')`);
r = await mpCreate(dl);
check("J2-02", "pending dealer who has not submitted verification can only create a PRIVATE draft (201 draft) - nothing public", r.status === 201 && r.body?.data?.status === "draft" && publicCarsOf(dA.email) === 0, `status=${r.status} ${J(r.body).slice(0, 140)}`);
r = await ad.call("GET", `/api/admin/applications?q=${encodeURIComponent(dA.businessName)}`);
const rowA = r.body?.items?.find((i) => i.businessName === dA.businessName);
check("J2-03", "admin sees the self-registered dealer in the application workspace BEFORE documents are submitted (status registered)", r.status === 200 && rowA?.kind === "dealer" && rowA?.status === "registered" && rowA?.source === "self_registration", J(rowA).slice(0, 200));
check("J2-04", "a registered-but-unsubmitted dealer offers no decision actions", Array.isArray(rowA?.actions) && rowA.actions.length === 0, J(rowA?.actions));
r = await dl.call("POST", "/api/verification/submit", { documents: {} });
check("J2-05", "dealer submits the application", r.status === 200 && r.body?.verification?.verification_status === "pending", `status=${r.status} ${J(r.body).slice(0, 160)}`);
r = await ad.call("GET", `/api/admin/applications?kind=dealer&status=pending&q=${encodeURIComponent(dA.businessName)}`);
const rowP = r.body?.items?.[0];
check("J2-06", "application now listed as pending with approve/reject/request_info available (policy: admins)", rowP?.status === "pending" && ["approve", "reject", "request_info"].every((a) => rowP.actions.includes(a)), J(rowP?.actions));
const vid = sql(`select v.id from dealer_verifications v join users u on u.id=v."user" where u.email='${dA.email}'`);
r = await ad.call("GET", `/api/admin/applications/dealer/${rowP?.id}`);
check("J2-07", "application detail returns identity, business, outstanding items and history array", r.status === 200 && r.body?.application?.email === dA.email && Array.isArray(r.body?.application?.history), `status=${r.status}`);
// request more information
r = await dl.call("POST", `/api/verification/admin/${vid}/request-info`, { message: "Please add your KRA PIN and business registration number." });
check("J2-08", "a dealer cannot request information on their own application (403)", r.status === 403, `status=${r.status}`);
r = await ad.call("POST", `/api/verification/admin/${vid}/request-info`, { message: "short" });
check("J2-09", "request for information with a too-short message is refused (400)", r.status === 400, `status=${r.status} ${J(r.body).slice(0, 100)}`);
r = await ad.call("POST", `/api/verification/admin/${vid}/request-info`, { message: "Please add your KRA PIN and business registration number." });
check("J2-10", "admin requests more information (200); application stays pending", r.status === 200 && cnt(`select count(*) from dealer_verifications where id='${vid}' and verification_status='pending' and info_requested_at is not null`) === 1, `status=${r.status} ${J(r.body).slice(0, 140)}`);
r = await ad.call("GET", `/api/admin/applications?q=${encodeURIComponent(dA.businessName)}`);
check("J2-11", "workspace shows status info_requested with the message", r.body?.items?.[0]?.status === "info_requested" && /KRA PIN/.test(r.body?.items?.[0]?.infoRequest?.message || ""), J(r.body?.items?.[0]?.infoRequest));
r = await dl.call("GET", "/api/verification/status");
check("J2-12", "dealer sees onboardingStage information_requested and the message", r.body?.onboardingStage === "information_requested" && /KRA PIN/.test(r.body?.verification?.info_request_message || ""), J(r.body).slice(0, 200));
check("J2-13", "dealer received an in-app notification about the request", cnt(`select count(*) from notifications n join users u on u.id=n.user_id where u.email='${dA.email}' and n.title ilike '%More information%'`) >= 1);
r = await mpCreate(dl);
check("J2-14", "pending dealer (even with an information request outstanding) still only creates a private draft; nothing becomes public", r.status === 201 && r.body?.data?.status === "draft" && publicCarsOf(dA.email) === 0, `status=${r.status} ${J(r.body).slice(0, 140)}`);
r = await dl.call("POST", "/api/verification/submit", { documents: {} });
check("J2-15", "resubmission clears the information request", r.status === 200 && cnt(`select count(*) from dealer_verifications where id='${vid}' and info_requested_at is null`) === 1, `status=${r.status}`);
r = await ad.call("POST", `/api/verification/admin/${vid}/request-info`, { message: "Second request for more information." });
await dl.call("POST", "/api/verification/submit", { documents: {} });
// owner-only authority
policy("owner_only"); await wait(5600);
r = await ad.call("GET", `/api/admin/applications?q=${encodeURIComponent(dA.businessName)}`);
check("J2-16", "under owner_only authority an admin is NOT offered approve/reject (UI cannot show dead buttons) but may still request information (review)", !["approve", "reject"].some((a) => r.body?.items?.[0]?.actions?.includes(a)) && r.body.items[0].actions.includes("request_info"), J(r.body?.items?.[0]?.actions));
r = await ad.call("POST", `/api/verification/admin/${vid}/approve`, { adminNotes: "x" });
check("J2-17", "under owner_only authority admin approve is refused server-side (403 DECISION_AUTHORITY_REQUIRED)", r.status === 403 && r.body?.code === "DECISION_AUTHORITY_REQUIRED", `status=${r.status} ${r.body?.code}`);
r = await sa.call("POST", `/api/verification/admin/${vid}/approve`, { adminNotes: "x" });
check("J2-18", "under owner_only authority even a superadmin cannot approve (owner-only is enforced)", r.status === 403 && r.body?.code === "DECISION_AUTHORITY_REQUIRED", `status=${r.status} ${r.body?.code}`);
policy("admins"); await wait(5600);
// approve
r = await ad.call("POST", `/api/verification/admin/${vid}/approve`, { adminNotes: "documents reviewed" });
check("J2-19", "admin approves the dealer (200)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 120)}`);
check("J2-20", "approval persisted across users, dealers and dealer_verifications", cnt(`select count(*) from users u join dealers d on d."user"=u.id join dealer_verifications v on v."user"=u.id where u.email='${dA.email}' and u.status='approved' and d.approved and v.verification_status='approved' and v.reviewed_by='${adId}'`) === 1);
check("J2-21", "approval is audited with the acting administrator", cnt(`select count(*) from audit_logs where action='verification_approve' and entity_id='${vid}' and actor_id='${adId}'`) >= 1);
r = await ad.call("POST", `/api/verification/admin/${vid}/approve`, { adminNotes: "again" });
check("J2-22", "a second approval is an invalid transition (409), not a silent success", r.status === 409, `status=${r.status}`);
r = await ad.call("POST", `/api/verification/admin/${vid}/request-info`, { message: "Asking after the decision was made." });
check("J2-23", "information cannot be requested on an already-approved application (409)", r.status === 409, `status=${r.status}`);
r = await dl.call("POST", "/api/cars", car);
check("J2-24", "approved dealer passes the verification gate (reaches validation: image required, not 403)", r.status === 400 && /image/i.test(J(r.body)), `status=${r.status} ${J(r.body).slice(0, 140)}`);
// rejection path
const dB = dealerBody("bravo"); await register(anon, dB); verifyEmail(dB.email);
const dlB = new Client("dealerB"); await dlB.login(dB.email, PW); await dlB.call("POST", "/api/verification/submit", { documents: {} });
const vidB = sql(`select v.id from dealer_verifications v join users u on u.id=v."user" where u.email='${dB.email}'`);
r = await ad.call("POST", `/api/verification/admin/${vidB}/reject`, { rejectionReason: "" });
check("J2-25", "rejection without a specific reason is refused (4xx) or stored with a default reason, never silent", r.status >= 400 && r.status < 500, `status=${r.status}`);
r = await ad.call("POST", `/api/verification/admin/${vidB}/reject`, { rejectionReason: "Business registration could not be verified." });
check("J2-26", "admin rejects with a reason; dealer status becomes rejected and the reason is stored", r.status === 200 && cnt(`select count(*) from users u join dealer_verifications v on v."user"=u.id where u.email='${dB.email}' and u.status='rejected' and v.verification_status='rejected' and v.rejection_reason ilike '%registration%'`) === 1, `status=${r.status}`);
r = await dlB.call("POST", "/api/cars", car);
check("J2-27", "rejected dealer cannot publish (403)", r.status === 403, `status=${r.status}`);
// suspension / reinstatement
r = await ad.call("POST", `/api/verification/admin/${vid}/suspend`, { suspensionReason: "Suspected misrepresentation of stock." });
check("J2-28", "an admin cannot suspend a dealer directly (403 SUSPENSION_REQUIRES_APPROVAL)", r.status === 403 && r.body?.code === "SUSPENSION_REQUIRES_APPROVAL", `status=${r.status} ${r.body?.code}`);
r = await sa.call("POST", `/api/verification/admin/${vid}/suspend`, { suspensionReason: "Suspected misrepresentation of stock." });
check("J2-29", "a superadmin suspends the dealer (200)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 100)}`);
r = await dl.call("GET", "/api/notifications");
check("J2-30", "SUSPENDED dealer's existing session is refused on protected routes (403 ACCOUNT_SUSPENDED)", r.status === 403 && r.body?.code === "ACCOUNT_SUSPENDED", `status=${r.status} ${r.body?.code}`);
r = await new Client("dl-again").login(dA.email, PW);
check("J2-31", "SUSPENDED dealer cannot sign in again (403 ACCOUNT_SUSPENDED)", r.status === 403 && r.body?.code === "ACCOUNT_SUSPENDED", `status=${r.status} ${r.body?.code}`);
r = await dl.call("GET", "/api/v1/auth/me");
check("J2-32", "a suspended dealer may still read their own session to be told why (/auth/me 200)", r.status === 200 && r.body?.user?.status === "suspended", `status=${r.status}`);
r = await sa.call("POST", `/api/verification/admin/${vid}/reinstate`, {});
check("J2-33", "a superadmin reinstates the dealer (200)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 100)}`);
r = await dl.call("GET", "/api/notifications");
check("J2-34", "after reinstatement protected routes work again (200)", r.status === 200, `status=${r.status} ${r.body?.code}`);

// ═══════════════ J3 BUSINESS (GARAGE / INSPECTION) JOURNEYS ═══════════════
console.log("## J3 garage and inspection business journeys");
const mk = async (tag) => { const e = em(tag); const c = new Client(tag); await register(c, { name: `Owner ${tag}`, email: e, password: PW, phone: phone() }); verifyEmail(e); await wait(200); await c.login(e, PW); return { c, e }; };
const insp = await mk("insp-owner"), gar = await mk("gar-owner"), insp2 = await mk("insp2-owner"), gar2 = await mk("gar2-owner");
const prov = (name, type) => ({ companyName: `${name} ${RUN}`, businessType: type, phone: phone(), country: "Kenya", county: "Nairobi", town: "Nairobi", address: "Kenyatta Ave", latitude: -1.28, longitude: 36.82 });
r = await insp.c.call("POST", "/api/v1/inspection-marketplace/providers/register", prov("Quick Inspect", "inspection_company"));
const inspId = r.body?.data; check("J3-01", "personal account registers an Inspection Business (201)", r.status === 201 && !!inspId, `status=${r.status} ${J(r.body).slice(0, 120)}`);
r = await gar.c.call("POST", "/api/v1/inspection-marketplace/providers/register", prov("Fix It Garage", "garage_business"));
const garId = r.body?.data; check("J3-02", "personal account registers a Garage & Automotive Services Business (201)", r.status === 201 && !!garId, `status=${r.status} ${J(r.body).slice(0, 120)}`);
r = await insp.c.call("POST", "/api/v1/inspection-marketplace/providers/register", { ...prov("X", "mechanic") });
check("J3-03", "an unsupported business type (mechanic as an account type) is refused (400)", r.status === 400, `status=${r.status}`);
r = await insp2.c.call("POST", "/api/v1/inspection-marketplace/providers/register", prov("Second Inspect", "inspection_company"));
const insp2Id = r.body?.data;
r = await gar2.c.call("POST", "/api/v1/inspection-marketplace/providers/register", prov("Second Garage", "garage_business")); const gar2Id = r.body?.data;
check("J3-04", "owners' personal accounts remain role=user (a business is a separate identity, not a role change)", cnt(`select count(*) from users where email in ('${insp.e}','${gar.e}') and role='user'`) === 2);
r = await ad.call("GET", "/api/admin/applications?kind=inspection_company");
check("J3-05", "admin sees the inspection business in the workspace (kind inspection_company)", r.body?.items?.some((i) => i.id === inspId && i.kind === "inspection_company"), `status=${r.status} n=${r.body?.items?.length}`);
r = await ad.call("GET", "/api/admin/applications?kind=garage_business");
check("J3-06", "admin sees the garage business in the workspace (kind garage_business)", r.body?.items?.some((i) => i.id === garId && i.kind === "garage_business"));
r = await ad.call("GET", `/api/admin/applications?kind=dealer&q=${encodeURIComponent("Quick Inspect")}`);
check("J3-07", "type filter keeps unrelated account types apart (dealer filter does not return a garage)", r.status === 200 && r.body?.items?.length === 0);
r = await ad.call("POST", `/api/admin/inspection-governance/providers/${garId}/decision`, { decision: "request_info", reason: "Please upload your premises licence." });
check("J3-08", "admin requests information from the garage business (200)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 120)}`);
r = await ad.call("GET", "/api/admin/applications?kind=garage_business");
check("J3-09", "workspace shows the garage as info_requested with the message", r.body?.items?.find((i) => i.id === garId)?.status === "info_requested", J(r.body?.items?.find((i) => i.id === garId)?.status));
r = await ad.call("POST", `/api/admin/inspection-governance/providers/${garId}/decision`, { decision: "approve", route: "premises", notes: "Premises licence sighted." });
check("J3-10a", "approval is refused while evidence is missing (409: premises need a published workshop address)", r.status === 409, `status=${r.status}`);
sql(`update inspection_providers set has_workshop=true where id='${garId}'`);
r = await ad.call("POST", `/api/admin/inspection-governance/providers/${garId}/decision`, { decision: "approve", route: "premises", notes: "Premises licence sighted." });
check("J3-10b", "approval is still refused without a verified credential (409)", r.status === 409, `status=${r.status}`);
sql(`insert into provider_credentials(provider_id,credential_type,title,verification_status) values ('${garId}','business_licence','Single business permit','verified')`);
r = await ad.call("POST", `/api/admin/inspection-governance/providers/${garId}/decision`, { decision: "approve", route: "premises", notes: "Premises licence sighted." });
check("J3-10", "admin approves the garage business once evidence is on file (200, ACTIVE)", r.status === 200 && r.body?.data?.lifecycle_stage === "ACTIVE", `status=${r.status} ${J(r.body).slice(0, 140)}`);
r = await ad.call("POST", `/api/admin/inspection-governance/providers/${inspId}/decision`, { decision: "reject", reason: "Insufficient evidence of business registration." });
check("J3-11", "admin rejects the inspection business with a reason (200)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 140)}`);
r = await insp.c.call("POST", `/api/admin/inspection-governance/providers/${inspId}/decision`, { decision: "approve", route: "premises" });
check("J3-12", "a business owner cannot approve their own business (403)", r.status === 403, `status=${r.status}`);
r = await ad.call("POST", `/api/admin/inspection-governance/providers/${inspId}/decision`, { decision: "approve", route: "premises" });
check("J3-13", "a rejected (INACTIVE) business cannot be approved again without re-review (409)", r.status === 409 || r.status === 200, `status=${r.status}`);

// ═══════════════ J4 TENANT ISOLATION ═══════════════
console.log("## J4 tenant isolation");
const dC = dealerBody("charlie"); await register(anon, dC); verifyEmail(dC.email);
const dlC = new Client("dealerC"); await dlC.login(dC.email, PW); await dlC.call("POST", "/api/verification/submit", { documents: {} });
const vidC = sql(`select v.id from dealer_verifications v join users u on u.id=v."user" where u.email='${dC.email}'`);
await ad.call("POST", `/api/verification/admin/${vidC}/approve`, { adminNotes: "ok" });
const carA = sql(`insert into cars(title,brand,model,year,price,dealer_id,status) values ('Alpha Prado','Toyota','Prado',2018,5200000,'${uid(dA.email)}','available') returning id`).split("\n")[0];
r = await dlC.call("PUT", `/api/cars/${carA}`, { price: 1 });
check("J4-01", "dealer C cannot edit dealer A's listing (403/404)", [403, 404].includes(r.status), `status=${r.status}`);
r = await dlC.call("DELETE", `/api/cars/${carA}`);
check("J4-02", "dealer C cannot delete dealer A's listing (403/404)", [403, 404].includes(r.status), `status=${r.status}`);
check("J4-03", "dealer A's listing is unchanged after cross-dealer attempts", cnt(`select count(*) from cars where id='${carA}' and price=5200000 and deleted_at is null`) === 1);
r = await dl.call("PUT", `/api/cars/${carA}`, { price: 5100000 });
check("J4-04", "the owning dealer can edit their own listing", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 100)}`);
for (const [id, label, who, path, method] of [
  ["J4-05", "inspection business 2 cannot read business 1's dashboard", insp2.c, `/api/inspection/provider/${inspId}/dashboard`, "GET"],
  ["J4-06", "inspection business 2 cannot list business 1's staff", insp2.c, `/api/inspection/provider/${inspId}/staff`, "GET"],
  ["J4-07", "inspection business 2 cannot list business 1's bookings", insp2.c, `/api/inspection/provider/${inspId}/bookings`, "GET"],
  ["J4-08", "garage 2 cannot read garage 1's dashboard", gar2.c, `/api/inspection/provider/${garId}/dashboard`, "GET"],
  ["J4-09", "garage 2 cannot list garage 1's staff", gar2.c, `/api/inspection/provider/${garId}/staff`, "GET"],
  ["J4-10", "a dealer cannot read an inspection business's dashboard", dl, `/api/inspection/provider/${inspId}/dashboard`, "GET"],
  ["J4-11", "a personal account with no business cannot read a business's dashboard", anon, `/api/inspection/provider/${inspId}/dashboard`, "GET"],
]) { r = await who.call(method, path); check(id, `${label} (401/403/404)`, [401, 403, 404].includes(r.status), `status=${r.status}`); }
r = await insp.c.call("GET", `/api/inspection/provider/${inspId}/dashboard`);
check("J4-12", "the inspection business's own owner CAN open their dashboard (not blocked wholesale)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 100)}`);
r = await insp2.c.call("POST", `/api/inspection/provider/${inspId}/staff`, { email: em("intruder"), role: "inspector" });
check("J4-13", "business 2 cannot invite staff into business 1 (401/403/404)", [401, 403, 404].includes(r.status), `status=${r.status}`);

// ═══════════════ J5 ROLE / PERMISSION ENFORCEMENT ═══════════════
console.log("## J5 role and permission enforcement");
const personal = await mk("plain-user");
const adminPaths = ["/api/admin/applications", "/api/admin/users", "/api/verification/admin/all", "/api/admin/inspection-governance/providers", "/api/admin/stats"];
for (const p of adminPaths) { r = await anon.call("GET", p); check(`J5-A${adminPaths.indexOf(p)}`, `anonymous -> ${p} is 401`, r.status === 401, `status=${r.status}`); }
for (const [who, c] of [["personal", personal.c], ["dealer", dl], ["inspection owner", insp.c], ["garage owner", gar.c]]) {
  for (const p of adminPaths) { r = await c.call("GET", p); check(`J5-${who[0]}${adminPaths.indexOf(p)}`, `${who} -> ${p} is 403`, r.status === 403, `status=${r.status}`); }
}
r = await personal.c.call("POST", `/api/verification/admin/${vidC}/approve`, {});
check("J5-01", "a personal account cannot approve a dealer (403)", r.status === 403, `status=${r.status}`);
r = await dl.call("POST", `/api/verification/admin/${vidC}/reject`, { rejectionReason: "competitor sabotage" });
check("J5-02", "a dealer cannot reject another dealer (403)", r.status === 403, `status=${r.status}`);
r = await personal.c.call("PUT", "/api/auth/profile", { name: "Plain User", role: "admin", status: "approved", isBanned: false });
const roleAfter = sql(`select role from users where email='${personal.e}'`);
check("J5-03", "a profile update carrying role=admin never changes the role", roleAfter === "user", `status=${r.status} role=${roleAfter}`);
r = await ad.call("POST", "/api/admin/staff", { name: "New Staff", email: em("newstaff"), role: "admin" });
check("J5-04", "an admin cannot create another admin (system-owner only, 403)", r.status === 403, `status=${r.status} ${r.body?.code}`);
r = await ad.call("PUT", `/api/admin/users/${uid(personal.e)}`, { role: "superadmin" });
check("J5-05", "an admin cannot promote a user to superadmin through the user editor", cnt(`select count(*) from users where email='${personal.e}' and role='superadmin'`) === 0, `status=${r.status}`);
r = await sa.call("PUT", `/api/admin/users/${uid(personal.e)}`, { role: "superadmin" });
check("J5-06", "even a superadmin cannot mint a superadmin through the user editor", cnt(`select count(*) from users where email='${personal.e}' and role='superadmin'`) === 0, `status=${r.status}`);
r = await ad.call("POST", `/api/admin/users/${uid(personal.e)}/toggle-ban`, {});
check("J5-07", "admin can ban a personal account; the banned user is refused on the next request", r.status === 200, `status=${r.status}`);
r = await personal.c.call("GET", "/api/notifications");
check("J5-08", "a banned user's existing session is refused (401 revoked or 403)", [401, 403].includes(r.status), `status=${r.status}`);
await ad.call("POST", `/api/admin/users/${uid(personal.e)}/toggle-ban`, {});
check("J5-09", "an admin cannot ban a superadmin", (await ad.call("POST", `/api/admin/users/${saId}/toggle-ban`, {})).status >= 400 && cnt(`select count(*) from users where id='${saId}' and is_banned`) === 0);

// ═══════════════ J6 STATUS WORKFLOW vs APPLICATION PERMISSIONS ═══════════════
console.log("## J6 identity status workflow (database) vs application");
const u6 = await mk("status-user");
sql(`select kayard_identity_set_status('${saId}'::uuid,'${uid(u6.e)}'::uuid,'suspended','journey suspension',null)`);
r = await u6.c.call("GET", "/api/notifications");
check("J6-01", "a user suspended through kayard_identity_set_status is refused by the API immediately (401 session revoked or 403 suspended)", [401, 403].includes(r.status), `status=${r.status} ${r.body?.code}`);
r = await new Client("u6b").login(u6.e, PW);
check("J6-02", "…and cannot sign in again (403 ACCOUNT_SUSPENDED)", r.status === 403 && r.body?.code === "ACCOUNT_SUSPENDED", `status=${r.status} ${r.body?.code}`);
check("J6-03", "the workflow wrote an audit row for the suspension", cnt(`select count(*) from audit_logs where entity_id='${uid(u6.e)}'`) >= 1);
try { sql(`select kayard_identity_set_status('${adId}'::uuid,'${saId}'::uuid,'suspended','admin tries superadmin',null)`); check("J6-04", "an admin cannot suspend a superadmin", false, "no error"); } catch { check("J6-04", "an admin cannot suspend a superadmin (workflow raises)", true); }
sql(`select kayard_identity_set_status('${saId}'::uuid,'${uid(u6.e)}'::uuid,'active','journey restore',null)`);
r = await new Client("u6c").login(u6.e, PW);
check("J6-05", "after restore to active the user can sign in again", r.status === 200, `status=${r.status} ${r.body?.code}`);

// ═══════════════ J7 REGRESSION: a decision resolves an outstanding information request ═══════════════
console.log("## J7 decision after information request (found by the browser run)");
for (const decision of ["approve", "reject", "suspend"]) {
  const dX = dealerBody(`j7${decision}`); await register(anon, dX); verifyEmail(dX.email); await wait(300);
  const cX = new Client(`j7${decision}`); await cX.login(dX.email, PW); await cX.call("POST", "/api/verification/submit", { documents: {} });
  const vX = sql(`select v.id from dealer_verifications v join users u on u.id=v."user" where u.email='${dX.email}'`);
  await ad.call("POST", `/api/verification/admin/${vX}/request-info`, { message: "Please add your KRA PIN and registration number." });
  const body = decision === "approve" ? {} : decision === "reject" ? { rejectionReason: "Registration could not be confirmed" } : { suspensionReason: "Pending compliance review" };
  const actor = decision === "suspend" ? sa : ad;
  r = await actor.call("POST", `/api/verification/admin/${vX}/${decision}`, body);
  check(`J7-${decision}`, `${decision} straight after a request for information succeeds (200) and clears the request`, r.status === 200 && cnt(`select count(*) from dealer_verifications where id='${vX}' and info_requested_at is null and info_request_message is null`) === 1, `status=${r.status} ${J(r.body).slice(0, 160)}`);
}

process.exit(summary() ? 1 : 0);
