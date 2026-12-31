// ============================================================
// KAYARD AUTOMOTIVE SERVICES - FINDER (inspection marketplace route)
//
// One canonical provider network. KAYARD is the technology platform: independent
// businesses perform the work. This page only DISCOVERS businesses; the single
// service with a booking + payment + report path is the pre-purchase inspection.
// Nothing here fabricates ratings, distances, ETAs, coverage or availability.
// ============================================================

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { SlidersHorizontal, Wrench, Shield, PhoneCall } from 'lucide-react';
import { inspectionApi, automotiveApi, SearchProvidersParams } from '../services/api';
import type { InspectionProvider, ServiceTaxonomy } from '../types/inspection';
import ProviderCard from '../components/ProviderCard';
import ProviderFilters, { LocationState } from '../components/ProviderFilters';
import BookingFlow from './BookingFlow';
import BookingConfirmation from './BookingConfirmation';
import ProviderProfilePage from './ProviderProfilePage';
import { getCarById, mapBackendCarToVehicle } from '../../../services/vehicleApi';
import { listingInspectionContext, type ListingInspectionContext } from '../utils/listingInspectionContext';
import { ListingInspectionSummary } from '../components/ListingInspectionSummary';
import type { ServiceFinderIntent } from '../../InspectionsView/serviceFinderIntent';

const C = { navy: '#12576D', bg: '#F5F8F8', white: '#ffffff', teal: '#0F766E', soft: '#64748b', line: '#D7E7E4' };

interface InspectionMarketplacePageProps {
  /** Opens the customer's own inspection tracker (My inspections). */
  onViewMyInspections?: () => void;
  /** Opens the authenticated provider application. */
  onApplyAsProvider?: () => void;
  /** Optional starting point, e.g. when a vehicle is already known. */
  initialFilters?: Partial<SearchProvidersParams>;
  serviceIntent?: ServiceFinderIntent;
  confirmationReference?: string | null;
  onConfirmationReference?: (reference: string | null) => void;
  onReturnToServices?: () => void;
  providerReference?: string | null;
  onProviderReference?: (reference: string | null) => void;
  onRequireAuth?: (packageId?: string) => void;
  listingReference?: string | null;
  packageReference?: string | null;
  onPackageReference?: (reference: string | null) => void;
}

const PAGE_SIZE = 12;

/** Round to ~1 km before it leaves the browser: enough to rank by distance, not precise enough to locate a person. */
const coarse = (n: number) => Math.round(n * 100) / 100;

export default function InspectionMarketplacePage({ onViewMyInspections, onApplyAsProvider, initialFilters, serviceIntent = 'all', confirmationReference, onConfirmationReference, onReturnToServices, providerReference, onProviderReference, onRequireAuth, listingReference, packageReference, onPackageReference }: InspectionMarketplacePageProps = {}) {
  const [listing, setListing] = useState<ListingInspectionContext | null>(null);
  const [listingState, setListingState] = useState<'idle'|'loading'|'ready'|'error'>('idle');
  useEffect(() => {
    let live = true;
    setListing(null);
    if (!listingReference) { setListingState('idle'); return; }
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(listingReference)) { setListingState('error'); return; }
    setListingState('loading');
    void getCarById(listingReference).then(car => {
      if (!live) return;
      if (!car) { setListingState('error'); return; }
      const vehicle = mapBackendCarToVehicle(car);
      if (vehicle.id !== listingReference) { setListingState('error'); return; }
      setListing(listingInspectionContext(vehicle)); setListingState('ready');
    }).catch(() => { if (live) setListingState('error'); });
    return () => { live = false; };
  }, [listingReference]);
  const [providers, setProviders] = useState<InspectionProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resultsStale, setResultsStale] = useState(false);
  const [lastSuccessfulSearchAt, setLastSuccessfulSearchAt] = useState<number | null>(null);

  const [total, setTotal] = useState(0);
  const [showRefine, setShowRefine] = useState(serviceIntent === 'match' || serviceIntent === 'garage' || serviceIntent === 'roadside');
  const [selectedProvider, setSelectedProvider] = useState<InspectionProvider | null>(null);
  const [selectedProviderLoading, setSelectedProviderLoading] = useState(false);
  const [selectedProviderError, setSelectedProviderError] = useState<string | null>(null);
  const [bookingPackageId, setBookingPackageId] = useState<string>();
  const [bookingProvider, setBookingProvider] = useState<InspectionProvider | null>(null);
  const [taxonomy, setTaxonomy] = useState<ServiceTaxonomy | null>(null);
  const [taxonomyFailed, setTaxonomyFailed] = useState(false);
  const [makes, setMakes] = useState<string[]>([]);
  const [symptom, setSymptom] = useState<string>('');
  const [locationState, setLocationState] = useState<LocationState>('idle');
  const [filters, setFilters] = useState<SearchProvidersParams>({ page: 1, limit: PAGE_SIZE, ...initialFilters, ...(listingReference ? { category: 'pre_purchase_inspection', inspectionType: 'pre_purchase', verifiedOnly: true } : {}) });
  const requestSeq = useRef(0);
  const profileRequestSeq = useRef(0);
  const hasProvidersRef = useRef(false);

  useEffect(() => {
    let alive = true;
    automotiveApi.getServiceTaxonomy().then((t) => { if (!t || !Array.isArray(t.categories) || !Array.isArray(t.symptoms) || !Array.isArray(t.powertrains)) throw new Error('Invalid service taxonomy'); if (alive) setTaxonomy(t); }).catch(() => { if (alive) setTaxonomyFailed(true); });
    automotiveApi.getVehicleMakes().then((m) => { if (alive) setMakes(m); }).catch(() => { /* free-text make still works */ });
    return () => { alive = false; };
  }, []);

  const fetchProviders = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const response = await inspectionApi.searchProviders(filters);
      if (seq !== requestSeq.current) return; // a newer search superseded this one
      // A fulfilled HTTP response is not necessarily a valid business-search result.
      if (!response || !Array.isArray(response.items) ||
          !Number.isFinite(response.total) || response.total < 0 ||
          response.items.some((item) => !item || typeof item.id !== 'string' || !item.id.trim() ||
            typeof item.companyName !== 'string' || !item.companyName.trim())) {
        throw new Error('Invalid provider search response');
      }
      setProviders(response.items);
      setTotal(response.total);
      hasProvidersRef.current = response.items.length > 0;
      setResultsStale(false);
      setLastSuccessfulSearchAt(Date.now());
    } catch (error) {
      if (seq !== requestSeq.current) return;
      // Keep the last successful snapshot for context; never turn a failed query into a false empty result.
      console.error('Failed to fetch providers:', error);
      setResultsStale(hasProvidersRef.current);
      setLoadError('We could not refresh the business directory. Try again; previously loaded results may be out of date.');
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [filters]);

  useEffect(() => { void fetchProviders(); }, [fetchProviders]);

  const category = useMemo(() => taxonomy?.categories?.find((c) => c.code === filters.category) || null, [taxonomy, filters.category]);
  const suggested = useMemo(() => taxonomy?.symptoms?.find((s) => s.code === symptom)?.suggests || [], [taxonomy, symptom]);

  const loadProfile = useCallback(async (providerId: string) => {
    const seq = ++profileRequestSeq.current;
    setSelectedProviderLoading(true);
    setSelectedProviderError(null);
    try {
      const full = await inspectionApi.getProviderProfile(providerId);
      if (seq !== profileRequestSeq.current) return;
      if (!full || typeof full.id !== 'string' || full.id !== providerId || typeof full.companyName !== 'string' || !full.companyName.trim() || !full.location || !full.operatingModel || !full.verification || !full.stats || !full.specializations || (full.packages != null && !Array.isArray(full.packages)) || (full.capabilities != null && !Array.isArray(full.capabilities))) {
        throw new Error('Invalid provider profile response');
      }
      setSelectedProvider(full);
    } catch (error) {
      if (seq !== profileRequestSeq.current) return;
      console.error('Failed to load provider profile:', error);
      setSelectedProviderError('Could not load this business. Please try again.');
    } finally {
      if (seq === profileRequestSeq.current) setSelectedProviderLoading(false);
    }
  }, []);
  useEffect(() => {
    if (providerReference === undefined) return;
    setBookingProvider(null);
    setSelectedProvider(null);
    setSelectedProviderError(null);
    if (providerReference) void loadProfile(providerReference);
    else { ++profileRequestSeq.current; setSelectedProviderLoading(false); }
    return () => { ++profileRequestSeq.current; };
  }, [providerReference, loadProfile]);
  const handleSelectProvider = (provider: InspectionProvider) => {
    if (onProviderReference) onProviderReference(provider.id);
    else void loadProfile(provider.id);
  };
  const closeProfile = () => {
    if (onProviderReference) onProviderReference(null);
    else { ++profileRequestSeq.current; setSelectedProvider(null); setSelectedProviderError(null); setSelectedProviderLoading(false); }
  };

  const update = (patch: Partial<SearchProvidersParams>) => setFilters((prev) => ({ ...prev, ...patch, page: 1, ...(listingReference ? { category: 'pre_purchase_inspection', inspectionType: 'pre_purchase', verifiedOnly: true } : {}) }));

  const chooseCategory = (code?: string) => {
    if (listingReference && code !== 'pre_purchase_inspection') return;
    // Changing the service resets constraints that only make sense for the previous one.
    update({ category: code, subcategory: undefined, verifiedOnly: undefined, atVehicleLocation: code === 'roadside_recovery' ? true : undefined });
  };

  const useLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setLocationState('unavailable'); return; }
    setLocationState('asking');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationState('granted');
        update({ nearLat: coarse(pos.coords.latitude), nearLng: coarse(pos.coords.longitude) });
      },
      (err) => setLocationState(err && err.code === 1 ? 'denied' : 'unavailable'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  };
  const clearLocation = () => { setLocationState('idle'); update({ nearLat: undefined, nearLng: undefined, withinServiceRadius: undefined, atVehicleLocation: category?.travelsToCustomer ? undefined : filters.atVehicleLocation }); };

  if (listingReference && (listingState !== 'ready' || listing?.vehicleId !== listingReference) && !confirmationReference) {
    return <section className="max-w-3xl mx-auto p-4 space-y-3">
      {listingState === 'error' ? <p role="alert">This vehicle listing could not be loaded. Return to the marketplace or retry before selecting an inspection provider.</p> : <p role="status">Loading vehicle for inspection…</p>}
      {listingState === 'error' && <><button type="button" className="underline min-h-11" onClick={()=>window.location.reload()}>Retry</button><a className="block underline" href="/?nav=marketplace">Return to marketplace</a></>}
    </section>;
  }
  if (confirmationReference !== null && confirmationReference !== undefined) {
    return <BookingConfirmation reference={confirmationReference} onBookings={onViewMyInspections} onBack={onReturnToServices || (() => onConfirmationReference?.(null))} />;
  }

  if (bookingProvider) {
    return (
      <BookingFlow
        provider={bookingProvider}
        listing={listing ?? undefined}
        initialPackageId={bookingPackageId || packageReference || undefined}
        onCancel={() => { setBookingProvider(null); onPackageReference?.(null); }}
        onComplete={(_bookingId, reference) => {
          // Reached only after the server reported the booking paid.
          setBookingProvider(null);
          setSelectedProvider(null);
          if (reference && onConfirmationReference) onConfirmationReference(reference);
          else onViewMyInspections?.();
        }}
      />
    );
  }

  if (selectedProvider) {
    return (
      <ProviderProfilePage
        provider={selectedProvider}
        loading={selectedProviderLoading}
        error={selectedProviderError}
        taxonomy={taxonomy}
        onBack={closeProfile}
        listing={listing ?? undefined}
        selectedPackageId={packageReference || undefined}
        onBook={(packageId) => {
          if (listing && (!packageId || selectedProvider.verification.status !== 'verified' || selectedProvider.availability?.acceptingAssignments === false || !selectedProvider.packages?.some(pkg => pkg.id === packageId && pkg.type === 'pre_purchase' && Number.isFinite(pkg.price) && pkg.price >= 0))) return;
          if (onRequireAuth) { onRequireAuth(packageId); return; }
          setBookingPackageId(packageId);
          if (packageId) onPackageReference?.(packageId);
          setBookingProvider(selectedProvider);
        }}
        onRequireAuth={onRequireAuth ? () => onRequireAuth() : undefined}
      />
    );
  }

  if (providerReference && !selectedProvider) return <section className="p-6 max-w-5xl mx-auto space-y-4">
    <button type="button" onClick={closeProfile} className="underline min-h-[44px]">Back to providers</button>
    {selectedProviderError ? <><p role="alert">{selectedProviderError}</p><button type="button" className="underline min-h-[44px]" onClick={()=>void loadProfile(providerReference)}>Try again</button></> : <p role="status">Loading business…</p>}
  </section>;

  const totalPages = Math.max(1, Math.ceil(total / (filters.limit || PAGE_SIZE)));
  const page = filters.page || 1;
  const roadside = filters.category === 'roadside_recovery';
  const needsLocationForRoadside = roadside && typeof filters.nearLat !== 'number';
  const refinementsActive = Boolean(filters.make || filters.powertrain || filters.county || filters.town || filters.verifiedOnly || filters.mobileOnly || filters.workshopOnly || filters.sameDayAvailable || filters.weekendAvailable || filters.commercialVehicles || filters.luxuryVehicles || filters.withinServiceRadius || typeof filters.nearLat === 'number');

  return (
    <div className="kayard-auto-services-marketplace min-h-screen" data-kayard-surface="auto-services-marketplace" style={{ backgroundColor: C.bg }}>
      <header className="kayard-services-finder-hero py-5 px-4" style={{ backgroundColor: C.navy }}>
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-white">{serviceIntent === 'match' ? 'Match me with a provider' : serviceIntent === 'garage' ? 'Find a garage' : serviceIntent === 'roadside' ? 'Find roadside help' : 'Find a provider'}</h1>
            {serviceIntent === 'match' && <p className="mt-1 text-sm text-white">Refine by county, town or approximate location and vehicle make to find eligible verified inspection businesses. Choose a profile to book; no provider is assigned automatically.</p>}
            <p role="note" className="text-sm text-[#B8EEE7]">KAYARD.KE is a technology platform. Businesses are independent: they do the work and set their prices. Verified means we reviewed their evidence, not a guarantee of any outcome.</p>
          </div>
          <button type="button" className="font-bold text-[#B8EEE7] hover:text-white underline underline-offset-2 min-h-[44px] px-2 shrink-0 text-sm" onClick={onApplyAsProvider}>Apply as a provider</button>
        </div>
      </header>

      {listing && <div className="max-w-7xl mx-auto px-4"><ListingInspectionSummary listing={listing}/></div>}

      {/* Listing inspections stay in their eligible inspection provider category. */}
      {!listing && <section className="kayard-services-need max-w-7xl mx-auto px-4 pt-8" aria-labelledby="need-heading">
        <h2 id="need-heading" className="text-xl font-bold mb-3" style={{ color: C.navy }}>What do you need?</h2>

        {taxonomyFailed && <p role="alert" className="text-sm text-red-700 mb-3">Service categories could not be loaded. You can still browse all businesses below.</p>}

        <div className="mb-4">
          <label htmlFor="symptom" className="block text-sm font-medium mb-1" style={{ color: C.navy }}>Not sure what is wrong?</label>
          <select id="symptom" className="w-full sm:w-96 px-3 py-2.5 rounded-lg border border-[#BDE5DE] bg-white min-h-[44px]" value={symptom} onChange={(e) => setSymptom(e.target.value)} disabled={!taxonomy}>
            <option value="">Choose what you notice…</option>
            {(taxonomy?.symptoms || []).map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
          </select>
          {symptom && suggested.length > 0 && (
            <p className="text-sm mt-2" style={{ color: C.soft }} role="status">
              These are areas to look in, not a diagnosis. Only a qualified mechanic can tell you what is wrong.{' '}
              Suggested: {suggested.map((code, i) => (
                <span key={code}>{i > 0 && ', '}<button type="button" className="underline font-semibold min-h-[24px]" style={{ color: C.navy }} onClick={() => chooseCategory(code)}>{taxonomy?.categories?.find((c) => c.code === code)?.label || code}</button></span>
              ))}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Service categories">
          <Chip active={!filters.category} onClick={() => chooseCategory(undefined)}>All services</Chip>
          {(taxonomy?.categories || []).map((c) => (
            <Chip key={c.code} active={filters.category === c.code} onClick={() => chooseCategory(c.code)}>
              {c.label}{c.bookable ? ' · bookable on KAYARD.KE' : ''}
            </Chip>
          ))}
        </div>

        {category && (
          <div className="mt-4 rounded-xl border bg-white px-4 py-3 text-sm" style={{ borderColor: C.line, color: C.soft }}>
            <p><strong style={{ color: C.navy }}>{category.label}.</strong> {category.description}</p>
            {category.bookable ? (
              <p className="mt-1">You can book and pay for this service through KAYARD.KE. The inspection is carried out by the independent business you choose.</p>
            ) : (
              <p className="mt-1">KAYARD.KE helps you find these businesses but does not take bookings or payments for this service yet. Contact the business directly to arrange the work and agree the price.</p>
            )}
            {category.highRisk && <p className="mt-1">Because high-voltage work is dangerous, only businesses whose qualification KAYARD.KE has verified are listed for this service.</p>}
          </div>
        )}

        {roadside && (
          <div role="note" className="mt-4 rounded-xl border-2 border-[#BDE5DE] bg-[#F3FAF9] px-4 py-3 text-sm text-[#0A3340] flex gap-2">
            <PhoneCall size={18} className="mt-0.5 shrink-0" aria-hidden />
            <div>
              <p className="font-semibold">KAYARD.KE does not dispatch, track or guarantee roadside help.</p>
              <p>These businesses say they travel to vehicles. KAYARD.KE cannot tell you whether anyone is available now or how long they will take: call them directly. If anyone is in danger, call emergency services (999 or 112) first.</p>
              {needsLocationForRoadside && <p className="mt-1">To show only businesses whose stated service area covers where you are, share your location below or enter a county. Without it we cannot say who covers you.</p>}
            </div>
          </div>
        )}
      </section>}

      <section className="kayard-services-refinements max-w-7xl mx-auto px-4 py-6">
        <button type="button" onClick={() => setShowRefine((v) => !v)} aria-expanded={showRefine} aria-controls="refine-panel" className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-lg border border-[#BDE5DE] bg-white font-medium" style={{ color: C.navy }}>
          <SlidersHorizontal size={16} aria-hidden /> Vehicle, location and other refinements{refinementsActive ? ' (active)' : ''}
        </button>
        {showRefine && (
          <div id="refine-panel" className="mt-4">
            <ProviderFilters filters={filters} onChange={update} taxonomy={taxonomy} makes={makes} locationState={locationState} onUseLocation={useLocation} onClearLocation={clearLocation} />
          </div>
        )}
      </section>

      {selectedProviderLoading && <div className="max-w-7xl mx-auto px-4 pb-4 text-sm" role="status" style={{ color: C.soft }}>Loading business…</div>}
      {selectedProviderError && <div className="max-w-7xl mx-auto px-4 pb-4 text-sm text-red-700" role="alert">{selectedProviderError}</div>}

      <section className="kayard-provider-results max-w-7xl mx-auto px-4 pb-12" aria-live="polite">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-5">
          <p style={{ color: C.soft }}>
            {loading ? 'Searching…' : `${total} ${total === 1 ? 'business' : 'businesses'} found`}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-xs" style={{ color: C.soft }}>
              Order: {typeof filters.nearLat === 'number' ? 'nearest first, then verified' : 'verified first, then by name'}. Not ranked by popularity or payment.
            </p>
            {lastSuccessfulSearchAt !== null && <p className="text-xs text-slate-500">Last successful search: {new Date(lastSuccessfulSearchAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>}
          </div>
        </div>

        {loading && providers.length > 0 && !loadError && (
          <p role="status" className="mb-4 text-sm" style={{ color: C.soft }}>Updating results. Previously loaded businesses remain visible until the new search completes.</p>
        )}
        {loadError && (
          <div role="alert" className="mb-5 rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3" style={{ borderColor: C.line, backgroundColor: '#F3FAF9' }}>
            <div>
              <p className="font-semibold" style={{ color: C.navy }}>{resultsStale ? 'Showing previously loaded businesses' : 'Business directory unavailable'}</p>
              <p className="text-sm" style={{ color: C.soft }}>{loadError}</p>
            </div>
            <button type="button" onClick={() => void fetchProviders()} disabled={loading} className="px-4 min-h-[44px] rounded-lg font-semibold text-white disabled:opacity-60" style={{ backgroundColor: C.teal }}>
              {loading ? 'Refreshing…' : 'Retry search'}
            </button>
          </div>
        )}

        {loading && providers.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6" aria-busy="true">
            {[1, 2, 3].map((i) => <div key={i} className="animate-pulse rounded-xl h-80 bg-white" />)}
          </div>
        ) : loadError && providers.length === 0 ? (
          <div className="text-center py-12 rounded-2xl border bg-white" style={{ borderColor: C.line }}>
            <Wrench className="mx-auto mb-4" size={48} style={{ color: C.teal }} aria-hidden />
            <h3 className="text-xl font-semibold mb-2" style={{ color: C.navy }}>Businesses could not be loaded</h3>
            <p className="max-w-lg mx-auto px-4" style={{ color: C.soft }}>{loadError}</p>
            <button type="button" onClick={() => void fetchProviders()} disabled={loading} className="mt-4 px-5 min-h-[44px] rounded-lg font-semibold text-white disabled:opacity-60" style={{ backgroundColor: C.teal }}>Try again</button>
          </div>
        ) : providers.length === 0 ? (
          <EmptyState filters={filters} category={category?.label} onBroaden={update} onClearAll={() => { setLocationState('idle'); setFilters({ page: 1, limit: PAGE_SIZE, ...(listingReference ? { category: 'pre_purchase_inspection', inspectionType: 'pre_purchase', verifiedOnly: true } : {}) }); setSymptom(''); }} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {providers.map((provider) => <ProviderCard key={provider.id} provider={provider} taxonomy={taxonomy} onSelect={handleSelectProvider} />)}
          </div>
        )}

        {totalPages > 1 && (
          <nav className="flex justify-center items-center gap-2 mt-8" aria-label="Pagination">
            <button type="button" onClick={() => setFilters((p) => ({ ...p, page: page - 1 }))} disabled={page <= 1} className="px-4 min-h-[44px] rounded-lg font-medium disabled:opacity-50 bg-white" style={{ color: C.navy }}>Previous</button>
            <span className="px-4" style={{ color: C.soft }}>Page {page} of {totalPages}</span>
            <button type="button" onClick={() => setFilters((p) => ({ ...p, page: page + 1 }))} disabled={page >= totalPages} className="px-4 min-h-[44px] rounded-lg font-medium disabled:opacity-50 bg-white" style={{ color: C.navy }}>Next</button>
          </nav>
        )}
      </section>

      <section className="max-w-7xl mx-auto px-4 pb-12">
        <div className="rounded-xl border bg-white px-5 py-4 text-sm text-[#64748B]" style={{ borderColor: C.line }}>
          <div className="flex gap-2"><Shield size={18} className="mt-0.5 shrink-0 text-[#0F766E]" aria-hidden />
            <p><span className="font-semibold text-[#12576d]">How businesses get listed:</span> each application is reviewed by a KAYARD.KE administrator against submitted evidence, and only active, verified businesses appear here. “Verified” for a service means an administrator reviewed the evidence for that service; “declared” means the business says so and KAYARD.KE has not verified it. KAYARD.KE does not currently show prices, ratings or availability it has not been given.</p>
          </div>
        </div>
      </section>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`px-4 min-h-[44px] rounded-full text-sm font-medium border transition-colors ${active ? 'text-white border-transparent shadow-md' : 'bg-white text-[#12576D] border-[#BDE5DE] hover:bg-[#F6FAF9]'}`}
      style={active ? { backgroundColor: C.teal } : undefined}
    >
      {children}
    </button>
  );
}

/** No match is explained, and a sensible broader search is one click away. Nothing is invented to fill the gap. */
function EmptyState({ filters, category, onBroaden, onClearAll }: { filters: SearchProvidersParams; category?: string; onBroaden: (p: Partial<SearchProvidersParams>) => void; onClearAll: () => void }) {
  const options: Array<{ label: string; patch: Partial<SearchProvidersParams>; show: boolean }> = [
    { label: 'Include businesses that have not been verified for this service yet', patch: { verifiedOnly: undefined }, show: !!filters.verifiedOnly },
    { label: 'Any vehicle make', patch: { make: undefined }, show: !!filters.make },
    { label: 'Any fuel or power type', patch: { powertrain: undefined }, show: !!filters.powertrain },
    { label: 'Search the whole country, not just this town', patch: { town: undefined }, show: !!filters.town },
    { label: 'Search every county', patch: { county: undefined, town: undefined }, show: !!filters.county },
    { label: 'Stop limiting by my location', patch: { nearLat: undefined, nearLng: undefined, withinServiceRadius: undefined, maxDistanceKm: undefined }, show: typeof filters.nearLat === 'number' },
    { label: 'Show all services', patch: { category: undefined, subcategory: undefined, atVehicleLocation: undefined, verifiedOnly: undefined }, show: !!filters.category },
  ];
  const shown = options.filter((o) => o.show);
  return (
    <div className="text-center py-10" role="status">
      <Wrench className="mx-auto mb-4" size={56} style={{ color: '#5AAFA4' }} aria-hidden />
      <h3 className="text-xl font-semibold mb-2" style={{ color: C.navy }}>No matching businesses{category ? ` for ${category}` : ''}</h3>
      <p className="max-w-xl mx-auto" style={{ color: C.soft }}>
        No active, verified business currently matches everything you chose. That does not mean no one can help: it means KAYARD.KE has no listed business that fits every filter. Try widening the search.
      </p>
      <div className="mt-5 flex flex-col sm:flex-row flex-wrap gap-2 justify-center">
        {shown.map((o) => <button key={o.label} type="button" onClick={() => onBroaden(o.patch)} className="px-4 min-h-[44px] rounded-lg border font-medium bg-white text-[#12576D]" style={{ borderColor: C.line }}>{o.label}</button>)}
        <button type="button" onClick={onClearAll} className="px-4 min-h-[44px] rounded-lg font-semibold text-white" style={{ backgroundColor: C.teal }}>Clear everything</button>
      </div>
    </div>
  );
}
