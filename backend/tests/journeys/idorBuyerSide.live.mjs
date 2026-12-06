// Launch audit: horizontal access (IDOR) on buyer-side resources. User B (and a dealer) must not read or change user A's chats, escrows, notifications, saved searches.
import { Client, sql, seedStaff, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`.toLowerCase();
const J = (x) => JSON.stringify(x.body).slice(0, 120);
const ids = {}, C = {};
for (const k of ["a", "b", "c", "dl"]) { ids[k] = await seedStaff({ email: em(k), name: k, role: k === "dl" ? "dealer" : "user" }); C[k] = new Client(k); await C[k].login(em(k), PW); }
const car = sql(`insert into cars(dealer_id,title,brand,model,year,price,mileage,fuel,transmission,condition,description,images,location_city,status,approved,cover_image) values ('${ids.dl}','ID ${RUN}','Toyota','Prado',2018,5200000,60000,'diesel','automatic','used','desc desc desc desc desc','[{"url":"https://example.test/a.jpg"}]','Nairobi','available',true,0) returning id`).split("\n")[0];
const anon = new Client("anon"); let r;
const deny = (r) => [401, 403, 404].includes(r.status);
console.log("## I1 chats");
r = await C.a.call("POST", "/api/chat", { recipientId: ids.dl, carId: car, message: "hello dealer" }); const chat = r.body?.chat?.id || r.body?.data?.id || r.body?.id || r.body?.chatId;
check("I1-setup", "A starts a chat with the dealer", r.status < 300 && !!chat, `status=${r.status} ${J(r)}`);
for (const [m, p, b] of [["GET", `/api/chat/${chat}/messages`], ["POST", `/api/chat/${chat}/seen`, {}], ["DELETE", `/api/chat/${chat}`]]) { r = await C.b.call(m, p, b); check(`I1-${m}`, `stranger B cannot ${m} A's chat`, deny(r), `status=${r.status} ${J(r)}`); r = await anon.call(m, p, b); check(`I1-${m}-anon`, `anonymous cannot ${m} chat`, [401, 403].includes(r.status), `status=${r.status}`); }
r = await C.dl.call("GET", `/api/chat/${chat}/messages`); check("I1-participant", "the dealer (participant) can read it", r.status === 200, `status=${r.status}`);
r = await C.b.call("GET", "/api/chat"); check("I1-list", "B's chat list does not contain A's chat", !JSON.stringify(r.body).includes(chat), "");
console.log("## I2 escrows");
const esc = sql(`insert into escrows(buyer,seller,amount,status,car) values ('${ids.a}','${ids.dl}',100000,'pending','${car}') returning id`).split("\n")[0];
for (const p of [`/api/escrow/${esc}`, `/api/escrow/${esc}/state`]) { r = await C.b.call("GET", p); check(`I2-${p.split("/").pop()}-B`, `stranger cannot read ${p.replace(esc, ":id")}`, deny(r), `status=${r.status} ${J(r)}`); r = await C.c.call("GET", p); check(`I2-${p.split("/").pop()}-C`, `second stranger cannot read ${p.replace(esc, ":id")}`, deny(r), `status=${r.status}`); }
r = await C.a.call("GET", `/api/escrow/${esc}`); check("I2-owner", "buyer can read own escrow", r.status === 200, `status=${r.status}`);
r = await C.dl.call("GET", `/api/escrow/${esc}`); check("I2-seller", "the seller on the escrow can read it", r.status === 200, `status=${r.status}`);
r = await C.b.call("GET", "/api/escrow/my"); check("I2-my", "B's escrow list excludes A's", !JSON.stringify(r.body).includes(esc), "");
r = await C.b.call("GET", `/api/escrow/operations/case/${esc}`); check("I2-ops", "plain user cannot open the operations case view", deny(r), `status=${r.status}`);
console.log("## I3 notifications");
const n = sql(`insert into notifications(user_id,type,title,message) values ('${ids.a}','system','Private ${RUN}','for A only') returning id`).split("\n")[0];
r = await C.b.call("POST", `/api/notifications/${n}/read`, {}); const stillUnread = sql(`select read from notifications where id='${n}'`);
check("I3-read", "B cannot mark A's notification read", deny(r) || stillUnread === "f", `status=${r.status} unread=${stillUnread}`);
r = await C.b.call("DELETE", `/api/notifications/${n}`); check("I3-delete", "B cannot delete A's notification", Number(sql(`select count(*) from notifications where id='${n}'`)) === 1, `status=${r.status}`);
r = await C.b.call("GET", "/api/notifications"); check("I3-list", "B's list does not contain A's notification", !JSON.stringify(r.body).includes(`Private ${RUN}`), "");
console.log("## I4 saved searches");
r = await C.a.call("POST", "/api/saved-searches", { name: `S ${RUN}`, filters: { brand: "Toyota" } }); const ss = r.body?.search?.id; check("I4-setup", "A saves a search", r.status < 300 && !!ss, `status=${r.status} ${J(r)}`);
r = await C.b.call("PUT", `/api/saved-searches/${ss}`, { name: "hijack" }); check("I4-put", "B cannot edit A's saved search", deny(r) || sql(`select name from saved_searches where id='${ss}'`) === `S ${RUN}`, `status=${r.status}`);
r = await C.b.call("DELETE", `/api/saved-searches/${ss}`); check("I4-delete", "B cannot delete A's saved search", Number(sql(`select count(*) from saved_searches where id='${ss}'`)) === 1, `status=${r.status}`);
r = await C.b.call("GET", "/api/saved-searches"); check("I4-list", "B's list excludes A's", !JSON.stringify(r.body).includes(`S ${RUN}`), "");
console.log("## I5 profile and listing writes by a stranger");
r = await C.b.call("PUT", `/api/cars/${car}`, { price: 1 }); check("I5-edit-car", "stranger cannot edit a dealer's car", deny(r) && Number(sql(`select price from cars where id='${car}'`)) === 5200000, `status=${r.status}`);
r = await C.b.call("PATCH", `/api/cars/${car}/promote`, { isPromoted: true }); check("I5-promote", "stranger cannot promote", deny(r), `status=${r.status}`);
r = await C.b.call("PUT", `/api/users/${ids.a}`, { name: "pwned" }); check("I5-user-put", "B cannot edit user A's profile by id", deny(r) || r.status === 404 || r.status === 405, `status=${r.status}`);
r = await C.b.call("GET", `/api/users/${ids.a}`); check("I5-user-get", "B cannot read A's private profile (email/phone)", deny(r) || !/example\.test|"phone"/.test(JSON.stringify(r.body)), `status=${r.status} ${J(r)}`);
summary();
