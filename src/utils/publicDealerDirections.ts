/** A directions search uses only the seller's published business locality, not invented coordinates.
 * Personal seller addresses are never sent to an external map. */
export function publicDealerDirections(verifiedBusiness: boolean, location?: string | null): string | undefined {
  const address = location?.trim();
  if (!verifiedBusiness || !address || /^(unknown|not (specified|provided|published)|n\/a|kenya)$/i.test(address)) return undefined;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
}
