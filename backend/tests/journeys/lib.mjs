// Live-stack journey helpers. These run against a DISPOSABLE local stack only:
// PostgreSQL (all repo migrations replayed) -> PostgREST -> the real backend. Never point them at hosted Supabase.
import bcrypt from "bcryptjs";
import { execFileSync } from "node:child_process";

export const BASE = process.env.JOURNEY_BASE || "http://localhost:5055";
export const PG = { host: "127.0.0.1", port: "54329", user: "postgres", db: process.env.JOURNEY_DB || "core_e" };
if (!/^(localhost|127\.0\.0\.1)/.test(new URL(BASE).host)) throw new Error("journeys refuse to run against a non-local backend");

export const sql = (q) => execFileSync("psql", ["-h", PG.host, "-p", PG.port, "-U", PG.user, "-d", PG.db, "-Atq", "-v", "ON_ERROR_STOP=1", "-c", q], { encoding: "utf8" }).trim();

const CSRF = "journeycsrf0123456789";
export class Client {
  constructor(name) { this.name = name; this.jar = { "XSRF-TOKEN": CSRF }; }
  cookieHeader() { return Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join("; "); }
  async call(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, {
      method, headers: { "content-type": "application/json", "x-csrf-token": CSRF, cookie: this.cookieHeader(), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.headers.getSetCookie?.() || []) { const [kv] = c.split(";"); const i = kv.indexOf("="); const k = kv.slice(0, i), v = kv.slice(i + 1); if (v && !/Max-Age=0/i.test(c)) this.jar[k] = v; else delete this.jar[k]; }
    let json = null; try { json = await res.json(); } catch { /* not json */ }
    return { status: res.status, body: json };
  }
  login(email, password) { return this.call("POST", "/api/v1/auth/login", { email, password }); }
}

export const PW = "Str0ng!Pass1";
export async function seedStaff({ email, name, role }) {
  const hash = bcrypt.hashSync(PW, 10);
  const id = sql(`insert into users(name,email,role,status,email_verified) values ('${name}','${email}','${role}','approved',true) on conflict(email) do update set role=excluded.role returning id`).split("\n")[0];
  sql(`insert into user_auth(user_id,password,token_version) values ('${id}','${hash}',0) on conflict(user_id) do update set password=excluded.password`);
  return id;
}

let passed = 0, failed = 0; const failures = [];
export function check(id, label, cond, detail = "") {
  if (cond) { passed++; console.log(`PASS | ${id} | ${label}`); } else { failed++; failures.push(id); console.log(`FAIL | ${id} | ${label} | ${String(detail).slice(0, 300)}`); }
}
export function summary() { console.log(`SUMMARY passed=${passed} failed=${failed}${failed ? " failures=" + failures.join(",") : ""}`); return failed; }
