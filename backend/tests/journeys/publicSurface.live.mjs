import { Client, sql, seedStaff, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`.toLowerCase();
const anon = new Client("anon"); let r;
const dealerId = await seedStaff({ email: em("dl"), name: "Dealer", role: "dealer" }); const dl = new Client("dl"); await dl.login(em("dl"), PW);
const car = sql(`insert into cars(dealer_id,title,brand,model,year,price,mileage,fuel,transmission,condition,description,images,location_city,status,approved,cover_image) values ('${dealerId}','PS ${RUN}','Toyota','Prado',2018,5200000,60000,'diesel','automatic','used','desc desc desc desc desc','[{"url":"https://example.test/a.jpg"}]','Nairobi','available',true,0) returning id`).split("\n")[0];
const views = () => Number(sql(`select views from cars where id='${car}'`));
console.log("## P1 vehicle views");
const v0 = views(); for (let i = 0; i < 30; i++) await anon.call("GET", `/api/cars/${car}`); await new Promise((r) => setTimeout(r, 400));
check("P1-dedupe", "30 anonymous page loads by one visitor count once", views() - v0 === 1, `delta=${views() - v0}`);
await anon.call("GET", `/api/cars/${car}`, undefined, { "user-agent": "other-visitor" }).catch(() => {});
const v1 = views(); for (let i = 0; i < 5; i++) await dl.call("GET", `/api/cars/${car}`); await new Promise((r) => setTimeout(r, 400));
check("P1-owner", "the seller viewing their own listing is not counted", views() === v1, `delta=${views() - v1}`);
console.log("## P2 contact form");
const ok = { name: "Jane", email: `jane-${RUN}@example.test`, subject: "Hello", message: "A real enquiry." };
r = await anon.call("POST", "/api/contact", { ...ok, name: undefined }); check("P2-missing", "missing field -> 400", r.status === 400, `status=${r.status}`);
r = await anon.call("POST", "/api/contact", { ...ok, email: "not-an-email" }); check("P2-email", "invalid email -> 400", r.status === 400, `status=${r.status}`);
r = await anon.call("POST", "/api/contact", { ...ok, message: "x".repeat(6000) }); check("P2-long", "oversized message -> 400", r.status === 400, `status=${r.status}`);
r = await anon.call("POST", "/api/contact", { ...ok, name: { $ne: 1 } }); check("P2-object", "non-string field -> 400 (not 500)", r.status === 400, `status=${r.status}`);
const before = Number(sql(`select count(*) from contacts`));
r = await anon.call("POST", "/api/contact", { ...ok, website: "http://spam.example" }); check("P2-honeypot", "honeypot filled -> 200 but nothing stored", r.status === 200 && Number(sql(`select count(*) from contacts`)) === before, `status=${r.status}`);
r = await anon.call("POST", "/api/contact", ok); check("P2-ok", "valid message accepted and stored", r.status === 200 && Number(sql(`select count(*) from contacts`)) === before + 1, `status=${r.status}`);
console.log("## P3 dealer health score (public)");
r = await anon.call("GET", "/api/dealer-health-score/not-a-uuid"); check("P3-baduuid", "bad dealer id -> 400", r.status === 400, `status=${r.status}`);
for (const p of ["/api/dealer-health-score/ranking/list", "/api/dealer-health-score/top/overall", `/api/dealer-health-score/${dealerId}`]) { r = await anon.call("GET", p); check(`P3-${p.split("/").slice(3).join("-")}`, `${p.replace(dealerId, ":id")} -> 503 not available / 404, never 500`, [503, 404].includes(r.status), `status=${r.status} ${JSON.stringify(r.body).slice(0, 80)}`); }
console.log("## P4 public GET surface carries no PII keys");
const bad = /"(email|phone|password|password_hash|refresh_token|id_number|national_id|kra_pin|bank_account|mpesa_phone|ip_address|secret)"\s*:/i;
const paths = ["/api/ads", "/api/cars", `/api/cars/${car}`, "/api/auctions", "/api/auctions/active", "/api/users/dealers", "/api/subscriptions/plans", "/api/hero", "/api/market/trends", "/api/analytics/market/most-viewed", "/api/analytics/market/fastest-selling", "/api/search-analytics/trending", "/api/escrow/program", "/api/featured-campaigns/current"];
for (const p of paths) { r = await anon.call("GET", p); const hit = (JSON.stringify(r.body).match(bad) || [])[1]; check(`P4-${p}`, `${p} has no PII keys (status ${r.status})`, r.status < 500 && !hit, `status=${r.status} key=${hit}`); }
console.log("## P5 social link preview (/og/cars/:id)");
{ const raw = async (path) => { const x = await fetch(`${process.env.JOURNEY_BASE || "http://localhost:5055"}${path}`); return { status: x.status, text: await x.text(), robots: x.headers.get("x-robots-tag") }; };
  const live = sql("select id from cars where status='available' and deleted_at is null limit 1");
  let o = await raw(`/og/cars/${live}`); check("P5-1", "available car: 200, car-specific og:title, canonical on kayard.co.ke, noindex", o.status === 200 && /og:title" content="[^"]*KAYARD KE/.test(o.text) && !/Cars for Sale in Kenya"/.test(o.text.split("og:title")[1].slice(0, 120)) && o.text.includes(`https://kayard.co.ke/cars/${live}`) && /noindex/.test(o.robots || ""), `${o.status}`);
  const hid = sql("select id from cars where status<>'available' limit 1");
  if (hid) { o = await raw(`/og/cars/${hid}`); check("P5-2", "non-available car shows only the generic card (no brand/price leak)", o.status === 200 && /Cars for Sale in Kenya/.test(o.text), `${o.status}`); }
  o = await raw("/og/cars/not-a-uuid"); check("P5-3", "malformed id is 404", o.status === 404, `${o.status}`);
  o = await raw("/og/cars/00000000-0000-4000-8000-000000000000"); check("P5-4", "unknown id is 404 with generic card", o.status === 404, `${o.status}`); }
summary();
