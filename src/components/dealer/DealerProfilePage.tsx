import type { FC } from 'react';
import { useEffect, useState } from 'react';
import { Building2, MapPin, ShieldCheck, Car, Search, ChevronLeft, MessageSquare } from 'lucide-react';
import ContactSellerSheet from '../../features/VehicleMarketplace/components/ContactSellerSheet';
import { api } from '../../api/httpClient';
import { getDealerProfile } from '../../services/dealerPlatformApi';
import { applySeo, applyDealerJsonLd, SITE_ORIGIN } from '../../utils/seoMeta';
import { publicDealerDirections } from '../../utils/publicDealerDirections';
import './publicDealerShowroom.css';

/**
 * Public dealer storefront (`/showroom/:dealerId`). Everything shown comes from the backend allowlist
 * (GET /dealer-platform/profile/:id and the public GET /cars?dealer=:id), never from client state.
 * Pending, rejected or suspended dealerships answer 404 and render "not available" rather than a half-filled page.
 */
interface StoreProfile {
  id: string; businessName: string | null; bio: string | null; location: string | null; logoUrl: string | null; bannerUrl: string | null;
  verified: boolean; memberSince: string | null; stats: { activeListings: number; averageRating: number | null; totalReviews: number };
}
interface StoreVehicle { id: string; title?: string; brand?: string; model?: string; year?: number; price?: number; mileage?: number; fuel?: string; fuelType?: string; transmission?: string; city?: string; location?: string; coverImage?: string; images?: Array<string | { url?: string }> }

const idFromPath = (pathname: string) => decodeURIComponent((pathname.match(/^\/showroom\/([^/]+)\/?$/) || [])[1] || '');
const imageOf = (v: StoreVehicle) => { const first = v.coverImage || (typeof v.images?.[0] === 'string' ? v.images[0] as string : (v.images?.[0] as { url?: string } | undefined)?.url); return first || ''; };
const kes = (n?: number) => (typeof n === 'number' ? `KSh ${n.toLocaleString('en-KE')}` : 'Price on request');

export const DealerProfilePage: FC<{ dealerId?: string }> = ({ dealerId }) => {
  const id = dealerId || idFromPath(typeof window !== 'undefined' ? window.location.pathname : '');
  const [contactVehicle, setContactVehicle] = useState<StoreVehicle | null>(null);
  const [profile, setProfile] = useState<StoreProfile | null>(null);
  const [vehicles, setVehicles] = useState<StoreVehicle[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [invError, setInvError] = useState(false);
  const [q, setQ] = useState('');
  const [logoBad, setLogoBad] = useState(false);
  const [fuel, setFuel] = useState('');
  const [transmission, setTransmission] = useState('');
  const [sort, setSort] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [invLoading, setInvLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [contactAnchor, setContactAnchor] = useState<StoreVehicle | null>(null);
  const [keyword, setKeyword] = useState('');
  useEffect(() => { const timer = setTimeout(() => { setKeyword(q.trim()); setPage(1); }, 220); return () => clearTimeout(timer); }, [q]);


  useEffect(() => {
    let live = true;
    setState('loading'); setInvError(false); setContactVehicle(null); setContactAnchor(null);
    setProfile(null); setVehicles([]); setLogoBad(false);
    (async () => {
      try {
        const res: any = await getDealerProfile(id);
        if (!live) return;
        if (!res?.data || res.data.id !== id) { setState('missing'); return; }
        setProfile(res.data);
        setInvLoading(true);
        setState('ready');
      } catch (err: any) {
        if (!live) return;
        setState(err?.response?.status === 404 || err?.status === 404 ? 'missing' : 'error');
      }
    })();
    return () => { live = false; };
  }, [id]);

  useEffect(() => {
    if (state !== 'ready' || !profile || profile.id !== id) return;
    let live = true;
    setInvLoading(true); setInvError(false); setVehicles([]); setTotal(0); setPages(1);
    api.get('/cars', { params: { dealer: id, limit: 48, ...(keyword ? { keyword } : {}),
      ...(fuel ? { fuel } : {}), ...(transmission ? { transmission } : {}),
      ...(sort ? { sort } : {}), ...(page > 1 ? { page } : {}) } })
      .then(({ data }: any) => {
        if (!live) return;
        const rows = data?.data ?? data?.cars;
        if (!Array.isArray(rows)) throw new Error('Invalid inventory');
        setVehicles(rows);
        setTotal(Number.isFinite(data?.pagination?.total) ? data.pagination.total : rows.length);
        setPages(Number.isFinite(data?.pagination?.pages) ? Math.max(1, data.pagination.pages) : 1);
        if (rows[0]) setContactAnchor(prev => prev || rows[0]);
      })
      .catch(() => { if (live) setInvError(true); })
      .finally(() => { if (live) setInvLoading(false); });
    return () => { live = false; };
  }, [id, profile, state, keyword, fuel, transmission, sort, page, retry]);

  useEffect(() => {
    if (state !== 'ready' || !profile) return undefined;
    const name = profile.businessName || 'Dealership';
    const title = `${name} | Cars for sale in ${profile.location || 'Kenya'} | KAYARD.KE`;
    document.title = title;
    const description = `Browse ${profile.stats.activeListings} car${profile.stats.activeListings === 1 ? '' : 's'} for sale from ${name}${profile.location ? ` in ${profile.location}` : ''}${profile.verified ? ', a verified dealer' : ''} on KAYARD.KE.`;
    applySeo({ description, canonical: `${SITE_ORIGIN}/showroom/${profile.id}`, noindex: !profile.verified }, title);
    return applyDealerJsonLd({ id: profile.id, name: profile.businessName, location: profile.location, logoUrl: profile.logoUrl, description: profile.bio });
  }, [state, profile]);

  const shell = (children: React.ReactNode) => (
    <div className="kayard-public-showroom min-h-screen min-w-0">
      <header className="border-b border-[#dbe7e5] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <a href="/" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-[#176B87]"><ChevronLeft size={16} aria-hidden="true" />KAYARD.KE marketplace</a>
        </div>
      </header>
      {children}
    </div>
  );

  if (state === 'loading') return shell(<main className="mx-auto max-w-6xl px-4 py-10" aria-busy="true"><div className="h-40 animate-pulse rounded-2xl bg-white" /><p className="mt-4 text-sm text-[#64748b]">Loading dealership…</p></main>);
  if (state === 'error') return shell(<main className="mx-auto max-w-3xl px-4 py-16 text-center"><div role="alert"><h1 className="text-xl font-bold text-[#176B87]">We couldn’t load this dealership</h1><p className="mt-2 text-sm text-[#64748b]">Please check your connection and try again.</p><button type="button" onClick={() => window.location.reload()} className="mt-5 min-h-11 rounded-xl bg-[#176B87] px-5 text-sm font-semibold text-white">Try again</button></div></main>);
  if (state === 'missing' || !profile) return shell(<main className="mx-auto max-w-3xl px-4 py-16 text-center"><Building2 className="mx-auto text-[#176B87]" size={36} aria-hidden="true" /><h1 className="mt-3 text-2xl font-bold text-[#176B87]">This dealership page isn’t available</h1><p className="mt-2 text-sm text-[#64748b]">The dealership may not be open to the public yet. Browse all vehicles instead.</p><a href="/" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#176B87] px-5 text-sm font-semibold text-white">Browse vehicles</a></main>);

  const first = contactAnchor || vehicles[0];
  const directions = publicDealerDirections(profile.verified, profile.location);
  return shell(
    <main>
      {contactVehicle && <ContactSellerSheet key={contactVehicle.id} vehicleId={contactVehicle.id}
        title={contactVehicle.title || `${contactVehicle.brand || ''} ${contactVehicle.model || ''}`.trim() || 'Vehicle'}
        onClose={() => setContactVehicle(null)}
        onMessageSeller={() => window.location.assign(`/cars/${encodeURIComponent(contactVehicle.id)}?contact=chat`)}
        onOpenListing={() => window.location.assign(`/cars/${encodeURIComponent(contactVehicle.id)}`)} />}
      <div className="mx-auto max-w-6xl px-3 sm:px-4 pt-3">
        <nav className="showroom-crumb" aria-label="Breadcrumb"><a href="/?nav=dealers">Dealers</a><ChevronLeft size={14} className="rotate-180" aria-hidden="true"/><span>{profile.businessName || 'Dealership'}</span></nav>
        <div className="showroom-profile gap-3 rounded-xl border p-3 sm:p-4">
          <div className="grid h-12 w-12 sm:h-16 sm:w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-[#dbe7e5] bg-[#F6FAF9]">
            {profile.logoUrl && !logoBad ? <img src={profile.logoUrl} alt={`${profile.businessName || 'Dealership'} logo`} onError={() => setLogoBad(true)} className="h-full w-full object-contain" /> : <Building2 className="text-[#176B87]" size={32} aria-hidden="true" />}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-2xl font-bold leading-tight">
              <span className="break-words">{profile.businessName || 'Dealership'}</span>
            </h1>
            {profile.verified && <p className="showroom-verified flex items-center gap-1 text-sm font-bold mt-1"><ShieldCheck size={16} aria-hidden="true" />Verified dealer</p>}
            <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#475569]">
              {profile.location && <span className="inline-flex items-center gap-1"><MapPin size={14} aria-hidden="true" />{profile.location}</span>}
            </p>
          </div>
          <div className="showroom-actions">
          {first
            ? <button type="button" onClick={() => setContactVehicle(first)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#176B87] px-5 text-sm font-semibold text-white"><MessageSquare size={16} aria-hidden="true" />Contact dealer</button>
            : <button type="button" disabled className="min-h-11 cursor-not-allowed rounded-xl bg-[#cbd5e1] px-5 text-sm font-semibold text-[#475569]" title="Enquiries open once a vehicle is listed">Contact dealer</button>}
            {directions && <a className="showroom-secondary" href={directions} target="_blank" rel="noopener noreferrer"><MapPin size={16}/>Get directions</a>}
            <a className="showroom-inventory-link" href="#showroom-inventory">View inventory <ChevronLeft size={16} className="rotate-180" aria-hidden="true" /></a>
          </div>
        </div>

        {profile.bio && <details className="showroom-about mt-3 rounded-xl border px-3 py-2"><summary className="font-semibold text-sm cursor-pointer">About this dealership</summary><p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6">{profile.bio}</p></details>}

        <section id="showroom-inventory" aria-label="Inventory" className="mt-5 pb-10 scroll-mt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-bold">Vehicles</h2>
            {!invLoading && !invError && <span className="text-sm showroom-muted" role="status">{total} {total === 1 ? 'vehicle' : 'vehicles'}</span>}
          </div>
          <div className="showroom-filters mt-2">
            <label className="relative min-w-0 block"><span className="sr-only">Search this dealership</span><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search vehicles…" /></label>
            <label><span className="sr-only">Fuel</span><select aria-label="Fuel" value={fuel} onChange={e => { setFuel(e.target.value); setPage(1); }}><option value="">All fuels</option>{['Petrol','Diesel','Hybrid','Electric'].map(value => <option key={value}>{value}</option>)}</select></label>
            <label><span className="sr-only">Transmission</span><select aria-label="Transmission" value={transmission} onChange={e => { setTransmission(e.target.value); setPage(1); }}><option value="">All transmissions</option><option>Automatic</option><option>Manual</option></select></label>
            <label><span className="sr-only">Sort</span><select aria-label="Sort" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}><option value="">Newest first</option><option value="price_asc">Price: Low to high</option><option value="price_desc">Price: High to low</option><option value="year_desc">Newest model year</option></select></label>
          </div>
          {invLoading && <p role="status" className="mt-3 text-sm showroom-muted">Loading vehicles…</p>}
          {invError && <p role="alert" className="mt-4 rounded-xl bg-[#fff7ed] p-4 text-sm text-[#9a3412]">We couldn’t load the vehicles right now. <button className="underline min-h-11 ml-2" onClick={()=>setRetry(x=>x+1)}>Try again</button></p>}
          {!invLoading && !invError && vehicles.length === 0 && !keyword && !fuel && !transmission && <p className="mt-4 rounded-xl border border-dashed border-[#cbd5e1] bg-white p-8 text-center text-sm text-[#64748b]">No vehicles are listed at the moment. Check back soon.</p>}
          {!invLoading && !invError && vehicles.length === 0 && Boolean(keyword || fuel || transmission) && <p className="mt-4 text-sm text-[#64748b]">No vehicles match your filters. <button className="underline" onClick={()=>{setQ('');setKeyword('');setFuel('');setTransmission('');setPage(1);}}>Reset filters</button></p>}
          <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {vehicles.map((v) => (
              <li key={v.id} className="overflow-hidden rounded-2xl border border-[#dbe7e5] bg-white">
                <a href={`/cars/${encodeURIComponent(v.id)}`} className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]">
                  <div className="aspect-[16/10] w-full bg-[#eef3f2]">{imageOf(v) && <img src={imageOf(v)} alt={v.title || `${v.brand || ''} ${v.model || ''}`} loading="lazy" className="h-full w-full object-cover" />}</div>
                  <div className="p-4">
                    <h3 className="line-clamp-2 text-sm font-semibold">{v.title || `${v.year || ''} ${v.brand || ''} ${v.model || ''}`.trim()}</h3>
                    <p className="mt-1 text-base font-bold text-[#176B87]">{kes(v.price)}</p>
                    <p className="mt-1 text-xs text-[#64748b]">{[v.year, typeof v.mileage === 'number' ? `${v.mileage.toLocaleString('en-KE')} km` : null, v.city || v.location].filter(Boolean).join(' · ')}</p>
                  </div>
                </a>
              </li>
            ))}
          </ul>
          {!invLoading && !invError && pages > 1 && <nav aria-label="Inventory pages" className="flex justify-center items-center gap-3 mt-4"><button className="showroom-secondary" disabled={page === 1} onClick={()=>setPage(p=>p-1)}>Previous</button><span className="text-sm">{page} of {pages}</span><button className="showroom-secondary" disabled={page >= pages} onClick={()=>setPage(p=>p+1)}>Next</button></nav>}
        </section>
      </div>
    </main>,
  );
};

export default DealerProfilePage;
