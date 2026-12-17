// The /api/admin/stats tile is served through cacheMiddleware(CACHE_TTL.STATS = 300 s). A cached tile may lag the database, but it must
// EVENTUALLY reflect the true count: after the TTL expires (or the key is deleted) the next request recomputes from the source.
// (Journey 26 therefore asserts totalUsers <= database count, never equality; this test proves the "eventually correct" half.)
import { jest, describe, it, expect, beforeEach, afterEach } from "@jest/globals";
const { cacheMiddleware, cacheDel, CACHE_TTL } = await import("../../utils/cache.js");

const KEY = "cache:GET:/api/admin/stats";
let source;
const call = () => new Promise((resolve) => {
  const req = { method: "GET", originalUrl: "/api/admin/stats", url: "/api/admin/stats", headers: {}, user: { id: "u" }, query: {} };
  const res = { statusCode: 200, headers: {}, headersSent: false, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, status(c) { this.statusCode = c; return this; },
    json(b) { resolve(b?.stats?.totalUsers); return this; } };
  cacheMiddleware(CACHE_TTL.STATS, () => KEY)(req, res, () => res.json({ stats: { totalUsers: source } }));
});
describe("admin stats cache refresh", () => {
  beforeEach(async () => { source = 10; await cacheDel(KEY); jest.useFakeTimers({ doNotFake: ["setTimeout", "nextTick", "setImmediate"], now: Date.now() }); });
  afterEach(() => jest.useRealTimers());
  it("serves the cached value inside the TTL, then the true count after expiry", async () => {
    expect(await call()).toBe(10);
    source = 14; // four users register
    expect(await call()).toBe(10);                       // still cached: allowed to lag
    jest.setSystemTime(Date.now() + (CACHE_TTL.STATS + 1) * 1000);
    expect(await call()).toBe(14);                       // eventually correct
  });
  it("reflects the true count immediately after the key is invalidated", async () => {
    expect(await call()).toBe(10);
    source = 15;
    await cacheDel(KEY);
    expect(await call()).toBe(15);
  });
});
