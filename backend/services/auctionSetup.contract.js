// The 15-minute minimum applies to dealership auctions. Personal-account
// auctions retain their existing platform-controlled 24-hour minimum.
export const MIN_DURATION_MS = 15 * 60 * 1000;
export const PERSONAL_MIN_DURATION_MS = 24 * 60 * 60 * 1000;
export const minimumAuctionDurationMs = (ownerRole) =>
  ownerRole === 'dealer' ? MIN_DURATION_MS : PERSONAL_MIN_DURATION_MS;

// Check the immutable published interval, not the remaining time. A timer
// that runs a few seconds after the start must not skip a minimum-length auction.
export function scheduledAuctionWindow(config, ownerRole, now = Date.now()) {
  const start = Date.parse(config?.startsAt);
  const end = Date.parse(config?.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) ||
      end - start < minimumAuctionDurationMs(ownerRole) ||
      now < start || now >= end) return null;
  return { start, end, durationMs: end - start };
}

const num = (v, fallback = null) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const normalizeAuctionSetup = (input = {}) => ({
  currency: 'KES',
  ...(input.biddingMode === 'commitment_only' ? { biddingMode: 'commitment_only' } : {}),
  startingBid: num(input.startingBid, 0),
  bidIncrement: num(input.bidIncrement, 0),
  reservePrice: input.reservePrice === null || input.reservePrice === '' ? null : num(input.reservePrice, null),
  reserveMode: input.reserveMode || 'none',
  antiSnipe: input.antiSnipe !== false,
  antiSnipeWindowSeconds: num(input.antiSnipeWindowSeconds, 120),
  antiSnipeExtensionSeconds: num(input.antiSnipeExtensionSeconds, 120),
  maxExtensions: num(input.maxExtensions, 3),
  registrationDeadline: input.registrationDeadline || null,
  startsAt: input.startsAt || null,
  endsAt: input.endsAt || null,
  timezone: input.timezone || 'Africa/Nairobi',
  settlement: {
    mode: input.settlement?.mode || (input.escrowEnabled ? 'escrow' : 'direct'),
    paymentMethod: input.settlement?.paymentMethod || 'mpesa',
    escrow: { enabled: Boolean(input.settlement?.escrow?.enabled ?? input.escrowEnabled ?? false) },
  },
  commitment: {
    required: Boolean(input.commitment?.required ?? input.commitmentRequired),
    ...(input.commitment?.collectionMode === 'manual' ? { collectionMode: 'manual' } : {}),
    type: input.commitment?.type || input.commitmentType || 'fixed',
    amount: num(input.commitment?.amount ?? input.commitmentAmount, 0),
    percent: num(input.commitment?.percent ?? input.commitmentPercent, 0),
    refundable: input.commitment?.refundable !== false,
    recipient: input.commitment?.recipient || 'organizer',
    recipientAccount: input.commitment?.recipientAccount || '',
  },
  bidderRequirements: input.bidderRequirements || { phoneVerified: true, emailVerified: true, identityVerified: false, organizationVerified: false },
  paymentDeadlineHours: num(input.paymentDeadlineHours, 24),
  winnerFulfilment: input.winnerFulfilment || { collectionLocation: '', collectionInstructions: '', transferDocuments: [], transferOwner: 'organizer' },
  defaultRules: input.defaultRules || { gracePeriodHours: 24, depositConsequence: 'forfeit_if_permitted', reawardEnabled: true },
  cancellationRules: input.cancellationRules || { organizerCancellationAllowed: false, suspensionAllowed: true, refundPolicy: 'according_to_terms' },
  termsVersion: input.termsVersion || 'auction-terms-v1',
  termsAccepted: Boolean(input.termsAccepted),
  publicPreview: input.publicPreview || { title: '', summary: '', highlights: [] },
});

export function validateConfig(config, { ownerRole = 'dealer' } = {}) {
  const errors = [];
  if (config.currency !== 'KES') errors.push('Auction currency must be KES');
  if (!(config.startingBid >= 1000)) errors.push('Starting bid must be at least KES 1,000');
  if (!(config.bidIncrement > 0)) errors.push('Bid increment must be greater than zero');
  if (!['none', 'soft', 'hard'].includes(config.reserveMode)) errors.push('Invalid reserve mode');
  if (config.reserveMode !== 'none' && !(config.reservePrice > 0)) errors.push('A positive reserve price is required for this reserve mode');
  if (config.reservePrice !== null && config.reservePrice < config.startingBid) errors.push('Reserve price must be >= starting bid');
  if (config.startsAt && config.endsAt) {
    const start = Date.parse(config.startsAt), end = Date.parse(config.endsAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) errors.push('Auction end must be after auction start');
    if (Number.isFinite(end) && Number.isFinite(start) && end - start < minimumAuctionDurationMs(ownerRole)) errors.push(ownerRole === 'dealer' ? 'Auction duration must be at least 15 minutes' : 'Auction duration must be at least 24 hours');
    if (config.registrationDeadline && (!Number.isFinite(Date.parse(config.registrationDeadline)) || Date.parse(config.registrationDeadline) > start)) errors.push('Registration deadline must be on or before auction start');
  } else errors.push('Auction start and end time are required');
  if (config.antiSnipe) {
    if (!(config.antiSnipeWindowSeconds >= 10 && config.antiSnipeWindowSeconds <= 3600)) errors.push('Anti-snipe window must be 10–3600 seconds');
    if (!(config.antiSnipeExtensionSeconds >= 10 && config.antiSnipeExtensionSeconds <= 3600)) errors.push('Anti-snipe extension must be 10–3600 seconds');
    if (!(config.maxExtensions >= 0 && config.maxExtensions <= 10)) errors.push('Maximum extensions must be 0–10');
  }
  // Payment rails are intentionally constrained to the rails that are
  // actually implemented today. Direct winner settlement is M-Pesa;
  // escrow custody is bank-transfer based. Do not publish a configuration
  // that the winner UI cannot actually execute.
  if (config.settlement?.mode === 'direct' && config.settlement?.paymentMethod !== 'mpesa') {
    errors.push('Direct auction settlement currently supports M-Pesa only.');
  }
  if (config.settlement?.mode === 'escrow' && config.settlement?.paymentMethod !== 'bank') {
    errors.push('Escrow auction settlement currently uses bank/custody transfer only.');
  }

  if (config.commitment?.collectionMode === 'manual') {
    if (ownerRole !== 'dealer' || config.biddingMode !== 'commitment_only' || !config.commitment.required || config.commitment.recipient !== 'organizer' || config.settlement.mode !== 'direct') errors.push('Manual collection requires dealer commitment-only bidding, direct settlement and organizer collection.');
    const amount = config.commitment.type === 'percent' ? Math.round(config.startingBid * config.commitment.percent / 100) : config.commitment.amount;
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > config.startingBid) errors.push('Manual collection requires a positive whole-KES deposit no greater than the starting bid.');
  }
  if (config.biddingMode === 'commitment_only' && !config.commitment.required) errors.push('Commitment-only live bidding requires a bidder deposit');
  if (config.commitment.required) {
    if (!['fixed', 'percent'].includes(config.commitment.type)) errors.push('Unsupported commitment type');
    if (config.commitment.type === 'fixed' && !(config.commitment.amount > 0)) errors.push('Commitment amount is required');
    if (config.commitment.type === 'percent' && !(config.commitment.percent > 0 && config.commitment.percent <= 100)) errors.push('Commitment percentage must be between 0 and 100');
    if (!config.commitment.recipient) errors.push('Commitment recipient is required');
    if (ownerRole === 'dealer' && config.commitment.recipient !== 'organizer') errors.push('Dealer deposits must be collected by the organising dealer; platform fallback is not enabled.');
    // The receiving account is resolved from verified Banking configuration.
  }
  if (!(config.paymentDeadlineHours > 0 && config.paymentDeadlineHours <= 168)) errors.push('Winner payment deadline must be between 1 and 168 hours');
  if (!config.termsVersion || !config.termsAccepted) errors.push('Auction terms version must be accepted');
  return errors;
}

export function vehicleReadiness(car, config) {
  const checks = [
    ['vehicle_identity', Boolean(car.vin || (car.chassis_number || car.chassisNumber)), 'VIN/chassis number is missing'],
    ['registration', Boolean((car.registration_number || car.registrationNumber)), 'Vehicle registration number is missing'],
    ['ownership', Boolean(car.logbook_verified || car.logbookVerified || car.ntsa_verified || car.ntsaVerified), 'Ownership/registration authority evidence is not verified'],
    ['inspection', String(car.inspection_status || car.inspectionStatus || '').toLowerCase() === 'passed', 'Vehicle inspection is not passed'],
    ['media', Array.isArray(car.images) && car.images.length >= 6, 'At least 6 vehicle photos are required'],
    ['description', Boolean(car.title && car.description), 'Vehicle title/description is incomplete'],
    ['location', Boolean((car.location_city || car.city)), 'Vehicle location is missing'],
    ['starting_bid', config.startingBid >= 1000, 'Starting bid is not valid'],
    ['increment', config.bidIncrement > 0, 'Bid increment is not configured'],
    ['fulfilment', Boolean(config.winnerFulfilment?.collectionLocation), 'Winner collection location is missing'],
  ];
  const blockers = checks.filter(([, ok]) => !ok).map(([, , message]) => message);
  return { publishable: blockers.length === 0, blockers, checks: checks.map(([id, ok, message]) => ({ id, ok, message })) };
}
