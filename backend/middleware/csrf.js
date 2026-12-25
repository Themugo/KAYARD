
import crypto from "crypto";
import { AppError } from "../utils/AppError.js";

// Generate CSRF token. The token is deliberately independent of express-session
// so anonymous API requests never require a Redis-backed session write just to
// obtain browser CSRF state.
export const generateCsrfToken = () => {
  return crypto.randomBytes(32).toString("hex");
};

// External callbacks are authenticated by their own signature/API-key/IP controls.
// They must never depend on a browser session or CSRF token. Keep this list
// explicit so a newly added public callback does not silently bypass CSRF.
const CSRF_EXEMPT_PATHS = [
  "/api/payments/callback",
  "/api/payments/b2c/callback",
  "/api/payments/b2c/timeout",
  "/api/bids/mpesa/callback",
  // Legacy escrow-vault callback namespace retained for deployments that
  // still route this provider callback through the shared /api middleware.
  "/api/escrow-vault/webhook/",
  "/api/sms-bidding/webhook/",
  "/api/webhooks/",
  // Provider delivery-status webhooks; each handler authenticates by shared secret / provider signature.
  "/api/communications/webhooks/",
];

const isCsrfExemptPath = (path = "") =>
  CSRF_EXEMPT_PATHS.some(
    (prefix) => prefix.endsWith('/') ? path.startsWith(prefix) : path === prefix || path === `${prefix}/`
  );

// csrfProtection is mounted with app.use("/api", ...), where Express strips the mount point from req.path
// ("/payments/callback"), so the allowlist above never matched and every provider callback received 403
// (D-FIN-1). Rebuild the full path from baseUrl and fold the versioned alias (/api/v1/...) onto /api/....
const fullRequestPath = (req) =>
  `${req.baseUrl || ""}${req.path || ""}`.replace(
    /^\/api\/v\d+(?=\/)/,
    "/api"
  );

// Validate CSRF token using the stateless double-submit-cookie contract.
// Browser state-changing requests must present the same unpredictable token in
// both the XSRF cookie and request header/body. Bearer credentials alone do not grant an exemption.
export const csrfProtection = (req, res, next) => {
  const sensitiveMethods = ["POST", "PUT", "PATCH", "DELETE"];

  if (!sensitiveMethods.includes(req.method)) return next();

  // External machine-to-machine callbacks use their own authentication.
  if (isCsrfExemptPath(fullRequestPath(req))) return next();

  // Bearer Authorization is NOT a CSRF bypass. A browser attacker can add an
  // Authorization header, so authentication scheme alone is insufficient.
  // Explicit machine-to-machine routes may set req.kayardMachineAuthenticated
  // after validating their own non-browser credential. Provider callbacks are
  // already handled by the explicit path allowlist above.
  if (req.kayardMachineAuthenticated === true) return next();

  const token = req.headers["x-csrf-token"] || req.body?._csrf;
  const cookieToken = req.cookies?.["XSRF-TOKEN"];

  if (!token || !cookieToken || token !== cookieToken) {
    return next(AppError.forbidden("CSRF token validation failed"));
  }

  next();
};

// Resolve the cookie domain. KAYARD.KE has ONE public domain (kayard.co.ke); the site and the API share it, so the
// CSRF cookie is scoped to it. Any other host (localhost, preview aliases, a retired domain that is only redirecting)
// keeps a host-only cookie: a browser rejects a cookie whose Domain does not match the page it is on, which is exactly
// how a CSRF cookie issued with a foreign Domain made every state-changing request fail with "CSRF token validation failed".
const getCsrfCookieDomain = (hostname) => {
  if (hostname === "kayard.co.ke" || hostname.endsWith(".kayard.co.ke")) return ".kayard.co.ke";
  return undefined;
};

// Middleware to generate and send a CSRF token.
//
// This is intentionally a stateless double-submit-cookie implementation. CSRF
// protection must not turn anonymous API availability into a Redis/session
// dependency. express-session remains available for workflows that explicitly
// need a server-side session, while ordinary browser/API requests do not create
// or persist a session merely to obtain a CSRF token.
export const csrfToken = (req, res, next) => {
  const cookieToken = req.cookies?.["XSRF-TOKEN"];
  const token = cookieToken || generateCsrfToken();

  // Behind the Vercel rewrite the API sees its own host; the browser is on the host in X-Forwarded-Host.
  // The cookie Domain must match the host the BROWSER is on.
  const forwardedHost = String(req.headers?.["x-forwarded-host"] || "").split(",")[0].trim();
  const hostname = String(
    forwardedHost || req.hostname || req.headers?.host || ""
  )
    .split(":")[0]
    .toLowerCase();

  const cookieDomain = getCsrfCookieDomain(hostname);

  // Remove any legacy host-only token first when issuing a shared domain cookie.
  // This prevents duplicate cookies with the same name from causing ambiguity.
  if (cookieDomain && typeof res.clearCookie === "function") {
    res.clearCookie("XSRF-TOKEN", { path: "/" });
  }

  res.cookie("XSRF-TOKEN", token, {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    ...(cookieDomain ? { domain: cookieDomain } : {}),
    path: "/",
    maxAge: 24 * 60 * 60 * 1000,
  });

  res.setHeader("Cache-Control", "no-store");
  res.locals.csrfToken = token;

  next();
};
