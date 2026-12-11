import { request, HttpRequestError } from '../api/httpRequest';
/**
 * Real backend bid-placement API client. KAYARD Final Integration
 * Phase 3 (real auction & bidding integration) - the last item in the
 * "eliminate mock/demo dependencies" priority list this project's own
 * hardening work has worked through: marketplace vehicles, user/
 * profile, saved vehicles, dealer data, messages, escrow, and now
 * auctions.
 *
 * Follows the exact pattern established in services/favoriteApi.ts
 * and services/vehicleApi.ts: typed error class with a `kind` field,
 * `credentials: 'include'` on every request (the real backend
 * requires auth for this route - confirmed via `protect` middleware
 * on `POST /:id/bid` in backend/routes/bidRoutes.js).
 *
 * SCOPE, STATED HONESTLY: this client makes the real backend
 * genuinely reachable - `placeBid` calls the one, real, canonical
 * bid-placement endpoint (POST /api/bids/:id/bid; confirmed the only
 * such endpoint - backend/routes/auctionRoutes.js, a second,
 * differently-named file, was already confirmed orphaned/never
 * mounted in this project's own earlier Phase 5 work, so this is not
 * a second engine, it is the one real one). It intentionally does NOT
 * attempt to map the rich, deeply-nested `AuctionSession` UI type
 * (organizer payment details, verification badges, etc.) that the
 * canonical AuctionsView component's presentation layer expects -
 * the real backend has no such data at all, and inventing it would
 * violate this phase's own "do not treat a local state update as
 * successful bidding" / no-false-data principle. Wiring this
 * function into that rich UI for every field it displays is real,
 * separate integration work; this client's own job is narrower and
 * more honest: make the one, real request/response cycle for placing
 * a bid actually work, so it exists to be connected.
 */


export type BidApiErrorKind = 'network' | 'unauthenticated' | 'validation' | 'server';

export class BidApiError extends Error {
  kind: BidApiErrorKind;
  status?: number;
  /** Machine-readable backend code, e.g. PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE (409) or ELIGIBILITY_UNAVAILABLE (503). */
  code?: string;
  constructor(message: string, kind: BidApiErrorKind, status?: number, code?: string) {
    super(message);
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

export interface PlaceBidResponse {
  success: boolean;
  message?: string;
  code?: string;
  minBid?: number;
  /** STAGE 2 API CONTRACT CONVERGENCE FIX: placeBid's real response (the raw
   * Bid document, via backend/utils/fieldMap.js's bids alias table) carries
   * `carId` here, not `car` — `car` only appears on the different
   * getMyBids endpoint, which populates it into a nested object. This type
   * previously declared `car`/`user` as plain strings, a shape that
   * doesn't exist on this response at all; no current caller reads
   * result.bid.car/.user from placeBid (confirmed), so this was a latent
   * type inaccuracy rather than a live break, but is fixed here to reflect
   * what the backend actually sends. */
  bid?: {
    id: string;
    amount: number;
    carId: string;
    user: string;
    status: string;
  };
}

/** POST /api/bids/:id/bid - the one, real, canonical bid-placement
 * endpoint. Server-side validation (auction-is-live, minimum
 * increment, ownership, duplicate-request idempotency) is
 * authoritative - this function does not duplicate or pre-empt it,
 * it surfaces exactly what the real backend decides, success or
 * rejection, to the caller. */
export async function placeBid(carId: string, amount: number, phone?: string): Promise<PlaceBidResponse> {
  try {
    return await request<PlaceBidResponse>(`/api/bids/${carId}/bid`, {
      method: 'POST',
      body: JSON.stringify({ amount, ...(phone ? { phone } : {}) }),
    });
  } catch (err) {
    const error = err instanceof HttpRequestError ? err : new HttpRequestError('Request failed.');
    const kind: BidApiErrorKind = error.status === 401 ? 'unauthenticated' : error.status === 400 ? 'validation' : error.status ? 'server' : 'network';
    const code = (error.responseData as { code?: unknown } | undefined)?.code;
    throw new BidApiError(error.message, kind, error.status, typeof code === 'string' ? code : undefined);
  }

}

export async function fetchMyBids() {
  return request<{ success?: boolean; bids: Array<Record<string, unknown>>; pagination?: Record<string, unknown> }>('/api/bids/my');
}

export async function fetchAdminBids(params: Record<string, string | number | boolean | undefined> = {}) {
  return request<{ success?: boolean; bids: Array<Record<string, unknown>>; pagination?: Record<string, unknown> }>('/api/bids/admin/all', {
    method: 'GET',
    // GET query parameters are handled by the request client when supplied here.
    params,
  });
}

export async function fetchSuspiciousBids() {
  return request<{ success?: boolean; bids: Array<Record<string, unknown>> }>('/api/bids/admin/suspicious');
}

export async function setBidWinner(bidId: string) {
  if (!bidId) throw new BidApiError('Bid ID is required.', 'validation');
  return request<Record<string, unknown>>(`/api/bids/admin/${encodeURIComponent(bidId)}/set-winner`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

