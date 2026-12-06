import crypto from "crypto";
import { getRedisClient } from "../config/redis.js";

// Public counters (ad impressions/clicks, vehicle page views) are public, unauthenticated writes, so they are bounded two ways:
//  1. a per-IP rate limit (adEventLimiter, in the router), and
//  2. this per-visitor dedupe: one impression per visitor per ad per window, one click per visitor per ad per short window.
// Redis is used when available; otherwise a bounded in-process map keeps the same behaviour on a single instance.
export const DEDUPE_WINDOWS_SECONDS = { ad: { impression: 30 * 60, click: 30 }, car: { view: 30 * 60 } };
const memory = new Map();
const MEMORY_MAX = 20000;

function visitorKey(req, scope, id, type) {
  const who = crypto
    .createHash("sha256")
    .update(`${req.ip || ""}|${String(req.get?.("user-agent") || "").slice(0, 200)}`)
    .digest("hex")
    .slice(0, 24);
  return `kayard:dedupe:${scope}:${id}:${type}:${who}`;
}

/** Returns true when this event should be counted, false when it is a repeat inside the window. */
export async function claimVisitorEvent(req, scope, id, type) {
  const ttl = DEDUPE_WINDOWS_SECONDS[scope]?.[type];
  if (!ttl) return false;
  const key = visitorKey(req, scope, id, type);
  try {
    const redis = getRedisClient();
    if (redis && redis.status === "ready") {
      const res = await redis.set(key, "1", "EX", ttl, "NX");
      return res === "OK";
    }
  } catch { /* fall through to memory */ }
  const now = Date.now();
  const until = memory.get(key);
  if (until && until > now) return false;
  if (memory.size >= MEMORY_MAX) {
    for (const [k, v] of memory) if (v <= now) memory.delete(k);
    if (memory.size >= MEMORY_MAX) memory.clear();
  }
  memory.set(key, now + ttl * 1000);
  return true;
}

export const __resetVisitorDedupeForTests = () => memory.clear();
