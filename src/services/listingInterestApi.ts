import { request } from '../api/httpRequest';
import { trackingAllowed } from './analyticsTracker';

export type ListingInterestKind = 'guest_saved' | 'guest_removed' | 'call_intent' | 'whatsapp_intent';

/** A click intent is not a confirmed call/message, or permission to contact the visitor. 
 * Only a random event ID is sent. Retrying uses the same ID; the server stores no visitor identity. */
export async function recordListingInterest(vehicleId: string, kind: ListingInterestKind, options: { explicit?: boolean } = {}): Promise<void> {
  // A signed-in buyer's explicit Call/WhatsApp choice is an enquiry the seller must be able to follow up, not analytics, so it is
  // sent even when anonymous telemetry is off. Anonymous browsing interest still honours the visitor's tracking preference.
  const explicit = options.explicit === true && (kind === 'call_intent' || kind === 'whatsapp_intent');
  if ((!explicit && !trackingAllowed()) || !globalThis.crypto?.randomUUID || !/^[0-9a-f-]{36}$/i.test(vehicleId)) return;
  const eventId = crypto.randomUUID();
  const body = JSON.stringify({ eventId, kind });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await request(`/api/cars/${encodeURIComponent(vehicleId)}/interest`, { method: 'POST', body, timeout: 5000 });
      return;
    } catch { /* telemetry is best effort; never block browsing or retry with a different event identifier */ }
  }
}
