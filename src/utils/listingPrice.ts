/** Exact compact vehicle price, never silently round a seller's asking price.
 * Millions with at most three fractional digits are exact to the thousand;
 * anything more precise uses the full Kenyan-shilling amount.
 */
export function compactListingPrice(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1_000_000 && Number.isInteger(value / 1_000)) {
    return (value / 1_000_000).toLocaleString('en-KE', { useGrouping: false, maximumFractionDigits: 3 }) + 'M';
  }
  if (value >= 1_000 && value < 1_000_000 && Number.isInteger(value / 1_000)) return (value / 1_000) + 'K';
  return value.toLocaleString('en-KE', { maximumFractionDigits: 2 });
}

export function formatListingPrice(value: number): string {
  return `Ksh ${compactListingPrice(value)}`;
}
