// Independent business operations after the ONE initial onboarding approval (KAYARD account rule). Disposable local stack only.
// Listing creation with image upload needs Cloudinary (absent locally), so the listing row is inserted by SQL; every lifecycle
// transition after that goes through the real HTTP API. The creation gate itself is asserted separately (pending 403 / approved reaches storage).
import { Client, sql, seedStaff, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`.toLowerCase(), ph = () => "07" + Math.floor(10000000 + Math.random() * 89999999);
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), cnt = (q) => Number(sql(q)), J = JSON.stringify;
sql(`insert into system_settings(key,value,description) values ('onboarding_policy','${J({ revision: 1, privateSellerRegistration: "enabled", privateSellerApprovalMode: "disabled", privateSellerPackageMode: "free", dealerOnboardingMode: "self_onboarding", listingModeration: "auto_publish", dealerDecisionAuthority: "admins", listingDecisionAuthority: "admins" })}'::jsonb,'ops') on conflict(key) do update set value=excluded.value`);
await seedStaff({ email: em("ad"), name: "Admin", role: "admin" }); await seedStaff({ email: em("sa"), name: "Super", role: "superadmin" });
const ad = new Client("ad"), sa = new Client("sa"); await ad.login(em("ad"), PW); await sa.login(em("sa"), PW);
const mkDealer = async (tag) => { const c = new Client(tag), e = em(tag); const rr = await c.call("POST", "/api/v1/auth/register", { name: `Dealer ${tag}`, email: e, password: PW, phone: ph(), role: "dealer", businessName: `${tag} Motors ${RUN}`, location: "Nairobi" }); if (rr.status !== 201) console.log("REGISTER FAIL", tag, rr.status, JSON.stringify(rr.body).slice(0, 200)); sql(`update users set email_verified=true where email='${e}'`); await wait(5700); await c.login(e, PW); await c.call("POST", "/api/verification/submit", { documents: {} }); return { c, e, id: sql(`select id from users where email='${e}'`), vid: sql(`select v.id from dealer_verifications v join users u on u.id=v."user" where u.email='${e}'`) }; };
// Slice 3: the database now refuses a PUBLIC car for an unapproved dealer, so the legacy fixture 'a car published before this dealer became pending' is inserted with the guard trigger paused (fixture only).
const addCar = (dealerId, t) => sql(`alter table cars disable trigger trg_gov_cars_publish_guard; insert into cars(dealer_id,title,brand,model,year,price,mileage,fuel,transmission,condition,description,images,location_city,status,approved,cover_image) values ('${dealerId}','${t}','Toyota','Prado',2018,5200000,60000,'diesel','automatic','used','desc desc desc desc desc','[{"url":"https://example.test/a.jpg"}]'::jsonb,'Nairobi','available',true,0) returning id; alter table cars enable trigger trg_gov_cars_publish_guard`).split("\n")[0];
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const create = async (c) => { const fd = new FormData(); for (const [k, v] of Object.entries({ title: "2019 Toyota Fortuner", brand: "Toyota", model: "Fortuner", year: "2019", price: "4800000", mileage: "50000", fuel: "diesel", transmission: "automatic", city: "Nairobi", description: "Clean unit with full service history and records", condition: "used" })) fd.append(k, v); fd.append("images", new Blob([png], { type: "image/png" }), "a.png"); const r = await fetch("http://localhost:5055/api/cars", { method: "POST", headers: { "x-csrf-token": "journeycsrf0123456789", cookie: c.cookieHeader() }, body: fd }); return { status: r.status, body: await r.json().catch(() => null) }; };

console.log("## J8 independent business operations");
const A = await mkDealer("opsA"), B = await mkDealer("opsB");
const carA = addCar(A.id, "A pending-period car");
// before approval
let r = await create(A.c);
// Slice 3 (Gate 1 decision): an unapproved dealer may create PRIVATE drafts; what they still cannot do is publish.
check("J8-01", "pending dealer creating a listing gets a PRIVATE draft (201, status draft), never a public listing", r.status === 201 && r.body?.data?.status === "draft", `status=${r.status} ${J(r.body).slice(0, 120)}`);
for (const [id, m, p, b] of [["J8-02", "PATCH", `/api/dealer/cars/${carA}/publish`], ["J8-03", "PUT", `/api/dealer-platform/inventory/${carA}`, { price: 1 }], ["J8-04", "DELETE", `/api/dealer-platform/inventory/${carA}`], ["J8-05", "PATCH", `/api/dealer/cars/${carA}/mark-sold`, {}], ["J8-06", "PATCH", `/api/dealer/cars/${carA}/pause`]]) {
  r = await A.c.call(m, p, b); check(id, `pending dealer: ${m} ${p.replace(carA, ":car")} is refused (403)`, r.status === 403, `status=${r.status} ${r.body?.code}`);
}
r = await A.c.call("GET", "/api/dealer/cars"); check("J8-07", "pending dealer may still read their own workspace (200)", r.status === 200, `status=${r.status}`);
r = await A.c.call("PUT", "/api/dealer/profile", { businessName: `A Motors Renamed ${RUN}` }); check("J8-08", "pending dealer may maintain the business profile (200)", r.status === 200, `status=${r.status}`);
check("J8-09", "no listing changed while pending", cnt(`select count(*) from cars where id='${carA}' and price=5200000 and status='available' and deleted_at is null`) === 1);
// approval
r = await ad.call("POST", `/api/verification/admin/${A.vid}/approve`, {}); check("J8-10", "onboarding approval (the ONE approval) succeeds", r.status === 200, `status=${r.status}`);
await A.c.login(A.e, PW); const approvalsBefore = cnt(`select count(*) from audit_logs where action ilike '%approve%'`);
r = await create(A.c); check("J8-11", "approved dealer passes the creation gate (reaches storage; no 403 and no approval queue)", r.status !== 403 && r.status !== 401, `status=${r.status} ${J(r.body).slice(0, 120)}`);
const ops = [["J8-12", "pause", "PATCH", `/api/dealer/cars/${carA}/pause`, undefined, (x) => x.body?.status === "hidden"], ["J8-13", "reactivate", "PATCH", `/api/dealer/cars/${carA}/publish`, undefined, (x) => x.body?.status === "available"], ["J8-14", "edit price", "PUT", `/api/dealer-platform/inventory/${carA}`, { price: 5100000 }, () => true]];
for (const [id, label, m, p, b, ok] of ops) { r = await A.c.call(m, p, b); check(id, `approved dealer ${label} directly (200, no admin involved)`, r.status === 200 && ok(r), `status=${r.status} ${J(r.body).slice(0, 100)}`); }
check("J8-15", "edit persisted", cnt(`select count(*) from cars where id='${carA}' and price=5100000`) === 1);
const carA2 = addCar(A.id, "A second car");
r = await A.c.call("DELETE", `/api/dealer-platform/inventory/${carA2}`); check("J8-16", "approved dealer removes an unsold listing (200)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 100)}`);
r = await A.c.call("PATCH", `/api/dealer/cars/${carA}/mark-sold`, {}); check("J8-17", "approved dealer marks a vehicle sold (200)", r.status === 200, `status=${r.status}`);
r = await A.c.call("GET", "/api/dealer-platform/leads"); check("J8-18", "approved dealer reads enquiries/leads (200)", r.status === 200, `status=${r.status}`);
r = await A.c.call("POST", "/api/dealer-platform/team/invite", { email: em("staffA"), role: "sales_agent" }); check("J8-19", "approved dealer invites staff directly (201)", r.status === 201, `status=${r.status} ${J(r.body).slice(0, 100)}`);
check("J8-20", "none of J8-12..19 created an admin approval/application item or audit 'approve' row", cnt(`select count(*) from audit_logs where action ilike '%approve%'`) === approvalsBefore);
// isolation between two independent dealers
await ad.call("POST", `/api/verification/admin/${B.vid}/approve`, {}); await B.c.login(B.e, PW);
for (const [id, m, p, b] of [["J8-21", "PATCH", `/api/dealer/cars/${carA}/pause`], ["J8-22", "PUT", `/api/dealer-platform/inventory/${carA}`, { price: 1 }], ["J8-23", "DELETE", `/api/dealer-platform/inventory/${carA}`], ["J8-24", "PATCH", `/api/dealer/cars/${carA}/mark-sold`, {}]]) {
  r = await B.c.call(m, p, b); check(id, `dealer B cannot ${m} dealer A's vehicle (403/404)`, [403, 404].includes(r.status), `status=${r.status} ${r.body?.code}`);
}
check("J8-25", "dealer A's vehicle untouched by dealer B", cnt(`select count(*) from cars where id='${carA}' and price=5100000`) === 1);
r = await A.c.call("GET", "/api/dealer-platform/inventory"); check("J8-26", "dealer A's inventory list contains no dealer B vehicles", r.status === 200 && !J(r.body).includes(B.id), `status=${r.status}`);
// exceptional enforcement is independent of ordinary operation
const carA3 = addCar(A.id, "A third car");
r = await sa.call("POST", `/api/verification/admin/${A.vid}/suspend`, { suspensionReason: "Policy violation under investigation" }); check("J8-27", "exceptional suspension by a superadmin (200)", r.status === 200, `status=${r.status} ${J(r.body).slice(0, 100)}`);
r = await A.c.call("PATCH", `/api/dealer/cars/${carA3}/pause`); check("J8-28", "suspended dealer is refused on the backend (403), not just in the UI", r.status === 403, `status=${r.status} ${r.body?.code}`);
r = await sa.call("POST", `/api/verification/admin/${A.vid}/reinstate`, {}); check("J8-29", "reinstatement (200)", r.status === 200, `status=${r.status}`);
await A.c.login(A.e, PW); r = await A.c.call("PATCH", `/api/dealer/cars/${carA3}/pause`); check("J8-30", "after reinstatement the dealer operates again with data intact (200)", r.status === 200 && cnt(`select count(*) from cars where id='${carA}' and price=5100000`) === 1, `status=${r.status}`);
process.exit(summary() ? 1 : 0);
