// Seeds a DISPOSABLE stack for core.e2e.cjs. Prints credentials as JSON.
import { Client, sql, seedStaff, PW } from "../lib.mjs";
const RUN = Date.now().toString(36); const em = (t) => `${t}-${RUN}@example.test`.toLowerCase(); const ph = () => "07" + Math.floor(10000000 + Math.random() * 89999999); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
sql(`insert into system_settings(key,value,description) values ('onboarding_policy','${JSON.stringify({ revision: 1, privateSellerRegistration: "enabled", privateSellerApprovalMode: "disabled", privateSellerPackageMode: "free", dealerOnboardingMode: "self_onboarding", listingModeration: "auto_publish", dealerDecisionAuthority: "admins", listingDecisionAuthority: "admins" })}'::jsonb,'e2e') on conflict(key) do update set value=excluded.value`);
await seedStaff({ email: em("admin"), name: "Admin One", role: "admin" }); await seedStaff({ email: em("sa"), name: "Super Admin", role: "superadmin" });
const reg = (c, b) => c.call("POST", "/api/v1/auth/register", b);
const out = { run: RUN, pw: PW, admin: em("admin"), sa: em("sa"), runTag: RUN };
const person = async (tag) => { const c = new Client(tag), e = em(tag); await reg(c, { name: `Person ${tag}`, email: e, password: PW, phone: ph() }); sql(`update users set email_verified=true where email='${e}'`); await wait(5700); await c.login(e, PW); return { c, e }; };
const g = await person("gowner"); const pr = await g.c.call("POST", "/api/v1/inspection-marketplace/providers/register", { companyName: `E2E Garage ${RUN}`, businessType: "garage_business", phone: ph(), country: "Kenya", county: "Nairobi", town: "Nairobi", address: "Kenyatta Ave", latitude: -1.28, longitude: 36.82 });
out.garageOwner = g.e; out.garageName = `E2E Garage ${RUN}`; out.garageId = pr.body?.data;
const r = await person("recipient"); out.recipient = r.e;
const d = new Client("dealer"), de = em("dealer"); await reg(d, { name: "Dealer Dee", email: de, password: PW, phone: ph(), role: "dealer", businessName: `E2E Motors ${RUN}`, location: "Nairobi" }); sql(`update users set email_verified=true where email='${de}'`); await wait(5700); await d.login(de, PW); await d.call("POST", "/api/verification/submit", { documents: {} });
out.dealer = de; out.dealerName = `E2E Motors ${RUN}`; out.dealerId = sql(`select id from users where email='${de}'`);
out.dealerCar = sql(`insert into cars(dealer_id,title,brand,model,year,price,mileage,fuel,transmission,condition,description,images,location_city,status,approved,cover_image) values ('${out.dealerId}','E2E Prado','Toyota','Prado',2018,5200000,60000,'diesel','automatic','used','desc desc desc desc desc','[{"url":"https://example.test/a.jpg"}]'::jsonb,'Nairobi','available',true,0) returning id`).split("\n")[0];
console.log(JSON.stringify(out));
