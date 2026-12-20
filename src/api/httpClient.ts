import axios from 'axios';
import { clearCSRFToken, getCSRFToken, getCsrfHeaders, setCSRFToken } from '../utils/csrf';

const configuredApiUrl = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');

// One transport contract for every browser API call:
//   - unset VITE_API_URL -> same-origin /api
//   - VITE_API_URL=/api -> same-origin /api
//   - VITE_API_URL=https://api.kayard.co.ke -> https://api.kayard.co.ke/api
//   - VITE_API_URL=https://api.kayard.co.ke/api -> same canonical API origin
// All service modules therefore keep using their existing /cars, /auth, etc.
// paths while the adapter normalizes /api-prefixed auth paths in httpRequest.
const apiOrigin = configuredApiUrl.replace(/\/api$/, '');
const API_URL = configuredApiUrl && apiOrigin && /^https?:\/\//i.test(apiOrigin)
  ? `${apiOrigin}/api`
  : '/api';

// Auth routes are mounted at /api/v1/auth on the backend. Axios already has
// /api in its baseURL, so the request path is /v1/auth/... in every deployment.
const CSRF_BOOTSTRAP_PATH = '/v1/auth/csrf';

export const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
  // A hanging request must not hang the UI forever — network
  // interruptions surface as an error the page can render honestly.
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

let csrfBootstrapPromise: Promise<void> | null = null;
let refreshSessionPromise: Promise<void> | null = null;

const ensureCsrfToken = async (): Promise<void> => {
  if (typeof document === 'undefined') return;
  if (getCSRFToken()) return;

  if (!csrfBootstrapPromise) {
    csrfBootstrapPromise = api
      .get(CSRF_BOOTSTRAP_PATH, { withCredentials: true })
      .then((response) => {
        const token = response?.data?.csrfToken;
        if (typeof token === 'string' && token.length >= 32) {
          // Keep a memory copy as well as the readable cookie. This matters
          // when the API is on api.kayard.co.ke and the UI is on a separate
          // KAYARD subdomain, or when a browser privacy mode hides a cookie
          // from document.cookie even though it is still sent to the API.
          setCSRFToken(token);
          return;
        }
        throw new Error('CSRF bootstrap did not return a valid token');
      })
      .finally(() => {
        csrfBootstrapPromise = null;
      });
  }

  await csrfBootstrapPromise;
};

api.interceptors.request.use(async (config) => {
  const method = String(config.method || 'get').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    // A brand-new browser has no XSRF cookie yet. Bootstrap it before the
    // first state-changing request; otherwise the server correctly rejects
    // registration/login/etc. with "CSRF token validation failed".
    await ensureCsrfToken();
  }
  Object.assign(config.headers, getCsrfHeaders(method));
  // A person who works for several dealerships names the one they are working in. The server only ever matches this against the caller's own
  // ACTIVE memberships (it can never add access), so a stale or forged value is refused, not trusted.
  try {
    const dealerOrg = typeof localStorage !== 'undefined' ? localStorage.getItem('kayard_dealer_org') : null;
    if (dealerOrg && /^[0-9a-f-]{36}$/i.test(dealerOrg) && String(config.url || '').startsWith('/dealer-platform')) config.headers['X-Dealer-Org'] = dealerOrg;
  } catch { /* storage unavailable: no selection is sent */ }
  // ROOT CAUSE of the platform-logo upload failure: this instance's default Content-Type is application/json, and axios 1.x
  // serialises FormData to JSON (a File becomes `{}`) whenever the effective Content-Type is JSON, so the server received
  // `{"logo":{}}` and no file. A multipart body must never be sent with the JSON default. Naming multipart here lets axios
  // (Node) / the browser (XHR) add the boundary; it applies to every FormData caller, not only the ones that remembered to ask.
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    // Name multipart so the JSON default can never flatten the files. Axios >= 1.x clears this header again in real browsers and web
    // workers (helpers/resolveConfig.js: headers.setContentType(undefined)) so the browser writes the boundary itself; Node/jsdom callers
    // need the declaration to build one. Either way the boundary is generated, never hand-written.
    if (typeof config.headers?.set === 'function') config.headers.set('Content-Type', 'multipart/form-data');
    else config.headers['Content-Type'] = 'multipart/form-data';
  }
  return config;
});

// Authentication endpoints have different 401 semantics. Do not collapse
// login failures, registration failures, session probes and refresh failures
// into one generic "session expired" path.
type AuthEndpointKind =
  | 'login'
  | 'register'
  | 'refresh'
  | 'session-probe'
  | 'logout'
  | 'verification'
  | 'recovery'
  | 'other';

const classifyAuthEndpoint = (url: string = ''): AuthEndpointKind => {
  const path = String(url).split('?')[0];
  if (/\/auth\/(login)(?:$|\?)/.test(path)) return 'login';
  if (/\/auth\/(register)(?:$|\?)/.test(path)) return 'register';
  if (/\/auth\/(refresh)(?:$|\?)/.test(path)) return 'refresh';
  if (/\/auth\/(me|profile)(?:$|\?)/.test(path)) return 'session-probe';
  if (/\/auth\/logout(?:$|\?)/.test(path)) return 'logout';
  if (/\/auth\/(verify-email|resend-verification)(?:\/|$)/.test(path)) return 'verification';
  if (/\/auth\/(forgot-password|reset-password)(?:$|\?)/.test(path)) return 'recovery';
  return 'other';
};

const shouldAttemptRefresh = (kind: AuthEndpointKind) =>
  kind === 'other' || kind === 'session-probe';

const shouldDispatchAuthExpired = (kind: AuthEndpointKind) =>
  kind === 'other' || kind === 'refresh';

/** True only when the server explicitly rejected the credential: 401, or a 403
 * that is an authorization/session verdict rather than a CSRF-token mismatch.
 * Network errors (no response), timeouts, 5xx, 429 and CSRF failures are
 * "unknown", never "logged out". */
export const isDefinitiveSessionRejection = (err: unknown): boolean => {
  const response = (err as { response?: { status?: number; data?: { message?: unknown } } } | undefined)?.response;
  const status = response?.status;
  if (status === 401) return true;
  if (status === 403) return !/csrf/i.test(String(response?.data?.message ?? ''));
  return false;
};

const refreshSession = async (): Promise<void> => {
  if (!refreshSessionPromise) {
    refreshSessionPromise = api
      .post('/v1/auth/refresh')
      .then(() => undefined)
      .finally(() => {
        refreshSessionPromise = null;
      });
  }
  await refreshSessionPromise;
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error?.config as (typeof error.config & { _kayardRetried?: boolean; _kayardCsrfRetried?: boolean }) | undefined;
    const status = error?.response?.status;

    // A stale/missing double-submit token is recoverable. Clear only the
    // in-memory copy, bootstrap a fresh server-issued token, and retry the
    // mutation once. This is deliberately separate from authentication expiry.
    if (status === 403 && original && !original._kayardCsrfRetried && /csrf token validation failed/i.test(String(error?.response?.data?.message || error?.message || ''))) {
      original._kayardCsrfRetried = true;
      try {
        clearCSRFToken();
        await ensureCsrfToken();
        return api.request(original);
      } catch {
        return Promise.reject(error);
      }
    }

    // Access cookies are intentionally short-lived. On the first 401 from a
    // normal authenticated endpoint, rotate the refresh cookie and retry the
    // original request once. Login/register/refresh failures remain terminal
    // auth errors and never recurse through this path.
    const endpointKind = classifyAuthEndpoint(original?.url || error?.config?.url || '');

    if (status === 401 && original && !original._kayardRetried && shouldAttemptRefresh(endpointKind)) {
      original._kayardRetried = true;
      try {
        await refreshSession();
        return api.request(original);
      } catch (refreshError) {
        // Only a DEFINITIVE rejection of the refresh credential (401, or a 403
        // that is not a CSRF problem) proves the session is over. A refresh that
        // failed for any other reason (network error, timeout, 5xx, CORS, a CSRF
        // mismatch) tells us nothing about the session: surface THAT error so
        // callers can show a recoverable state, and never broadcast expiry.
        if (!isDefinitiveSessionRejection(refreshError)) {
          return Promise.reject(refreshError);
        }
        // A normal login/registration/session-probe failure must not be
        // converted into a global redirect signal. A refresh failure is the
        // explicit session-expiry boundary.
        if (shouldDispatchAuthExpired(endpointKind)) {
          window.dispatchEvent(new Event('kayard:auth-expired'));
        }
        return Promise.reject(error);
      }
    }

    if (status === 401 && shouldDispatchAuthExpired(endpointKind)) {
      window.dispatchEvent(new Event('kayard:auth-expired'));
    }
    return Promise.reject(error);
  }
);

export const unwrap = (response: any) => {
  if (response && response.data !== undefined) {
    return response.data;
  }
  return response;
};


