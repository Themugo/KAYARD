// Canonical automated commitment routing. The public room only projects the custody
// category; account data/credentials remain internal to payment initiation.
import { resolveDealerCollection } from "./dealerPaymentAccount.service.js";

export async function resolveAutomatedCommitmentRoute(setup, privateSeller) {
  const commitment = setup?.config?.commitment || {};
  const recipient = privateSeller ? "platform" : (commitment.recipient || "organizer");
  const destination = privateSeller ? null : (commitment.recipientAccount || null);
  const dealerDirectEnabled = process.env.AUCTION_DEALER_DIRECT_COLLECTION_ENABLED === "true";
  const dealerCollection = dealerDirectEnabled && !privateSeller && recipient === "organizer"
    ? await resolveDealerCollection(setup.organizerId || setup.organizer_id).catch(() => null)
    : null;
  return { recipient, destination, dealerCollection, custody: dealerCollection ? "dealer" : "kayard" };
}
