// STAGE 5F.5 (D-8 / D-9) — GET /api/admin/stats degrades per metric instead of blanking every tile, and the
// pending-dealer queue link lists exactly the rows its tile counts. REAL router + middleware; data layer faked.
import { describe, test, expect, beforeAll, afterAll, beforeEach, jest } from "@jest/globals";
import http from "http";
import jwt from "jsonwebtoken";
import express from "express";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-key-32-chars-minimum-x";
process.env.REQUIRE_EMAIL_VERIFICATION = "false";
process.env.NODE_ENV = "test";
process.env.WEBHOIST_EMAIL = "owner@example.test";
delete process.env.WEBHOIST_EMAILS;
const SECRET = process.env.JWT_SECRET;

const chain = (value) => { const q = { select: jest.fn(() => q), sort: jest.fn(() => q), skip: jest.fn(() => q), limit: jest.fn(() => q), populate: jest.fn(() => q), lean: jest.fn(() => q), catch: jest.fn(() => q), then: (res, rej) => Promise.resolve(value).then(res, rej) }; return q; };
const users = {};
let userCounts; let broken; const userFilters = []; const statsCache = new Map();
const countFor = (name) => jest.fn(async (filter) => { if (broken.has(name)) throw new Error(`${name} unavailable`); const k = `${name}|${JSON.stringify(filter ?? {})}`; return k in userCounts ? userCounts[k] : (userCounts[`${name}|*`] ?? 0); });
const UserM = { findById: jest.fn((id) => chain(users[id] || null)), findOne: jest.fn(() => chain(null)), findByIdAndUpdate: jest.fn(() => chain({})), countDocuments: countFor("User"), find: jest.fn((f) => { userFilters.push(f); return chain([]); }) };
jest.unstable_mockModule("../../models/User.js", () => ({ default: UserM }));
jest.unstable_mockModule("../../models/UserAuth.js", () => ({ default: { findOne: jest.fn(() => chain({ tokenVersion: 0 })) } }));
jest.unstable_mockModule("../../models/RefreshToken.js", () => ({ default: { findActiveSessionById: jest.fn(async () => ({})) } }));
jest.unstable_mockModule("../../models/PlatformConfig.js", () => ({ default: { findOne: jest.fn(() => chain({})) } }));
jest.unstable_mockModule("../../models/AuditLog.js", () => ({ default: { create: jest.fn(async () => ({})) } }));
jest.unstable_mockModule("../../middleware/auditLog.js", () => ({ auditLog: () => (req, res, next) => next() }));
jest.unstable_mockModule("../../services/notification.service.js", () => ({ sendNotification: jest.fn(async () => {}) }));
jest.unstable_mockModule("../../utils/cache.js", () => ({ cacheMiddleware: (_ttl, keyFn) => (req, res, next) => {
  if (req.headers.authorization) return next();
  const key = keyFn(req);
  if (statsCache.has(key)) return res.json(statsCache.get(key));
  const json = res.json.bind(res);
  res.json = data => { if (res.statusCode === 200) statsCache.set(key, data); return json(data); };
  next();
}, CACHE_TTL: { STATS: 1 }, cacheDelPattern: jest.fn(), cacheGet: jest.fn(), cacheSet: jest.fn() }));
for (const [file, name] of [["Car", "Car"], ["Escrow", "Escrow"], ["Bid", "Bid"], ["Payment", "Payment"], ["AdminAlert", "AdminAlert"], ["SupportTicket", "SupportTicket"], ["FraudDetection", "FraudDetection"], ["DealerVerification", "DealerVerification"]]) {
  jest.unstable_mockModule(`../../models/${file}.js`, () => ({ default: { countDocuments: countFor(name), aggregate: jest.fn(async () => { if (broken.has(`${name}.aggregate`)) throw new Error("agg"); return [{ total: 77 }]; }), find: jest.fn(() => chain([])) } }));
}
jest.unstable_mockModule("../../services/review.service.js", () => ({ listAdminReviews: jest.fn(async () => { if (broken.has("reviews")) throw new Error("reviews"); return { total: 3 }; }), moderateReview: jest.fn(), deleteReview: jest.fn() }));
jest.unstable_mockModule("../../utils/supabase.js", () => ({ initSupabase: jest.fn(), checkSupabaseReadiness: async () => ({ ok: true }), isSupabaseConnected: () => true, default: null, getSupabase: () => ({ rpc: jest.fn(), from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }) }));

const adminRoutes = (await import("../../routes/adminRoutes.js")).default;
const ID = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const roles = { admin: ID(3), marketing: ID(4) };
users[roles.admin] = { _id: roles.admin, id: roles.admin, email: "admin@example.test", role: "admin", name: "a", status: "approved", emailVerified: true };
users[roles.marketing] = { _id: roles.marketing, id: roles.marketing, email: "m@example.test", role: "marketing", name: "m", status: "approved", emailVerified: true };
const token = (id) => jwt.sign({ id, tokenVersion: 0 }, SECRET, { expiresIn: "1h" });
let server; let base;
beforeAll(async () => { const app = express(); app.use(express.json()); app.use((req, res, next) => { req.cookies = Object.fromEntries((req.headers.cookie || "").split("; ").filter(x => x.includes("=")).map(x => x.split("="))); next(); }); app.use("/api/admin", adminRoutes); app.use((e, q, r, _n) => r.status(e.statusCode || 500).json({ success: false, message: e.message })); server = http.createServer(app); await new Promise((r) => server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${server.address().port}`; });
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => { userCounts = {}; broken = new Set(); userFilters.length = 0; statsCache.clear(); users[roles.admin].revokedPermissions = []; UserM.countDocuments.mockClear(); });
const get = (path, who = "admin") => fetch(base + path, { headers: { authorization: `Bearer ${token(roles[who])}` } }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));

describe("D-8 /stats", () => {
  test("departmental accounts never query or receive protected user, finance or vehicle counts", async () => {
    userCounts["User|*"] = 987;
    const { status, body } = await get("/api/admin/stats", "marketing");
    expect(status).toBe(200);
    expect(body.stats.totalUsers).toBeNull();
    expect(body.stats.totalRevenue).toBeNull();
    expect(body.stats.totalCars).toBeNull();
    expect(body.stats.totalPayments).toBeNull();
    expect(body.restricted).toEqual(expect.arrayContaining(["totalUsers", "revenueAgg", "totalCars", "totalPayments"]));
    expect(body.unavailable).toEqual([]);
    expect(UserM.countDocuments).not.toHaveBeenCalled();
  });
  test("cookie sessions cannot reuse a broader scope's cached response", async () => {
    userCounts["User|*"] = 987;
    const cookieGet = async (who) => {
      const res = await fetch(base + "/api/admin/stats", { headers: { cookie: "token=" + token(roles[who]) } });
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("no-store");
      return res.json();
    };
    expect((await cookieGet("admin")).stats.totalUsers).toBe(987);
    expect((await cookieGet("marketing")).stats.totalUsers).toBeNull();
    expect(statsCache.size).toBe(2);
    expect((await cookieGet("admin")).stats.totalRevenue).toBe(77);
  });
  test("revoked duties are not restored by the administrator role default", async () => {
    users[roles.admin].revokedPermissions = ["manage_users", "manage_finance", "manage_cars"];
    const result = await get("/api/admin/stats");
    expect(result.status).toBe(200);
    for (const metric of ["totalUsers", "totalRevenue", "totalCars"]) expect(result.body.stats[metric]).toBeNull();
    expect((await get("/api/admin/users")).status).toBe(403);
    expect((await get("/api/admin/cars")).status).toBe(403);
  });
  test("all sources healthy ⇒ numbers, empty unavailable list, real zeros preserved", async () => {
    userCounts['User|{"role":"dealer","status":"pending"}'] = 0;
    const { status, body } = await get("/api/admin/stats");
    expect(status).toBe(200);
    expect(body.unavailable).toEqual([]);
    expect(body.stats.pendingDealers).toBe(0);
    expect(body.stats.totalRevenue).toBe(77);
  });
  test("one unreadable source (SupportTicket, as on the hosted DB) no longer blanks the other tiles", async () => {
    broken.add("SupportTicket");
    userCounts['User|*'] = 12;
    const { status, body } = await get("/api/admin/stats");
    expect(status).toBe(200);
    expect(body.stats.supportQueue).toBeNull();
    expect(body.unavailable).toEqual(["supportQueue"]);
    expect(body.stats.totalUsers).toBe(12);
  });
  test("several unreadable sources are each named, none defaulted to 0", async () => {
    ["AdminAlert", "DealerVerification", "FraudDetection", "Escrow.aggregate"].forEach((b) => broken.add(b));
    broken.add("reviews");
    const { body } = await get("/api/admin/stats");
    expect(body.stats.activeAlerts).toBeNull();
    expect(body.stats.verificationQueue).toBeNull();
    expect(body.stats.fraudAlerts).toBeNull();
    expect(body.stats.totalRevenue).toBeNull();
    expect(body.stats.pendingReviews).toBeNull();
    expect(body.unavailable.sort()).toEqual(["activeAlerts", "fraudAlerts", "pendingReviews", "revenueAgg", "verificationQueue"]);
  });
  test("activeStaff counts KAYARD platform staff only (not banned, never dealer roles) and is null when unreadable", async () => {
    userCounts["User|*"] = 5;
    const ok = await get("/api/admin/stats");
    expect(ok.body.stats.activeStaff).toBe(5);
    const staffCall = UserM.countDocuments.mock.calls.map((c) => c[0]).find((f) => f && f.isBanned === false && f.role?.$in);
    expect(staffCall.role.$in).toEqual(expect.arrayContaining(["admin", "superadmin", "moderator"]));
    expect(staffCall.role.$in).not.toContain("dealer");
    expect(staffCall.role.$in).not.toContain("user");
    broken.add("User");
    const down = await get("/api/admin/stats");
    expect(down.body.stats.activeStaff).toBeNull();
    expect(down.body.unavailable).toContain("activeStaff");
  });
  test("alerts mirrors disputed escrows and is null (not 0) when that source fails", async () => {
    broken.add("Escrow");
    const { body } = await get("/api/admin/stats");
    expect(body.stats.alerts).toBeNull();
  });
  test("a role without analytics/dashboard rights still passes the any-staff stats gate but nobody unauthenticated does", async () => {
    expect((await get("/api/admin/stats", "marketing")).status).toBe(200); // documented decision OD-5
    expect((await fetch(`${base}/api/admin/stats`)).status).toBe(401);
  });
});

describe("D-9 pending dealer queue link", () => {
  test("pendingApproval with role=dealer lists dealers only", async () => {
    await get("/api/admin/users?pendingApproval=true&role=dealer");
    const f = userFilters.at(-1);
    expect(f.role).toBe("dealer");
    expect(f.status).toBe("pending");
  });
  test("pendingApproval without a role is the dealer onboarding queue only (personal accounts need no approval)", async () => {
    await get("/api/admin/users?pendingApproval=true");
    expect(userFilters.at(-1).role).toBe("dealer");
  });
  test("a non-seller role cannot widen the pending queue to arbitrary roles", async () => {
    const r = await get("/api/admin/users?pendingApproval=true&role=superadmin");
    if (r.status === 200) expect(userFilters.at(-1).role).toBe("dealer");
    else expect(r.status).toBe(400); // rejected by query validation — equally safe
    expect(userFilters.every((f) => f.role !== "superadmin" || f.status !== "pending")).toBe(true);
  });
});

describe("Seller Management server-side status tabs and role filters", () => {
  test("status=pending / approved are answered by the database filter", async () => {
    for (const status of ["pending", "approved"]) {
      const r = await get(`/api/admin/users?role=dealer&status=${status}`);
      expect(r.status).toBe(200);
      expect(userFilters.at(-1)).toMatchObject({ role: "dealer", status });
    }
  });
  test("an unknown status value is ignored, never injected into the query", async () => {
    const r = await get("/api/admin/users?role=dealer&status=%7B%22%24ne%22%3Anull%7D");
    expect(r.status).toBe(200);
    expect(userFilters.at(-1).status).toBeUndefined();
  });
  test("banned=true narrows to suspended accounts", async () => {
    await get("/api/admin/users?role=dealer&banned=true");
    expect(userFilters.at(-1)).toMatchObject({ role: "dealer", isBanned: true });
  });
  test("the retired individual_seller role filter is rejected with 400", async () => {
    const r = await get("/api/admin/users?role=individual_seller");
    expect(r.status).toBe(400);
  });
  test.each(["superadmin", "dealer", "user"])("the Users screen role filter %s is accepted (it was rejected with 400)", async (role) => {
    const r = await get(`/api/admin/users?role=${role}`);
    expect(r.status).toBe(200);
    expect(userFilters.at(-1).role).toBe(role);
  });
});
