import { onJsonResponse } from "./responseHooks.js";
// backend/utils/cache.js
// ─────────────────────────────────────────────────────────────
// Redis caching with in-memory fallback.
// Zero-code to enable: add REDIS_URL=redis://localhost:6379 to .env
// Falls back to in-memory Map if Redis unavailable.
// ─────────────────────────────────────────────────────────────

import Redis from "ioredis";

let client = null;
let connected = false;
const memCache = new Map();
const memTTL = new Map();

export const initCache = async () => {
  const url = process.env.REDIS_URL || process.env.REDIS_URI;

  if (!url) {
    console.log("ℹ️  Cache: Redis disabled — using in-memory (not persistent)");
    return;
  }

  try {
    client = new Redis(url, {
      maxRetriesPerRequest: 3,
      retryStrategy: (times) => {
        if (times > 5) return null;
        return Math.min(times * 500, 3000);
      },
      lazyConnect: true,
    });

    client.on("error", (err) => {
      if (connected) console.error("❌ Redis error:", err.message);
      connected = false;
    });

    client.on("ready", () => {
      connected = true;
      console.log("✅ Redis connected:", url.replace(/:\/\/.*@/, "://***@"));
    });

    await client.connect();
  } catch (err) {
    console.warn("⚠️  Redis connection failed — falling back to in-memory:", err.message);
    client = null;
  }
};

export const cacheGet = async (key) => {
  try {
    if (client && connected) {
      const val = await client.get(key);
      return val ? JSON.parse(val) : null;
    }
    if (memCache.has(key)) {
      if (Date.now() > (memTTL.get(key) || 0)) {
        memCache.delete(key);
        memTTL.delete(key);
        return null;
      }
      return memCache.get(key);
    }
    return null;
  } catch {
    return null;
  }
};

export const cacheSet = async (key, value, ttlSeconds = 60) => {
  try {
    if (client && connected) {
      await client.setex(key, ttlSeconds, JSON.stringify(value));
    } else {
      memCache.set(key, value);
      memTTL.set(key, Date.now() + ttlSeconds * 1000);
    }
  } catch {}
};

export const cacheDel = async (...keys) => {
  try {
    if (client && connected) {
      await client.del(keys);
    } else {
      keys.forEach((k) => {
        memCache.delete(k);
        memTTL.delete(k);
      });
    }
  } catch {}
};

export const cacheDelPattern = async (pattern, { strict = false } = {}) => {
  try {
    // Clear local fallback entries even when Redis has recovered.
    const regex = new RegExp("^" + pattern.split("*").map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\  try {
    if (client && connected) {
      // Phase C.1:")).join(".*") + "$");
    for (const k of memCache.keys()) {
      if (regex.test(k)) { memCache.delete(k); memTTL.delete(k); }
    }
    if (strict && (process.env.REDIS_URL || process.env.REDIS_URI) && (!client || !connected)) {
      throw new Error("Redis unavailable during strict cache invalidation");
    }
    if (client && connected) {
      // Phase C.1: `client` is ioredis, whose SCAN takes positional arguments and returns [cursor, keys].
      // The previous node-redis-style call (`scan(cursor, { MATCH, COUNT })` + `reply.keys`) threw on every call
      // and the error was swallowed below, so no pattern invalidation ever reached Redis (verified against a
      // real Redis server; see backend/tests/integration/cache-invalidation.integration.test.js).
      let cursor = "0";
      do {
        const [next, keys] = await client.scan(cursor, "MATCH", pattern, "COUNT", 100);
        cursor = String(next);
        if (keys.length) await client.del(...keys);
      } while (cursor !== "0");
    }
  } catch (error) {
    // Default behaviour is unchanged (best-effort, silent). Phase 13F: callers that must report an honest outcome
    // (private-seller suspension/reinstatement) pass { strict: true } and receive the failure.
    if (strict) throw error;
  }
};

export const cacheMiddleware = (ttlSeconds = 60, keyFn = null) => {
  return (req, res, next) => {
    if (req.headers.authorization) return next();

    const key = keyFn ? keyFn(req) : `cache:${req.method}:${req.originalUrl}`;

    // Cache infrastructure is an optimization, never a request dependency.
    // Bound the lookup so Redis/network degradation cannot stall an API route.
    const lookup = Promise.race([
      cacheGet(key),
      new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), 250);
        timer.unref?.();
      }),
    ]).catch(() => null);

    lookup.then((cached) => {
      if (cached !== null && cached !== undefined) {
        res.setHeader("X-Cache", "HIT");
        res.json(cached);
        return;
      }

      onJsonResponse(res, (data) => {
        if (res.statusCode >= 200 && res.statusCode < 300) void cacheSet(key, data, ttlSeconds);
        if (!res.headersSent) res.setHeader("X-Cache", "MISS");
      });

      next();
    });
  };
};

export const isRedisConnected = () => connected;

export const CACHE_TTL = {
  CARS_LIST: 60,
  CAR_DETAIL: 30,
  STATS: 300,
  DEALER_SUMM: 120,
  SEARCH: 45,
};
