import { Client, sql, seedStaff, PW, check, summary } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`.toLowerCase(), ph = () => "07" + Math.floor(10000000 + Math.random() * 89999999);
const roles = { sa: "superadmin", ad: "admin", am: "ad_manager", mk: "marketing", fin: "accounts", sup: "technical_support" };
const C = {};
for (const [k, role] of Object.entries(roles)) { await seedStaff({ email: em(k), name: k, role }); C[k] = new Client(k); await C[k].login(em(k), PW); }
const u = new Client("u"); await u.call("POST", "/api/v1/auth/register", { name: "Per", email: em("u"), password: PW, phone: ph(), role: "user" }); sql(`update users set email_verified=true where email='${em("u")}'`); await new Promise(r=>setTimeout(r,300)); await u.login(em("u"), PW);
const anon = new Client("anon");
const body = { placement: "top_ticker", title: `Promo ${RUN}`, tagline: "t", buttonText: "Go", buttonUrl: "https://example.com/x" };
console.log("## AD1 RBAC on /api/ads");
let r;
for (const k of ["sa","ad","am","mk"]) { r = await C[k].call("POST","/api/ads",{...body,title:`P-${k}-${RUN}`}); check(`AD1-${k}`, `${roles[k]} can create slot`, r.status===201||r.status===200, `status=${r.status} ${JSON.stringify(r.body).slice(0,90)}`); }
for (const k of ["fin","sup","u","anon"]) { const c = k==="u"?u:k==="anon"?anon:C[k]; r = await c.call("POST","/api/ads",body); check(`AD1-${k}-deny`, `${k} cannot create slot`, [401,403].includes(r.status), `status=${r.status}`); }
r = await C.sa.call("POST","/api/ads",body); const id = r.body?.data?.id || r.body?.id; check("AD2-create","create returns id, counters zero", !!id && r.body?.data?.impressions===0, J(r));
function J(x){return JSON.stringify(x.body).slice(0,120)}
console.log("## AD3 validation");
const bad = [["javascript url",{buttonUrl:"javascript:alert(1)"}],["data url",{buttonUrl:"data:text/html,x"}],["bad placement",{placement:"zzz"}],["bad color",{backgroundColor:"red"}],["impressions injected",{impressions:99999}],["clicks injected",{clicks:5}],["createdBy injected",{createdBy:"x"}],["opacity 500",{opacity:500}],["end<start",{startAt:"2030-01-02",endAt:"2030-01-01"}],["empty title",{title:" "}],["long title",{title:"x".repeat(500)}],["html title",{title:"<img src=x onerror=alert(1)>"}]];
for (const [n,p] of bad) { r = await C.sa.call("POST","/api/ads",{...body,...p}); const stored = n==="html title" ? r.status<300 : null; check(`AD3-${n}`, `${n} -> ${n==="html title"?"stored as plain text (React escapes)":"rejected 4xx"}`, n==="html title"? stored : (r.status>=400&&r.status<500), `status=${r.status} ${J(r)}`); }
console.log("## AD4 public listing + schedule");
const mk = async (t,p)=>{const x=await C.sa.call("POST","/api/ads",{...body,title:`${t}-${RUN}`,...p});return x.body?.data?.id};
const future = await mk("future",{startAt:new Date(Date.now()+864e5).toISOString()});
const past = await mk("past",{endAt:new Date(Date.now()-864e5).toISOString().replace(/Z$/,"Z"),startAt:new Date(Date.now()-2*864e5).toISOString()});
const paused = await mk("paused",{status:"paused"}); const hidden = await mk("hidden",{isVisible:false});
r = await anon.call("GET","/api/ads?placement=top_ticker"); const ids = (r.body?.data||[]).map(a=>a.id);
check("AD4-active","active slot is public",ids.includes(id),`n=${ids.length}`);
check("AD4-sched","future/past/paused/hidden slots not public",![future,past,paused,hidden].some(x=>ids.includes(x)),"");
const leak = JSON.stringify(r.body); check("AD4-noleak","public payload has no createdBy/impressions/clicks/snake_case",!/createdBy|created_by|impressions|clicks|button_url/.test(leak), leak.slice(0,200));
r = await anon.call("GET","/api/ads?placement=zzz"); check("AD4-badplace","bad placement filter -> 4xx not 500",r.status>=400&&r.status<500,`status=${r.status}`);
console.log("## AD5 events");
const imp0 = Number(sql(`select impressions from ad_slots where id='${id}'`));
r = await anon.call("POST",`/api/ads/${id}/events`,{type:"impression"}); check("AD5-imp","anon impression 202",r.status===202,`status=${r.status}`);
r = await anon.call("POST",`/api/ads/${id}/events`,{type:"click"}); check("AD5-click","anon click 202",r.status===202,`status=${r.status}`);
const c1 = Number(sql(`select clicks from ad_slots where id='${id}'`)); await anon.call("POST",`/api/ads/${id}/events`,{type:"click"}); check("AD5-click-dedupe","immediate repeat click not counted",Number(sql(`select clicks from ad_slots where id='${id}'`))===c1,`clicks=${c1}`);
r = await anon.call("POST",`/api/ads/${paused}/events`,{type:"click"}); check("AD5-inactive","event on paused ad 404",r.status===404,`status=${r.status}`);
r = await anon.call("POST",`/api/ads/not-a-uuid/events`,{type:"click"}); check("AD5-baduuid","non-uuid id -> 4xx not 500",r.status>=400&&r.status<500,`status=${r.status}`);
r = await anon.call("POST",`/api/ads/${id}/events`,{type:"bogus"}); check("AD5-badtype","bad type 400",r.status===400,`status=${r.status}`);
let codes={}; for (let i=0;i<150;i++){ const x=await anon.call("POST",`/api/ads/${id}/events`,{type:"impression"}); codes[x.status]=(codes[x.status]||0)+1; }
const imp1 = Number(sql(`select impressions from ad_slots where id='${id}'`));
console.log("   burst codes", JSON.stringify(codes), "impressions", imp0,"->",imp1);
check("AD5-abuse","burst of 150 events from one visitor counts at most once", imp1-imp0<=1 && (codes[429]||0)>0, `inflation=${imp1-imp0} codes=${JSON.stringify(codes)}`);
console.log("## AD6 update/delete + legacy");
r = await C.mk.call("PUT",`/api/ads/${id}`,{title:`Edited-${RUN}`}); check("AD6-upd","marketing updates slot",r.status===200,`status=${r.status}`);
r = await C.mk.call("PUT",`/api/ads/${id}`,{impressions:1}); check("AD6-massassign","update cannot set impressions",r.status>=400,`status=${r.status}`);
r = await C.mk.call("GET","/api/ads/stats"); check("AD6-stats","stats readable by marketing",r.status===200&&Array.isArray(r.body?.data),`status=${r.status}`);
r = await C.fin.call("GET","/api/ads/all"); check("AD6-all-deny","finance cannot list all slots",r.status===403,`status=${r.status}`);
for (const k of ["am","ad","sa"]) { r = await C[k].call("GET","/api/admin/ads"); check(`AD7-legacy-removed-${k}`,"legacy /api/admin/ads is gone (404, not 500)",r.status===404,`status=${r.status}`); }
r = await C.fin.call("GET","/api/admin/ads"); check("AD7-legacy-fin","finance still refused (403)",r.status===403,`status=${r.status}`);
r = await C.sa.call("PUT","/api/admin/ads/00000000-0000-4000-8000-000000000000",{impressions:9}); check("AD7-legacy-put","legacy PUT mass-assignment path is gone",r.status===404,`status=${r.status}`);
r = await C.sa.call("DELETE",`/api/ads/${id}`); check("AD8-del","delete slot",r.status===200||r.status===204,`status=${r.status}`);
r = await anon.call("GET","/api/ads"); check("AD8-gone","deleted slot not public",!(r.body?.data||[]).some(a=>a.id===id),"");
console.log("## AD9 DB privileges");
console.log("   anon/authenticated grants on ad_slots:", sql(`select string_agg(grantee||':'||privilege_type, ',') from information_schema.role_table_grants where table_name='ad_slots' and grantee in ('anon','authenticated')`));
summary();
