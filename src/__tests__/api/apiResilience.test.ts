/**
 * Phase 11 — frontend failure-mode tests:
 *  - expired session (401) clears the token and notifies AuthContext
 *  - auth-endpoint 401s (bad login) do NOT trigger global expiry
 *  - non-401 errors pass through untouched
 *  - the client has a finite timeout (no forever-hanging requests)
 *  - duplicate in-flight requests are deduplicated
 *  - failed fetches are NOT cached (no false/stale success on retry)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const handlers: { requestErr?: any; responseOk?: any; responseErr?: any } = {};
let createConfig: any = null;
let axiosInstance: any = null;
const createMock = vi.fn((config: any) => {
  createConfig = config;
  axiosInstance = {
    get: vi.fn().mockResolvedValue({ data: { csrfToken: 'c'.repeat(64) } }),
    post: vi.fn().mockRejectedValue(new Error('refresh unavailable')),
    request: vi.fn(),
    interceptors: {
      request: { use: vi.fn() },
      response: {
        use: vi.fn((ok: any, err: any) => {
          handlers.responseOk = ok;
          handlers.responseErr = err;
        }),
      },
    },
    defaults: { timeout: 30000 },
  };
  return axiosInstance;
});

vi.mock('axios', () => ({ default: { create: createMock } }));

const { api } = await import('../../api/api');
const { dedupedFetch, getCached, clearCache } = await import('../../utils/requestCache');

void api;

describe('api client resilience', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('is created with a finite timeout', () => {
    expect(createConfig).toMatchObject({ baseURL: '/api' });
    expect(typeof createConfig.timeout).toBe('number');
    expect(createConfig.timeout).toBeGreaterThan(0);
  });

  it('401 on a protected data endpoint dispatches kayard:auth-expired when the refresh credential is DEFINITIVELY rejected', async () => {
    // Updated for the Messages-redirect fix: this test used to reject the refresh call with a bare
    // network Error and expect "expired". A refresh that fails for unknown reasons is not proof the
    // session ended (see the next test); only an explicit 401/403 verdict is.
    const listener = vi.fn();
    window.addEventListener('kayard:auth-expired', listener);
    for (const refreshFailure of [
      { response: { status: 401 } },
      { response: { status: 403, data: { message: 'Refresh token expired — please login again' } } },
    ]) {
      axiosInstance.post.mockRejectedValueOnce(refreshFailure);
      const error = { response: { status: 401 }, config: { url: '/cars' } };
      await expect(handlers.responseErr(error)).rejects.toBe(error);
    }
    expect(listener).toHaveBeenCalledTimes(2);
    window.removeEventListener('kayard:auth-expired', listener);
  });

  it('401 then a refresh that fails for UNKNOWN reasons (network / timeout / 5xx / 429 / CSRF) is NOT session expiry', async () => {
    const listener = vi.fn();
    window.addEventListener('kayard:auth-expired', listener);
    const failures = [
      new Error('refresh unavailable'), // no response: network error / timeout / CORS
      { response: { status: 500 } },
      { response: { status: 503 } },
      { response: { status: 429 } },
      { response: { status: 403, data: { message: 'CSRF token validation failed' } } },
    ];
    for (const refreshFailure of failures) {
      axiosInstance.post.mockRejectedValueOnce(refreshFailure);
      const error = { response: { status: 401 }, config: { url: '/auth/me' } };
      // the caller receives the refresh failure (so it can tell "unknown" from "401"), not the stale 401
      await expect(handlers.responseErr(error)).rejects.toBe(refreshFailure);
    }
    expect(listener).not.toHaveBeenCalled();
    expect(axiosInstance.post).toHaveBeenCalledTimes(failures.length); // one refresh per probe: no loop
    window.removeEventListener('kayard:auth-expired', listener);
  });

  it('session probe: a refresh that definitively fails still surfaces the original 401 (confirmed signed out)', async () => {
    axiosInstance.post.mockRejectedValueOnce({ response: { status: 403, data: { message: 'Refresh token not found or revoked' } } });
    const error = { response: { status: 401 }, config: { url: '/v1/auth/me' } };
    await expect(handlers.responseErr(error)).rejects.toBe(error);
  });

  it('login/register/session-probe 401s do NOT dispatch the expiry event', async () => {
    const listener = vi.fn();
    window.addEventListener('kayard:auth-expired', listener);

    for (const url of ['/auth/login', '/auth/register', '/auth/me']) {
      await expect(handlers.responseErr({ response: { status: 401 }, config: { url } })).rejects.toBeTruthy();
    }

    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener('kayard:auth-expired', listener);
  });

  it('protected 401 attempts refresh once and retries the original request when refresh succeeds', async () => {
    // Replace the mocked Axios instance's refresh/retry behavior for this case.
    axiosInstance.post.mockResolvedValue({ data: { success: true } });
    const retryResult = { data: { success: true } };
    axiosInstance.request.mockResolvedValue(retryResult);
    const result = await handlers.responseErr({ response: { status: 401 }, config: { url: '/cars' } });
    expect(axiosInstance.post).toHaveBeenCalledWith('/v1/auth/refresh');
    expect(axiosInstance.request).toHaveBeenCalledTimes(1);
    expect(result).toBe(retryResult);
  });

  it('CSRF 403 retries the mutation once after clearing and re-bootstrapping the token', async () => {
    const retryResult = { data: { success: true } };
    axiosInstance.request.mockResolvedValue(retryResult);
    const result = await handlers.responseErr({
      response: { status: 403, data: { message: 'CSRF token validation failed' } },
      config: { url: '/v1/auth/register', method: 'post' },
    });
    expect(axiosInstance.request).toHaveBeenCalledTimes(1);
    expect(result).toBe(retryResult);
  });

  it('refresh 401 dispatches auth-expired exactly at the refresh boundary', async () => {
    const listener = vi.fn();
    window.addEventListener('kayard:auth-expired', listener);
    await expect(handlers.responseErr({ response: { status: 401 }, config: { url: '/auth/refresh' } })).rejects.toBeTruthy();
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener('kayard:auth-expired', listener);
  });

  it('500 / network errors pass through without touching session state', async () => {
    const listener = vi.fn();
    window.addEventListener('kayard:auth-expired', listener);

    const err500 = { response: { status: 500 }, config: { url: '/cars' } };
    await expect(handlers.responseErr(err500)).rejects.toBe(err500);

    const networkErr = { message: 'Network Error', config: { url: '/cars' } };
    await expect(handlers.responseErr(networkErr)).rejects.toBe(networkErr);

    expect(listener).not.toHaveBeenCalled();
    window.removeEventListener('kayard:auth-expired', listener);
  });

  it('successful responses pass through unchanged', () => {
    const res = { data: { success: true } };
    expect(handlers.responseOk(res)).toBe(res);
  });
});

describe('dedupedFetch (duplicate request handling)', () => {
  beforeEach(() => clearCache());

  it('concurrent identical requests share one network call', async () => {
    const fetcher = vi.fn().mockResolvedValue({ cars: [1, 2] });
    const [a, b] = await Promise.all([
      dedupedFetch('k1', fetcher, 1000),
      dedupedFetch('k1', fetcher, 1000),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ cars: [1, 2] });
    expect(b).toEqual({ cars: [1, 2] });
  });

  it('a failed fetch is NOT cached — the next call retries the network', async () => {
    let calls = 0;
    const fetcher = vi.fn().mockImplementation(() => {
      calls++;
      return calls === 1 ? Promise.reject(new Error('API 500')) : Promise.resolve({ ok: true });
    });

    await expect(dedupedFetch('k2', fetcher, 1000)).rejects.toThrow('API 500');
    expect(getCached('k2', 1000)).toBeNull(); // failure never poisons the cache

    const result = await dedupedFetch('k2', fetcher, 1000);
    expect(result).toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('concurrent failure rejects ALL waiters with the real error (no false success)', async () => {
    const fetcher = vi.fn().mockRejectedValue(new Error('network interruption'));
    const p1 = dedupedFetch('k3', fetcher, 1000);
    const p2 = dedupedFetch('k3', fetcher, 1000);
    await expect(p1).rejects.toThrow('network interruption');
    await expect(p2).rejects.toThrow('network interruption');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
