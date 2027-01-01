import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ request: vi.fn(), allowed: vi.fn() }));
vi.mock('../../api/httpRequest', () => ({ request: h.request }));
vi.mock('../../services/analyticsTracker', () => ({ trackingAllowed: h.allowed }));
import { recordListingInterest } from '../../services/listingInterestApi';

const ID = '00000000-0000-4000-8000-000000000001';
beforeEach(() => { h.request.mockReset().mockResolvedValue({ success: true }); h.allowed.mockReset(); });

describe('recordListingInterest', () => {
  it('honours the tracking preference for anonymous browsing interest', async () => {
    h.allowed.mockReturnValue(false);
    await recordListingInterest(ID, 'guest_saved');
    await recordListingInterest(ID, 'call_intent');
    expect(h.request).not.toHaveBeenCalled();
  });
  it('still sends a signed-in buyer\'s explicit call or WhatsApp enquiry when telemetry is off', async () => {
    h.allowed.mockReturnValue(false);
    await recordListingInterest(ID, 'call_intent', { explicit: true });
    await recordListingInterest(ID, 'whatsapp_intent', { explicit: true });
    expect(h.request).toHaveBeenCalledTimes(2);
    expect(JSON.parse(h.request.mock.calls[0][1].body)).toMatchObject({ kind: 'call_intent' });
  });
  it('never treats saving a vehicle as an explicit enquiry', async () => {
    h.allowed.mockReturnValue(false);
    await recordListingInterest(ID, 'guest_saved', { explicit: true });
    expect(h.request).not.toHaveBeenCalled();
  });
});
