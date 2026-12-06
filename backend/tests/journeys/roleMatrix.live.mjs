// Launch audit: vertical role matrix. Every parameter-free GET under /api/admin as each staff role.
// Asserts: customer-facing roles (user, dealer, individual_seller, broker) never get 200; finance data is closed to non-finance staff; prints the matrix.
import fs from "fs";
import { Client, seedStaff, PW, summary, check } from "./lib.mjs";
const RUN = Date.now().toString(36), em = (t) => `${t}-${RUN}@example.test`;
const paths = fs.readFileSync(process.env.PATHS || new URL("./getRoutes.snapshot.txt", import.meta.url).pathname, "utf8").split("\n").filter((p) => /^\/api\/admin/.test(p) && !/logout|stream|export|download/.test(p));
const roles = ["user","individual_seller","dealer","broker","ghost_checker","moderator","ad_manager","marketing","escrow_officer","technical_support","hr","accounts","admin","superadmin"];
const C = {};
for (const r of roles) { await seedStaff({ email: em(r), name: r, role: r }); C[r] = new Client(r); await C[r].login(em(r), PW); }
const PUBLIC = new Set(["/api/admin/public/config", "/api/admin/public/onboarding-policy"]);
const res = {};
for (const p of paths) { res[p] = {}; for (const r of roles) { const x = await C[r].call("GET", p).catch(() => ({ status: 0 })); res[p][r] = x.status; } }
const count = (r) => paths.filter((p) => res[p][r] === 200).length;
console.log("paths", paths.length); for (const r of roles) console.log("ROLE", r.padEnd(18), "200s:", count(r), "403s:", paths.filter((p) => res[p][r] === 403).length, "5xx:", paths.filter((p) => res[p][r] >= 500).length);
const cust = ["user","individual_seller","dealer","broker"];
const leaks = paths.filter((p) => !PUBLIC.has(p) && cust.some((r) => res[p][r] === 200));
check("RM1", "no customer role reads any admin route", leaks.length === 0, leaks.join(","));
const fin = paths.filter((p) => /finance|payout|ledger|revenue|wallet|escrow|payment|billing|transaction|invoice/i.test(p));
const finLeak = fin.filter((p) => ["hr","marketing","ad_manager","ghost_checker","moderator","technical_support"].some((r) => res[p][r] === 200));
for (const p of finLeak) console.log("FIN-OPEN", p, ["hr","marketing","ad_manager","ghost_checker","moderator","technical_support"].filter((r) => res[p][r] === 200).join(","));
check("RM2", "finance-named admin routes closed to hr/marketing/ad_manager/ghost_checker/moderator/support", finLeak.length === 0, finLeak.join(","));
const sup = paths.filter((p) => /superadmin|owner|governance|staff|roles|permissions/i.test(p));
const supLeak = sup.filter((p) => ["hr","marketing","ad_manager","moderator","technical_support","accounts","escrow_officer","ghost_checker"].some((r) => res[p][r] === 200));
for (const p of supLeak) console.log("PRIV-OPEN", p, ["hr","marketing","ad_manager","moderator","technical_support","accounts","escrow_officer","ghost_checker"].filter((r) => res[p][r] === 200).join(","));
check("RM3", "role/staff/governance routes closed to operational staff roles", supLeak.length === 0, supLeak.join(","));
fs.writeFileSync(process.env.OUT || "/tmp/role_matrix.json", JSON.stringify(res, null, 1));
process.exit(summary() ? 1 : 0);
