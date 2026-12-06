// Ad Manager hardening: public projection, event dedupe, legacy route removal. Mocked model, no database.
import { jest, beforeAll, afterAll } from "@jest/globals";
import express from "express";
import http from "http";

const rows = [
  { id: "11111111-1111-4111-8111-111111111111", placement: "top_ticker", title: "A", status: "active", isVisible: true, createdBy: "staff-1", impressions: 9, clicks: 3, buttonUrl: "https://example.com", backgroundColor: "#000000", textColor: "#ffffff", opacity: 100, displayMode: "scroll", scrollDurationSeconds: 28, fadeDurationMs: 4500, sortOrder: 0, button_url: "https://example.com", created_by: "staff-1" },
];
const inc = jest.fn(async () => rows[0]);
jest.unstable_mockModule("../../models/AdSlot.js", () => ({
  default: {
    find: () => ({ sort: () => ({ lean: async () => rows }) }),
    findById: async (id) => rows.find((r) => r.id === id) || null,
    findByIdAndUpdate: inc,
  },
}));
jest.unstable_mockModule("../../config/redis.js", () => ({ getRedisClient: () => null }));

const { default: adSlotRoutes } = await import("../../routes/adSlotRoutes.js");
const { __resetAdEventDedupeForTests } = await import("../../services/adEventDedupe.js");
const { toPublicAd } = await import("../../services/advertising.service.js");

const app = express();
app.set("trust proxy", 1);
app.use(express.json());
app.use("/api/ads", adSlotRoutes);
const ID = rows[0].id;
let server; let base;
beforeAll(async () => { await new Promise((r) => { server = http.createServer(app).listen(0, r); }); base = `http://127.0.0.1:${server.address().port}`; });
afterAll(() => new Promise((r) => server.close(r)));
// tiny supertest-like helper
const request = () => ({
  get: (path) => ({ then: (ok, bad) => call("GET", path).then(ok, bad) }),
  post: (path) => { const h = { "content-type": "application/json" }; const o = { set(k, v) { h[k] = v; return o; }, send(b) { return call("POST", path, b, h); } }; return o; },
});
async function call(method, path, body, headers = { "content-type": "application/json" }) {
  const r = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

beforeEach(() => { inc.mockClear(); __resetAdEventDedupeForTests(); });

describe("public ad projection", () => {
  test("never exposes internal fields or snake_case duplicates", async () => {
    const res = await request().get("/api/ads");
    expect(res.status).toBe(200);
    const keys = Object.keys(res.body.data[0]);
    for (const banned of ["createdBy", "created_by", "impressions", "clicks", "status", "isVisible", "button_url"]) expect(keys).not.toContain(banned);
    expect(keys).toEqual(expect.arrayContaining(["id", "title", "buttonUrl", "placement"]));
  });
  test("toPublicAd drops unknown keys", () => {
    expect(Object.keys(toPublicAd({ id: "x", title: "t", secret: 1 }))).toEqual(["id", "title"]);
  });
});

describe("ad events", () => {
  test("repeat impressions from the same visitor are accepted but counted once", async () => {
    const codes = [];
    for (let i = 0; i < 25; i += 1) codes.push((await request().post(`/api/ads/${ID}/events`).send({ type: "impression" })).status);
    expect(codes.every((c) => c === 202)).toBe(true);
    expect(inc).toHaveBeenCalledTimes(1);
  });
  test("impression and click are counted separately", async () => {
    await request().post(`/api/ads/${ID}/events`).send({ type: "impression" });
    await request().post(`/api/ads/${ID}/events`).send({ type: "click" });
    expect(inc).toHaveBeenCalledTimes(2);
  });
  test("a different visitor is counted", async () => {
    await request().post(`/api/ads/${ID}/events`).set("User-Agent", "a").send({ type: "impression" });
    await request().post(`/api/ads/${ID}/events`).set("User-Agent", "b").send({ type: "impression" });
    expect(inc).toHaveBeenCalledTimes(2);
  });
  test("bad type is 400 and bad id is 400", async () => {
    expect((await request().post(`/api/ads/${ID}/events`).send({ type: "x" })).status).toBe(400);
    expect((await request().post(`/api/ads/not-a-uuid/events`).send({ type: "click" })).status).toBe(400);
  });
  test("per-address rate limit returns 429 after the cap", async () => {
    let last = 0;
    for (let i = 0; i < 70; i += 1) last = (await request().post(`/api/ads/${ID}/events`).set("User-Agent", `ua-${i}`).send({ type: "impression" })).status;
    expect(last).toBe(429);
  });
});
