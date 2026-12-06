// Launch audit: anonymous visitors (no refresh cookie) must never consume or hit the failed-refresh limiter; token probing still must.
import http from "http";
import express from "express";
import cookieParser from "cookie-parser";
process.env.REFRESH_FAILURE_RATE_LIMIT_MAX = "5";
const { refreshLimiter } = await import("../../middleware/rateLimiter.js");

let server, base;
beforeAll(async () => {
  const app = express(); app.set("trust proxy", 1); app.use(cookieParser());
  app.post("/refresh", refreshLimiter, (req, res) => res.status(req.cookies.refreshToken === "good" ? 200 : 401).json({ ok: req.cookies.refreshToken === "good" }));
  server = http.createServer(app); await new Promise((r) => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => new Promise((r) => server.close(r)));
const hit = (cookie, ip) => fetch(`${base}/refresh`, { method: "POST", headers: { "x-forwarded-for": ip, ...(cookie ? { cookie: `refreshToken=${cookie}` } : {}) } }).then((x) => x.status);

test("30 token-less anonymous page loads never trigger 429 and never block a real session on the same address", async () => {
  const ip = "198.51.100.10";
  for (let i = 0; i < 30; i++) expect(await hit(null, ip)).toBe(401);
  expect(await hit("good", ip)).toBe(200);
});
test("probing with bad cookies is still limited per address (other addresses unaffected)", async () => {
  const ip = "198.51.100.20"; const seen = [];
  for (let i = 0; i < 8; i++) seen.push(await hit("bad", ip));
  expect(seen.slice(0, 5).every((s) => s === 401)).toBe(true);
  expect(seen.slice(5).every((s) => s === 429)).toBe(true);
  expect(await hit("bad", "198.51.100.21")).toBe(401);
});
