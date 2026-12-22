import { createClient } from "@supabase/supabase-js";

let client = null;
let connected = false;

const PLACEHOLDERS = new Set([
  "",
  "<supabase-service-role-key>",
  "<project-ref>",
  "https://<project-ref>.supabase.co",
]);

const isConfiguredValue = (value) => !PLACEHOLDERS.has(String(value || "").trim());

/**
 * Deploy-order safety net for the kayad_ -> kayard_ database function rename.
 * The backend calls kayard_* functions. If the database has not had the rename migrations applied yet,
 * PostgREST answers PGRST202 / 404 and every login refresh, session check and registration fails with a 500.
 * Only for a missing kayard_* function, the SAME request is repeated once against the old kayad_* name.
 * Nothing else is retried, and once the migrations are applied the fallback is never reached.
 */
export const installLegacyRpcFallback = (target) => {
  if (!target || typeof target.rpc !== "function") return;
  const original = target.rpc.bind(target);
  target.rpc = (fn, ...rest) => {
    const builder = original(fn, ...rest);
    if (typeof fn !== "string" || !fn.startsWith("kayard_") || typeof builder?.then !== "function") return builder;
    const originalThen = builder.then.bind(builder);
    let retried = false;
    builder.then = (onFulfilled, onRejected) => originalThen(async (res) => {
      const missing = res?.error && (res.error.code === "PGRST202" || res.status === 404) && !retried;
      if (!missing) return onFulfilled ? onFulfilled(res) : res;
      retried = true;
      try {
        builder.url.pathname = builder.url.pathname.replace(`/rpc/${fn}`, `/rpc/kayad_${fn.slice("kayard_".length)}`);
        const legacy = await new Promise((resolve, reject) => originalThen(resolve, reject));
        const out = legacy?.error ? res : legacy; // the legacy name failing too keeps the original, clearer error
        return onFulfilled ? onFulfilled(out) : out;
      } catch {
        return onFulfilled ? onFulfilled(res) : res;
      }
    }, onRejected);
    return builder;
  };
};

export const initSupabase = () => {
  // Re-initialization must be deterministic. This matters for tests, local
  // restart tooling, and any process that reloads configuration without a
  // full process restart. Never retain a previously initialized client when
  // the current environment is incomplete.
  client = null;
  connected = false;

  const supabaseUrl = process.env.SUPABASE_URL || "";
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "";

  if (!isConfiguredValue(supabaseUrl) || !isConfiguredValue(supabaseServiceKey)) {
    console.log("ℹ️  Supabase not configured — set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
    return;
  }

  try {
    client = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    installLegacyRpcFallback(client);
    connected = true;
    console.log("✅ Supabase client initialized");
  } catch (err) {
    console.error("❌ Supabase client init failed:", err.message);
    client = null;
  }
};

export const getSupabase = () => {
  if (!client) throw new Error("Supabase not initialized — call initSupabase() first");
  return client;
};

export const isSupabaseConnected = () => connected && Boolean(client);

/**
 * Perform a bounded readiness probe against a lightweight canonical table.
 * Client initialization alone is not sufficient to declare the service ready:
 * DNS, network, Supabase availability, or schema problems can still make the
 * database unusable. The timeout prevents health probes from hanging.
 */
export const checkSupabaseReadiness = async ({ timeoutMs = 2500 } = {}) => {
  if (!isSupabaseConnected()) return { ready: false, reason: "not_configured" };

  const timeout = new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error("Supabase readiness probe timed out")), timeoutMs);
    timer.unref?.();
  });

  try {
    const probe = getSupabase().from("cars").select("id", { count: "exact", head: true }).limit(1);
    const { error } = await Promise.race([probe, timeout]);
    if (error) return { ready: false, reason: "database_error", error: error.message };
    return { ready: true };
  } catch (error) {
    return { ready: false, reason: "database_error", error: error?.message || "Supabase readiness probe failed" };
  }
};

export default client;
