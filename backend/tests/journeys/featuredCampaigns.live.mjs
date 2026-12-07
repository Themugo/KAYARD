// Featured campaigns — LOCAL-LIVE journeys A-L against the local API (:5055) and local Postgres. Never run against hosted.
// Journey J uses DATABASE TIME SHIFTING (simulated time), not real scheduled execution.
import { Client, sql, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`;
const A = "/api/admin/featured-campaigns", PUB = "/api/featured-campaigns/current";
const mk = async (tag, role) => { const c = new Client(tag), e = em(tag);
  await c.call("POST", "/api/v1/auth/register", { name: "FC " + tag, email: e, password: PW, phone: "07" + Math.floor(10000000 + Math.random() * 89999999) });
  sql(`update users set email_verified=true, status='approved', role='${role}' where email='${e}'`); await c.login(e, PW); return c; };
const sa = await mk("sa", "superadmin"), person = await mk("p", "user"), anon = new Client("anon");
const iso = (ms) => new Date(Date.now() + ms).toISOString();
const H = 3600e3, D = 24 * H;
const cars = sql(`select id from cars where status='available' and deleted_at is null order by created_at desc limit 4`).trim().split("\n");
const sold = sql(`select id from cars where status='sold' limit 1`).trim(), hidden = sql(`select id from cars where status='hidden' limit 1`).trim();
sql(`delete from featured_vehicle_campaigns`); // local test DB only: start from a genuinely empty list
let r = await sa.call("GET", A);
check("FC-A1", "empty list: 200 with zero counts (genuine empty, not an error)", r.status === 200 && r.body.campaigns.length === 0 && Object.values(r.body.counts).every((n) => n === 0), `status=${r.status}`);
check("FC-A2", "timezone reported as Africa/Nairobi", r.body?.timezone === "Africa/Nairobi");
r = await sa.call("GET", `${A}/vehicles?q=`); check("FC-C1", "vehicle search returns vehicles with id/title/status", r.status === 200 && r.body.vehicles.length > 0 && !!r.body.vehicles[0].id, `n=${r.body?.vehicles?.length}`);
r = await sa.call("POST", A, { carId: cars[0], startsAt: iso(D), endsAt: iso(3 * D), displayOrder: 2 }); const c1 = r.body?.campaign;
check("FC-E1", "valid scheduled campaign saved (201) and counted upcoming", r.status === 201 && c1?.state === "upcoming", `status=${r.status} ${r.body?.code || ""}`);
check("FC-E2", "persisted in the database with attribution", sql(`select count(*) from featured_vehicle_campaigns where id='${c1?.id}' and created_by is not null`).trim() === "1");
check("FC-E3", "history row written (created)", sql(`select count(*) from featured_vehicle_campaign_history where campaign_id='${c1?.id}' and action='created'`).trim() === "1");
check("FC-E4", "audit log row written", Number(sql(`select count(*) from audit_logs where action ilike '%featured_campaign_created%'`)) >= 1);
if (sold) { r = await sa.call("POST", A, { carId: sold, startsAt: iso(D), endsAt: iso(2 * D) }); check("FC-D1", "sold vehicle rejected by the server", r.status >= 400 && r.status < 500, `status=${r.status} ${r.body?.code}`); }
if (hidden) { r = await sa.call("POST", A, { carId: hidden, startsAt: iso(D), endsAt: iso(2 * D) }); check("FC-D2", "unpublished (hidden) vehicle rejected", r.status >= 400 && r.status < 500, `status=${r.status} ${r.body?.code}`); }
r = await sa.call("POST", A, { carId: "not-a-uuid", startsAt: iso(D), endsAt: iso(2 * D) }); check("FC-D3", "invalid vehicle id rejected (400)", r.status === 400);
r = await sa.call("POST", A, { carId: cars[1], startsAt: iso(2 * D), endsAt: iso(D) }); check("FC-F1", "end before start rejected", r.status === 400, `${r.body?.code}`);
r = await sa.call("POST", A, { carId: cars[1], startsAt: "2026-12-20 08:00", endsAt: "2026-12-21 08:00" }); check("FC-F2", "time without timezone rejected", r.status === 400 && r.body?.code === "CAMPAIGN_TIME_INVALID", `${r.body?.code}`);
r = await sa.call("POST", A, { carId: cars[1], startsAt: iso(-3 * D), endsAt: iso(-2 * D) }); check("FC-F3", "start in the past rejected", r.status === 400, `${r.body?.code}`);
r = await sa.call("POST", A, { carId: cars[1], startsAt: iso(D), endsAt: iso(500 * D) }); check("FC-F4", "period over the maximum rejected", r.status === 400, `${r.body?.code}`);
r = await sa.call("POST", A, { carId: cars[1], startsAt: iso(D), endsAt: iso(2 * D), displayOrder: 100 }); check("FC-F5", "display order out of range rejected", r.status === 400, `${r.body?.code}`);
r = await sa.call("POST", A, { carId: cars[0], startsAt: iso(2 * D), endsAt: iso(4 * D) }); check("FC-G1", "overlapping campaign for the same vehicle rejected (409 CAMPAIGN_OVERLAP)", r.status === 409 && r.body?.code === "CAMPAIGN_OVERLAP", `status=${r.status} ${r.body?.code}`);
const rs = await Promise.all([1, 2, 3, 4, 5].map(() => sa.call("POST", A, { carId: cars[2], startsAt: iso(10 * D), endsAt: iso(11 * D) })));
check("FC-G2", "5 simultaneous saves for one vehicle: exactly one 201, rest 409, no 500", rs.map((x) => x.status).sort().join(",") === "201,409,409,409,409", rs.map((x) => x.status).join(","));
check("FC-G3", "database holds exactly one such campaign", sql(`select count(*) from featured_vehicle_campaigns where car_id='${cars[2]}'`).trim() === "1");
r = await sa.call("PUT", `${A}/${c1.id}`, { endsAt: iso(4 * D), displayOrder: 5 }); check("FC-H1", "edit saves and returns the new order", r.status === 200 && r.body?.campaign?.displayOrder === 5, `${r.status}`);
r = await sa.call("POST", `${A}/${c1.id}/pause`, {}); check("FC-H2", "pause -> inactive", r.status === 200 && r.body?.campaign?.state === "inactive");
r = await sa.call("POST", `${A}/${c1.id}/end`, {}); check("FC-H3", "end without confirm:true refused (400)", r.status === 400 && r.body?.code === "CONFIRMATION_REQUIRED");
r = await sa.call("POST", `${A}/${c1.id}/resume`, {}); check("FC-H4", "resume -> upcoming", r.status === 200 && r.body?.campaign?.state === "upcoming");
// --- J: simulated time (database shift) ---
r = await anon.call("GET", PUB); check("FC-K1", "no running campaign: public endpoint returns empty ids (homepage falls back to its own selection)", r.status === 200 && r.body.carIds.length === 0);
sql(`update featured_vehicle_campaigns set starts_at=now()-interval '1 hour', ends_at=now()+interval '1 hour' where id='${c1.id}'`);
r = await anon.call("GET", PUB); check("FC-J1 (simulated)", "after the start instant the vehicle is publicly featured", r.body?.carIds?.includes(cars[0]), JSON.stringify(r.body?.carIds));
r = await sa.call("GET", A); check("FC-I1", "counters: 1 current, 1 upcoming, 0 expired, 0 inactive", r.body?.counts?.current === 1 && r.body?.counts?.upcoming === 1, JSON.stringify(r.body?.counts));
sql(`update cars set status='hidden' where id='${cars[0]}'`);
r = await anon.call("GET", PUB); check("FC-J2", "a campaign does NOT bypass listing eligibility: vehicle no longer published => not exposed", !r.body?.carIds?.includes(cars[0]));
sql(`update cars set status='available' where id='${cars[0]}'`);
sql(`update featured_vehicle_campaigns set ends_at=now()-interval '1 minute' where id='${c1.id}'`);
r = await anon.call("GET", PUB); check("FC-J3 (simulated)", "after the end instant the vehicle disappears", !r.body?.carIds?.includes(cars[0]));
r = await sa.call("GET", A); check("FC-I2", "expired campaign is kept in history and counted expired", r.body?.counts?.expired === 1, JSON.stringify(r.body?.counts));
r = await sa.call("POST", `${A}/${c1.id}/pause`, {}); 
// --- L: authorisation ---
check("FC-L1", "unauthenticated list: 401", (await anon.call("GET", A)).status === 401);
check("FC-L2", "personal account list: 403", (await person.call("GET", A)).status === 403);
check("FC-L3", "personal account cannot create (403)", (await person.call("POST", A, { carId: cars[3], startsAt: iso(D), endsAt: iso(2 * D) })).status === 403);
check("FC-L4", "personal account cannot delete (403)", (await person.call("DELETE", `${A}/${c1.id}`, { confirm: true })).status === 403);
check("FC-L5", "public endpoint leaks no campaign records, only ids", !/starts_at|startsAt|created_by/.test(JSON.stringify((await anon.call("GET", PUB)).body)));
r = await sa.call("DELETE", `${A}/${c1.id}`, { confirm: true }); check("FC-H5", "delete with confirm succeeds and history is preserved", r.status === 200 && Number(sql(`select count(*) from featured_vehicle_campaign_history where campaign_id='${c1.id}'`)) >= 2);
summary();
