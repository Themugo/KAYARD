import { Car, MapPin } from 'lucide-react';
import type { ListingInspectionContext } from '../utils/listingInspectionContext';

/** Public listing context persists by reference while the existing provider workflow handles booking. */
export function ListingInspectionSummary({ listing }: { listing: ListingInspectionContext }) {
  return <section aria-label="Vehicle to inspect" data-testid="inspection-listing-context"
    className="rounded-xl border border-[var(--kt-line)] bg-[var(--kt-surface)] text-[var(--kt-ink)] p-3 my-2 min-w-0">
    <div className="flex items-start gap-2"><Car size={19} className="shrink-0 text-[var(--kt-action)]" aria-hidden="true"/>
      <div className="min-w-0"><p className="text-sm font-bold break-words">{listing.make} {listing.model} {listing.year || ''}</p>
        <p className="text-xs text-[var(--kt-muted)]">Listing ref {listing.reference}</p>
        {listing.location && <p className="text-xs text-[var(--kt-muted)] flex items-center gap-1"><MapPin size={13} className="shrink-0" aria-hidden="true"/>{listing.location}</p>}
      </div>
      <a className="ml-auto shrink-0 text-xs font-semibold underline text-[var(--kt-action)]" href={`/cars/${encodeURIComponent(listing.vehicleId)}`}>View listing</a>
    </div>
  </section>;
}
