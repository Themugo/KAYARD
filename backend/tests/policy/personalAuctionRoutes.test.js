// Route + lifecycle wiring for personal-account auctions (owner decision 2026-12-18).
import { describe, test, expect, jest, beforeAll, afterAll, beforeEach } from "@jest/globals";
import http from "http";
import express from "express";

let grants = {}; let globalEnabled = true;
let users = {};
jest.unstable_mockModule("../../db/index.js", () => ({
  findOne: jest.fn(async (t, f) => (t === "personal_auction_grants" ? grants[f.user_id] || null : t === "system_settings" ? { value: { enabled: globalEnabled } } : null)),
  findById: jest.fn(async (t, id) => (t === "users" ? users[id] || null : null)),
  findAll: jest.fn(async () => []), create: jest.fn(), update: jest.fn(),
}));
jest.unstable_mockModule("../../middleware/auth.js", () => ({
  protect: (req, res, next) => { const u = users[req.headers["x-user"]]; if (!u) return res.status(401).json({ success: false }); req.user = u; next(); },
  allowRoles: (...roles) => (req, res, next) => (roles.includes(req.user.role) ? next() : res.status(403).json({ success: false, message: "role" })),
}));
// dealerWorkspaceAccess stand-in: owner passes; a staff member needs canManageAuctions (same contract as the real middleware, which has its own tests)
let staffPerms = {};
jest.unstable_mockModule("../../middleware/dealerWorkspace.js", () => ({
  dealerWorkspaceAccess: (needed) => (req, res, next) => {
    if (req.user.role === "dealer") return next();
    const org = staffPerms[req.user.id];
    if (!org) return res.status(403).json({ success: false, code: "DEALER_ORG_ACCESS_REQUIRED" });
    if (!needed.some((p) => org[p] === true)) return res.status(403).json({ success: false, code: "DEALER_PERMISSION_REQUIRED", requiredPermission: needed });
    req.actingMember = { id: req.user.id }; req.user = { id: "dlr", role: "dealer" }; next();
  },
}));
jest.unstable_mockModule("../../middleware/dealerVerification.js", () => ({ requireDealerVerification: (req, res, next) => next() }));
const saveAuctionSetup = jest.fn(async ({ body }) => ({ setup: { publication_status: "ready", config: body.config }, validationErrors: [], readiness: { publishable: true } }));
const publishAuctionSetup = jest.fn(async () => ({ setup: { publication_status: "published" } }));
jest.unstable_mockModule("../../services/auctionSetup.service.js", () => ({ getAuctionSetup: jest.fn(), saveAuctionSetup, publishAuctionSetup, requestAuctionAmendment: jest.fn() }));
jest.unstable_mockModule("../../services/auctionPlatformPolicy.service.js", () => ({ getAuctionPlatformPolicy: async () => ({}), enforceAuctionPlatformPolicy: () => [], getDealerAuctionCapabilities: async () => ({}) }));
jest.unstable_mockModule("../../middleware/asyncHandler.js", () => ({ default: (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next) }));

const router = (await import("../../routes/auctionSetupRoutes.js")).default;
const CAR = "55555555-5555-4555-8555-555555555555";
let server; let base;
beforeAll(async () => {
  const app = express(); app.use(express.json()); app.use("/api/dealer", router);
  app.use((err, req, res, _n) => res.status(err.status || 500).json({ success: false, code: err.code, message: err.message }));
  server = http.createServer(app); await new Promise((r) => server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));
const U = "11111111-1111-4111-8111-111111111111";
beforeEach(() => {
  staffPerms = {}; grants = {}; globalEnabled = true; saveAuctionSetup.mockClear(); publishAuctionSetup.mockClear();
  users = { stf: { id: "stf", role: "user", emailVerified: true }, [U]: { id: U, role: "user", status: "approved", emailVerified: true }, unv: { id: "unv", role: "user", emailVerified: false }, dlr: { id: "dlr", role: "dealer", emailVerified: true } };
});
const call = (method, path, as, body) => fetch(base + path, { method, headers: { "content-type": "application/json", "x-user": as }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }));
const input = { startingBid: 800000, reservePrice: 900000, startsAt: "2027-01-10T08:00:00Z", endsAt: "2027-01-14T08:00:00Z", collectionLocation: "Nairobi", termsAccepted: true };
const setupUrl = `/api/dealer/cars/${CAR}/auction/personal-setup`;
const pubUrl = `/api/dealer/cars/${CAR}/auction/personal-publish`;

describe("personal-setup route", () => {
  test("no grant -> 403 PERSONAL_AUCTION_NOT_GRANTED, nothing saved", async () => {
    const r = await call("PUT", setupUrl, U, input);
    expect(r.status).toBe(403); expect(r.body.code).toBe("PERSONAL_AUCTION_NOT_GRANTED");
    expect(saveAuctionSetup).not.toHaveBeenCalled();
  });
  test("global OFF blocks existing grants and exposes an honest status", async () => {
    grants[U] = { status: "granted" }; globalEnabled = false;
    const r = await call("PUT", setupUrl, U, input);
    expect(r.status).toBe(403); expect(r.body.code).toBe("PERSONAL_AUCTION_SELLING_DISABLED");
    expect(saveAuctionSetup).not.toHaveBeenCalled();
    const status = await call("GET", "/api/dealer/personal-auction/status", U);
    expect(status.body).toMatchObject({ granted: false, globalEnabled: false, individualGranted: true });
    expect((await call("POST", pubUrl, U)).status).toBe(403);
  });
  test("revoked grant -> 403", async () => {
    grants[U] = { status: "revoked" };
    expect((await call("PUT", setupUrl, U, input)).status).toBe(403);
  });
  test("granted: saved with platform-fixed rules, seller values kept", async () => {
    grants[U] = { status: "granted" };
    const r = await call("PUT", setupUrl, U, input);
    expect(r.status).toBe(200);
    const cfg = saveAuctionSetup.mock.calls[0][0].body.config;
    expect(cfg).toMatchObject({ startingBid: 800000, reservePrice: 900000, bidIncrement: 5000, commitment: { recipient: "platform", required: true }, settlement: { mode: "escrow" } });
    expect(r.body.fixedRules).toMatchObject({ bidIncrement: 5000, commitmentPercent: 5 });
  });
  test("granted but tries to set a dealer-only rule -> 400, nothing saved", async () => {
    grants[U] = { status: "granted" };
    const r = await call("PUT", setupUrl, U, { ...input, bidIncrement: 1, commitment: { recipient: "organizer" } });
    expect(r.status).toBe(400); expect(r.body.code).toBe("PERSONAL_AUCTION_RULE_FIXED");
    expect(saveAuctionSetup).not.toHaveBeenCalled();
  });
  test("unverified e-mail is refused even with a grant", async () => {
    grants.unv = { status: "granted" };
    expect((await call("PUT", setupUrl, "unv", input)).status).toBe(403);
  });
  test("a dealer cannot use the personal endpoint; a stranger gets 401", async () => {
    expect((await call("PUT", setupUrl, "dlr", input)).status).toBe(403);
    expect((await call("PUT", setupUrl, "nobody", input)).status).toBe(401);
  });
  test("grant store unreadable -> 503 (fail closed)", async () => {
    const db = await import("../../db/index.js");
    db.findOne.mockRejectedValueOnce(new Error("down"));
    expect((await call("PUT", setupUrl, U, input)).status).toBe(503);
  });
});

describe("personal-publish route", () => {
  test("needs the grant; with it, publish runs (the service applies the per-vehicle safety gate)", async () => {
    expect((await call("POST", pubUrl, U)).status).toBe(403);
    expect(publishAuctionSetup).not.toHaveBeenCalled();
    grants[U] = { status: "granted" };
    expect((await call("POST", pubUrl, U)).status).toBe(200);
    expect(publishAuctionSetup).toHaveBeenCalledTimes(1);
  });
});

describe("dealer routes keep working unchanged", () => {
  test("dealer setup needs no grant", async () => {
    expect((await call("PUT", `/api/dealer/cars/${CAR}/auction/setup`, "dlr", { startingBid: 1 })).status).toBe(200);
  });
});

describe("staff and dealer auction setup (per-staff activation)", () => {
  const dUrl = `/api/dealer/cars/${CAR}/auction/setup`;
  test("staff member WITHOUT the auction permission is refused", async () => {
    staffPerms.stf = { canListCars: true, canEditCars: true };
    const r = await call("PUT", dUrl, "stf", { startingBid: 1 });
    expect(r.status).toBe(403); expect(r.body.code).toBe("DEALER_PERMISSION_REQUIRED");
    expect(saveAuctionSetup).not.toHaveBeenCalled();
  });
  test("staff member with canManageAuctions saves for the DEALERSHIP, not for themselves", async () => {
    staffPerms.stf = { canManageAuctions: true };
    const r = await call("PUT", dUrl, "stf", { startingBid: 1 });
    expect(r.status).toBe(200);
    expect(saveAuctionSetup.mock.calls[0][0].userId).toBe("dlr");
  });
  test("staff with the permission can publish; switching it off again blocks immediately", async () => {
    staffPerms.stf = { canManageAuctions: true };
    expect((await call("POST", `/api/dealer/cars/${CAR}/auction/publish`, "stf")).status).toBe(200);
    staffPerms.stf = { canManageAuctions: false };
    expect((await call("POST", `/api/dealer/cars/${CAR}/auction/publish`, "stf")).status).toBe(403);
  });
  test("a non-member personal account cannot reach the dealer setup", async () => {
    expect((await call("PUT", dUrl, U, { startingBid: 1 })).status).toBe(403);
  });
});

describe("personal-auction status endpoint", () => {
  test("not granted -> granted:false with the fixed rules; needs no grant to read", async () => {
    const r = await call("GET", "/api/dealer/personal-auction/status", U);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ granted: false, fixedRules: { bidIncrement: 5000, commitmentPercent: 5, commitmentHeldBy: "KAYARD.KE" } });
    expect(r.body.sellerFields).toContain("startingBid"); expect(r.body.sellerFields).not.toContain("bidIncrement");
  });
  test("granted -> granted:true", async () => {
    grants[U] = { status: "granted" };
    expect((await call("GET", "/api/dealer/personal-auction/status", U)).body.granted).toBe(true);
  });
  test("a dealer is refused", async () => { expect((await call("GET", "/api/dealer/personal-auction/status", "dlr")).status).toBe(403); });
});
