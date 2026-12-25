import { describe, it, expect } from '@jest/globals';
import { publicAuctionListing, registrationWindowOpen, assertRegistrationWindow } from '../../services/auctionWindow.js';
import { normalizeAuctionSetup, validateConfig, scheduledAuctionWindow } from '../../services/auctionSetup.contract.js';

const now = Date.parse('2027-01-01T09:00:00+03:00');
const car = { status: 'available', auctionStatus: 'draft' };
const setup = { publication_status: 'published', config: { startsAt: '2027-01-01T12:00:00+03:00', registrationDeadline: '2027-01-01T10:00:00+03:00' } };

describe('auction admission clock and visibility', () => {
  it('permits registration before both published boundaries', () => expect(registrationWindowOpen(car, setup, now)).toBe(true));
  it('closes at the exact registration deadline even before the start', () => expect(registrationWindowOpen(car, setup, Date.parse(setup.config.registrationDeadline))).toBe(false));
  it.each(['live','ended','cancelled','suspended'])('rejects admission for lifecycle %s', auctionStatus => expect(registrationWindowOpen({ ...car, auctionStatus }, setup, now)).toBe(false));
  it.each(['draft','paused','sold','rejected','pending','reserved'])('rejects admission for listing %s', status => expect(registrationWindowOpen({ ...car, status }, setup, now)).toBe(false));
  it('fails closed for invalid schedule, unpublished setup and soft deletion', () => {
    expect(registrationWindowOpen(car, { ...setup, config: { startsAt: 'bad' } }, now)).toBe(false);
    expect(registrationWindowOpen(car, { ...setup, publication_status: 'draft' }, now)).toBe(false);
    expect(registrationWindowOpen({ ...car, deleted_at: '2027-01-01' }, setup, now)).toBe(false);
    expect(() => assertRegistrationWindow(car, { ...setup, config: {} }, now)).toThrow();
  });
  it('keeps legitimate sold auction results but not hidden vehicle listings visible', () => {
    expect(publicAuctionListing({ status: 'sold', auctionStatus: 'ended' })).toBe(true);
    expect(publicAuctionListing({ status: 'paused', auctionStatus: 'live' })).toBe(false);
  });
  it('rejects a dealer auction shorter than 15 minutes and requires a deposit for commitment-only mode', () => {
    const config = normalizeAuctionSetup({ startingBid: 100000, bidIncrement: 1000, reserveMode: 'hard', startsAt: '2027-01-01T12:00:00+03:00', endsAt: '2027-01-01T12:14:59+03:00', termsAccepted: true, biddingMode: 'commitment_only' });
    expect(validateConfig(config)).toEqual(expect.arrayContaining([expect.stringMatching(/reserve price/i), expect.stringMatching(/15 minutes/i), expect.stringMatching(/requires a bidder deposit/i)]));
  });
});

describe('dealer minimum duration and scheduled activation', () => {
  const startsAt = '2027-01-01T12:00:00+03:00';
  const endsAt = '2027-01-01T12:15:00+03:00';
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  const config = normalizeAuctionSetup({ startingBid: 100000, bidIncrement: 1000, startsAt, endsAt, termsAccepted: true });
  it('accepts exactly 15 minutes and longer dealer durations', () => {
    expect(validateConfig(config, { ownerRole: 'dealer' })).toEqual([]);
    expect(validateConfig({ ...config, endsAt: '2027-01-01T13:00:00+03:00' }, { ownerRole: 'dealer' })).toEqual([]);
  });
  it('rejects a schedule even one millisecond below the minimum', () => {
    expect(validateConfig({ ...config, endsAt: new Date(end - 1).toISOString() })).toContain('Auction duration must be at least 15 minutes');
  });
  it('retains the 24-hour minimum for personal or unknown sellers', () => {
    for (const ownerRole of ['user', null]) {
      expect(validateConfig(config, { ownerRole })).toContain('Auction duration must be at least 24 hours');
      expect(scheduledAuctionWindow(config, ownerRole, start)).toBeNull();
    }
  });
  it('starts a 15-minute auction even if the scheduler is five seconds late, without extending its published end', () => {
    expect(scheduledAuctionWindow(config, 'dealer', start + 5000)).toEqual({ start, end, durationMs: 900000 });
    expect(scheduledAuctionWindow(config, 'dealer', start)).toEqual({ start, end, durationMs: 900000 });
  });
  it('rejects early, expired, invalid and sub-minimum schedules', () => {
    expect(scheduledAuctionWindow(config, 'dealer', start - 1)).toBeNull();
    expect(scheduledAuctionWindow(config, 'dealer', end)).toBeNull();
    expect(scheduledAuctionWindow({ ...config, endsAt: 'invalid' }, 'dealer', start)).toBeNull();
    expect(scheduledAuctionWindow({ ...config, endsAt: new Date(end - 1).toISOString() }, 'dealer', start)).toBeNull();
  });
});
