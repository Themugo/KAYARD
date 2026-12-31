import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock3, Gavel, Bookmark, CalendarDays, RefreshCw, Search, ShieldCheck, Radio, CheckCircle2, Lock, Home, ChevronRight, ArrowRight, SlidersHorizontal } from 'lucide-react';
import { UserProfile } from '../types';
import { fetchList, type Auction } from '../services/auctionService';
import { getFavorites, toggleFavorite, FavoriteApiError } from '../services/favoriteApi';
import { Card, Button, Input } from '../components/ui';
import VehicleImage from '../components/media/VehicleImage';
import { useNavigate } from 'react-router-dom';
import { applyHeroPhotoFit } from '../components/home/heroPhotoFit';
import { AuctionHistoryEmptyAction } from '../components/auction/AuctionInteractionLayer';

interface AuctionsViewProps {
  vehicles?: any[];
  user?: UserProfile | null;
  onOpenAuth?: () => void;
  onStartEscrow?: (vehicle: any) => void;
  onQuickViewVehicle?: (vehicle: any) => void;
}

type DisplayAuction = Auction & {
  car?: Record<string, any>;
};

const imageUrl = (images?: any[]) => {
  const first = images?.[0];
  return typeof first === 'string' ? first : first?.url;
};

const money = (value: number) => Number.isFinite(value) && value > 0 ? `KSh ${value.toLocaleString('en-KE')}` : 'Unavailable';
const bidPrice = (auction: DisplayAuction) => auction.status === 'draft' || !auction.bidCount ? auction.startingBid : auction.highestBid;

const remaining = (date: string | null) => {
  if (!date) return 'Date unavailable';
  const ms = new Date(date).getTime() - Date.now();
  if (!Number.isFinite(ms)) return 'Date unavailable';
  if (ms <= 0) return 'Time elapsed';
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  const minutes = Math.floor((ms % 3600000) / 60000);
  return days ? `${days}d ${hours}h` : `${hours}h ${minutes}m`;
};

const title = (auction: DisplayAuction) => String(auction.car?.title || [auction.car?.brand, auction.car?.model].filter(Boolean).join(' ') || auction.car?.name || 'Vehicle auction');

/** Validate runtime payloads instead of trusting TypeScript's erased types.
 * A malformed success response is a contract failure, never an empty auction list. */
const readAuctionRows = (payload: unknown): DisplayAuction[] => {
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { auctions?: unknown }).auctions)) {
    throw new Error('Auction list response did not contain an auctions array.');
  }
  return (payload as { auctions: unknown[] }).auctions.map((row, index) => {
    if (!row || typeof row !== 'object') throw new Error(`Auction record ${index + 1} is invalid.`);
    const record = row as Record<string, unknown>;
    const id = record.id ?? record.carId;
    if ((typeof id !== 'string' && typeof id !== 'number') || String(id).trim() === '') {
      throw new Error(`Auction record ${index + 1} has no valid identifier.`);
    }
    if (record.status !== 'active' && record.status !== 'draft' && record.status !== 'ended') {
      throw new Error(`Auction record ${index + 1} has an unsupported status.`);
    }
    return row as DisplayAuction;
  });
};

const PAGE_SIZE = 8;
const MAX_SOURCE_PAGES = 10;
const FAVORITE_PAGE_SIZE = 50;
const MAX_FAVORITE_PAGES = 20;
async function readSection(status: 'live' | 'draft' | 'ended') {
  const rows = new Map<string, DisplayAuction>();
  for (let page = 1; page <= MAX_SOURCE_PAGES; page++) {
    const payload = await fetchList({ page, limit: 100, status });
    for (const row of readAuctionRows(payload)) rows.set(String(row.carId || row.id), row);
    const pages = Number(payload.pagination?.pages);
    if (!Number.isFinite(pages) || page >= pages) return { auctions: [...rows.values()], limited: !Number.isFinite(pages) && rows.size >= 100 };
    if (page === MAX_SOURCE_PAGES) return { auctions: [...rows.values()], limited: true };
  }
  return { auctions: [...rows.values()], limited: true };
}

const readFavoriteIds = (payload: unknown): Set<string> => {
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { favorites?: unknown }).favorites)) {
    throw new Error('Saved-auction response did not contain a favorites array.');
  }
  return new Set((payload as { favorites: unknown[] }).favorites.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error(`Saved-auction record ${index + 1} is invalid.`);
    const record = item as Record<string, unknown>;
    const id = record.id ?? record._id;
    if ((typeof id !== 'string' && typeof id !== 'number') || String(id).trim() === '') {
      throw new Error(`Saved-auction record ${index + 1} has no valid identifier.`);
    }
    return String(id);
  }));
};

const msRemaining = (date: string | null) => {
  if (!date) return Number.POSITIVE_INFINITY;
  const ms = new Date(date).getTime() - Date.now();
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
};

const isVerifiedOrganizer = (auction: DisplayAuction) =>
  Boolean(auction.car?.is_verified_dealer || auction.car?.isVerifiedDealer || auction.car?.dealer?.verified);

/**
 * Canonical customer auction surface.
 * Phase 6 deliberately makes this the only discovery UI. The older
 * AuctionDiscoveryNetwork remains in the tree for compatibility but is no
 * longer a second customer-facing auction product; App routes discovery to
 * this component.
 */
export const AuctionsView: React.FC<AuctionsViewProps> = ({ user, onOpenAuth }) => {
  const navigate = useNavigate();
  const [live, setLive] = useState<DisplayAuction[]>([]);
  const [scheduled, setScheduled] = useState<DisplayAuction[]>([]);
  const [ended, setEnded] = useState<DisplayAuction[]>([]);
  const [loading, setLoading] = useState(true);
  const requestSequence = useRef(0);
  const favoritesRequestSequence = useRef(0);
  const [lastSuccessfulRefresh, setLastSuccessfulRefresh] = useState<Date | null>(null);
  const [favoritesStatus, setFavoritesStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [favoritesError, setFavoritesError] = useState<string | null>(null);
  // Each list loads independently: one failing request must not blank the others, and a failed list is
  // reported as unavailable — never as zero auctions.
  const [failed, setFailed] = useState<{ live: boolean; scheduled: boolean; ended: boolean }>({ live: false, scheduled: false, ended: false });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('newest');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [sectionLimited, setSectionLimited] = useState({ live: false, scheduled: false, ended: false });
  const limited = Object.values(sectionLimited).some(Boolean);
  const [favoritesLimited, setFavoritesLimited] = useState(false);
  const [, setClock] = useState(0);
  useEffect(() => { const timer = window.setInterval(() => setClock(t => t + 1), 60000); return () => window.clearInterval(timer); }, []);
  // The tab is readable from `?auctionTab=` so the global navigation (and any
  // copied link) can open an existing tab directly. Unknown values fall back to live.
  const readTab = (): 'live' | 'scheduled' | 'ended' | 'saved' | 'all' => {
    const requested = new URLSearchParams(window.location.search).get('auctionTab');
    return requested === 'saved' || requested === 'scheduled' || requested === 'ended' || requested === 'all' ? requested : 'live';
  };
  const [tab, setTab] = useState<'live' | 'scheduled' | 'ended' | 'saved' | 'all'>(readTab);
  useEffect(() => { const sync = () => setTab(readTab()); window.addEventListener('popstate', sync); return () => window.removeEventListener('popstate', sync); }, []);
  useEffect(() => { const url = new URL(window.location.href); if (tab !== 'live') url.searchParams.set('auctionTab', tab); else url.searchParams.delete('auctionTab'); const query = url.searchParams.toString(); window.history.replaceState(window.history.state, '', `${url.pathname}${query ? `?${query}` : ''}${url.hash}`); }, [tab]);
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    const sections = [
      { key: 'live' as const, run: () => readSection('live') },
      { key: 'scheduled' as const, run: () => readSection('draft') },
      { key: 'ended' as const, run: () => readSection('ended') },
    ];
    try {
      const results = await Promise.allSettled(sections.map((section) => section.run()));
      if (sequence !== requestSequence.current) return;
      setSectionLimited(previous => ({
        live: results[0].status === 'fulfilled' ? results[0].value.limited : previous.live,
        scheduled: results[1].status === 'fulfilled' ? results[1].value.limited : previous.scheduled,
        ended: results[2].status === 'fulfilled' ? results[2].value.limited : previous.ended,
      }));
      const normalized = results.map((result) => {
        if (result.status === 'rejected') return { ok: false as const, rows: [] as DisplayAuction[] };
        try { return { ok: true as const, rows: readAuctionRows(result.value) }; }
        catch { return { ok: false as const, rows: [] as DisplayAuction[] }; }
      });
      // Only valid responses replace their section. A failed or malformed refresh
      // preserves the last successful snapshot and never implies a zero count.
      if (normalized[0].ok) setLive(normalized[0].rows);
      if (normalized[1].ok) setScheduled(normalized[1].rows);
      if (normalized[2].ok) setEnded(normalized[2].rows);
      setFailed({ live: !normalized[0].ok, scheduled: !normalized[1].ok, ended: !normalized[2].ok });
      if (normalized.some((section) => section.ok)) setLastSuccessfulRefresh(new Date());
    } catch {
      if (sequence === requestSequence.current) setFailed({ live: true, scheduled: true, ended: true });
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const loadFavorites = useCallback(async () => {
    const sequence = ++favoritesRequestSequence.current;
    setFavoritesError(null);
    if (!user) {
      setFavorites(new Set());
      setFavoritesStatus('idle');
      setFavoritesLimited(false);
      return;
    }
    setFavoritesStatus('loading');
    try {
      const ids = new Set<string>();
      let incomplete = false;
      for (let page = 1; page <= MAX_FAVORITE_PAGES; page++) {
        const result = await getFavorites({ page, limit: FAVORITE_PAGE_SIZE });
        if (sequence !== favoritesRequestSequence.current) return;
        for (const id of readFavoriteIds(result)) ids.add(id);
        const pages = Number(result.pagination?.pages);
        if (!Number.isFinite(pages)) {
          incomplete = result.favorites.length >= FAVORITE_PAGE_SIZE;
          break;
        }
        if (page >= pages) break;
        if (page === MAX_FAVORITE_PAGES) incomplete = true;
      }
      if (sequence !== favoritesRequestSequence.current) return;
      setFavorites(ids);
      setFavoritesLimited(incomplete);
      setFavoritesStatus('success');
    } catch {
      if (sequence !== favoritesRequestSequence.current) return;
      // Do not turn an unavailable watchlist into a verified empty watchlist.
      setFavoritesStatus('error');
      setFavoritesError('Saved auctions could not be loaded. Your watchlist may be unavailable; retry to check again.');
    }
  }, [user]);

  useEffect(() => {
    setFavorites(new Set());
    setFavoritesLimited(false);
    void loadFavorites();
    return () => { favoritesRequestSequence.current += 1; };
  }, [loadFavorites]);

  const all = useMemo(() => Array.from(new Map([...ended, ...scheduled, ...live].map(a => [String(a.carId || a.id), a])).values()), [live, scheduled, ended]);
  const current = tab === 'all' ? all : tab === 'live' ? live : tab === 'scheduled' ? scheduled : tab === 'ended' ? ended : user && favoritesStatus === 'success' ? all.filter((auction) => favorites.has(String(auction.carId || auction.id))) : [];

  const categories = useMemo(() => [...new Set(all.map(a => String(a.car?.bodyType || '')).filter(Boolean))].sort(), [all]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return current.filter(a => {
      const value = bidPrice(a);
      return (!q || [title(a), a.car?.brand, a.car?.model, a.car?.location, a.car?.location_city].filter(Boolean).some(v => String(v).toLowerCase().includes(q)))
        && (!category || a.car?.bodyType === category)
        && (!minPrice || (value > 0 && value >= Number(minPrice)))
        && (!maxPrice || (value > 0 && value <= Number(maxPrice)));
    }).sort((a,b) => {
      if (sort === 'price_asc') return (bidPrice(a) || Infinity) - (bidPrice(b) || Infinity);
      if (sort === 'price_desc') return (bidPrice(b) || 0) - (bidPrice(a) || 0);
      if (sort === 'ending_soon') return msRemaining(a.status === 'draft' ? a.startTime : a.endTime) - msRemaining(b.status === 'draft' ? b.startTime : b.endTime);
      return (Date.parse(b.startTime || '') || 0) - (Date.parse(a.startTime || '') || 0);
    });
  }, [current, search, category, minPrice, maxPrice, sort]);
  useEffect(() => setPage(1), [tab, search, category, sort, minPrice, maxPrice]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visiblePage = Math.min(page, pages);
  const gridAuctions = filtered.slice((visiblePage - 1) * PAGE_SIZE, visiblePage * PAGE_SIZE);
  const anyFailed = failed.live || failed.scheduled || failed.ended;

  const featured = [
    ...(failed.live ? [] : live.filter(a => msRemaining(a.endTime) > 0)),
    ...(failed.scheduled ? [] : scheduled.filter(a => msRemaining(a.startTime) > 0)),
  ].find(a => Boolean(imageUrl(a.car?.images)));
  const featuredImage = imageUrl(featured?.car?.images);
  // The actual auction photo row is smaller than the hero/card. Only the
  // replaced image's fitting changes; the lot action and grid stay intact.
  const featuredPhotoRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const image = featuredPhotoRef.current;
    if (!image) return;
    const sync = () => { applyHeroPhotoFit(image, image, 'complete'); };
    sync();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync);
    observer?.observe(image);
    if (!observer) window.addEventListener('resize', sync);
    return () => { observer?.disconnect(); if (!observer) window.removeEventListener('resize', sync); };
  }, [featuredImage]);
  const liveNow = !failed.live && live.some(a => msRemaining(a.endTime) > 0);
  const explore = () => {
    setTab(liveNow ? 'live' : scheduled.length && !failed.scheduled ? 'scheduled' : 'all');
    const panel = document.getElementById('auction-results-panel');
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({
      block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  const marketHeadline = useMemo(() => {
    if (loading && live.length === 0 && scheduled.length === 0 && ended.length === 0) return 'Loading auction activity…';
    // The headline describes the selected tab only. Failures in other tabs are
    // disclosed in the supporting copy and must not mislabel a healthy empty
    // live list as a failed Starting soon list.
    if (tab === 'live' && failed.live) return 'Live auctions are temporarily unavailable';
    if (tab === 'scheduled' && failed.scheduled) return 'Starting-soon auctions are temporarily unavailable';
    if (tab === 'ended' && failed.ended) return 'Completed auctions are temporarily unavailable';
    if (tab === 'saved' && failed.live && failed.scheduled && failed.ended) return 'Saved auction data is temporarily unavailable';
    if (tab === 'live' && live.length > 0) return `${live.length} vehicle${live.length === 1 ? '' : 's'} up for bid right now`;
    if (tab === 'scheduled' && scheduled.length > 0) return `${scheduled.length} auction${scheduled.length === 1 ? '' : 's'} starting soon`;
    if (tab === 'ended' && ended.length > 0) return `${ended.length} completed auction${ended.length === 1 ? '' : 's'}`;
    if (tab === 'saved') return 'Your saved auctions';
    if (tab === 'all') return anyFailed ? 'Some auction data is unavailable' : 'Explore available auction records';
    if (tab === 'scheduled') return 'No auctions are scheduled yet';
    if (tab === 'ended') return 'No completed auctions yet';
    return 'No live auctions right now';
  }, [loading, tab, live.length, scheduled.length, ended.length, failed.live, failed.scheduled, failed.ended]);

  const marketSubcopy = useMemo(() => {
    if (loading && live.length === 0 && scheduled.length === 0 && ended.length === 0) return 'Checking the latest live, upcoming and completed auction lists from KAYARD.KE.';
    const unavailable = [
      failed.live ? 'Live now' : null,
      failed.scheduled ? 'Starting soon' : null,
      failed.ended ? 'Completed' : null,
    ].filter(Boolean) as string[];
    const selectedFailed = (tab === 'live' && failed.live)
      || (tab === 'scheduled' && failed.scheduled)
      || (tab === 'ended' && failed.ended);

    if (failed.live && failed.scheduled && failed.ended) return 'We could not retrieve the auction lists. This does not mean there are no auctions. Please try Refresh.';
    if (selectedFailed && tab === 'scheduled') return scheduled.length ? 'Scheduled data could not be refreshed. Showing last-known records; current publication and timing should be rechecked. Please Refresh.' : 'Scheduled auctions could not be loaded. This is not confirmation that there are no upcoming auctions. Please try Refresh.';
    if (selectedFailed && tab === 'live') return live.length ? 'Live data could not be refreshed. Last-known records remain visible, but current status and bid activity are unverified. Please Refresh.' : 'Live auction data could not be loaded. Please try Refresh.';
    if (selectedFailed && tab === 'ended') return ended.length ? 'Completed results could not be refreshed. Showing last-known records; refresh to verify the latest results.' : 'Completed auction results could not be loaded. Please try Refresh.';
    if (tab === 'all') return unavailable.length ? `Some auction lists could not be refreshed: ${unavailable.join(', ')}. Results may be incomplete.` : 'Browse live, upcoming and completed auction records.';
    if (tab === 'saved' && favoritesStatus === 'error') return favoritesError || 'Saved auctions could not be loaded. Please try again.';
    if (tab === 'saved' && favoritesStatus === 'loading') return 'Loading your saved auctions securely from your account.';
    if (tab === 'saved' && unavailable.length) return `Your saved view may be incomplete because ${unavailable.join(', ')} could not be refreshed. Please try Refresh.`;
    if (unavailable.length) {
      const selectedLabel = tab === 'live' ? 'Live now' : tab === 'scheduled' ? 'Starting soon' : 'Completed';
      return `${selectedLabel} responded, but ${unavailable.join(' and ')} ${unavailable.length === 1 ? 'could not' : 'could not'} be loaded. Some results may be missing. Refresh to try again.`;
    }
    if (tab === 'live' && live.length > 0) return 'Follow live bidding, save auctions to revisit, and continue from registration to fulfilment in the connected auction journey.';
    if (tab === 'scheduled' && scheduled.length > 0) return 'Published upcoming auctions appear here with their scheduled start times and opening bids.';
    if (tab === 'ended' && ended.length > 0) return 'Review completed auction listings and the results returned by KAYARD.KE.';
    if (scheduled.length > 0) return 'No auctions are live right now. Published upcoming auctions are available in Starting soon.';
    return 'Browse the marketplace or check back when new auctions are published.';
  }, [loading, tab, live.length, scheduled.length, ended.length, failed.live, failed.scheduled, failed.ended, favoritesStatus, favoritesError]);

  const openAuction = (auction: DisplayAuction) => {
    navigate(`/auction/${encodeURIComponent(String(auction.carId || auction.id))}`);
  };

  const watch = async (auction: DisplayAuction) => {
    const id = String(auction.carId || auction.id);
    if (!user) { onOpenAuth?.(); return; }
    if (favoritesStatus === 'loading') return;
    const sequence = favoritesRequestSequence.current;
    try {
      const result = await toggleFavorite(id);
      if (sequence !== favoritesRequestSequence.current) return;
      if (favoritesStatus !== 'success') { void loadFavorites(); return; }
      setFavorites((previous) => {
        const next = new Set(previous);
        if (result.favorited) next.add(id); else next.delete(id);
        return next;
      });
    } catch (err) {
      setMessage(err instanceof FavoriteApiError ? err.message : 'Could not update your watchlist.');
    }
  };

  const renderAuctionCard = (auction: DisplayAuction) => {
    const id = String(auction.carId || auction.id);
    const image = imageUrl(auction.car?.images);
    const isLive = auction.status === 'active';
    const isScheduled = auction.status === 'draft';
    const isEnded = auction.status === 'ended';
    const staleStatus = isLive ? failed.live : isScheduled ? failed.scheduled : failed.ended;
    const boundaryElapsed = (isLive && msRemaining(auction.endTime) <= 0) || (isScheduled && msRemaining(auction.startTime) <= 0);
    const verified = isVerifiedOrganizer(auction);
    const statusText = boundaryElapsed ? 'Status update due' : staleStatus ? 'Status unverified' : isLive ? 'Live now' : isScheduled ? 'Upcoming' : 'Completed';
    const saved = Boolean(user && favoritesStatus === 'success' && favorites.has(id));
    return (
      <Card key={auction.id} className="auction-card auction-record-listing">
        <div className="auction-card-photo-wrap">
          <button type="button" onClick={() => openAuction(auction)} className="auction-photo-open" aria-label={`Open ${title(auction)}`}>
            <div className="auction-card-media">
              <VehicleImage src={image} alt={title(auction)} fit="contain" squareStage sizes="(max-width: 767px) 40vw, (max-width: 1399px) 22vw, 15vw" className="auction-listing-photo" />
            </div>
          </button>
        </div>
        <div className="auction-card-body">
          <div className="auction-listing-title-row">
            <button type="button" className="auction-listing-title" onClick={() => openAuction(auction)}>{title(auction)}</button>
            <button type="button" className="auction-listing-save" aria-label={saved ? `Remove ${title(auction)} from saved auctions` : `Save ${title(auction)}`} aria-pressed={saved} onClick={() => void watch(auction)}><Bookmark size={19} fill={saved ? 'currentColor' : 'none'}/></button>
          </div>
          <p className="auction-card-meta">{[auction.car?.year, auction.car?.fuel, auction.car?.transmission, auction.car?.location || auction.car?.location_city].filter(Boolean).join(' · ')}</p>
          <div className="auction-listing-status-row">
            <span className="auction-listing-status" data-state={boundaryElapsed || staleStatus ? 'unverified' : isLive ? 'live' : isScheduled ? 'upcoming' : 'completed'}>{isLive && !boundaryElapsed && !staleStatus ? <Radio size={13}/> : isScheduled ? <CalendarDays size={13}/> : isEnded ? <CheckCircle2 size={13}/> : <Clock3 size={13}/>} {statusText}</span>
            {verified && <span className="auction-organizer"><ShieldCheck size={13}/> Verified organizer</span>}
          </div>
          <div className="auction-listing-bid">
            <span>{staleStatus || boundaryElapsed ? 'Last known bid' : isLive && auction.bidCount > 0 ? 'Current bid' : isEnded && auction.bidCount > 0 ? 'Final bid' : 'Starting bid'}</span>
            <strong className="auction-card-price">{money(bidPrice(auction))}</strong>
          </div>
          <div className="auction-listing-bottom">
            <div className="auction-listing-time"><span><Clock3 size={13}/>{boundaryElapsed ? 'Refresh to check status' : staleStatus ? 'Current status unverified' : isLive ? `Ends in ${remaining(auction.endTime)}` : isScheduled ? `Starts in ${remaining(auction.startTime)}` : 'Auction ended'}</span><span>{Number.isSafeInteger(auction.bidCount) ? auction.bidCount : '—'} bids</span></div>
            <button type="button" className="auction-listing-action" aria-label={isEnded ? 'Show results' : isScheduled ? 'View upcoming auction' : 'View live auction'} onClick={() => openAuction(auction)}>{isEnded ? 'View results' : 'View auction'} <ArrowRight size={14}/></button>
          </div>
        </div>
      </Card>
    );
  };

  const tabFailed = (tab === 'all' && anyFailed) || (tab === 'live' && failed.live) || (tab === 'scheduled' && failed.scheduled) || (tab === 'ended' && failed.ended) || (tab === 'saved' && Boolean(user) && (favoritesStatus !== 'success' || anyFailed || favoritesLimited || limited));
  const emptyStateCopy = tab === 'saved'
    ? !user
      ? { title: 'Sign in to view your saved auctions.', body: 'Save auctions to build a watchlist you can return to whenever you come back to KAYARD.KE.' }
      : favoritesStatus === 'error'
        ? { title: 'Your saved auctions could not be verified.', body: favoritesError || 'Please retry to load your account watchlist.' }
        : favoritesStatus === 'loading'
          ? { title: 'Loading your saved auctions…', body: 'Your watchlist is being retrieved from your account.' }
          : (failed.live || failed.scheduled || failed.ended)
            ? { title: 'Your saved-auction view may be incomplete.', body: 'One or more auction lists could not be checked. Refresh before concluding that no saved auctions are available.' }
            : { title: 'Your watchlist is ready for its first favourite.', body: 'Save an auction to return to it here.' }
    : tab === 'live'
      ? { title: 'No live auctions right now.', body: scheduled.length > 0 ? `${scheduled.length} upcoming auction${scheduled.length === 1 ? ' is' : 's are'} scheduled.` : 'Check back for new auctions or explore vehicles in the marketplace.' }
      : tab === 'scheduled'
        ? { title: 'No auctions are scheduled yet.', body: 'Scheduled auctions will appear here as soon as a dealer publishes one.' }
        : { title: 'No auctions have completed yet.', body: 'Completed auctions and their results will appear here once the first one closes.' };

  const hasFilters = Boolean(search.trim() || category || minPrice || maxPrice);
  const showFilterEmpty = hasFilters && !(tab === 'saved' && !user);
  const clearFilters = () => { setSearch(''); setCategory(''); setMinPrice(''); setMaxPrice(''); setSort('newest'); };
  const records = [
    { id: 'live' as const, label: 'Live now', Icon: Radio, value: loading || failed.live || sectionLimited.live ? '—' : live.length },
    { id: 'scheduled' as const, label: 'Upcoming', Icon: CalendarDays, value: loading || failed.scheduled || sectionLimited.scheduled ? '—' : scheduled.length },
    { id: 'ended' as const, label: 'Completed', Icon: CheckCircle2, value: loading || failed.ended || sectionLimited.ended ? '—' : ended.length },
    { id: 'saved' as const, label: 'Saved', Icon: Bookmark, value: !user || loading || favoritesStatus !== 'success' || anyFailed || limited || favoritesLimited ? '—' : all.filter(a => favorites.has(String(a.carId || a.id))).length },
  ];
  const resultHeading = tab === 'all' ? 'All auctions' : tab === 'live' ? 'Live auctions' : tab === 'scheduled' ? 'Upcoming auctions' : tab === 'ended' ? 'Completed auctions' : 'Saved auctions';
  const selectedLimited = tab === 'all' ? limited : tab === 'saved' ? Boolean(user) && (limited || favoritesLimited) : sectionLimited[tab];
  const refresh = () => { void load(); if (user) void loadFavorites(); };

  return (
    <div className="auction-premium-page auction-marketplace-redesign">
      <nav className="auction-breadcrumb" aria-label="Breadcrumb"><button onClick={() => navigate('/')}><Home size={16}/> Home</button><ChevronRight size={14}/><span>Auctions</span></nav>
      <section className="auction-new-hero" data-has-photo={Boolean(featuredImage)} aria-labelledby="auction-page-title">
        {featuredImage && featured && <div className="auction-new-hero-visual">
          <span className="auction-hero-ambient" aria-hidden="true" style={{ backgroundImage: 'url(' + JSON.stringify(featuredImage) + ')' }} />
          <img key={featuredImage} ref={featuredPhotoRef} src={featuredImage} alt={title(featured)} onLoad={event => applyHeroPhotoFit(event.currentTarget, event.currentTarget, 'complete')} />
          <button className="auction-hero-lot" onClick={() => openAuction(featured)} aria-label={`View featured lot: ${title(featured)}`}>
            <span className={`auction-hero-status ${featured.status === 'active' ? 'is-live' : ''}`}>{featured.status === 'active' ? <Radio size={15}/> : <Clock3 size={15}/>} {featured.status === 'active' ? 'Live auction' : 'Upcoming'}</span>
            <span className="auction-hero-lot-name">{title(featured)} <ArrowRight size={16}/></span>
          </button>
        </div>}
        <div className="auction-new-hero-copy">
          <h1 id="auction-page-title">KAYARD.KE Auctions</h1>
          <h2>Bid. Win. <span>Drive.</span></h2>
          <p className="auction-hero-subtitle">{featuredImage || liveNow ? 'Premium vehicle auctions across Kenya' : loading ? 'Checking auction availability…' : failed.live || failed.scheduled ? 'Auction availability is temporarily unavailable' : scheduled.length ? 'Upcoming vehicle auctions across Kenya' : 'No live auctions right now.'}</p>
          <p className="auction-hero-description">Browse live, upcoming and completed auctions.</p>
          <button className="auction-hero-cta" onClick={explore}>{liveNow ? 'Browse live' : scheduled.length && !failed.scheduled ? 'Browse upcoming auctions' : 'Explore auctions'} <ArrowRight size={20}/></button>
          <div className="auction-new-trust"><span><ShieldCheck size={18}/> Published rules</span><span><Lock size={18}/> Secure bidding</span></div>
        </div>
      </section>
      <section className="auction-records" aria-labelledby="auction-records-heading">
        <div className="auction-records-heading">
          <h2 id="auction-records-heading">Auction records</h2>
          <button type="button" className="auction-all-records" aria-pressed={tab === 'all'} aria-controls="auction-results-panel" onClick={() => setTab('all')}>All auctions <ArrowRight size={17}/></button>
        </div>
        <div className="auction-record-grid" role="group" aria-label="Auction status">
          {records.map(({id,label,Icon,value}) => <button type="button" key={id} className="auction-record-card" aria-pressed={tab === id} aria-label={`${label} ${value === '—' ? 'Count unavailable' : value}`} aria-controls="auction-results-panel" onClick={() => setTab(id)}><Icon size={26} aria-hidden="true"/><span><span className="auction-record-label">{label}</span><strong aria-label={value === '—' ? 'Count unavailable' : undefined}>{value}</strong></span></button>)}
        </div>
      </section>
      <div className="auction-discovery-toolbar">
        <div className="auction-new-search"><Search size={21}/><Input aria-label="Search auctions by vehicle, make, model or location" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search make, model, or location…"/></div>
        <select aria-label="Vehicle category" value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select>
        <select aria-label="Sort auctions" value={sort} onChange={e => setSort(e.target.value)}><option value="newest">Newest first</option><option value="ending_soon">Ending soon</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option></select>
        <button className="auction-filter-toggle" aria-expanded={filtersOpen} aria-controls="auction-price-filters" onClick={() => setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={17}/> Filters</button>
        <Button variant="secondary" onClick={refresh} disabled={loading || favoritesStatus === 'loading'} className="auction-refresh-btn"><RefreshCw className={loading ? 'animate-spin' : ''} size={16}/> Refresh</Button>
      </div>
      {filtersOpen && <div id="auction-price-filters" className="auction-price-filters"><label>Minimum bid (KES)<input type="number" min="0" value={minPrice} onChange={e => setMinPrice(e.target.value)}/></label><label>Maximum bid (KES)<input type="number" min="0" value={maxPrice} onChange={e => setMaxPrice(e.target.value)}/></label><button onClick={clearFilters}>Clear filters</button></div>}

      {(anyFailed || limited || (tab === 'saved' && (favoritesStatus === 'error' || favoritesLimited))) && <div className="auction-discovery-note" aria-live="polite"><strong>{marketHeadline}</strong><span>{marketSubcopy}</span>{(limited || (tab === 'saved' && favoritesLimited)) && <span>More records may be available; only retrieved results are shown.</span>}{tab === 'saved' && favoritesStatus === 'error' && <Button variant="secondary" onClick={() => void loadFavorites()}>Retry saved auctions</Button>}</div>}
      {message && <div role="status" className="auction-discovery-note">{message}</div>}
      <div className="auction-discovery-layout">
        <section className="auction-new-results" id="auction-results-panel" role="region" aria-labelledby="auction-results-heading" tabIndex={0} aria-busy={loading}>
          <div className="auction-result-heading"><h2 id="auction-results-heading">{resultHeading}</h2>{hasFilters && <button onClick={clearFilters}>Clear filters</button>}<span className="auction-result-count" aria-live="polite">{loading ? 'Loading…' : tabFailed || selectedLimited || (tab === 'saved' && !user) ? (filtered.length ? `${filtered.length} loaded` : 'Count unavailable') : `${filtered.length} result${filtered.length === 1 ? '' : 's'}`}</span></div>
          {(loading || (tab === 'saved' && favoritesStatus === 'loading')) && current.length === 0 && <div className="auction-new-empty" role="status">Loading auctions…</div>}
          {!loading && !tabFailed && !selectedLimited && filtered.length === 0 && <div className="auction-new-empty"><span className="auction-empty-icon"><Gavel size={27}/></span><strong>{showFilterEmpty ? 'No matching auctions.' : tab === 'all' ? 'No auctions available yet.' : emptyStateCopy.title}</strong><p>{showFilterEmpty ? 'Try different search or filter options.' : tab === 'all' ? 'Check back as new auctions are published, or browse the marketplace.' : emptyStateCopy.body}</p>{showFilterEmpty ? <Button onClick={clearFilters}>Clear filters</Button> : tab === 'saved' && (!user ? <Button onClick={() => onOpenAuth?.()}>Sign in to continue</Button> : <AuctionHistoryEmptyAction onExplore={() => setTab('live')}/>)}{!hasFilters && tab !== 'saved' && <div className="auction-empty-actions">{tab !== 'scheduled' && !failed.scheduled && <Button onClick={() => setTab('scheduled')}>View upcoming auctions <ArrowRight size={16}/></Button>}<Button variant="secondary" onClick={() => navigate('/')}>Browse marketplace <ArrowRight size={16}/></Button></div>}</div>}
          {!loading && (tab !== 'saved' || favoritesStatus !== 'loading') && (tabFailed || selectedLimited) && filtered.length === 0 && <div className="auction-new-empty"><strong>Results unavailable</strong><p>Refresh to retrieve the latest auction records.</p><Button onClick={refresh}>Retry</Button></div>}
          <div className="auction-card-grid">{gridAuctions.map(renderAuctionCard)}</div>
          {filtered.length > 0 && <div className="auction-new-pagination"><span>Showing {(visiblePage-1)*PAGE_SIZE+1}–{Math.min(visiblePage*PAGE_SIZE, filtered.length)} of {filtered.length} loaded auctions</span><div><button disabled={visiblePage === 1} onClick={() => setPage(visiblePage-1)}>Previous</button><strong aria-live="polite">{visiblePage} / {pages}</strong><button disabled={visiblePage === pages} onClick={() => setPage(visiblePage+1)}>Next</button></div></div>}
        </section>

      </div>
      <details className="auction-rules-disclosure"><summary>Published auction rules and account activity</summary><p>Review the individual auction terms and complete eligibility and any required commitment before bidding. Only confirmed payments count; follow the published settlement and refund rules.</p>{user && <div className="auction-account-links"><button onClick={() => navigate('/?nav=profile')}>Bidder profile <ArrowRight size={14}/></button><button onClick={() => navigate('/?nav=payments')}>Payment activity <ArrowRight size={14}/></button></div>}</details>
      <div className="auction-discovery-note">{loading ? 'Refreshing auction data…' : lastSuccessfulRefresh ? `Last refresh with available data: ${lastSuccessfulRefresh.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}` : 'Auction data has not refreshed successfully in this session.'}</div>
    </div>
  );
};
export default AuctionsView;
