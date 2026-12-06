import { request, HttpRequestError } from '../api/httpRequest';
/**
 * Real backend ad-slot API client - a real, backend-persisted
 * advertisement management system, deliberately different from this
 * project's existing home-page admin customization (which is
 * intentionally localStorage-only, presentation-only page layout).
 * A paid advertiser's content needs to be visible to every real
 * visitor, not just the admin's own browser - so this one is genuinely
 * backend-persisted, following the exact fetch-client pattern already
 * established in escrowApi.ts/supportApi.ts.
 */


export type AdPlacement = 'top_ticker' | 'left_rail' | 'right_rail' | 'mid_grid' | 'sidebar';
export type AdDisplayMode = 'scroll' | 'fade';

export interface AdSlot {
  id: string;
  placement: AdPlacement;
  title: string;
  tagline?: string;
  priceTag?: string;
  buttonText?: string;
  buttonUrl?: string;
  backgroundColor: string;
  textColor: string;
  opacity: number;
  displayMode: AdDisplayMode;
  scrollDurationSeconds: number;
  fadeDurationMs: number;
  isVisible: boolean;
  status?: 'draft' | 'active' | 'paused' | 'expired';
  startAt?: string | null;
  endAt?: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdSlotInput {
  placement: AdPlacement;
  title: string;
  tagline?: string;
  priceTag?: string;
  buttonText?: string;
  buttonUrl?: string;
  backgroundColor?: string;
  textColor?: string;
  opacity?: number;
  displayMode?: AdDisplayMode;
  scrollDurationSeconds?: number;
  fadeDurationMs?: number;
  sortOrder?: number;
  isVisible?: boolean;
  status?: 'draft' | 'active' | 'paused' | 'expired';
  startAt?: string | null;
  endAt?: string | null;
}

export type AdApiErrorKind = 'network' | 'unauthenticated' | 'forbidden' | 'validation' | 'not_found' | 'server';

export class AdApiError extends Error {
  kind: AdApiErrorKind;
  status?: number;
  constructor(message: string, kind: AdApiErrorKind, status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

async function adFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  try {
    return await request<T>(path, { method: options.method, body: options.body, headers: options.headers as Record<string, string> });
  } catch (err) {
    const error = err instanceof HttpRequestError ? err : new HttpRequestError('Request failed.');
    const kind: AdApiErrorKind = error.status === 401 ? 'unauthenticated' : error.status === 403 ? 'forbidden' : error.status === 404 ? 'not_found' : error.status === 400 ? 'validation' : error.status ? 'server' : 'network';
    throw new AdApiError(error.message, kind, error.status);
  }
}

/** GET /api/ads - public, only currently-visible ad slots. No auth
 * required (every real visitor sees these, signed in or not). */
export async function getVisibleAdSlots(placement?: AdPlacement): Promise<AdSlot[]> {
  const query = placement ? `?placement=${placement}` : '';
  const body = await adFetch<{ success?: boolean; data?: AdSlot[] }>(`/api/ads${query}`);
  if (!body || body.success !== true || !Array.isArray(body.data)) {
    throw new AdApiError('The advertising service returned an unexpected response. Retry loading ads.', 'server');
  }
  return body.data;
}

/** GET /api/ads/all - admin-only, every slot including hidden ones. */
export async function getAllAdSlots(): Promise<AdSlot[]> {
  const body = await adFetch<{ success?: boolean; data?: AdSlot[] }>('/api/ads/all');
  if (!body || body.success !== true || !Array.isArray(body.data)) {
    throw new AdApiError('The advertising service returned an unexpected response. Retry loading ads.', 'server');
  }
  return body.data;
}

/** POST /api/ads - admin-only, create a new ad slot. */
export async function createAdSlot(input: AdSlotInput): Promise<AdSlot> {
  const body = await adFetch<{ success?: boolean; data?: AdSlot }>('/api/ads', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  if (!body || body.success !== true || !body.data?.id) {
    throw new AdApiError('The advertising service did not confirm campaign creation.', 'server');
  }
  return body.data;
}

/** PUT /api/ads/:id - admin-only, update any field(s) of an existing
 * ad slot (title, tagline, colors, opacity, visibility, order). */
export async function updateAdSlot(id: string, updates: Partial<AdSlotInput & { isVisible: boolean }>): Promise<AdSlot> {
  const body = await adFetch<{ success?: boolean; data?: AdSlot }>(`/api/ads/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
  if (!body || body.success !== true || !body.data?.id) {
    throw new AdApiError('The advertising service did not confirm the campaign update.', 'server');
  }
  return body.data;
}

/** DELETE /api/ads/:id - admin-only, permanently remove an ad slot. */
export async function deleteAdSlot(id: string): Promise<void> {
  const body = await adFetch<{ success?: boolean }>(`/api/ads/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!body || body.success !== true) throw new AdApiError('The advertising service did not confirm campaign removal.', 'server');
}


/** Record a real delivery event. Best-effort from the public UI; reporting never blocks rendering. */
// One impression per ad per browser session: page remounts and refreshes must not re-count. The server also dedupes per visitor,
// so this only saves requests. Storage can be blocked or empty, so every access is guarded and falls back to memory.
const seenImpressions = new Set<string>();
function alreadyCountedThisSession(id: string): boolean {
  const key = `kayard:ad-imp:${id}`;
  if (seenImpressions.has(key)) return true;
  seenImpressions.add(key);
  try {
    if (window.sessionStorage.getItem(key)) return true;
    window.sessionStorage.setItem(key, '1');
  } catch { /* storage unavailable: memory guard above still applies */ }
  return false;
}

export async function recordAdEvent(id: string, type: 'impression' | 'click'): Promise<void> {
  if (type === 'impression' && alreadyCountedThisSession(id)) return;
  const body = await adFetch<{ success?: boolean }>(`/api/ads/${encodeURIComponent(id)}/events`, {
    method: 'POST',
    body: JSON.stringify({ type }),
  });
  if (!body || body.success !== true) throw new AdApiError('The advertising service did not confirm the delivery event.', 'server');
}

export interface AdStat {
  id: string; title: string; placement: AdPlacement; status: string; isVisible: boolean;
  impressions: number; clicks: number; ctr: number;
}

export async function getAdStats(): Promise<AdStat[]> {
  const body = await adFetch<{ success?: boolean; data?: AdStat[] }>('/api/ads/stats');
  if (!body || body.success !== true || !Array.isArray(body.data)) {
    throw new AdApiError('The advertising service returned unexpected statistics. Retry loading.', 'server');
  }
  return body.data;
}
