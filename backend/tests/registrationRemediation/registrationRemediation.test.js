// Registration remediation (audit 2026-12-06): H1 limiter layering, H3 verification policy, M1 names, M3 phones, M7 refresh limiter,
// bot-challenge gate, production env validation. Pure/in-process: no network, no database, no provider credentials.
process.env.NODE_ENV = "test";
process.env.REGISTRATION_IP_RATE_LIMIT_MAX = "3"; // read at module load by middleware/rateLimiter.js
process.env.REFRESH_FAILURE_RATE_LIMIT_MAX = "3";
import express from "express";
import fs from "node:fs";
import { jest } from "@jest/globals";

const listen = (app) => new Promise((r) => { const s = app.listen(0, "127.0.0.1", () => r(s)); });
const post = (s, path, body = {}, headers = {}) =>
  fetch(`http://127.0.0.1:${s.address().port}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

describe("H3 email-verification policy", () => {
  let policy;
  beforeAll(async () => { policy = await import("../../utils/emailVerificationPolicy.js"); });
  const req = (env) => policy.isEmailVerificationRequired(env);
  it("production: required even with NO Brevo key and no flag", () => expect(req({ NODE_ENV: "production" })).toBe(true));
  it("production: required with Brevo key", () => expect(req({ NODE_ENV: "production", BREVO_API_KEY: "k" })).toBe(true));
  it("production: REQUIRE_EMAIL_VERIFICATION=false alone does NOT disable it", () => expect(req({ NODE_ENV: "production", REQUIRE_EMAIL_VERIFICATION: "false" })).toBe(true));
  it("production: only the explicit override pair disables it", () => expect(req({ NODE_ENV: "production", REQUIRE_EMAIL_VERIFICATION: "false", ALLOW_UNVERIFIED_EMAIL_IN_PRODUCTION: "true" })).toBe(false));
  it("non-production: follows provider availability when unset", () => {
    expect(req({ NODE_ENV: "development" })).toBe(false);
    expect(req({ NODE_ENV: "development", BREVO_API_KEY: "k" })).toBe(true);
  });
  it("non-production: explicit flag wins either way", () => {
    expect(req({ NODE_ENV: "test", REQUIRE_EMAIL_VERIFICATION: "true" })).toBe(true);
    expect(req({ NODE_ENV: "test", REQUIRE_EMAIL_VERIFICATION: "false", BREVO_API_KEY: "k" })).toBe(false);
  });
  it("login, refresh and protect() all use the shared policy (no inline copies left)", () => {
    const login = fs.readFileSync(new URL("../../controllers/authController.js", import.meta.url), "utf8");
    const mw = fs.readFileSync(new URL("../../middleware/auth.js", import.meta.url), "utf8");
    expect(login).not.toMatch(/process\.env\.REQUIRE_EMAIL_VERIFICATION/);
    expect(mw).not.toMatch(/process\.env\.REQUIRE_EMAIL_VERIFICATION/);
    expect(login).toMatch(/AUTH_EMAIL_NOT_VERIFIED/);
  });
  it("render.yaml sets REQUIRE_EMAIL_VERIFICATION=true", () => {
    const y = fs.readFileSync(new URL("../../../render.yaml", import.meta.url), "utf8");
    expect(y).toMatch(/key: REQUIRE_EMAIL_VERIFICATION\s+value: "true"/);
  });
});

describe("production env validation (H3, L3)", () => {
  const base = {
    NODE_ENV: "production", PORT: "5000", FRONTEND_URL: "https://a.example", BACKEND_URL: "https://b.example", SUPABASE_URL: "https://x.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "k", JWT_SECRET: "aB3$kLm9Qz7!pRt2Wx5&Yc8@Hd4#Fg6J", REFRESH_TOKEN_SECRET: "Zq8!mN3$vB6&xC1@lK9#jH5^tG2*rD7p", SESSION_SECRET: "Pw4!eR7$tY2&uI9@oA5#sD8^fG1*hJ3k",
    CLOUDINARY_CLOUD_NAME: "c", CLOUDINARY_API_KEY: "c", CLOUDINARY_API_SECRET: "c", BREVO_API_KEY: "b", BREVO_FROM_EMAIL: "a@b.co", REDIS_URL: "redis://x",
  };
  let validateEnv; let saved;
  beforeAll(async () => { ({ validateEnv } = await import("../../utils/env.js")); });
  beforeEach(() => { saved = { ...process.env }; jest.spyOn(console, "error").mockImplementation(() => {}); jest.spyOn(console, "warn").mockImplementation(() => {}); jest.spyOn(console, "log").mockImplementation(() => {}); });
  afterEach(() => { for (const k of Object.keys(process.env)) delete process.env[k]; Object.assign(process.env, saved); jest.restoreAllMocks(); });
  // validateEnv() throws on an invalid configuration and returns normally on a valid one.
  const run = (over) => { for (const k of Object.keys(base)) delete process.env[k]; Object.assign(process.env, base, over); try { validateEnv({ silent: true }); return false; } catch { return true; } };
  const failed = (threw) => threw;
  it("accepts a sound production configuration", () => expect(failed(run({}))).toBe(false));
  it("rejects a missing JWT secret", () => expect(failed(run({ JWT_SECRET: "" }))).toBe(true));
  it("rejects a short JWT secret", () => expect(failed(run({ JWT_SECRET: "short" }))).toBe(true));
  it("rejects a placeholder JWT secret", () => expect(failed(run({ JWT_SECRET: "changeme-changeme-changeme-changeme-1" }))).toBe(true));
  it("rejects a low-entropy JWT secret", () => expect(failed(run({ JWT_SECRET: "a".repeat(40) }))).toBe(true));
  it("rejects missing Brevo key (verification cannot be delivered)", () => expect(failed(run({ BREVO_API_KEY: "" }))).toBe(true));
  it("rejects REQUIRE_EMAIL_VERIFICATION=false in production", () => expect(failed(run({ REQUIRE_EMAIL_VERIFICATION: "false" }))).toBe(true));
  it("rejects bot challenge enforcement without provider+secret", () => expect(failed(run({ BOT_CHALLENGE_MODE: "enforce" }))).toBe(true));
  it("does not apply production rules outside production", () => {
    for (const k of Object.keys(base)) delete process.env[k];
    Object.assign(process.env, { NODE_ENV: "test", PORT: "5000", JWT_SECRET: "x" });
    expect(() => validateEnv({ silent: true })).not.toThrow();
  });
});

describe("M1 names and M3 phones (registerSchema)", () => {
  let registerSchema;
  const base = { email: "a@example.com", password: "Str0ng!Pass" };
  beforeAll(async () => { ({ registerSchema } = await import("../../validation/auth.schema.js")); });
  const parse = (o) => registerSchema.safeParse({ ...base, name: "Jane Doe", ...o });
  it.each(["", " ", "     ", "\t\n", " a "])("rejects name %j", (name) => expect(parse({ name }).success).toBe(false));
  it("trims names and keeps Unicode", () => {
    expect(parse({ name: "  Wanjiru Njeri  " }).data.name).toBe("Wanjiru Njeri");
    expect(parse({ name: "Zoë Müller" }).data.name).toBe("Zoë Müller");
    expect(parse({ name: "李雷" }).success).toBe(true);
  });
  it("enforces name min/max on the trimmed value", () => {
    expect(parse({ name: "ab" }).success).toBe(true);
    expect(parse({ name: "x".repeat(100) }).success).toBe(true);
    expect(parse({ name: "x".repeat(101) }).success).toBe(false);
    expect(parse({ name: ` ${"x".repeat(100)} ` }).success).toBe(true);
  });
  it.each([["0712345678", "254712345678"], ["+254 712 345 678", "254712345678"], ["254712345678", "254712345678"], ["0112345678", "254112345678"], ["(0712) 345-678", "254712345678"], ["+44 20 7946 0958", "+442079460958"], ["+1 415 555 2671", "+14155552671"]])("normalizes phone %s", (input, out) => {
    const r = parse({ phone: input });
    expect(r.success).toBe(true);
    expect(r.data.phone).toBe(out);
  });
  it.each(["abc", "07123", "0712345678901234", "+++", "--", "...", "07abc45678", "+254 12345", "0212345678", "12345678", "+0123456789"])("rejects phone %j", (phone) => expect(parse({ phone }).success).toBe(false));
  it("phone stays optional for personal accounts (absent, empty, blank)", () => {
    expect(parse({}).success).toBe(true);
    expect(parse({ phone: "" }).data.phone).toBeUndefined();
    expect(parse({ phone: "   " }).data.phone).toBeUndefined();
    expect(parse({ role: "user" }).success).toBe(true);
  });
  it("dealer registration requires a phone on the backend", () => {
    expect(parse({ role: "dealer", businessName: "X Motors", location: "Nairobi" }).success).toBe(false);
    expect(parse({ role: "dealer", phone: "", businessName: "X Motors", location: "Nairobi" }).success).toBe(false);
    expect(parse({ role: "dealer", phone: "0712345678", businessName: "X Motors", location: "Nairobi" }).data.phone).toBe("254712345678");
  });
  it("normalized phone is compatible with the existing OTP/M-Pesa formatter (idempotent)", async () => {
    const { formatPhone } = await import("../../utils/format.js");
    const v = parse({ phone: "0712345678" }).data.phone;
    expect(formatPhone(v)).toBe(v);
  });
});

describe("H1 registration IP limiter (aggregate across emails)", () => {
  let registrationIpLimiter; let server;
  const prev = {};
  beforeAll(async () => {
    ({ registrationIpLimiter } = await import("../../middleware/rateLimiter.js"));
    const app = express();
    app.set("trust proxy", 1);
    app.use(express.json());
    app.post("/register", registrationIpLimiter, (req, res) => res.status(201).json({ ok: true }));
    server = await listen(app);
  });
  afterAll(() => new Promise((r) => server.close(r)));
  const xff = (v) => ({ "x-forwarded-for": v });
  it("same IP, many DIFFERENT emails is capped (the audit bypass)", async () => {
    const codes = [];
    for (let i = 0; i < 5; i += 1) codes.push((await post(server, "/register", { email: `u${i}@example.com` }, xff("203.0.113.10"))).status);
    expect(codes).toEqual([201, 201, 201, 429, 429]);
  });
  it("429 carries Retry-After and a stable body", async () => {
    const r = await post(server, "/register", { email: "z@example.com" }, xff("203.0.113.10"));
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    const body = await r.json();
    expect(body).toMatchObject({ success: false, code: "AUTH_RATE_LIMITED" });
    expect(body.retryAfterSeconds).toBeGreaterThan(0);
  });
  it("a different network is unaffected (no global lock-out)", async () => {
    expect((await post(server, "/register", { email: "n@example.com" }, xff("198.51.100.7"))).status).toBe(201);
  });
  it("spoofed X-Forwarded-For prefix cannot choose a fresh bucket (trust proxy = 1 reads the proxy-appended entry)", async () => {
    const codes = [];
    for (let i = 0; i < 4; i += 1) codes.push((await post(server, "/register", { email: `s${i}@example.com` }, xff(`10.0.0.${i}, 198.51.100.99`))).status);
    expect(codes).toEqual([201, 201, 201, 429]);
  });
  it("IPv6 addresses in one /56 share a bucket; another /56 does not", async () => {
    const a = (n) => xff(`2001:db8:abcd:12${n}::1`);
    const codes = [];
    for (let i = 0; i < 4; i += 1) codes.push((await post(server, "/register", { email: `v${i}@example.com` }, xff(`2001:db8:abcd:1200:${i}::1`))).status);
    expect(codes).toEqual([201, 201, 201, 429]);
    expect((await post(server, "/register", { email: "w@example.com" }, xff("2001:db8:ffff:1200::1"))).status).toBe(201);
    void a;
  });
});

describe("H1/M7 route wiring", () => {
  const routes = fs.readFileSync(new URL("../../routes/authRoutes.js", import.meta.url), "utf8");
  const server = fs.readFileSync(new URL("../../server.js", import.meta.url), "utf8");
  it("/register runs IP limiter, bot challenge, per-account limiter, then validation (in that order)", () => {
    expect(routes).toMatch(/router\.post\("\/register", registrationIpLimiter, botChallenge, registrationLimiter, validateAuth/);
  });
  it("/refresh has its own failure limiter", () => expect(routes).toMatch(/router\.post\("\/refresh", refreshLimiter,/));
  it("authLimiter stays mounted at /api/auth (router-wide)", () => expect(server).toMatch(/app\.use\("\/api\/auth", authLimiter, authRoutes\)/));
  it("express trusts exactly one proxy hop", () => expect(server).toMatch(/app\.set\("trust proxy", 1\)/));
});

describe("M7 refresh failure limiter", () => {
  let refreshLimiter; let server;
  beforeAll(async () => {
    ({ refreshLimiter } = await import("../../middleware/rateLimiter.js"));
    const app = express(); app.set("trust proxy", 1); app.use(express.json());
    app.post("/refresh", refreshLimiter, (req, res) => (req.body?.good ? res.status(200).json({ ok: true }) : res.status(403).json({ ok: false })));
    server = await listen(app);
  });
  afterAll(() => new Promise((r) => server.close(r)));
  it("successful renewals never count; repeated failed probes are throttled", async () => {
    const h = { "x-forwarded-for": "192.0.2.50", cookie: "refreshToken=probe" };
    for (let i = 0; i < 10; i += 1) expect((await post(server, "/refresh", { good: true }, h)).status).toBe(200);
    const codes = [];
    for (let i = 0; i < 5; i += 1) codes.push((await post(server, "/refresh", { good: false }, h)).status);
    expect(codes).toEqual([403, 403, 403, 429, 429]);
    expect((await post(server, "/refresh", { good: false }, { "x-forwarded-for": "192.0.2.51", cookie: "refreshToken=probe" })).status).toBe(403);
  });
});

describe("bot challenge gate", () => {
  let botChallenge; let setBotChallengeVerifier; let server; const env = { ...process.env };
  beforeAll(async () => {
    ({ botChallenge, setBotChallengeVerifier } = await import("../../middleware/botChallenge.js"));
    const app = express(); app.use(express.json());
    app.post("/r", botChallenge, (req, res) => res.status(201).json({ ok: true }));
    server = await listen(app);
  });
  afterEach(() => { setBotChallengeVerifier(null); delete process.env.BOT_CHALLENGE_MODE; delete process.env.BOT_CHALLENGE_PROVIDER; delete process.env.BOT_CHALLENGE_SECRET; });
  afterAll(() => new Promise((r) => server.close(r)));
  it("is off by default (no behaviour change, no token needed)", async () => expect((await post(server, "/r", {})).status).toBe(201));
  it("enforced + unconfigured provider fails CLOSED with 503", async () => {
    process.env.BOT_CHALLENGE_MODE = "enforce";
    expect((await post(server, "/r", { botChallengeToken: "t" })).status).toBe(503);
  });
  it("enforced + missing token -> 400 required", async () => {
    process.env.BOT_CHALLENGE_MODE = "enforce"; setBotChallengeVerifier(async () => true);
    const r = await post(server, "/r", {}); expect(r.status).toBe(400); expect((await r.json()).code).toBe("BOT_CHALLENGE_REQUIRED");
  });
  it("enforced + bad token -> 400 failed; good token passes", async () => {
    process.env.BOT_CHALLENGE_MODE = "enforce"; setBotChallengeVerifier(async ({ token }) => token === "good");
    expect((await post(server, "/r", { botChallengeToken: "bad" })).status).toBe(400);
    expect((await post(server, "/r", { botChallengeToken: "good" })).status).toBe(201);
    expect((await post(server, "/r", {}, { "x-bot-challenge-token": "good" })).status).toBe(201);
  });
  it("provider outage fails closed with 503", async () => {
    process.env.BOT_CHALLENGE_MODE = "enforce"; setBotChallengeVerifier(async () => { throw new Error("boom"); });
    expect((await post(server, "/r", { botChallengeToken: "x" })).status).toBe(503);
  });
  void env;
});

describe("M6 database boundary (static contract of the forward-only migration)", () => {
  const dir = new URL("../../../supabase/migrations/", import.meta.url);
  const restore = fs.readFileSync(new URL("20261122200000_restore_register_identity_atomic.sql", dir), "utf8");
  const mig = fs.readFileSync(new URL("20261206090000_register_identity_retire_individual_seller.sql", dir), "utf8");
  const sig = /kayard_register_identity_atomic\(\s*p_name TEXT,\s*p_email TEXT,\s*p_role TEXT,\s*p_phone TEXT,\s*p_business_name TEXT,\s*p_location TEXT,\s*p_referred_by UUID,\s*p_password_hash TEXT,\s*p_email_verify_token TEXT,\s*p_email_verify_expire TIMESTAMPTZ\s*\)/;
  it("keeps the exact signature of the restored function (no overload, no PostgREST ambiguity)", () => { expect(restore).toMatch(sig); expect(mig).toMatch(sig); });
  it("rejects everything except user|dealer, including individual_seller", () => {
    expect(mig).toMatch(/p_role NOT IN \('user','dealer'\)/);
    expect(mig).toMatch(/ERRCODE = '22023'/);
    const body = mig.slice(mig.indexOf("AS $$"), mig.indexOf("REVOKE ALL"));
    expect(body).not.toMatch(/individual_seller/);
  });
  it("rejects blank names at the database", () => expect(mig).toMatch(/char_length\(btrim\(COALESCE\(p_name, ''\)\)\) < 2/));
  it("stays SECURITY DEFINER with a pinned search_path and service_role-only execute", () => {
    expect(mig).toMatch(/SECURITY DEFINER\s+SET search_path = public/);
    expect(mig).toMatch(/REVOKE ALL ON FUNCTION[\s\S]*FROM PUBLIC, anon, authenticated/);
    expect(mig).toMatch(/GRANT EXECUTE ON FUNCTION[\s\S]*TO service_role/);
  });
  it("is forward-only and non-destructive: no UPDATE/DELETE/DROP/ALTER of existing data or constraints", () => {
    const code = mig.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(code).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|ALTER)\b/i);
  });
  it("is the newest migration that defines the function (nothing later redefines it)", () => {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const defs = files.filter((f) => /CREATE OR REPLACE FUNCTION public\.kayard_register_identity_atomic/i.test(fs.readFileSync(new URL(f, dir), "utf8")));
    expect(defs[defs.length - 1]).toBe("20261206090000_register_identity_retire_individual_seller.sql");
  });
  it("the application never sends the retired role to the RPC", () => {
    const src = fs.readFileSync(new URL("../../controllers/authController.js", import.meta.url), "utf8");
    expect(src).toMatch(/if \(!\['user', 'dealer'\]\.includes\(requestedRole\)\)[\s\S]*?const role = requestedRole;/);
  });
});

describe("M4 shared phone contract fixture (backend side; the frontend asserts the same file)", () => {
  const cases = JSON.parse(fs.readFileSync(new URL("../fixtures/registrationPhoneCases.json", import.meta.url), "utf8"));
  it("backend accepts every valid case and rejects every invalid case", async () => {
    const { registerSchema } = await import("../../validation/auth.schema.js");
    const base = { name: "Jane Doe", email: "a@example.com", password: "Str0ng!Pass" };
    for (const phone of cases.valid) expect({ phone, ok: registerSchema.safeParse({ ...base, phone }).success }).toEqual({ phone, ok: true });
    for (const phone of cases.invalid) expect({ phone, ok: registerSchema.safeParse({ ...base, phone }).success }).toEqual({ phone, ok: false });
  });
});
