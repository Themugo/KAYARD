// Canonical automated commitment routing. A dealer-direct auction must
// never fall through to the platform's collection credentials.
import { resolveDealerCollection } from "./dealerPaymentAccount.service.js";

const blocked = (reason) => ({ recipient: "organizer", destination: null, dealerCollection: null, custody: null, blocked: true, reason });

export async function resolveAutomatedCommitmentRoute(setup, privateSeller) {
  // Preserve the established custody route for positively identified personal
  // sellers; an unavailable seller classification is not a personal seller.
  if (privateSeller === true) return { recipient: "platform", destination: null, dealerCollection: null, custody: "kayard", blocked: false };
  if (privateSeller !== false) return blocked("Auction organiser could not be verified.");
  const commitment = setup?.config?.commitment || {};
  if ((commitment.recipient || "organizer") !== "organizer") return blocked("Dealer-direct collection requires the organising dealer's verified account.");
  if (process.env.AUCTION_DEALER_DIRECT_COLLECTION_ENABLED !== "true") return blocked("Automated dealer collection is not enabled. Contact the auction organiser.");
  const dealerCollection = await resolveDealerCollection(setup?.organizerId || setup?.organizer_id).catch(() => null);
  if (!dealerCollection) return blocked("The organising dealer's automated collection account is unavailable or unverified. Do not send a deposit.");
  return { recipient: "organizer", destination: dealerCollection.overrides.partyB, dealerCollection, custody: "dealer", blocked: false };
}
