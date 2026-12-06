import { Client, sql, seedStaff, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`.toLowerCase();
const J = (x) => JSON.stringify(x.body).slice(0, 140);
const roles = { sa: "superadmin", ad: "admin", am: "ad_manager", mk: "marketing", mod: "moderator", acc: "accounts", tech: "technical_support", hr: "hr" };
const C = {}; const ids = {};
for (const [k, role] of Object.entries(roles)) { ids[k] = await seedStaff({ email: em(k), name: k, role }); C[k] = new Client(k); await C[k].login(em(k), PW); }
const dealerId = await seedStaff({ email: em("dl"), name: "Dealer", role: "dealer" }); const dl = new Client("dl"); await dl.login(em("dl"), PW);
const otherId = await seedStaff({ email: em("dl2"), name: "Dealer2", role: "dealer" }); const dl2 = new Client("dl2"); await dl2.login(em("dl2"), PW);
const usrId = await seedStaff({ email: em("us"), name: "User", role: "user" }); const us = new Client("us"); await us.login(em("us"), PW);
const anon = new Client("anon");
const addCar = (t, status = "available", owner = dealerId) => sql(`insert into cars(dealer_id,title,brand,model,year,price,mileage,fuel,transmission,condition,description,images,location_city,status,approved,cover_image) values ('${owner}','${t}','Toyota','Prado',2018,5200000,60000,'diesel','automatic','used','desc desc desc desc desc','[{"url":"https://example.test/a.jpg"}]','Nairobi','${status}',true,0) returning id`).split("\n")[0];
const car1 = addCar(`FC1 ${RUN}`), car2 = addCar(`FC2 ${RUN}`), sold = addCar(`FCS ${RUN}`, "sold");
const now = Date.now(), iso = (ms) => new Date(now + ms).toISOString(), H = 3600e3, D = 24 * H;
const A = "/api/admin/featured-campaigns";
sql("delete from featured_vehicle_campaigns");
let r;
console.log("## F1 rights");
for (const k of ["sa", "ad", "am", "mk"]) { r = await C[k].call("GET", A); check(`F1-${k}`, `${roles[k]} can read campaigns`, r.status === 200, `status=${r.status}`); }
for (const k of ["mod", "acc", "tech", "hr"]) { r = await C[k].call("GET", A); check(`F1-${k}-deny`, `${roles[k]} cannot read campaigns`, r.status === 403, `status=${r.status}`); r = await C[k].call("POST", A, { carId: car1, startsAt: iso(-H), endsAt: iso(D) }); check(`F1-${k}-deny-write`, `${roles[k]} cannot create`, r.status === 403, `status=${r.status}`); }
for (const [k, c] of [["dealer", dl], ["user", us], ["anon", anon]]) { r = await c.call("GET", A); check(`F1-${k}-deny`, `${k} cannot read campaigns`, [401, 403].includes(r.status), `status=${r.status}`); r = await c.call("POST", A, { carId: car1, startsAt: iso(-H), endsAt: iso(D) }); check(`F1-${k}-deny-write`, `${k} cannot create`, [401, 403].includes(r.status), `status=${r.status}`); }
console.log("## F2 validation");
const bad = [["bare local time", { startsAt: "2030-01-01T08:00", endsAt: "2030-01-02T08:00" }, 400], ["end before start", { startsAt: iso(D), endsAt: iso(H) }, 400], ["already ended", { startsAt: iso(-2 * D), endsAt: iso(-D) }, 400], [">366 days", { startsAt: iso(H), endsAt: iso(400 * D) }, 400], ["order 0", { startsAt: iso(H), endsAt: iso(D), displayOrder: 0 }, 400], ["order 100", { startsAt: iso(H), endsAt: iso(D), displayOrder: 100 }, 400], ["unknown car", { carId: "00000000-0000-4000-8000-000000000000", startsAt: iso(H), endsAt: iso(D) }, 404], ["sold car", { carId: sold, startsAt: iso(H), endsAt: iso(D) }, 409], ["non-uuid car", { carId: "abc", startsAt: iso(H), endsAt: iso(D) }, 400], ["extra field", { startsAt: iso(H), endsAt: iso(D), paused: true, created_by: "x" }, 400]];
for (const [n, p, code] of bad) { r = await C.mk.call("POST", A, { carId: car1, ...p }); check(`F2-${n}`, `${n} -> ${code}`, r.status === code, `status=${r.status} ${J(r)}`); }
console.log("## F3 lifecycle + public");
r = await C.mk.call("POST", A, { carId: car1, startsAt: iso(-H), endsAt: iso(D), displayOrder: 2 }); const c1 = r.body?.campaign?.id; check("F3-create", "create current campaign", r.status === 201 && r.body.campaign.state === "current", `status=${r.status} ${J(r)}`);
r = await C.am.call("POST", A, { carId: car1, startsAt: iso(H), endsAt: iso(2 * D) }); check("F3-overlap", "overlap for same car -> 409", r.status === 409, `status=${r.status}`);
r = await C.am.call("POST", A, { carId: car2, startsAt: iso(-H), endsAt: iso(D), displayOrder: 1 }); const c2 = r.body?.campaign?.id; check("F3-second", "second campaign", r.status === 201, `status=${r.status}`);
r = await anon.call("GET", "/api/featured-campaigns/current"); check("F3-public", "public lists both, order 1 first", r.status === 200 && JSON.stringify(r.body.carIds) === JSON.stringify([car2, car1]), J(r));
check("F3-public-clean", "public payload exposes only carIds + serverTime", Object.keys(r.body).sort().join() === "carIds,serverTime,success", Object.keys(r.body).join());
r = await C.mk.call("POST", `${A}/${c2}/pause`); check("F3-pause", "pause", r.status === 200 && r.body.campaign.state === "inactive", J(r));
r = await anon.call("GET", "/api/featured-campaigns/current"); check("F3-paused-hidden", "paused vehicle leaves public", !r.body.carIds.includes(car2), J(r));
r = await C.mk.call("POST", `${A}/${c2}/resume`); check("F3-resume", "resume", r.status === 200, `status=${r.status}`);
sql(`update cars set status='hidden' where id='${car2}'`); r = await anon.call("GET", "/api/featured-campaigns/current"); check("F3-sold-hidden", "non-available vehicle leaves public", !r.body.carIds.includes(car2), J(r)); sql(`update cars set status='available' where id='${car2}'`);
sql(`update cars set deleted_at=now() where id='${car2}'`); r = await anon.call("GET", "/api/featured-campaigns/current"); check("F3-deleted-hidden", "soft-deleted vehicle leaves public", !r.body.carIds.includes(car2), J(r)); sql(`update cars set deleted_at=null where id='${car2}'`);
r = await C.mk.call("POST", `${A}/${c1}/end`, {}); check("F3-end-confirm", "end needs confirm", r.status === 400 && r.body.code === "CONFIRMATION_REQUIRED", J(r));
r = await C.mk.call("POST", `${A}/${c1}/end`, { confirm: true }); check("F3-end", "end now", r.status === 200 && r.body.campaign.state === "expired", J(r));
r = await C.mk.call("PUT", `${A}/not-a-uuid`, { displayOrder: 3 }); check("F3-baduuid", "bad id -> 400", r.status === 400, `status=${r.status}`);
r = await C.mk.call("PUT", `${A}/${c2}`, { displayOrder: 5 }); check("F3-update", "update order", r.status === 200 && r.body.campaign.displayOrder === 5, J(r));
r = await C.mk.call("DELETE", `${A}/${c2}`, {}); check("F3-del-confirm", "delete needs confirm", r.status === 400, `status=${r.status}`);
r = await C.mk.call("DELETE", `${A}/${c2}`, { confirm: true }); check("F3-delete", "delete", r.status === 200, `status=${r.status}`);
r = await C.mk.call("GET", `${A}/history`); const acts = (r.body.history || []).map((h) => h.action); check("F3-history", "history has created/paused/resumed/updated/ended/deleted", ["created", "paused", "resumed", "updated", "ended", "deleted"].every((a) => acts.includes(a)), acts.join());
check("F3-history-names","history names the vehicle and the person",(r.body.history||[]).some(h=>h.vehicleTitle&&h.actorName),JSON.stringify((r.body.history||[])[0]).slice(0,160));
check("F3-history-actor", "history rows carry the actor id", (r.body.history || []).every((h) => !!h.actorId), "");
const logs = Number(sql(`select count(*) from audit_logs where action like 'featured_campaign_%' and created_at > now() - interval '10 minutes'`).split("\n")[0] || 0).toString();
check("F3-audit", "every change is also written to the security/audit log", Number(logs) >= 6, `rows=${logs}`);
console.log("## F3b concurrent overlap");
{ const car3 = addCar(`FC3 ${RUN}`); const body3 = { carId: car3, startsAt: iso(-H), endsAt: iso(D) };
  const rs = await Promise.all([C.mk.call("POST", A, body3), C.am.call("POST", A, body3), C.ad.call("POST", A, body3), C.sa.call("POST", A, body3)]);
  const ok = rs.filter((x) => x.status === 201).length, clash = rs.filter((x) => x.status === 409).length;
  check("F3b-race", "4 simultaneous saves for one vehicle: exactly one wins, others 409 (never 500)", ok === 1 && clash === 3, `201=${ok} 409=${clash} other=${rs.map((x) => x.status)}`);
  check("F3b-db", "only one row stored", Number(sql(`select count(*) from featured_vehicle_campaigns where car_id='${car3}'`)) === 1, ""); }
console.log("## F4 per-listing promotion (PATCH /api/cars/:id/promote)");
r = await dl.call("PATCH", `/api/cars/${car1}/promote`, { isPromoted: true }); const own = r.status; const own2 = own; check("F4-owner-self-promote", "a seller cannot self-promote onto the homepage (staff/permission only)", own === 403, `status=${own}`);
r = await dl2.call("PATCH", `/api/cars/${car1}/promote`, { isPromoted: true }); check("F4-other-dealer", "another dealer cannot promote", r.status === 403, `status=${r.status}`);
for (const k of ["mod", "acc", "tech", "hr"]) { r = await C[k].call("PATCH", `/api/cars/${car1}/promote`, { isPromoted: true }); check(`F4-${k}`, `${roles[k]} (no ads permission) cannot promote`, r.status === 403, `status=${r.status}`); }
r = await C.mk.call("PATCH", `/api/cars/${car1}/promote`, { isPromoted: true }); check("F4-mk", "marketing can promote", r.status === 200, `status=${r.status} ${J(r)}`);
check("F4-flag", "flag is stored", sql(`select is_promoted from cars where id='${car1}'`) === "t", "");
r = await anon.call("GET", "/api/cars?featured=true"); const feat = JSON.stringify(r.body); check("F4-public-featured", "featured=true lists the promoted car", feat.includes(car1), `status=${r.status}`);
r = await C.mk.call("PATCH", `/api/cars/${car1}/promote`, { isPromoted: false }); check("F4-unpromote", "unpromote", r.status === 200, `status=${r.status}`);
r = await C.mk.call("PATCH", `/api/cars/${car1}/promote`, { isPromoted: true }); r = await dl.call("PATCH", `/api/cars/${car1}/promote`, { isPromoted: false }); check("F4-owner-unpromote", "owner may take own listing off promotion", r.status === 200, `status=${r.status}`);
r = await dl.call("PATCH", `/api/cars/${car1}/promote`, { coverImage: 0 }); check("F4-owner-cover", "owner may still choose own cover image", r.status === 200, `status=${r.status}`);
r = await dl2.call("PATCH", `/api/cars/${car1}/promote`, { coverImage: 1 }); check("F4-other-cover", "other dealer cannot change cover", r.status === 403, `status=${r.status}`);
check("F4-audit", "promotion changes are audit-logged", Number(sql(`select count(*) from audit_logs where action like '%promot%' and created_at > now() - interval '10 minutes'`)) >= 2, "");
r = await dl.call("PUT", `/api/cars/${car1}`, { isPromoted: true }); check("F4-edit-bypass", "listing edit cannot set isPromoted", r.status >= 400, `status=${r.status}`);
summary();
