// Launch sweep: call every parameter-free GET route as superadmin, admin, a plain user and anonymous. Flags 5xx and "relation does not exist".
import fs from "fs";
import { Client, seedStaff, PW, summary, check } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`;
const paths = fs.readFileSync(process.env.PATHS || new URL("./getRoutes.snapshot.txt", import.meta.url).pathname, "utf8").split("\n").filter(Boolean);
const roles = { sa: "superadmin", ad: "admin", us: "user" }; const C = { anon: new Client("anon") };
for (const [k, role] of Object.entries(roles)) { await seedStaff({ email: em(k), name: k, role }); C[k] = new Client(k); await C[k].login(em(k), PW); }
const rows = [];
for (const p of paths) for (const k of ["sa", "us", "anon"]) {
  if (/logout|callback|stream|export|download|events$/i.test(p)) continue;
  const r = await C[k].call("GET", p).catch((e) => ({ status: 0, body: { message: String(e) } }));
  const msg = JSON.stringify(r.body || {}).slice(0, 160);
  rows.push({ p, k, s: r.status, msg });
}
const five = rows.filter((r) => r.s >= 500 || r.s === 0);
const rel = five.filter((r) => /does not exist|schema cache|PGRST205|42P01/i.test(r.msg));
console.log("TOTAL", rows.length, "5xx", five.length, "missing-relation", rel.length);
const by = {}; for (const r of five) { (by[r.p] ||= []).push(`${r.k}:${r.s}`); }
for (const [p, v] of Object.entries(by)) console.log("5XX", p, v.join(","), (five.find((r) => r.p === p).msg).slice(0, 110));
// anonymous 200 on admin paths = exposure
const PUBLIC_ADMIN = new Set(["/api/admin/public/config", "/api/admin/public/onboarding-policy"]); // intentionally public, read-only
const exp = rows.filter((r) => !PUBLIC_ADMIN.has(r.p) && r.k === "anon" && r.s === 200 && /^\/api\/(admin|owner|v1\/admin)/.test(r.p));
const exu = rows.filter((r) => !PUBLIC_ADMIN.has(r.p) && r.k === "us" && r.s === 200 && /^\/api\/admin/.test(r.p));
for (const r of exp) console.log("EXPOSED-ANON", r.p);
for (const r of exu) console.log("EXPOSED-USER", r.p);
check("SW-anon", "no admin route answers 200 to anonymous", exp.length === 0, exp.map((r) => r.p).join(","));
check("SW-user", "no admin route answers 200 to a plain user", exu.length === 0, exu.map((r) => r.p).join(","));
summary();
