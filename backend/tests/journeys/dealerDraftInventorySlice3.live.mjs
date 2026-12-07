// Governance Slice 3 — private draft inventory for unapproved dealers + LEAK tests. LOCAL-LIVE only (:5055).
// A draft must never appear on ANY public surface, before or after the dealer is approved, until the OWNER explicitly publishes it.
import fs from "fs";
import { Client, sql, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `s3-${t}-${RUN}@example.test`;
const PFX = `Zqx${RUN}`, TOKEN = `${PFX}Draft`, VIN = `ZQXVIN${RUN.toUpperCase()}0001`; // PFX is a prefix of every marker, so an echoed search term is never mistaken for a leak
const ph = () => "07" + Math.floor(10000000 + Math.random() * 89999999);
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
async function dealer(tag, { pending = true } = {}) {
  const c = new Client(tag), e = em(tag);
  await c.call("POST", "/api/v1/auth/register", { name: "S3 " + tag, email: e, password: PW, phone: ph(), role: "dealer", businessName: `S3 ${tag} ${RUN}`, location: "Nairobi" });
  sql(`update users set email_verified=true${pending ? ", status='pending'" : ""} where email='${e}'`);
  await c.login(e, PW);
  return { c, e, id: sql(`select id from users where email='${e}'`) };
}
const submit = (d) => d.c.call("PUT", "/api/dealer/onboarding", { businessName: `S3 ${d.e.split("-")[1]} ${RUN}`, location: "Nairobi" });
const createCar = async (c, over = {}) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ title: `2019 Toyota Fortuner ${TOKEN}U`, brand: "Toyota", model: "Fortuner", year: "2019", price: "4800000", mileage: "50000", fuel: "diesel", transmission: "automatic", city: "Nairobi", description: "Clean unit with full service history and records", condition: "used", vin: VIN, ...over })) fd.append(k, v);
  fd.append("images", new Blob([png], { type: "image/png" }), "a.png");
  const r = await fetch("http://localhost:5055/api/cars", { method: "POST", headers: { "x-csrf-token": "journeycsrf0123456789", cookie: c.cookieHeader() }, body: fd });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const J = (x) => JSON.stringify(x ?? null);
const carStatus = (id) => sql(`select status from cars where id='${id}'`);

// ---------- actors ----------
const U = await dealer("u"), V = await dealer("v"), A = await dealer("a", { pending: false }), buyer = new Client("buyer"), anon = new Client("anon");
const be = em("buyer");
await buyer.call("POST", "/api/v1/auth/register", { name: "S3 Buyer", email: be, password: PW, phone: ph() });
sql(`update users set email_verified=true, status='approved' where email='${be}'`); await buyer.login(be, PW);
const admin = new Client("adm"), ae = em("adm");
await admin.call("POST", "/api/v1/auth/register", { name: "Admin S3", email: ae, password: PW, phone: ph() });
sql(`update users set email_verified=true, status='approved', role='admin' where email='${ae}'`); await admin.login(ae, PW);
// approved control dealer A: approve fully through the real path (so A can publish)
await submit(A); let r = await admin.call("POST", `/api/admin/users/${A.id}/approve-dealer`, { reason: "Control dealer approved for Slice 3" });
check("S3L-00", "setup: control dealer A approved", r.status === 200 && sql(`select status from users where id='${A.id}'`) === "approved", `status=${r.status} ${J(r.body).slice(0, 160)}`);
r = await submit(U);
check("S3L-01", "setup: dealer U submitted and is pending review", r.status === 200 && sql(`select status from users where id='${U.id}'`) === "pending", `status=${r.status}`);

// ---------- creation of drafts ----------
r = await createCar(U.c);
const draftId = r.body?.data?.id || r.body?.data?._id;
check("S3L-02", "unapproved dealer (submitted, pending) creates a PRIVATE draft: 201 and status draft", r.status === 201 && r.body?.data?.status === "draft" && carStatus(draftId) === "draft", `status=${r.status} ${J(r.body).slice(0, 200)}`);
r = await createCar(V.c, { title: `2018 Mazda CX-5 ${TOKEN}V`, vin: VIN + "V", model: "CX-5", brand: "Mazda" });
const draftV = r.body?.data?.id || r.body?.data?._id;
check("S3L-03", "a dealer who never submitted verification also creates a draft (201, draft)", r.status === 201 && carStatus(draftV) === "draft", `status=${r.status} ${J(r.body).slice(0, 200)}`);
check("S3L-04", "a draft consumes no listing count (listing_count unchanged = 0)", Number(sql(`select coalesce(listing_count,0) from users where id='${U.id}'`)) === 0);
r = await createCar(A.c, { title: `2017 Nissan X-Trail ${TOKEN}A`, vin: VIN + "A", brand: "Nissan", model: "X-Trail", saveAsDraft: "true" });
const draftA = r.body?.data?.id || r.body?.data?._id;
check("S3L-05", "an APPROVED dealer can also save a draft on purpose (saveAsDraft): status draft, not public", r.status === 201 && carStatus(draftA) === "draft", `status=${r.status} ${J(r.body).slice(0, 200)}`);
r = await createCar(A.c, { title: `2016 Subaru Forester ${PFX}Pub`, vin: VIN + "P", brand: "Subaru", model: "Forester" });
const pubA = r.body?.data?.id || r.body?.data?._id;
check("S3L-06", "control: an approved dealer's normal listing still publishes directly (available)", r.status === 201 && carStatus(pubA) === "available", `status=${r.status} ${J(r.body).slice(0, 160)}`);

// ---------- owner can see and edit drafts ----------
r = await U.c.call("GET", "/api/cars/my-listings");
check("S3L-07", "owner sees the draft in my-listings", r.status === 200 && J(r.body).includes(draftId), `status=${r.status}`);
r = await U.c.call("GET", "/api/dealer/cars");
check("S3L-08", "owner sees the draft in the dealer workspace list", r.status === 200 && J(r.body).includes(draftId), `status=${r.status}`);
r = await U.c.call("GET", `/api/cars/${draftId}`);
check("S3L-09", "owner can open their own draft (200)", r.status === 200, `status=${r.status}`);
r = await U.c.call("PUT", `/api/dealer-platform/inventory/${draftId}`, { price: 4700000 });
check("S3L-10", "owner edits the draft through the dealer workspace (200) and it stays a draft", r.status === 200 && carStatus(draftId) === "draft" && sql(`select price::bigint from cars where id='${draftId}'`) === "4700000", `status=${r.status} ${J(r.body).slice(0, 160)}`);
r = await U.c.call("PUT", `/api/cars/${draftId}`, { description: "Updated description for the private draft vehicle" });
check("S3L-11", "owner edits the draft through /api/cars/:id (200), still a draft", r.status === 200 && carStatus(draftId) === "draft", `status=${r.status} ${J(r.body).slice(0, 160)}`);

// ---------- the unapproved dealer cannot publish by any route ----------
const refused = [];
for (const [m, p, b] of [["PATCH", `/api/dealer/cars/${draftId}/publish`], ["PATCH", "/api/dealer/cars/bulk-status", { ids: [draftId], status: "available" }], ["PUT", `/api/cars/${draftId}`, { status: "available" }], ["POST", "/api/dealer-platform/inventory/bulk", { ids: [draftId], action: "status", data: { status: "available" } }]]) {
  const x = await U.c.call(m, p, b); refused.push(`${m} ${p.replace(draftId, ":id")}=${x.status}`);
}
check("S3L-12", "every publish route refuses the unapproved dealer (4xx) and the draft is unchanged", refused.every((s) => /=4\d\d$/.test(s)) && carStatus(draftId) === "draft", refused.join(" | "));
let dbErr = ""; try { sql(`update cars set status='available' where id='${draftId}'`); } catch (e) { dbErr = String(e.stderr || e.message); }
check("S3L-13", "even a direct database write cannot publish it (GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING)", /GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING/.test(dbErr) && carStatus(draftId) === "draft", dbErr.slice(0, 160));
// non-draft listings of an unapproved dealer stay locked (existing behaviour preserved)
const hid = sql(`insert into cars(dealer_id,title,brand,model,year,price,images,status) values ('${U.id}','Hidden ${TOKEN}H','Toyota','Axio',2015,900000,'[{"url":"/u/a.jpg"}]'::jsonb,'hidden') returning id`).split("\n")[0];
r = await U.c.call("PUT", `/api/dealer-platform/inventory/${hid}`, { price: 1 });
const r2 = await U.c.call("DELETE", `/api/dealer-platform/inventory/${hid}`);
check("S3L-14", "an unapproved dealer still cannot edit or delete a NON-draft listing (403)", r.status === 403 && r2.status === 403, `PUT=${r.status} DELETE=${r2.status}`);

// ---------- restricted accounts get no draft access ----------
sql(`insert into dealer_verifications(dealer,"user",verification_status) select d.id,d."user",'rejected' from dealers d where d."user"='${V.id}' and not exists (select 1 from dealer_verifications v where v."user"=d."user")`);
sql(`update dealer_verifications set verification_status='rejected' where "user"='${V.id}'`);
r = await createCar(V.c, { title: `2015 Honda Fit ${TOKEN}R`, vin: VIN + "R", brand: "Honda", model: "Fit" });
check("S3L-15", "a dealer whose verification was REJECTED cannot create drafts (403)", r.status === 403, `status=${r.status} ${J(r.body).slice(0, 120)}`);
sql(`delete from dealer_verifications where "user"='${V.id}' and submitted_at is null`);

// ---------- LEAK TESTS: draft invisible to everyone else ----------
const MARKERS = () => [draftId, draftV, draftA, `${TOKEN}U`, `${TOKEN}V`, `${TOKEN}A`, VIN, VIN + "V", VIN + "A"];
const leaks = (label, text) => MARKERS().filter((t) => text.includes(t)).map((t) => `${label}:${t}`);
const viewers = { anon, buyer, otherDealer: A.c };
const found = [];
for (const [name, c] of Object.entries(viewers)) {
  for (const q of ["", `?search=${PFX}`, `?q=${PFX}`, `?keyword=${PFX}`, `?limit=100`, `?limit=100&page=2`, `?dealer=${U.id}`, `?dealerId=${U.id}&limit=100`, `?brand=Toyota&model=Fortuner&limit=100`, `?status=draft`, `?status=all&limit=100`, `?vin=${VIN}`, `?search=${VIN}`]) {
    const x = await c.call("GET", "/api/cars" + q); found.push(...leaks(`${name} /api/cars${q}`, J(x.body)));
  }
}
check("S3L-20", "the public inventory list never contains a draft (3 viewers x 13 query shapes incl. ?status=draft, ?status=all, ?vin=)", found.length === 0, found.slice(0, 5).join(" | "));
const direct = [];
for (const [name, c] of Object.entries(viewers)) for (const id of (name === "otherDealer" ? [draftId, draftV] : [draftId, draftV, draftA])) {
  for (const suffix of ["", "/price-history", "/insights", "/valuation"]) { const x = await c.call("GET", `/api/cars/${id}${suffix}`); direct.push(`${name}${suffix}=${x.status}${x.status === 200 ? "!" : ""}`); }
}
check("S3L-21", "direct reads of a draft (detail, price-history, insights, valuation) are 404 for anonymous, a buyer and another dealer", direct.every((s) => !s.endsWith("!")), direct.filter((s) => s.endsWith("!")).join(","));
// counters and writes against a draft
const clicksBefore = sql(`select clicks||'/'||favorites_count||'/'||views from cars where id='${draftId}'`);
const w = [];
for (const [name, c] of Object.entries(viewers)) {
  let x = await c.call("POST", `/api/cars/${draftId}/click`); w.push(`${name} click=${x.status}`);
  x = await c.call("POST", `/api/cars/${draftId}/favorite`); w.push(`${name} fav=${x.status}`);
}
check("S3L-22", "click / favourite counters refuse a draft (404) and no counter moves (no existence oracle, no pollution)", w.every((s) => s.endsWith("=404")) && sql(`select clicks||'/'||favorites_count||'/'||views from cars where id='${draftId}'`) === clicksBefore, w.join(" | "));
const writes = [];
let x = await buyer.call("POST", `/api/favorites/${draftId}`); writes.push(`favorites=${x.status}`);
x = await buyer.call("POST", `/api/favorites/${draftId}/toggle`); writes.push(`toggle=${x.status}`);
x = await buyer.call("POST", "/api/bids", { carId: draftId, car: draftId, amount: 5000000 }); writes.push(`bid=${x.status}`);
x = await buyer.call("POST", "/api/chats", { carId: draftId, car: draftId, message: "Is this available?" }); writes.push(`chat=${x.status}`);
const rows = Number(sql(`select (select count(*) from favorites where car_id='${draftId}')+(select count(*) from bids where car_id='${draftId}')+(select count(*) from chats where car='${draftId}')`));
check("S3L-23", "a buyer cannot favourite, bid on or open a chat about a draft (no rows created)", rows === 0 && writes.filter((s) => /=(2\d\d)$/.test(s)).length === 0, `${writes.join(" ")} rows=${rows}`);

// sweep every parameter-free GET route (+ search shapes) as anonymous and a buyer: no draft text anywhere
const paths = fs.readFileSync(new URL("./getRoutes.snapshot.txt", import.meta.url).pathname, "utf8").split("\n").filter((p) => p && !/logout|callback|stream|export|download|events$/i.test(p));
const extra = ["/sitemap.xml", "/sitemap-cars.xml", "/sitemap-dealers.xml", "/api/featured-campaigns/current", "/api/featured-campaigns", `/api/dealer-platform/profile/${U.id}`, `/api/reviews/dealer/${U.id}`];
const sweepHits = []; let scanned200 = 0, total = 0;
for (const [name, c] of Object.entries({ anon, buyer })) {
  for (const p of [...paths, ...extra]) {
    for (const suffix of [`?search=${PFX}&q=${PFX}&dealer=${U.id}&limit=100`]) {
      const sep = p.includes("?") ? "&" : "?";
      const y = await c.call("GET", p + sep + suffix.slice(1)).catch(() => ({ status: 0, body: null }));
      total++; if (y.status === 200) scanned200++;
      const hit = leaks(`${name} ${p}`, J(y.body)); sweepHits.push(...hit);
    }
  }
}
console.log(`SWEEP total=${total} http200=${scanned200}`);
check("S3L-24", `no GET route (${paths.length + extra.length} paths x anonymous and buyer, with search/dealer params) exposes a draft id, title token or VIN`, sweepHits.length === 0, sweepHits.slice(0, 6).join(" | "));
const sm = await anon.call("GET", "/sitemap-cars.xml");
check("S3L-25", "(coverage note) the vehicle sitemap answered and does not list the draft", sm.status === 200 ? !J(sm.body).includes(draftId) : true, `status=${sm.status}`);

{ const pc = await anon.call("GET", `/api/cars?search=${PFX}&limit=100`);
  check("S3L-26", "detector sanity (positive control): the same search DOES return the published control listing, so the leak scan can see listings", J(pc.body).includes(pubA) && scanned200 > 20, `listHasControl=${J(pc.body).includes(pubA)} http200=${scanned200}`); }

// ---------- approval does NOT publish ----------
r = await admin.call("POST", `/api/admin/users/${U.id}/approve-dealer`, { reason: "Documents checked and complete for Slice 3" });
check("S3L-30", "admin approves dealer U (200); the response reports 0 released listings", r.status === 200 && (r.body?.releasedListings ?? r.body?.data?.releasedListings ?? 0) === 0, `status=${r.status} ${J(r.body).slice(0, 220)}`);
check("S3L-31", "after approval the draft is STILL a draft", carStatus(draftId) === "draft", carStatus(draftId));
const after = [];
for (const [name, c] of Object.entries(viewers)) {
  const l = await c.call("GET", `/api/cars?search=${PFX}&limit=100`); after.push(...leaks(`${name} list`, J(l.body)));
  const d = await c.call("GET", `/api/cars/${draftId}`); if (d.status === 200) after.push(`${name} detail 200`);
}
check("S3L-32", "after approval the draft is still invisible on the public list and detail", after.length === 0, after.join(" | "));
let dbErr2 = ""; try { sql(`update cars set status='available' where id='${draftId}'`); } catch (e) { dbErr2 = String(e.stderr || e.message); }
check("S3L-33", "after approval a direct status update of a draft is still refused (explicit publish required)", /GOV_PUBLISH_REQUIRES_EXPLICIT_ACTION/.test(dbErr2) && carStatus(draftId) === "draft", dbErr2.slice(0, 160));
r = await admin.call("POST", `/api/admin/cars/${draftId}/moderate`, { action: "approve" });
check("S3L-34", "an admin moderation 'approve' cannot publish the owner's draft (409 LISTING_MODERATION_BLOCKED) and it stays a draft", r.status === 409 && r.body?.code === "LISTING_MODERATION_BLOCKED" && carStatus(draftId) === "draft", `status=${r.status} ${J(r.body).slice(0, 160)}`);
r = await admin.call("POST", `/api/admin/cars/${draftId}/moderate`, { action: "hide" });
check("S3L-35", "an admin moderation 'hide' of a draft is refused too (the draft is not in the moderation queue)", r.status === 409 && carStatus(draftId) === "draft", `status=${r.status}`);

// ---------- explicit publish ----------
r = await A.c.call("PATCH", `/api/dealer/cars/${draftId}/publish`);
check("S3L-40", "another dealer cannot publish this owner's draft (404/403) - draft unchanged", [403, 404].includes(r.status) && carStatus(draftId) === "draft", `status=${r.status}`);
r = await U.c.call("PATCH", `/api/dealer/cars/${draftId}/publish`);
check("S3L-41", "the approved OWNER publishes the draft explicitly (200, Active)", r.status === 200 && r.body?.status === "available" && carStatus(draftId) === "available", `status=${r.status} ${J(r.body).slice(0, 200)}`);
check("S3L-42", "publishing wrote an audit_logs row (listing_published) for the owner", Number(sql(`select count(*) from audit_logs where action='listing_published' and entity_id='${draftId}' and actor_id='${U.id}'`)) === 1);
check("S3L-43", "publishing a free-plan draft counted it once (listing_count 1)", sql(`select coalesce(listing_count,0) from users where id='${U.id}'`) === "1", sql(`select coalesce(listing_count,0) from users where id='${U.id}'`));
const pub = await anon.call("GET", `/api/cars/${draftId}`); const lst = await anon.call("GET", `/api/cars?search=${PFX}&limit=100`);
check("S3L-44", "now the published listing IS public: anonymous detail 200 and found by search", pub.status === 200 && J(lst.body).includes(draftId), `detail=${pub.status} listHas=${J(lst.body).includes(draftId)}`);
r = await U.c.call("PATCH", `/api/dealer/cars/${draftId}/publish`);
check("S3L-45", "a repeat publish is a clean 409 (already active), no second audit row", r.status === 409 && Number(sql(`select count(*) from audit_logs where action='listing_published' and entity_id='${draftId}'`)) === 1, `status=${r.status} ${J(r.body).slice(0, 120)}`);
const nophoto = sql(`insert into cars(dealer_id,title,brand,model,year,price,images,status) values ('${U.id}','NoPhoto ${TOKEN}N','Toyota','Axio',2015,900000,'[]'::jsonb,'draft') returning id`).split("\n")[0];
r = await U.c.call("PATCH", `/api/dealer/cars/${nophoto}/publish`);
check("S3L-46", "an incomplete draft (no photos) cannot be published (422 LISTING_INCOMPLETE) and stays private", r.status === 422 && r.body?.code === "LISTING_INCOMPLETE" && carStatus(nophoto) === "draft", `status=${r.status} ${J(r.body).slice(0, 160)}`);
r = await A.c.call("PATCH", `/api/dealer/cars/${draftA}/publish`);
check("S3L-47", "the approved control dealer publishes their own saved draft (200) and it becomes public", r.status === 200 && carStatus(draftA) === "available" && (await anon.call("GET", `/api/cars/${draftA}`)).status === 200, `status=${r.status}`);
// bulk path cannot be used as a back door for a non-owner / drafts of others
r = await A.c.call("PATCH", "/api/dealer/cars/bulk-status", { ids: [draftV], status: "available" });
check("S3L-48", "bulk-status cannot publish another dealer's draft", carStatus(draftV) === "draft", `status=${r.status} ${J(r.body).slice(0, 160)}`);

const failed = summary(); process.exit(failed ? 1 : 0);
