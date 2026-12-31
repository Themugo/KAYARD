import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Vehicle } from '../types';
import './detail/publicVehicleDetail.css';
import { publicDealerDirections } from '../utils/publicDealerDirections';
import { isEscrowApplicable, getEscrowBadgeLabel, isEscrowLive } from '../utils/escrow';
import {
  CheckCircle2,
  MapPin,
  Lock,
  MessageSquare,
  Heart,
  FileCheck,
  ShieldCheck,
  Landmark,
  Calculator,
  Gauge,
  Fuel,
  Sliders,
  Sparkles,
  Phone,
  Zap,
  Info,
  ChevronRight,
  ChevronLeft,
  Shield,
  Star,
  Award,
  Clock,
  ArrowRight,
  SearchX,
  AlertCircle,
  Gavel,
  Maximize2,
  ChevronDown,
  ChevronUp,
  Check,
  Building2,
  UserCheck,
  Car,
  Wrench,
  Share2,
  ExternalLink,
  Eye,
  Calendar,
  Layers,
  ShieldAlert,
  PlayCircle,
  RotateCw,
  Compass,
  CheckSquare,
  Sparkle,
  Camera
} from 'lucide-react';
import ContactSellerSheet from '../features/VehicleMarketplace/components/ContactSellerSheet';
import { Modal, Badge, Button, Card, LazyImage } from './ui';
import { VehicleInspectionSection } from './detail/VehicleInspectionSection';
import AuctionDetailsPanel from './detail/AuctionDetailsPanel';

interface VehicleDetailModalProps {
  vehicle: Vehicle | null;
  notFoundId?: string | null;
  allVehicles?: Vehicle[];
  onClose: () => void;
  onStartEscrow: (vehicle: Vehicle) => void;
  onContactSeller: (vehicle: Vehicle) => void;
  onMessageSeller?: (vehicle: Vehicle) => Promise<void>;
  onRequestInspection?: (vehicle: Vehicle) => void;
  /** Opens the buyer's existing My inspections / Reports tab. */
  onViewMyInspections?: (tab: 'mine' | 'reports') => void;
  onViewAuctionLot?: (vehicle: Vehicle) => void;
  onNavigateToFinancing?: (vehicle: Vehicle) => void;
  onViewShowroom?: (sellerName: string, vehicle?: Vehicle) => void;
  isSaved: boolean;
  onToggleSave: (id: string) => void;
  onSelectVehicle?: (vehicle: Vehicle) => void;
  /** Who is looking: shapes the navigation strip (visitor/customer, owning dealer or seller, admin/owner). */
  viewer?: { id?: string; role?: string; isStaff?: boolean } | null;
  /** Admin / owner: open this listing in Listing Management. */
  onManageListing?: (vehicle: Vehicle) => void;
  /** The listing's own dealer or seller: open the editor / their inventory. */
  onEditListing?: (vehicle: Vehicle) => void;
}

export const VehicleDetailModal: React.FC<VehicleDetailModalProps> = ({
  vehicle,
  notFoundId,
  allVehicles = [],
  onClose,
  onStartEscrow,
  onContactSeller,
  onMessageSeller,
  onRequestInspection,
  onViewMyInspections,
  onViewAuctionLot,
  onNavigateToFinancing,
  onViewShowroom,
  isSaved,
  onToggleSave,
  onSelectVehicle,
  viewer,
  onManageListing,
  onEditListing
}) => {
  // Related / Similar vehicles (matching make or bodyStyle)
  const relatedVehicles = useMemo(() => {
    if (!vehicle) return [];
    return allVehicles
      .filter((v) => v.id !== vehicle.id && (v.make === vehicle.make || v.bodyStyle === vehicle.bodyStyle))
      .slice(0, 3);
  }, [allVehicles, vehicle]);

  // Previous / next vehicle in the list the visitor came from.
  const siblingNav = useMemo(() => {
    if (!vehicle || allVehicles.length < 2) return null;
    const idx = allVehicles.findIndex((v) => v.id === vehicle.id);
    if (idx < 0) return null;
    return { index: idx, total: allVehicles.length, prev: idx > 0 ? allVehicles[idx - 1] : null, next: idx < allVehicles.length - 1 ? allVehicles[idx + 1] : null };
  }, [allVehicles, vehicle]);
  const isOwnListing = Boolean(vehicle && viewer?.id && vehicle.sellerId && String(vehicle.sellerId) === String(viewer.id));
  const touchStartX = useRef<number | null>(null);

  // Gallery State
  const allImages = useMemo(() => {
    if (!vehicle) return [];
    // `images` is the canonical gallery and already includes the poster as
    // its first item. `vehicle.image` is only the card-optimized rendition
    // of that same poster, so merging it with `images` creates a false extra
    // photo because its Cloudinary URL differs from the original URL.
    const canonicalImages = Array.isArray(vehicle.images)
      ? vehicle.images.filter((src): src is string => typeof src === 'string' && src.trim().length > 0)
      : [];
    if (canonicalImages.length > 0) return Array.from(new Set(canonicalImages));

    // Legacy records without `images` retain their older image fields.
    return Array.from(new Set([vehicle.image, ...(vehicle.additionalImages || [])]
      .filter((src): src is string => typeof src === 'string' && src.trim().length > 0)));
  }, [vehicle]);

  const [contactVehicleId, setContactVehicleId] = useState<string | null>(null);
  useEffect(() => { setContactVehicleId(vehicle?.id && new URLSearchParams(window.location.search).get('contact') === 'chat' ? vehicle.id : null); }, [vehicle?.id]);
  const [activeImage, setActiveImage] = useState<string>(vehicle?.image || '');
  const [isLightboxOpen, setIsLightboxOpen] = useState<boolean>(false);
  const [shareSuccess, setShareSuccess] = useState<boolean>(false);
  const [shareState, setShareState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [testDriveBooked, setTestDriveBooked] = useState<boolean>(false);

  // Categorized Collapsible Features State
  const [openFeatureCategories, setOpenFeatureCategories] = useState<Record<string, boolean>>({
    safety: true,
    comfort: true,
    technology: true,
    utility: false
  });

  // Financing Calculator State
  const [depositPercent, setDepositPercent] = useState<number>(20);
  const [loanTermMonths, setLoanTermMonths] = useState<number>(36);

  useEffect(() => {
    if (!isLightboxOpen) return;
    const intercept = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); setIsLightboxOpen(false); }
    };
    document.addEventListener('keydown', intercept, true);
    return () => document.removeEventListener('keydown', intercept, true);
  }, [isLightboxOpen]);

  // Sync active image when vehicle changes
  useEffect(() => {
    if (vehicle) {
      // First available photo of THIS vehicle; never keep the previous vehicle's photo (stale selection).
      setActiveImage(allImages[0] || '');
      setIsLightboxOpen(false);
      setTestDriveBooked(false);
      setShareSuccess(false);
    }
  }, [vehicle, allImages]);

  // Grouped Features Categorization.
  // MUST stay above the early returns below: React hooks may not be
  // called conditionally — with this useMemo after `if (!vehicle)
  // return null`, re-rendering the same mounted instance from closed
  // (vehicle=null) to open ran more hooks than the previous render and
  // crashed with React error #310 on the real click path.
  const featureGroups = useMemo(() => {
    if (!vehicle) {
      return { safety: [], comfort: [], technology: [], utility: [] } as Record<string, string[]>;
    }

    const rawFeatures = Array.isArray(vehicle.features) ? vehicle.features : [];

    const safety: string[] = [];
    const comfort: string[] = [];
    const technology: string[] = [];
    const utility: string[] = [];

    rawFeatures.forEach(feat => {
      const lower = feat.toLowerCase();
      if (lower.includes('eyesight') || lower.includes('lane') || lower.includes('abs') || lower.includes('airbag') || lower.includes('safety') || lower.includes('brake') || lower.includes('blind')) {
        safety.push(feat);
      } else if (lower.includes('heat') || lower.includes('climate') || lower.includes('leather') || lower.includes('seat') || lower.includes('sunroof') || lower.includes('keyless')) {
        comfort.push(feat);
      } else if (lower.includes('play') || lower.includes('bluetooth') || lower.includes('audio') || lower.includes('camera') || lower.includes('nav') || lower.includes('screen') || lower.includes('tech')) {
        technology.push(feat);
      } else {
        utility.push(feat);
      }
    });

    // Only what the seller actually entered. No invented fallback equipment.
    return { safety, comfort, technology, utility };
  }, [vehicle]);

  if (!vehicle && !notFoundId) return null;

  // 404 Vehicle Not Found State
  if (!vehicle && notFoundId) {
    return (
      <Modal isOpen={true} onClose={onClose} title="Listing Unavailable" maxWidth="2xl">
        <div className="p-8 text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200 shadow-xs">
            <SearchX className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <Badge variant="danger" size="md">
              <AlertCircle className="w-3.5 h-3.5" /> 404 Listing Not Found
            </Badge>
            <h3 className="text-2xl font-black text-[#176B87] font-display">
              Vehicle #{notFoundId} Not Available
            </h3>
            <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
              This vehicle may have been sold, unlisted, or completed through the KAYARD.KE Escrow Vault.
            </p>
          </div>

          <div className="bg-[#F6FAF9] p-4 rounded-xl border border-[#D7E7E4] text-left text-xs text-[#12576D] space-y-2 max-w-md mx-auto">
            <p className="font-bold text-[#176B87]">Recommended Next Steps:</p>
            <ul className="list-disc list-inside space-y-1 text-[#64748B]">
              <li>Explore verified inventory in the active marketplace</li>
              <li>Filter by make, model, county, or budget</li>
              <li>Contact support if you hold an active escrow deposit for this listing</li>
            </ul>
          </div>

          <div className="flex justify-center pt-2">
            <Button variant="primary" size="md" onClick={onClose}>
              <Sparkles className="w-4 h-4 text-[#13B8A6]" />
              <span>Return to Marketplace</span>
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  if (!vehicle) return null;

  // Key Calculations
  const price = vehicle.price;
  const depositAmount = (price * depositPercent) / 100;
  const loanPrincipal = Math.max(0, price - depositAmount);
  const annualInterestRate = 0.13; // 13% p.a. asset financing estimate
  const monthlyInterestRate = annualInterestRate / 12;
  const monthlyPayment = loanPrincipal > 0
    ? (loanPrincipal * monthlyInterestRate * Math.pow(1 + monthlyInterestRate, loanTermMonths)) / (Math.pow(1 + monthlyInterestRate, loanTermMonths) - 1)
    : 0;

  const isPrivateSeller = vehicle.sellerType === 'Private Seller';
  const isAuction = Boolean(vehicle.isAuction);
  const isEscrowActive = isEscrowApplicable(vehicle);
  const isInspectionActive = Boolean(vehicle.inspectionPassed);
  const isFinanceActive = Boolean(vehicle.financeAvailable) && !isPrivateSeller;

  // Fixed (Final Integration Phase 3): displayPrice previously looked
  // up the live auction session by vehicle ID for the
  // live current bid. vehicle.currentBid is already the real, current
  // value - mapped directly from the real backend by
  // mapBackendCarToVehicle (this project's own earlier Phase 3
  // hardening work already wired vehicles to fetch real data) - the
  // mock lookup was both wrong (a real vehicle's ID would never match
  // a mock session's ID) and unnecessary.
  const displayPrice = isAuction ? (vehicle.currentBid ?? vehicle.price) : vehicle.price;

  // Market Deal Analysis
  const getMarketDiff = () => {
    if (!vehicle.marketPriceAvg) return null;
    const diff = vehicle.marketPriceAvg - vehicle.price;
    return {
      amount: Math.abs(diff),
      isBelow: diff > 0,
      percentage: Math.round((Math.abs(diff) / vehicle.marketPriceAvg) * 100)
    };
  };
  const marketDiff = getMarketDiff();

  // Status Chip Generation
  const getStatusChip = () => {
    if (isAuction) return { label: vehicle.auctionEndsAt ? 'Auction Listing' : 'Auction', variant: 'live' as const };
    const rawStatus = String((vehicle as { status?: string }).status || '');
    if (rawStatus === 'sold') return { label: 'Sold', variant: 'neutral' as const };
    if (rawStatus === 'reserved' || (vehicle as { reservation?: { reserved?: boolean } }).reservation?.reserved || vehicle.reserved) return { label: 'Reserved', variant: 'neutral' as const };
    if (isPrivateSeller) return { label: 'Private sale', variant: 'neutral' as const };
    return { label: 'Available', variant: 'verified' as const };
  };
  const statusChip = getStatusChip();

  // Share handler: native share sheet where the device has one (phones), otherwise copy the link.
  // Every path is guarded: a blocked clipboard or a dismissed share sheet must never throw.
  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const flash = (state: 'copied' | 'failed') => {
      setShareState(state);
      setShareSuccess(state === 'copied');
      setTimeout(() => { setShareState('idle'); setShareSuccess(false); }, 3000);
    };
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: vehicle.title, text: `${vehicle.title} on KAYARD.KE`, url });
        return;
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return; // the person closed the share sheet
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        flash('copied');
        return;
      }
    } catch { /* fall through to the legacy copy */ }
    try {
      const area = document.createElement('textarea');
      area.value = url;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      flash(ok ? 'copied' : 'failed');
    } catch {
      flash('failed');
    }
  };

  const toggleFeatureCategory = (key: string) => {
    setOpenFeatureCategories(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // Header Title Component
  const modalTitle = (
    <div className="flex items-center justify-between gap-2 w-full min-w-0">
      <div className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-x-2">
        <span className="text-sm font-bold text-[#176B87]">Vehicle details</span>
        <span className="text-[#94A3B8] font-medium text-[11px] sm:text-xs" title={`Reference ${vehicle.id}`}>Ref {String(vehicle.id).slice(0, 8)}</span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={handleShare}
          className="shrink-0 grid place-items-center w-10 h-10 rounded-full border border-[#D7E7E4] text-[#64748B] hover:text-[#0A3340] hover:bg-[#EEF7F5] transition-colors cursor-pointer"
          title="Share Listing"
          aria-label={shareState === 'copied' ? 'Link copied' : shareState === 'failed' ? 'Could not copy the link' : 'Share listing'}
        >
          {shareSuccess ? <Check className="w-4 h-4 text-emerald-600" /> : <Share2 className="w-4 h-4" />}
          <span role="status" className="sr-only">{shareState === 'copied' ? 'Link copied' : shareState === 'failed' ? 'Could not copy the link' : ''}</span>
        </button>
        <button
          onClick={() => onToggleSave(vehicle.id)}
          className={`shrink-0 grid place-items-center w-10 h-10 rounded-full border transition-all cursor-pointer ${
            isSaved ? 'bg-rose-50 text-rose-600 border-rose-200' : 'text-[#64748B] border-[#D7E7E4] hover:bg-[#EEF7F5]'
          }`}
          title={isSaved ? 'Saved in Watchlist' : 'Save to Watchlist'}
          aria-label={isSaved ? 'Remove from watchlist' : 'Save to watchlist'}
          aria-pressed={isSaved}
        >
          <Heart className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
        </button>
      </div>
    </div>
  );

  return (
    <>
      <Modal isOpen={!!vehicle} onClose={onClose} title={modalTitle} maxWidth="5xl" presentation="sheet">
        <div className="kayard-public-vehicle-detail space-y-4 sm:space-y-5 relative min-w-0">

          {/* ==========================================
              0. NAVIGATION STRIP (everyone) + ROLE TOOLS (owner dealer / admin / owner)
              ========================================== */}
          <nav aria-label="Vehicle navigation" className="flex flex-wrap items-center justify-between gap-2" data-testid="vehicle-nav">
            <button type="button" onClick={onClose} className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-[#D7E7E4] text-xs font-bold text-[#12576D] hover:bg-[#EEF7F5]">
              <ChevronLeft className="w-4 h-4" aria-hidden="true" /> Back to results
            </button>
            {siblingNav && (
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#64748B]">
                <button type="button" disabled={!siblingNav.prev} onClick={() => siblingNav.prev && onSelectVehicle?.(siblingNav.prev)} aria-label="Previous vehicle" className="grid place-items-center w-10 h-10 rounded-xl border border-[#D7E7E4] text-[#12576D] disabled:opacity-35 hover:bg-[#EEF7F5]"><ChevronLeft className="w-4 h-4" /></button>
                <span aria-live="polite">{siblingNav.index + 1} of {siblingNav.total}</span>
                <button type="button" disabled={!siblingNav.next} onClick={() => siblingNav.next && onSelectVehicle?.(siblingNav.next)} aria-label="Next vehicle" className="grid place-items-center w-10 h-10 rounded-xl border border-[#D7E7E4] text-[#12576D] disabled:opacity-35 hover:bg-[#EEF7F5]"><ChevronRight className="w-4 h-4" /></button>
              </div>
            )}
          </nav>
          {(viewer?.isStaff && onManageListing) || (isOwnListing && onEditListing) ? (
            <div role="region" aria-label="Listing tools" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#BDE5DE] bg-[#F3FAF9] px-4 py-3" data-testid="role-tools">
              <p className="text-xs font-bold text-[#12576D]">{viewer?.isStaff ? 'Administrator view' : 'This is your listing'}{vehicle.status ? ` · ${String(vehicle.status).replace(/_/g, ' ')}` : ''}</p>
              <div className="flex gap-2">
                {viewer?.isStaff && onManageListing && <Button variant="secondary" size="sm" onClick={() => onManageListing(vehicle)}>Manage in Listing Management</Button>}
                {isOwnListing && onEditListing && <Button variant="secondary" size="sm" onClick={() => onEditListing(vehicle)}>Edit listing</Button>}
              </div>
            </div>
          ) : null}

          {/* ==========================================
              1. HERO AREA (Near-Full First Screen Showroom)
              ========================================== */}
          <div className="vd-overview grid grid-cols-1 lg:grid-cols-12 gap-4 items-start min-w-0">

            <div className="vd-identity min-w-0 space-y-2">
                {/* Vehicle Title & Condition */}
                <div className="space-y-1">
                  <h1 className="text-xl sm:text-2xl font-black text-[#176B87] font-display tracking-tight leading-snug">
                    {[vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(' ') || vehicle.title}
                  </h1>
                </div>

                {/* ==========================================
                    2. PREMIUM PRICE PANEL
                    ========================================== */}
                <Card className="vd-price-panel p-3 space-y-2">
                  <div className="flex items-baseline justify-between flex-wrap gap-2">
                    <div>
                      <p className="text-[10px] font-extrabold vd-muted uppercase tracking-wider">
                        {isAuction ? 'Current Highest Bid' : 'Listed Price'}
                      </p>
                      <span className="text-2xl font-black text-[#176B87] font-display tracking-tight">
                        Ksh {displayPrice.toLocaleString()}
                      </span>
                    </div>

                    {marketDiff && (
                      <span className={`text-xs font-extrabold px-3 py-1 rounded-xl border ${
                        marketDiff.isBelow
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-[#EEF7F5] text-[#12576D] border-[#D7E7E4]'
                      }`}>
                        {marketDiff.isBelow ? `Ksh ${marketDiff.amount.toLocaleString()} Below Market` : 'Fair Market Price'}
                      </span>
                    )}
                  </div>

                </Card>
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <Badge variant={statusChip.variant} size="sm">
                      {statusChip.label === 'Available' && <CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
                      {statusChip.label}
                    </Badge>
                  </div>


            </div>

            {/* Gallery Column (7 Cols) */}
            <div className="vd-gallery lg:col-span-7 min-w-0 space-y-2">
              {/* Primary Large Image Viewer */}
              <div
                onClick={() => { if (allImages.length) setIsLightboxOpen(true); }}
                onTouchStart={(e) => { touchStartX.current = e.touches[0]?.clientX ?? null; }}
                onTouchEnd={(e) => {
                  const start = touchStartX.current; touchStartX.current = null;
                  const end = e.changedTouches[0]?.clientX;
                  if (start == null || end == null || allImages.length < 2 || Math.abs(end - start) < 45) return;
                  const i = allImages.indexOf(activeImage);
                  setActiveImage(allImages[(i + (end < start ? 1 : -1) + allImages.length) % allImages.length]);
                }}
                role="group"
                aria-roledescription="carousel"
                aria-label={`${vehicle.title} photos`}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.target === e.currentTarget && allImages.length) { setIsLightboxOpen(true); return; }
                  if (allImages.length < 2) return;
                  const i = allImages.indexOf(activeImage);
                  if (e.key === 'ArrowRight') { e.preventDefault(); setActiveImage(allImages[(i + 1) % allImages.length]); }
                  if (e.key === 'ArrowLeft') { e.preventDefault(); setActiveImage(allImages[(i - 1 + allImages.length) % allImages.length]); }
                }}
                data-testid="vehicle-gallery-main"
                className="aspect-[4/3] sm:aspect-[16/10] lg:max-h-[460px] w-full rounded-2xl overflow-hidden bg-[#EEF7F5] border border-[#D7E7E4] relative group shadow-md cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-[#176B87] focus-visible:ring-offset-2"
              >
                {allImages.length === 0 ? (
                  <div data-testid="vehicle-gallery-empty" className="w-full h-full grid place-items-center text-center text-[#64748B]">
                    <div><Car className="mx-auto mb-2 h-10 w-10 text-[#94A3B8]" aria-hidden="true" /><p className="text-sm font-bold">Photo not available</p></div>
                  </div>
                ) : (
                <LazyImage
                  src={activeImage}
                  alt={`${vehicle.title}, photo ${allImages.indexOf(activeImage) + 1} of ${allImages.length}`}
                  wrapperClassName="w-full h-full"
                  className="w-full h-full object-cover object-center motion-safe:group-hover:scale-[1.01] motion-safe:transition-transform motion-safe:duration-300 ease-out"
                />
                )}

              </div>

              {/* Gallery controls are deliberately outside the unchanged photo frame. */}
              {allImages.length > 0 && (
                <div className="vd-gallery-toolbar" data-testid="vehicle-gallery-toolbar">
                  <button type="button" aria-label="Previous photo" disabled={allImages.length < 2}
                    onClick={() => setActiveImage(allImages[(allImages.indexOf(activeImage) - 1 + allImages.length) % allImages.length])}><ChevronLeft size={18} /></button>
                  <span aria-live="polite"><Camera size={15} aria-hidden="true" /> {Math.max(0, allImages.indexOf(activeImage)) + 1} / {allImages.length}</span>
                  <button type="button" aria-label="Next photo" disabled={allImages.length < 2}
                    onClick={() => setActiveImage(allImages[(allImages.indexOf(activeImage) + 1) % allImages.length])}><ChevronRight size={18} /></button>
                  <button type="button" aria-label="View photos fullscreen" title="View fullscreen" onClick={() => setIsLightboxOpen(true)}><Maximize2 size={17} /></button>
                </div>
              )}
              {allImages.length > 1 && (
                <div className="vd-thumbnails" data-testid="vehicle-thumbnail-strip">
                  {allImages.slice(Math.floor(Math.max(0, allImages.indexOf(activeImage)) / 4) * 4, Math.floor(Math.max(0, allImages.indexOf(activeImage)) / 4) * 4 + 4).map((img) => (
                    <button key={img} type="button" onClick={() => setActiveImage(img)}
                      aria-label={`Show photo ${allImages.indexOf(img) + 1} of ${allImages.length}`} aria-pressed={activeImage === img}
                      className="vd-thumbnail">
                      <LazyImage src={img} alt="" wrapperClassName="w-full h-full" className="w-full h-full object-cover object-center bg-[#EEF7F5]" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right Side: Title, Price Block, Dealer Preview & Primary Actions (5 Cols) */}
            <div className="vd-purchase lg:col-span-5 min-w-0 flex flex-col space-y-3">

              <div className="space-y-2">

                <div className="vd-key-specs" aria-label="Vehicle specifications">
                  {[
                    { label: 'Fuel', value: vehicle.fuelType, icon: <Fuel size={15} /> },
                    { label: 'Transmission', value: vehicle.transmission, icon: <Sliders size={15} /> },
                    { label: 'Mileage', value: Number(vehicle.mileage) > 0 ? `${Number(vehicle.mileage).toLocaleString('en-KE')} km` : '', icon: <Gauge size={15} /> },
                    { label: 'Condition', value: vehicle.condition, icon: <Car size={15} /> },
                    { label: 'Location', value: vehicle.location || vehicle.county, icon: <MapPin size={15} /> },
                    { label: 'Engine', value: vehicle.engineSize, icon: <Zap size={15} /> },
                    { label: 'Drive', value: vehicle.driveType, icon: <Car size={15} /> }
                  ].filter(item => item.value && !/^(not specified|unknown|n\/a)$/i.test(String(item.value).trim())).map(item => (
                    <span key={item.label} title={item.label}>{item.icon}{item.value}</span>
                  ))}
                </div>
                {/* ==========================================
                    3. SELLER SUMMARY CARD
                    ========================================== */}
                <div className="vd-seller p-3 rounded-xl border space-y-2 min-w-0">
                  <div className="flex items-center justify-between">
                    <div className="flex items-start gap-2 min-w-0">
                      <div className="vd-seller-avatar shrink-0 w-11 h-11 rounded-xl font-black flex items-center justify-center font-display text-base">
                        {vehicle.verified && !isPrivateSeller && vehicle.sellerAvatar ? <LazyImage src={vehicle.sellerAvatar} alt="" wrapperClassName="w-full h-full rounded-2xl overflow-hidden" className="w-full h-full object-contain"/> : (vehicle.sellerName || 'Seller').charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <h4 className="font-extrabold text-[#176B87] text-sm font-display break-words">{vehicle.sellerName}</h4>
                        <p className="vd-seller-status text-xs font-semibold flex items-center gap-1">
                          {vehicle.verified && !isPrivateSeller && <ShieldCheck size={15} aria-hidden="true" />}
                          {isPrivateSeller ? 'Personal seller' : vehicle.verified ? 'Verified dealer' : vehicle.sellerType === 'Verified Dealer' ? 'Dealer' : 'Seller'}
                        </p>
                        {vehicle.location && <p className="vd-location text-xs flex items-start gap-1"><MapPin size={14} className="shrink-0" aria-hidden="true" />{vehicle.location}</p>}
                      </div>
                    </div>
                  </div>

                  {/* Dealer Primary & Secondary CTAs */}
                  <div className="vd-seller-actions grid grid-cols-2 gap-2 pt-1 border-t border-[#D7E7E4]">
                    {!isPrivateSeller && vehicle.sellerId && onViewShowroom && <Button
                      variant="primary"
                      size="sm"
                      onClick={() => vehicle.sellerName ? onViewShowroom(vehicle.sellerName, vehicle) : setContactVehicleId(vehicle.id)}
                    >
                      <Building2 className="w-3.5 h-3.5 text-[#13B8A6]" />
                      <span>View Showroom</span>
                    </Button>}

                    {publicDealerDirections(vehicle.verified && !isPrivateSeller, vehicle.location) && (
                      <a className="vd-directions" href={publicDealerDirections(true, vehicle.location)} target="_blank" rel="noopener noreferrer"><MapPin size={15} /> Get directions</a>
                    )}
                    <Button
                      variant="primary"
                      size="sm"
                      className="vd-seller-contact"
                      onClick={() => setContactVehicleId(vehicle.id)}
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#176B87]" />
                      <span>{isPrivateSeller ? 'Contact seller' : 'Contact Dealer'}</span>
                    </Button>
                  </div>
                </div>

              </div>

              {isAuction && <AuctionDetailsPanel vehicleId={String(vehicle.id)} onOpenRoom={onViewAuctionLot ? () => onViewAuctionLot(vehicle) : undefined} />}

              {/* PRIMARY PURCHASE ACTIONS */}
              <div className="space-y-2">
                {isAuction ? (
                  <Button
                    variant="accent"
                    size="lg"
                    fullWidth
                    onClick={() => (onViewAuctionLot ? onViewAuctionLot(vehicle) : onContactSeller(vehicle))}
                    className="shadow-md font-black text-sm"
                  >
                    <Gavel className="w-5 h-5 text-[#0A3340]" />
                    <span>Place Bid / Submit Auction Offer</span>
                  </Button>
                ) : isPrivateSeller || isEscrowActive ? (
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    onClick={() => onStartEscrow(vehicle)}
                    className="shadow-md font-black text-sm"
                  >
                    <Lock className="w-5 h-5 text-[#13B8A6]" />
                    <span>{isEscrowLive() ? 'Start Secure Escrow Purchase' : 'Review Escrow Workflow'}</span>
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    onClick={() => setContactVehicleId(vehicle.id)}
                    className="vd-primary-contact shadow-md font-black text-sm"
                  >
                    <MessageSquare className="w-5 h-5 text-white" />
                    <span>Contact seller</span>
                  </Button>
                )}
                {/* Inspection is its own section below; this is only a pointer to it, never a second booking CTA. */}
                <Button
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => document.getElementById('vd-inspection')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="font-bold text-sm"
                  data-testid="jump-to-inspection"
                >
                  <ShieldCheck className="w-4 h-4 text-[#176B87]" />
                  <span>Inspection options</span>
                </Button>
                {statusChip.label === 'Reserved' && (
                  <p data-testid="reserved-notice" className="rounded-xl bg-[#FFF6E5] border border-[#F1D9A8] px-3 py-2 text-xs font-semibold text-[#7A4A06]">
                    This vehicle is reserved. Another buyer has an accepted offer in progress; you can still contact the seller.
                  </p>
                )}
              </div>

            </div>
          </div>

          {/* ==========================================
              5. BUYER ASSURANCE (KAYARD.KE Transaction Safeguards)
              ========================================== */}
          {(() => {
            const safeguardItems = [
              { enabled: Boolean(vehicle.verified), title: '✓ Verified Dealer', desc: 'The seller is a KAYARD.KE verified dealer' },
              { enabled: Boolean(vehicle.isDealerCertified), title: '✓ Dealer Certified', desc: 'Seller has a dealer certification record' },
              { enabled: Boolean(vehicle.inspectionPassed || vehicle.inspection), title: '✓ Inspection Report', desc: 'Inspection data is available' },
              { enabled: isFinanceActive, title: '✓ Finance Available', desc: 'Financing is offered for this listing' },
              { enabled: Boolean(vehicle.escrowEligible || isEscrowActive), title: `✓ ${getEscrowBadgeLabel(vehicle)}`, desc: 'Escrow workflow is available for this listing' },
              ...(vehicle.vin ? [{ enabled: true, title: '✓ Vehicle Identity', desc: 'VIN is recorded on the listing' }] : []),
            ].filter((item) => item.enabled);
            if (safeguardItems.length === 0) {
              return (
                <div data-testid="safeguards-empty" className="flex items-start gap-3 rounded-2xl border border-[#D7E7E4] bg-[#F6FAF9] px-4 py-3 text-xs text-[#64748B]">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#176B87]" aria-hidden="true" />
                  <p><span className="font-extrabold text-[#0A3340]">KAYARD.KE transaction safeguards:</span> none recorded for this listing yet. Request an inspection before you pay.</p>
                </div>
              );
            }
            return (
              <div className="vd-safeguards p-3 rounded-xl space-y-2 border">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-sm font-bold font-display flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#13B8A6]" /> KAYARD.KE Transaction Safeguards
                  </span>
                  <span className="text-xs vd-muted font-semibold">Only recorded safeguards are shown</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  {safeguardItems.map((item, idx) => (
                    <div key={idx} className="vd-safeguard-item p-2 rounded-lg border space-y-0.5">
                      <p className="font-extrabold text-xs">{item.title}</p>
                      <p className="text-xs vd-muted">{item.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* ==========================================
              6. VEHICLE STORY (Cards instead of raw paragraphs)
              ========================================== */}
          <div className="space-y-4">
            <h3 className="text-sm font-black text-[#176B87] uppercase tracking-wider font-display flex items-center gap-2">
              <Compass className="w-4 h-4 text-[#176B87]" />
              The Vehicle Story & Detailed Assessment
            </h3>

            <div className="grid grid-cols-1 gap-4 text-xs">
              {vehicle.description && vehicle.description.trim() ? (
                <Card className="p-5 space-y-2 bg-white border-[#D7E7E4]">
                  <div className="flex items-center gap-2 text-[#176B87] font-black text-sm font-display">
                    <Car className="w-4 h-4 text-[#176B87]" />
                    <span>Seller's Description</span>
                  </div>
                  <p className="text-[#64748B] leading-relaxed text-xs whitespace-pre-line">{vehicle.description}</p>
                </Card>
              ) : (
                <p className="text-xs text-[#64748B]" data-testid="no-description">The seller has not added a description yet. Ask the seller for details or arrange an inspection.</p>
              )}
            </div>
          </div>

          {/* ==========================================
              7. CATEGORIZED FEATURE GROUPS (Collapsible)
              ========================================== */}
          {(featureGroups.safety.length + featureGroups.comfort.length + featureGroups.technology.length + featureGroups.utility.length) > 0 && (
          <div className="space-y-4" data-testid="vehicle-features">
            <h3 className="text-sm font-black text-[#176B87] uppercase tracking-wider font-display">
              Features & Equipment
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">

              {/* Safety Category */}
              {featureGroups.safety.length > 0 && (
              <div className="border border-[#D7E7E4] rounded-2xl overflow-hidden bg-white shadow-xs">
                <button
                  onClick={() => toggleFeatureCategory('safety')}
                  className="w-full p-4 bg-[#F6FAF9] flex items-center justify-between font-black text-xs text-[#176B87] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-rose-600" /> Safety Systems ({featureGroups.safety.length})
                  </span>
                  {openFeatureCategories.safety ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {openFeatureCategories.safety && (
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-[#D7E7E4]">
                    {featureGroups.safety.map((feat, i) => (
                      <div key={i} className="flex items-center gap-2 font-bold text-[#12576D]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              )}

              {/* Comfort Category */}
              {featureGroups.comfort.length > 0 && (
              <div className="border border-[#D7E7E4] rounded-2xl overflow-hidden bg-white shadow-xs">
                <button
                  onClick={() => toggleFeatureCategory('comfort')}
                  className="w-full p-4 bg-[#F6FAF9] flex items-center justify-between font-black text-xs text-[#176B87] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#176B87]" /> Comfort & Interior ({featureGroups.comfort.length})
                  </span>
                  {openFeatureCategories.comfort ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {openFeatureCategories.comfort && (
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-[#D7E7E4]">
                    {featureGroups.comfort.map((feat, i) => (
                      <div key={i} className="flex items-center gap-2 font-bold text-[#12576D]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              )}

              {/* Technology Category */}
              {featureGroups.technology.length > 0 && (
              <div className="border border-[#D7E7E4] rounded-2xl overflow-hidden bg-white shadow-xs">
                <button
                  onClick={() => toggleFeatureCategory('technology')}
                  className="w-full p-4 bg-[#F6FAF9] flex items-center justify-between font-black text-xs text-[#176B87] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-[#176B87]" /> Technology & Infotainment ({featureGroups.technology.length})
                  </span>
                  {openFeatureCategories.technology ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {openFeatureCategories.technology && (
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-[#D7E7E4]">
                    {featureGroups.technology.map((feat, i) => (
                      <div key={i} className="flex items-center gap-2 font-bold text-[#12576D]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              )}

              {/* Utility Category */}
              {featureGroups.utility.length > 0 && (
              <div className="border border-[#D7E7E4] rounded-2xl overflow-hidden bg-white shadow-xs">
                <button
                  onClick={() => toggleFeatureCategory('utility')}
                  className="w-full p-4 bg-[#F6FAF9] flex items-center justify-between font-black text-xs text-[#176B87] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-emerald-600" /> Utility & Exterior ({featureGroups.utility.length})
                  </span>
                  {openFeatureCategories.utility ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {openFeatureCategories.utility && (
                  <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-[#D7E7E4]">
                    {featureGroups.utility.map((feat, i) => (
                      <div key={i} className="flex items-center gap-2 font-bold text-[#12576D]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              )}

            </div>
          </div>
          )}

          {/* ==========================================
              8. PRE-PURCHASE INSPECTION
              Previously a hard-coded fixed-depth "PASSED & CERTIFIED" certificate (compression pass, accident-free
              structure, zero encumbrances) was rendered for EVERY vehicle. That was an invented report. This panel states
              only what is known: whether the listing carries an inspection-passed flag, and how to get an independent one.
              ========================================== */}
          <VehicleInspectionSection
            vehicle={vehicle}
            viewer={viewer}
            isOwnListing={isOwnListing}
            onRequestInspection={onRequestInspection}
            onViewMyInspections={onViewMyInspections}
          />

          {/* ==========================================
              9. ASSET FINANCING ESTIMATOR MODULE
              ========================================== */}
          {isFinanceActive && !isPrivateSeller && <details className="vd-finance rounded-xl border p-3 space-y-3">
            <summary className="vd-finance-summary"><Calculator size={19} aria-hidden="true" /> Financing estimate <span className="vd-muted text-xs">Estimate only</span><ChevronDown size={16}/></summary>
            <p className="text-xs vd-muted">Illustrative estimate at 13% p.a.; actual terms and approval depend on the lender.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="space-y-3 bg-white p-3 rounded-xl border border-[#D7E7E4] shadow-xs">
                <div className="space-y-2">
                  <div className="flex justify-between font-bold text-[#12576D]">
                    <span>Down Payment Deposit</span>
                    <span className="text-[#0A3340] font-extrabold">{depositPercent}% (Ksh {depositAmount.toLocaleString()})</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={50}
                    step={5}
                    value={depositPercent}
                    onChange={(e) => setDepositPercent(Number(e.target.value))}
                    className="w-full accent-[#13B8A6] cursor-pointer"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between font-bold text-[#12576D]">
                    <span>Loan Repayment Period</span>
                    <span className="text-[#0A3340] font-extrabold">{loanTermMonths} Months ({(loanTermMonths / 12).toFixed(1)} Yrs)</span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={60}
                    step={6}
                    value={loanTermMonths}
                    onChange={(e) => setLoanTermMonths(Number(e.target.value))}
                    className="w-full accent-[#13B8A6] cursor-pointer"
                  />
                </div>
              </div>

              <div className="vd-finance-result p-3 rounded-xl space-y-3 flex flex-col justify-between">
                <div>
                  <p className="text-[11px] vd-muted font-extrabold uppercase tracking-wider">Estimated Monthly Payment</p>
                  <p className="text-2xl font-black font-display mt-1">
                    Ksh {Math.round(monthlyPayment).toLocaleString()} <span className="text-xs font-normal vd-muted">/ mo</span>
                  </p>
                  <p className="text-xs vd-muted mt-2">
                    Financed Principal: Ksh {loanPrincipal.toLocaleString()}
                  </p>
                </div>

                <Button
                  variant="accent"
                  size="md"
                  onClick={() => (onNavigateToFinancing ? onNavigateToFinancing(vehicle) : onContactSeller(vehicle))}
                  fullWidth
                >
                  <span>Compare Bank Rates for this Vehicle</span>
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </details>}

          {/* ==========================================
              11. SIMILAR VEHICLES SHOWROOM
              ========================================== */}
          {relatedVehicles.length > 0 && (
            <div className="pt-6 border-t border-[#D7E7E4] space-y-4">
              <h4 className="text-sm font-black text-[#176B87] uppercase tracking-wider font-display flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#176B87]" />
                Similar vehicles
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {relatedVehicles.map((rel) => (
                  <div
                    key={rel.id}
                    onClick={() => onSelectVehicle ? onSelectVehicle(rel) : null}
                    className="p-3.5 bg-[#F6FAF9] hover:bg-[#F3FAF9]/80 transition-all cursor-pointer rounded-2xl border border-[#D7E7E4] text-xs flex gap-3.5 items-center group shadow-xs"
                  >
                    <LazyImage src={rel.image} alt={rel.title} wrapperClassName="w-20 h-16 rounded-xl shrink-0 overflow-hidden" className="w-full h-full object-cover object-center bg-[#EEF7F5] group-hover:scale-[1.01] transition-transform" />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="font-extrabold text-[#176B87] truncate group-hover:text-[#0A3340]">{[rel.make, rel.model, rel.year].filter(Boolean).join(' ') || rel.title}</p>
                      <p className="text-xs font-black text-[#0A3340]">Ksh {rel.price.toLocaleString()}</p>
                      <p className="text-[10px] text-[#94A3B8] font-medium">{rel.location}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Phone-only sticky action bar: price + the primary action stay reachable while scrolling. */}
          <div className="vd-mobile-action-bar lg:hidden sticky bottom-0 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2 border-t flex items-center gap-2 z-20" data-testid="mobile-action-bar">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">{isAuction ? 'Current bid' : 'Price'}</p>
              <p className="text-lg font-black text-[#176B87] font-display leading-tight truncate">Ksh {displayPrice.toLocaleString()}</p>
            </div>
            {(isAuction || isPrivateSeller || isEscrowActive) && (
              <Button variant="secondary" size="md" className="ml-auto shrink-0" aria-label="Message seller" onClick={() => onContactSeller(vehicle)}>
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
              </Button>
            )}
            <Button
              variant="primary"
              size="md"
              className={`${isAuction || isPrivateSeller || isEscrowActive ? '' : 'ml-auto '}font-black text-sm shrink-0 min-h-11`}
              onClick={() => (
                isAuction ? (onViewAuctionLot ? onViewAuctionLot(vehicle) : onContactSeller(vehicle))
                : isPrivateSeller || isEscrowActive ? onStartEscrow(vehicle)
                : setContactVehicleId(vehicle.id)
              )}
            >
              {isAuction ? <Gavel className="w-4 h-4" /> : isPrivateSeller || isEscrowActive ? <Lock className="w-4 h-4" /> : <MessageSquare className="w-4 h-4" />}
              <span>{isAuction ? 'Place bid' : isPrivateSeller || isEscrowActive ? 'Buy securely' : 'Contact seller'}</span>
            </Button>
          </div>

        </div>
      </Modal>
      {contactVehicleId === vehicle.id && (
        <ContactSellerSheet key={vehicle.id} vehicleId={vehicle.id} title={vehicle.title}
          viewerId={viewer?.id}
          onClose={() => setContactVehicleId(null)}
          onMessageSeller={async () => { if (onMessageSeller) await onMessageSeller(vehicle); else onContactSeller(vehicle); setContactVehicleId(null); }}
        />
      )}

      {/* ==========================================
          FULLSCREEN LIGHTBOX MODAL
          ========================================== */}
      {isLightboxOpen && (
        <div role="dialog" aria-modal="true" aria-label="Fullscreen vehicle photos" className="fixed inset-0 z-50 bg-[#0A3340]/95 backdrop-blur-md flex flex-col min-w-0 justify-between p-3 animate-fade-in">
          <div className="flex justify-between items-center text-white px-2 pt-2">
            <span className="font-bold text-xs">
              {vehicle.title} (Photo {allImages.indexOf(activeImage) + 1} of {allImages.length})
            </span>
            <button
              onClick={() => setIsLightboxOpen(false)}
              className="p-2 text-white hover:text-[#13B8A6] rounded-full transition-colors cursor-pointer"
            >
              Close ✕
            </button>
          </div>

          <div className="relative flex-1 min-h-0 min-w-0 flex items-center justify-center p-2">
            <LazyImage
              src={activeImage}
              alt={vehicle.title}
              wrapperClassName="max-h-full max-w-full"
              className="max-h-[70dvh] max-w-full object-contain rounded-xl"
            />

            {allImages.length > 1 && (
              <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 flex justify-between pointer-events-none">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const currentIdx = allImages.indexOf(activeImage);
                    const prevIdx = (currentIdx - 1 + allImages.length) % allImages.length;
                    setActiveImage(allImages[prevIdx]);
                  }}
                  className="pointer-events-auto w-12 h-12 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center backdrop-blur-md transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const currentIdx = allImages.indexOf(activeImage);
                    const nextIdx = (currentIdx + 1) % allImages.length;
                    setActiveImage(allImages[nextIdx]);
                  }}
                  className="pointer-events-auto w-12 h-12 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center backdrop-blur-md transition-all cursor-pointer"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </div>
            )}
          </div>

          <div className="flex gap-2 min-w-0 max-w-full overflow-x-auto justify-start pb-2">
            {allImages.map((img, idx) => (
              <button
                key={idx}
                onClick={() => setActiveImage(img)}
                className={`h-16 w-24 shrink-0 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                  activeImage === img ? 'border-[#91CEC5] scale-95' : 'border-transparent opacity-60 hover:opacity-100'
                }`}
              >
                <LazyImage src={img} alt={`Thumb ${idx + 1}`} wrapperClassName="w-full h-full" className="w-full h-full object-cover object-center bg-[#EEF7F5]" />
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
};

export default VehicleDetailModal;
