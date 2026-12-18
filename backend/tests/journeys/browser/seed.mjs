import { Client, sql, seedStaff, PW } from "../lib.mjs";
const RUN = Date.now().toString(36); const em = (t) => `${t}-${RUN}@example.test`;
const phone = () => "07" + String(Math.floor(10000000 + Math.random() * 89999999));
const reg = (c, b) => c.call("POST", "/api/v1/auth/register", b);
sql(`insert into system_settings(key,value,description) values ('onboarding_policy','${JSON.stringify({ revision: 1, privateSellerRegistration: "enabled", privateSellerApprovalMode: "disabled", privateSellerPackageMode: "free", dealerOnboardingMode: "self_onboarding", listingModeration: "auto_publish", dealerDecisionAuthority: "admins", listingDecisionAuthority: "admins" })}'::jsonb,'browser') on conflict(key) do update set value=excluded.value`);
await seedStaff({ email: em("sa"), name: "Super Admin", role: "superadmin" });
await seedStaff({ email: em("admin"), name: "Admin One", role: "admin" });
const out = { sa: em("sa"), admin: em("admin"), pw: PW, names: {} };
for (const tag of ["bpend", "bnew", "brej"]) {
  const c = new Client(tag); const email = em(tag); const businessName = `${tag} Motors ${RUN}`;
  const r = await reg(c, { name: `Dealer ${tag}`, email, password: PW, phone: phone(), role: "dealer", businessName, location: "Nairobi" });
  if (r.status !== 201) throw new Error(`register ${tag} ${r.status}`);
  sql(`update users set email_verified=true where email='${email}'`);
  if (tag !== "bnew") { await new Promise((x) => setTimeout(x, 300)); await c.login(email, PW); const s = await c.call("POST", "/api/verification/submit", { documents: {} }); if (s.status !== 200) throw new Error("submit " + s.status); }
  out.names[tag] = businessName;
}
const g = new Client("garage"); const ge = em("garage"); await reg(g, { name: "Owner garage", email: ge, password: PW, phone: phone() }); sql(`update users set email_verified=true where email='${ge}'`); await new Promise((x) => setTimeout(x, 300)); await g.login(ge, PW);
const pr = await g.call("POST", "/api/v1/inspection-marketplace/providers/register", { companyName: `Browser Garage ${RUN}`, businessType: "garage_business", phone: phone(), country: "Kenya", county: "Nairobi", town: "Nairobi", address: "Kenyatta Ave", latitude: -1.28, longitude: 36.82 });
out.garageStatus = pr.status; out.names.garage = `Browser Garage ${RUN}`;
console.log(JSON.stringify(out));
