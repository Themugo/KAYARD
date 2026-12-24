import { useState, useRef, useEffect } from 'react';
import {
  ShieldCheck,
  Gavel,
  MapPin,
  Gauge,
  Fuel,
  FileText,
  CheckCircle2,
  Calculator,
  MessageSquareText,
  Heart,
  ChevronLeft,
  ChevronRight,
  Lock,
  Phone,
  Sparkles,
  Wrench,
  Clock,
  ArrowRight,
  ExternalLink,
  Shield,
  Maximize2,
  ZoomIn,
  ZoomOut,
  X,
  Share2,
  Copy,
  Check,
  Eye,
  Info,
  Bell,
  BellRing,
  TrendingDown
} from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { getEscrowBadgeLabel, isEscrowApplicable } from '../../utils/escrow';
import { usePrefersReducedMotion } from '../../hooks/useMediaQuery';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Input } from '../ui/Input';
import type React from 'react';
import type { FC } from 'react';
import { NavigationBar } from '../common/NavigationBar';
import { Skeleton, VehicleDetailSkeleton } from '../ui/Skeleton';
import { PriceAlertModal } from './PriceAlertModal';

export const VehicleDetailPage: FC = () => {
  const {
    selectedVehicle,
    placeBid,
    getLastBidRefusal,
    navigateTo,
    openChat,
    savedVehicleIds,
    toggleSaveVehicle,
    getPriceAlertForVehicle
  } = useMarketplace();

  const { user } = useAuth();

  const vehicle = selectedVehicle;

  const [activeImgIndex, setActiveImgIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  // Price alert state
  const [isAlertModalOpen, setIsAlertModalOpen] = useState(false);
  const existingAlert = vehicle ? getPriceAlertForVehicle(vehicle.id) : undefined;

  // Formatted full title to prevent duplicate year issues
  const formattedFullTitle = vehicle
    ? (vehicle.title.startsWith(String(vehicle.year)) ? vehicle.title : `${vehicle.year} ${vehicle.title}`)
    : '';

  // Zoom and Image Loading State
  const [isImageLoading, setIsImageLoading] = useState(true);
  const [isHoverZooming, setIsHoverZooming] = useState(false);
  const [isDoubleTapZoomed, setIsDoubleTapZoomed] = useState(false);
  const [zoomPos, setZoomPos] = useState({ x: 50, y: 50 });
  // STAGE 11 REDUCED-MOTION CONVERGENCE: gates only the animated transition
  // duration on the image zoom below, not the zoom feature itself — the
  // final zoomed scale is identical either way, it just applies instantly
  // instead of over 200ms when the OS reduced-motion preference is set.
  const prefersReducedMotion = usePrefersReducedMotion();

  const [bidInput, setBidInput] = useState('');
  const [bidError, setBidError] = useState('');
  const [bidSuccess, setBidSuccess] = useState('');
  // STAGE 11 PHASE F: this bid form's only state-handling gap was that
  // handlePlaceBid below called the canonical, backend-authoritative
  // placeBid() (MarketplaceContext -> services/bidApi.ts -> POST
  // /api/bids/:id/bid, the SAME endpoint the live auction room's bid form
  // uses — there is no second bid authority here) without awaiting its
  // Promise<boolean>, so `ok` was always a truthy Promise object: the
  // form always reported "Bid placed successfully" even when the backend
  // request was still pending or had actually been rejected, with no
  // loading state and no protection against a duplicate submit while a
  // request was in flight. placingDetailBid closes that gap.
  const [placingDetailBid, setPlacingDetailBid] = useState(false);

  // Toast feedback state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedVin, setCopiedVin] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Touch Swipe Handling for Image Preview
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  // Financing Calculator state
  const [downPayment, setDownPayment] = useState('500000');
  const [loanTerm, setLoanTerm] = useState(60); // 60 months
  const [interestRate, setInterestRate] = useState(13.0); // 13% APR for KSh auto loans

  // Helper for micro-interaction toast feedback
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  // Keyboard controls for Fullscreen Lightbox Modal
  useEffect(() => {
    if (!isFullscreen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
        setIsZoomed(false);
      } else if (e.key === 'ArrowRight') {
        handleNextImage();
      } else if (e.key === 'ArrowLeft') {
        handlePrevImage();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, activeImgIndex]);

  if (!vehicle) {
    return (
      <div className="py-20 text-center max-w-xl mx-auto space-y-4 px-4">
        <div className="w-16 h-16 rounded-3xl bg-navy-600/10 text-navy-600 flex items-center justify-center mx-auto">
          <Info className="w-8 h-8 text-[var(--kayard-cyan)]" />
        </div>
        <h2 className="text-2xl font-black text-navy-600 font-serif">Vehicle Not Selected</h2>
        <p className="text-[#64748B] font-medium text-sm">Please select a vehicle from our showroom inventory to view full specifications and inspection reports.</p>
        <Button onClick={() => navigateTo('gallery')} className="mt-4 bg-navy-600 text-white font-bold hover:bg-navy-900">
          Return to Showroom Inventory
        </Button>
      </div>
    );
  }

  // Ensure maximum 10 images
  const images = (vehicle.images || []).filter(Boolean).slice(0, 10);
  const totalImages = images.length;
  const hasImages = totalImages > 0;

  const selectImage = (idx: number) => {
    if (idx === activeImgIndex) return;
    setIsImageLoading(true);
    setImageFailed(false);
    setIsDoubleTapZoomed(false);
    setActiveImgIndex(idx);
  };

  const handlePrevImage = () => {
    setIsImageLoading(true);
    setImageFailed(false);
    setIsDoubleTapZoomed(false);
    setActiveImgIndex(prev => (prev === 0 ? totalImages - 1 : prev - 1));
  };

  const handleNextImage = () => {
    setIsImageLoading(true);
    setImageFailed(false);
    setIsDoubleTapZoomed(false);
    setActiveImgIndex(prev => (prev === totalImages - 1 ? 0 : prev + 1));
  };

  // Mouse move handler for primary image zoom lens position tracking
  const handleImageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomPos({ x, y });
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.targetTouches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (!touchStartX.current || !touchEndX.current) return;
    const distance = touchStartX.current - touchEndX.current;
    const minSwipeDistance = 40;
    if (distance > minSwipeDistance) {
      handleNextImage(); // Swiped left -> next image
    } else if (distance < -minSwipeDistance) {
      handlePrevImage(); // Swiped right -> prev image
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };

  const isSaved = savedVehicleIds.includes(vehicle.id);
  const currentPrice = vehicle.currentBid ?? vehicle.price;
  const minNextBid = currentPrice + 50000;

  // Monthly Payment Calculation
  const principal = Math.max(0, (vehicle.buyNowPrice ?? vehicle.price) - parseFloat(downPayment || '0'));
  const monthlyRate = interestRate / 100 / 12;
  const estimatedMonthly = monthlyRate > 0
    ? Math.round((principal * monthlyRate * Math.pow(1 + monthlyRate, loanTerm)) / (Math.pow(1 + monthlyRate, loanTerm) - 1))
    : Math.round(principal / loanTerm);

  const handleToggleSave = () => {
    toggleSaveVehicle(vehicle.id);
    if (isSaved) {
      showToast('Removed from your saved favorites');
    } else {
      showToast('Saved to your favorites!');
    }
  };

  const handleCopyVin = () => {
    navigator.clipboard.writeText(vehicle.vin);
    setCopiedVin(true);
    showToast(`VIN ${vehicle.vin} copied to clipboard!`);
    setTimeout(() => setCopiedVin(false), 2500);
  };

  const handleShareVehicle = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    showToast('Vehicle link copied to clipboard!');
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handlePlaceBid = async (e: React.FormEvent) => {
    e.preventDefault();
    // Duplicate-click prevention: ignore a resubmit while the previous
    // bid request is still in flight (see placingDetailBid above).
    if (placingDetailBid) return;
    setBidError('');
    setBidSuccess('');

    const val = parseFloat(bidInput);
    if (!val || val < minNextBid) {
      setBidError(`Bid must be at least KSh ${minNextBid.toLocaleString()}`);
      return;
    }

    setPlacingDetailBid(true);
    try {
      const ok = await placeBid(vehicle.id, val, user?.name || 'Anonymous Bidder', user?.id || 'user_guest');
      if (ok) {
        setBidSuccess(`Bid placed successfully for KSh ${val.toLocaleString()}!`);
        showToast(`Bid recorded for KSh ${val.toLocaleString()}`);
        setBidInput('');
      } else {
        const refusal = getLastBidRefusal();
        setBidError(
          refusal?.code === 'PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE'
            ? 'Bidding is paused on this vehicle until KAYARD.KE finishes verifying it and confirming it is in approved custody. No bid or payment was taken.'
            : refusal?.code === 'ELIGIBILITY_UNAVAILABLE'
              ? 'We could not confirm that bidding is open right now. No bid or payment was taken — please try again shortly.'
              : 'Failed to record bid. Please try again.',
        );
      }
    } catch {
      setBidError('Failed to record bid. Please try again.');
    } finally {
      setPlacingDetailBid(false);
    }
  };

  // Public vehicle CTAs must not create a client-only escrow record or imply that
  // payment has started. Route eligible listings to the live programme explainer;
  // otherwise route buyers to the seller conversation. The backend remains the
  // only authority for any real deal, funding, or release.
  const handlePurchaseAction = () => {
    if (isEscrowApplicable(vehicle)) {
      navigateTo('escrow');
      return;
    }
    openChat(vehicle.id);
  };

  return (
    <div className="py-6 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-6 bg-[#F6FAF9] pb-28 lg:pb-12 text-navy-600 font-sans">

      {/* Toast Notification Floating Alert */}
      {toastMessage && (
        <div className="fixed top-20 right-4 z-50 bg-navy-600 text-white px-4 py-3 rounded-2xl shadow-2xl border border-[var(--kayard-cyan)]/40 flex items-center gap-2.5 text-xs font-bold animate-in fade-in slide-in-from-top-4 duration-200">
          <Sparkles className="w-4 h-4 text-[var(--kayard-cyan)] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Left Navigation Breadcrumbs */}
      <NavigationBar currentTitle={vehicle.title.startsWith(String(vehicle.year)) ? vehicle.title : `${vehicle.year} ${vehicle.title}`} />

      {/* Top Title & Header Section */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-[#D7E7E4]">
        <div className="space-y-2.5 max-w-3xl">
          {/* Breadcrumb path */}
          <div className="flex items-center gap-2 text-xs text-[#64748b] font-semibold">
            <button
              className="hover:underline hover:text-navy-600 cursor-pointer"
              onClick={() => navigateTo('gallery')}
            >
              Inventory
            </button>
            <span>/</span>
            <span>{vehicle.make}</span>
            <span>/</span>
            <span className="text-[var(--kayard-cyan)] font-bold">{vehicle.year} {vehicle.model}</span>
          </div>

          <h1 className="text-2xl sm:text-3xl md:text-4xl font-black text-navy-600 tracking-tight font-serif leading-tight">
            {vehicle.title.startsWith(String(vehicle.year)) ? vehicle.title : `${vehicle.year} ${vehicle.title}`}
          </h1>

          {/* STAGE 8 MARKETPLACE TRUST SIGNAL FIX: Interactive Market
              Status Badges. These were previously rendered
              unconditionally for every vehicle regardless of its real
              backend state — a non-escrow-eligible car still offered an
              "M-Pesa Escrow Protected" CTA, a non-inspected car still
              claimed "150-Point Inspected", and a sold/pending car still
              claimed "Ready for Delivery". Each is now gated on the same
              authoritative fields the marketplace card uses
              (mapBackendCarToVehicle / isEscrowApplicable), so the
              detail page agrees with the listing card per the master
              prompt's "the detail page must agree with the listing
              card" requirement. */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {/* Escrow Protected Badge — only for vehicles the backend has
                actually marked escrow-eligible. */}
            {isEscrowApplicable(vehicle) && (
              <button
                onClick={() => navigateTo('escrow')}
                className="px-3 py-1.5 rounded-xl bg-[var(--kayard-cyan)]/15 hover:bg-[var(--kayard-cyan)]/25 text-navy-600 border border-[var(--kayard-cyan)]/40 text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer group shadow-2xs"
                title="Review current escrow availability and terms"
              >
                <Lock className="w-3.5 h-3.5 text-[var(--kayard-cyan)] group-hover:scale-110 transition-transform" />
                <span>{getEscrowBadgeLabel(vehicle)}</span>
                <ChevronRight className="w-3 h-3 text-navy-600/60" />
              </button>
            )}

            {/* Auction or Fixed Price Status Badge — label reflects the
                real auction lifecycle (capability vs. live/upcoming/
                ended), not just whether the vehicle has auction capability. */}
            <button
              onClick={() => navigateTo('auctions')}
              className={`px-3 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer group shadow-2xs ${
                vehicle.auctionLifecycle === 'live'
                  ? 'bg-[#13B8A6]/15 hover:bg-[#13B8A6]/25 text-[#0A3340] border-[#91CEC5]'
                  : vehicle.auctionLifecycle === 'draft'
                    ? 'bg-[#13B8A6]/15 hover:bg-[#13B8A6]/25 text-[#0A3340] border-[#91CEC5]'
                    : vehicle.auctionLifecycle === 'ended'
                      ? 'bg-[#DDF4F0]/60 hover:bg-[#DDF4F0] text-[#12576D] border-[#91CEC5]'
                      : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-900 border-emerald-400'
              }`}
              title="Click to view the auction floor"
            >
              <Gavel className="w-3.5 h-3.5 text-[#176B87] group-hover:scale-110 transition-transform" />
              <span>
                {vehicle.auctionLifecycle === 'live'
                  ? 'Live Auction Floor'
                  : vehicle.auctionLifecycle === 'draft'
                    ? 'Upcoming Auction'
                    : vehicle.auctionLifecycle === 'ended'
                      ? 'Auction Ended'
                      : 'Verified Fixed Price'}
              </span>
              <ChevronRight className="w-3 h-3 text-[#64748B]" />
            </button>

            {/* Inspection Badge — claims "Inspected" only once the
                vehicle actually carries a qualifying passed inspection;
                otherwise offers to book one instead of misrepresenting
                its state. */}
            <button
              onClick={() => navigateTo('ghost_check', vehicle.id)}
              className="px-3 py-1.5 rounded-xl bg-navy-600 hover:bg-navy-900 text-white border border-navy-600 text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer group shadow-2xs"
              title={vehicle.inspectionPassed ? 'Click to view the 150-Point Inspection report' : 'Click to book a 150-Point Pre-Purchase Inspection'}
            >
              <Wrench className="w-3.5 h-3.5 text-[var(--kayard-cyan)] group-hover:scale-110 transition-transform" />
              <span>{vehicle.inspectionPassed ? '150-Point Inspected' : 'Book Inspection'}</span>
              <ChevronRight className="w-3 h-3 text-[var(--kayard-cyan)]" />
            </button>

            {/* Availability Status — never claims delivery-readiness for
                a vehicle that is not actually an active, purchasable
                listing. */}
            {vehicle.status === 'active' && (
              <span className="px-3 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Ready for Delivery</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-[#176b87]">
            <span className="flex items-center gap-1 font-semibold">
              <MapPin className="w-3.5 h-3.5 text-[var(--kayard-cyan)]" />
              {vehicle.location}
            </span>
            <span className="text-[#D7E7E4]">•</span>
            {/* Phase 13K: the public API no longer serializes the VIN (owner decision); render the VIN row only when a VIN is actually present (owner/staff views). */}
            {vehicle.vin ? (
              <>
                <span className="font-semibold flex items-center gap-1.5">
                  <span>VIN:</span>
                  <code className="font-mono bg-[#EEF7F5] border border-[#D7E7E4] px-2 py-0.5 rounded text-navy-600 font-bold">
                    {vehicle.vin}
                  </code>
                  <button
                    onClick={handleCopyVin}
                    className="p-1 text-[#64748b] hover:text-navy-600 transition-colors cursor-pointer"
                    title="Copy VIN"
                  >
                    {copiedVin ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </span>
                <span className="text-[#D7E7E4]">•</span>
              </>
            ) : null}
            <span className="flex items-center gap-1 text-[#64748b] font-medium">
              <Eye className="w-3.5 h-3.5" />
              <span>{vehicle.viewsCount != null ? `${vehicle.viewsCount} Views` : 'Views unavailable'}</span>
            </span>
          </div>
        </div>

        {/* Action Controls: Share & Favorite & Price Alert & Chat */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 pt-1 md:pt-0">
          <button
            onClick={() => setIsAlertModalOpen(true)}
            className={`px-3.5 py-2.5 rounded-xl border font-bold text-xs flex items-center gap-2 transition-all cursor-pointer shadow-2xs ${
              existingAlert
                ? 'bg-navy-600 text-white border-navy-600 ring-2 ring-[var(--kayard-cyan)]/50'
                : 'border-[#D7E7E4] bg-white text-navy-600 hover:border-[var(--kayard-cyan)] hover:bg-[#EEF7F5]'
            }`}
            title={existingAlert ? `Price Alert Active (< KSh ${existingAlert.targetPrice.toLocaleString()})` : "Set Price Alert"}
          >
            {existingAlert ? (
              <>
                <BellRing className="w-4 h-4 text-[var(--kayard-cyan)] animate-bounce" />
                <span>Alert Active</span>
              </>
            ) : (
              <>
                <Bell className="w-4 h-4 text-[var(--kayard-cyan)]" />
                <span>Price Alert</span>
              </>
            )}
          </button>

          <button
            onClick={handleShareVehicle}
            className="p-2.5 rounded-xl border border-[#D7E7E4] bg-white text-navy-600 hover:border-navy-600 transition-all cursor-pointer shadow-2xs"
            title="Share Vehicle"
          >
            {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Share2 className="w-4 h-4" />}
          </button>

          <button
            onClick={handleToggleSave}
            className={`p-2.5 rounded-xl border transition-all cursor-pointer shadow-2xs ${
              isSaved
                ? 'bg-[#DC3545]/10 border-[#DC3545] text-[#DC3545]'
                : 'border-[#D7E7E4] bg-white text-navy-600 hover:border-navy-600'
            }`}
            title={isSaved ? "Remove from Favorites" : "Save to Favorites"}
          >
            <Heart className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
          </button>

          <button
            onClick={() => openChat(vehicle.id)}
            className="px-4 py-2.5 rounded-xl bg-[var(--kayard-cyan)] text-navy-600 font-black text-xs flex items-center gap-2 shadow-xs hover:bg-[var(--kayard-cyan)] transition-all uppercase tracking-wider cursor-pointer"
          >
            <MessageSquareText className="w-4 h-4" />
            <span>Chat Dealer</span>
          </button>
        </div>
      </div>

      {/* Main Gallery & Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8">

        {/* Left 2 Cols: Main Interactive Image Gallery + Specs & Inspection */}
        <div className="lg:col-span-2 space-y-6">

          {/* Main Hero Gallery Image Frame */}
          <div className="space-y-3">
            <div
              className="relative h-[420px] sm:h-[520px] lg:h-[580px] rounded-3xl overflow-hidden border border-[#D7E7E4] shadow-xl bg-[#EEF7F5] select-none cursor-crosshair group"
              onMouseEnter={() => setIsHoverZooming(true)}
              onMouseLeave={() => setIsHoverZooming(false)}
              onMouseMove={handleImageMouseMove}
              onClick={() => setIsDoubleTapZoomed(prev => !prev)}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            >
              {/* Image Skeleton Loader Placeholder */}
              {isImageLoading && (
                <Skeleton className="absolute inset-0 w-full h-full z-0 rounded-3xl bg-[#12576D] animate-pulse" />
              )}

              {!hasImages ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#12576D] text-white space-y-3">
                  <div className="w-16 h-16 rounded-3xl bg-white/10 border border-white/20 flex items-center justify-center">
                    <Info className="w-8 h-8 text-[var(--kayard-cyan)]" />
                  </div>
                  <h2 className="text-lg font-serif font-black">Vehicle photos unavailable</h2>
                  <p className="text-xs text-[#BDE5DE] max-w-sm">No vehicle images were supplied by the authoritative listing record.</p>
                </div>
              ) : !imageFailed ? (
                <img
                  src={images[activeImgIndex] || ''}
                  alt={`${formattedFullTitle} - Image ${activeImgIndex + 1}`}
                  width={800}
                  height={600}
                  loading="lazy"
                  decoding="async"
                  onLoad={() => setIsImageLoading(false)}
                  onError={() => {
                    setIsImageLoading(false);
                    setImageFailed(true);
                  }}
                  style={{
                    transformOrigin: `${zoomPos.x}% ${zoomPos.y}%`,
                    transform: isDoubleTapZoomed
                      ? 'scale(2.5)'
                      : isHoverZooming
                        ? 'scale(2)'
                        : 'scale(1)',
                  }}
                  className={`w-full h-full object-cover object-center bg-[#EEF7F5] ${prefersReducedMotion ? '' : 'transition-transform duration-200 ease-out'} ${
                    isImageLoading ? 'opacity-0' : `opacity-100 ${prefersReducedMotion ? '' : 'transition-opacity duration-300'}`
                  }`}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-navy-600 to-navy-900 text-white space-y-3">
                  <div className="w-16 h-16 rounded-3xl bg-[var(--kayard-cyan)]/20 border border-[var(--kayard-cyan)]/40 flex items-center justify-center text-[var(--kayard-cyan)]">
                    <ShieldCheck className="w-8 h-8" />
                  </div>
                  <h2 className="text-lg font-serif font-black">{formattedFullTitle}</h2>
                  <p className="text-xs text-[#BDE5DE] max-w-sm">Vehicle listing • loading photography</p>
                </div>
              )}

              {/* Badges Overlay */}
              {/* STAGE 10M FIX: this previously showed an unconditional "Clean
                  Title" badge with a ShieldCheck "verified" icon, backed by no
                  real vehicle field anywhere in this app (confirmed by grep —
                  no titleStatus/cleanTitle field exists on the Vehicle type or
                  anywhere in vehicleApi.ts's mapper). Flagged but left
                  unfixed in Stage 8/9's carry-forward notes; Stage 10's
                  explicit instruction is to either make its source
                  authoritative or stop presenting it as a verified trust
                  signal. No backend title-status field or verification
                  workflow exists to make authoritative without inventing new
                  business logic/architecture (out of this stage's scope), so
                  the fabricated claim is removed outright rather than kept as
                  a misleading "verified" badge. */}
              <div className="absolute top-4 left-4 flex flex-wrap gap-2 z-10 pointer-events-none">
                {vehicle.inspection && (
                  <Badge variant="amber">
                    Inspection score: {vehicle.inspection.score}/100
                  </Badge>
                )}
                {activeImgIndex === 0 && (
                  <span className="px-2.5 py-1 rounded-xl bg-navy-600/90 text-white font-mono text-[10px] font-bold border border-white/20 shadow-xs">
                    Primary Showroom Angle
                  </span>
                )}
              </div>

              {/* Image Counter & Fullscreen Trigger */}
              <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
                <div className="bg-navy-600/90 backdrop-blur-md px-3 py-1 rounded-full text-xs font-bold text-white border border-white/20 shadow-sm">
                  {activeImgIndex + 1} / {totalImages} Pictures
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (hasImages) setIsFullscreen(true);
                  }}
                  disabled={!hasImages}
                  className="p-2 rounded-full bg-navy-600/90 backdrop-blur-md hover:bg-navy-900 text-white border border-white/20 shadow-sm transition-all cursor-pointer"
                  title="Fullscreen Lightbox Mode"
                >
                  <Maximize2 className="w-4 h-4 text-[var(--kayard-cyan)]" />
                </button>
              </div>

              {/* Zoom Magnifier Lens Badge Indicator */}
              <div className="absolute bottom-4 left-4 bg-navy-600/85 backdrop-blur-md px-3 py-1.5 rounded-2xl text-[11px] font-bold text-white border border-white/20 z-10 flex items-center gap-2 shadow-md pointer-events-none">
                <ZoomIn className="w-3.5 h-3.5 text-[var(--kayard-cyan)]" />
                <span>{isDoubleTapZoomed ? 'Double Tap / Click to Reset' : 'Hover or Tap to Magnify'}</span>
              </div>

              {/* Navigation Arrows */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (hasImages) handlePrevImage();
                }}
                disabled={!hasImages}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-navy-600/80 hover:bg-navy-600 text-white border border-white/20 transition-all opacity-90 group-hover:opacity-100 z-10 cursor-pointer"
                aria-label="Previous Image"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (hasImages) handleNextImage();
                }}
                disabled={!hasImages}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-navy-600/80 hover:bg-navy-600 text-white border border-white/20 transition-all opacity-90 group-hover:opacity-100 z-10 cursor-pointer"
                aria-label="Next Image"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </div>

            {/* Scrollable Thumbnails Strip (Up to 10 max) */}
            <div className="flex items-center gap-2.5 overflow-x-auto overscroll-x-contain snap-x snap-mandatory pb-2 pt-1 no-scrollbar">
              {images.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => selectImage(idx)}
                  className={`relative w-24 sm:w-28 h-16 sm:h-20 rounded-2xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                    activeImgIndex === idx
                      ? 'border-[var(--kayard-cyan)] scale-105 shadow-md ring-2 ring-[var(--kayard-cyan)]/30'
                      : 'border-transparent opacity-70 hover:opacity-100'
                  }`}
                >
                  <img src={img} alt={`Thumb ${idx + 1}`} width={112} height={80} loading="lazy" decoding="async" className="w-full h-full object-cover object-center bg-[#EEF7F5]" />
                  <span className="absolute bottom-1 right-1 text-[9px] font-bold bg-navy-600/90 text-white px-1.5 py-0.2 rounded">
                    #{idx + 1}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Technical Specifications Matrix */}
          <div className="p-6 rounded-3xl bg-white border border-[#D7E7E4] space-y-4 shadow-xs">
            <h2 className="text-lg font-bold text-navy-600 font-serif flex items-center justify-between">
              <span>Technical Specifications</span>
              <span className="text-xs font-mono font-bold text-[var(--kayard-cyan)]">KAYARD.KE Verified</span>
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-[#EEF7F5] border border-[#D7E7E4]">
                <span className="text-[#64748b] font-bold uppercase block text-[10px]">Year</span>
                <span className="text-sm font-extrabold text-navy-600">{vehicle.year}</span>
              </div>
              <div className="p-3 rounded-2xl bg-[#EEF7F5] border border-[#D7E7E4]">
                <span className="text-[#64748b] font-bold uppercase block text-[10px]">Mileage</span>
                <span className="text-sm font-extrabold text-navy-600">{vehicle.mileage.toLocaleString()} km</span>
              </div>
              <div className="p-3 rounded-2xl bg-[#EEF7F5] border border-[#D7E7E4]">
                <span className="text-[#64748b] font-bold uppercase block text-[10px]">Fuel Type</span>
                <span className="text-sm font-extrabold text-navy-600">{vehicle.fuelType}</span>
              </div>
              <div className="p-3 rounded-2xl bg-[#EEF7F5] border border-[#D7E7E4]">
                <span className="text-[#64748b] font-bold uppercase block text-[10px]">Transmission</span>
                <span className="text-sm font-extrabold text-navy-600">{vehicle.transmission}</span>
              </div>

              <div className="p-3 rounded-2xl bg-[#EEF7F5] border border-[#D7E7E4]">
                <span className="text-[#64748b] font-bold uppercase block text-[10px]">Engine</span>
                <span className="text-sm font-extrabold text-navy-600">{vehicle.engine}</span>
              </div>
              <div className="p-3 rounded-2xl bg-[#EEF7F5] border border-[#D7E7E4]">
                <span className="text-[#64748b] font-bold uppercase block text-[10px]">Horsepower</span>
                <span className="text-sm font-extrabold text-navy-600">{vehicle.horsepower} HP</span>
              </div>
              <div className="p-3 rounded-2xl bg-[#EEF7F5] border border-[#D7E7E4]">
                <span className="text-[#64748b] font-bold uppercase block text-[10px]">Exterior Color</span>
                <span className="text-sm font-extrabold text-navy-600">{vehicle.exteriorColor || 'Not provided'}</span>
              </div>
              <div className="p-3 rounded-2xl bg-[#EEF7F5] border border-[#D7E7E4]">
                <span className="text-[#64748b] font-bold uppercase block text-[10px]">Condition</span>
                <span className="text-sm font-extrabold text-navy-600">{vehicle.condition || 'Not provided'}</span>
              </div>
            </div>

            {/* Description */}
            <div className="pt-2 border-t border-[#D7E7E4] space-y-1.5">
              {/* STAGE 12 PHASE D: demoted from h4 to h3 (tag only, same
                  className/text) -- its parent section heading just above
                  ("Technical Specifications") was itself promoted from h3
                  to h2 in this pass, so this subsection needs to drop one
                  level too to keep h2 -> h3 -> ... unbroken instead of
                  skipping straight to h4. */}
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b]">Seller Description</h3>
              <p className="text-xs text-[#176b87] leading-relaxed font-medium">
                {vehicle.description || 'The seller has not provided a description for this listing.'}
              </p>
            </div>

            {/* Installed Features */}
            <div className="pt-2 border-t border-[#D7E7E4]">
              {/* STAGE 12 PHASE D: same demotion as "Seller Description"
                  just above, for the same reason. */}
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b] mb-2">
                Installed Features & Options
              </h3>
              <div className="flex flex-wrap gap-2">
                {vehicle.features.map((feat, i) => (
                  <span
                    key={i}
                    className="px-3 py-1 rounded-xl text-xs font-semibold bg-[#EEF7F5] text-navy-600 border border-[#D7E7E4]"
                  >
                    {feat}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Inspection Details Section */}
          {vehicle.inspection && (
            <div className="p-6 rounded-3xl bg-navy-600 text-white border border-navy-600 space-y-4 shadow-md relative overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--kayard-cyan)]/20 border border-[var(--kayard-cyan)]/40 flex items-center justify-center text-[var(--kayard-cyan)] shrink-0">
                    <CheckCircle2 className="w-7 h-7" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base sm:text-lg font-bold text-white font-serif">
                        Inspection Details
                      </h2>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-black uppercase bg-white/10 text-[#DDF4F0] border border-white/15">
                        Report details
                      </span>
                    </div>
                    <p className="text-xs text-[#BDE5DE]">
                      Inspection date: {vehicle.inspection.inspectedAt || 'Not provided'} · Provider: {vehicle.inspection.inspectorName || 'Not provided'}
                    </p>
                  </div>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <span className="text-3xl sm:text-4xl font-black text-[var(--kayard-cyan)] font-serif block">
                    {vehicle.inspection.score}/100
                  </span>
                  <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold block">
                    Reported inspection score
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
                <div className="p-3.5 rounded-2xl bg-white/10 border border-white/10 space-y-1">
                  <span className="text-[10px] text-[#BDE5DE] font-bold block uppercase tracking-wider">Engine & Powertrain</span>
                  <span className="text-xs font-extrabold text-[var(--kayard-cyan)]">{vehicle.inspection.engineHealth}</span>
                </div>
                <div className="p-3.5 rounded-2xl bg-white/10 border border-white/10 space-y-1">
                  <span className="text-[10px] text-[#BDE5DE] font-bold block uppercase tracking-wider">Body & Chassis Integrity</span>
                  <span className="text-xs font-extrabold text-[var(--kayard-cyan)]">{vehicle.inspection.bodyCondition}</span>
                </div>
                <div className="p-3.5 rounded-2xl bg-white/10 border border-white/10 space-y-1">
                  <span className="text-[10px] text-[#BDE5DE] font-bold block uppercase tracking-wider">Electronics & Systems</span>
                  <span className="text-xs font-extrabold text-[var(--kayard-cyan)]">{vehicle.inspection.interiorHealth}</span>
                </div>
              </div>
            </div>
          )}

          {/* KAYARD.KE Guarantees & Buyer Protection - Redesigned with Brand Theme Colors */}
          <div className="p-6 rounded-3xl bg-navy-600 text-white border border-navy-600 space-y-4 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-[var(--kayard-cyan)]/15 rounded-full blur-2xl pointer-events-none" />

            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5 relative z-10">
              <h2 className="text-base font-bold text-white font-serif flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[var(--kayard-cyan)]" />
                <span>Before You Buy</span>
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--kayard-cyan)]/20 text-[var(--kayard-cyan)] border border-[var(--kayard-cyan)]/40">
                Check each claim
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs relative z-10">
              <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 flex items-start gap-3 hover:border-[var(--kayard-cyan)]/40 transition-colors">
                <CheckCircle2 className="w-4 h-4 text-[var(--kayard-cyan)] shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold text-white block">Verify ownership documents</span>
                  <span className="text-[#BDE5DE] text-[11px] leading-relaxed">Check the logbook and ownership details through the appropriate official process before payment.</span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 flex items-start gap-3 hover:border-[var(--kayard-cyan)]/40 transition-colors">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold text-white block">Review inspection findings</span>
                  <span className="text-[#BDE5DE] text-[11px] leading-relaxed">Use any available inspection report as one input; consider an independent inspection before committing.</span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 flex items-start gap-3 hover:border-[var(--kayard-cyan)]/40 transition-colors">
                <Lock className="w-4 h-4 text-[var(--kayard-cyan)] shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold text-white block">Confirm payment arrangements</span>
                  <span className="text-[#BDE5DE] text-[11px] leading-relaxed">Use escrow only when the current programme and this listing explicitly allow it. Never assume a payment is protected.</span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 flex items-start gap-3 hover:border-[var(--kayard-cyan)]/40 transition-colors">
                <FileText className="w-4 h-4 text-[var(--kayard-cyan)] shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold text-white block">Ask for service history</span>
                  <span className="text-[#BDE5DE] text-[11px] leading-relaxed">Request supporting records and verify mileage, maintenance and vehicle history independently.</span>
                </div>
              </div>
            </div>
          </div>

          {/* Book Inspection Panel */}
          <div className="p-6 rounded-3xl bg-navy-900 text-white border border-white/10 space-y-4 shadow-lg relative overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[var(--kayard-cyan)]/20 border border-[var(--kayard-cyan)]/40 flex items-center justify-center text-[var(--kayard-cyan)] shrink-0">
                  <Wrench className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[10px] font-mono font-extrabold uppercase text-[var(--kayard-cyan)] tracking-wider">
                    GHOST CHECK VERIFICATION
                  </div>
                  <h2 className="text-lg font-black text-white font-serif">
                    Request On-Demand Physical Inspection
                  </h2>
                </div>
              </div>

              <span className="px-3 py-1 rounded-full bg-[var(--kayard-cyan)]/20 text-[var(--kayard-cyan)] text-xs font-mono font-bold border border-[var(--kayard-cyan)]/30 w-fit">
                Pricing shown before booking
              </span>
            </div>

            <p className="text-xs text-[#BDE5DE] leading-relaxed font-medium">
              Want independent peace of mind before buying this <strong className="text-white">{vehicle.title.startsWith(String(vehicle.year)) ? vehicle.title : `${vehicle.year} ${vehicle.title}`}</strong>? Book an on-demand physical and mechanical scan. Inspection scope, tests, provider credentials and pricing depend on the selected independent provider and package. Review the service details before booking.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                onClick={() => navigateTo('ghost_check', vehicle.id)}
                className="w-full py-3 px-4 rounded-xl bg-[var(--kayard-cyan)] hover:bg-[var(--kayard-cyan)] text-navy-600 font-black text-xs flex items-center justify-center gap-2 shadow-md transition-all uppercase tracking-wider cursor-pointer"
              >
                <Wrench className="w-4 h-4" />
                <span>Book Inspection Now</span>
              </button>

              <button
                onClick={() => navigateTo('ghost_check', vehicle.id)}
                className="w-full py-3 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center justify-center gap-2 border border-white/20 transition-all cursor-pointer"
              >
                <FileText className="w-4 h-4 text-[var(--kayard-cyan)]" />
                <span>Explore inspection options</span>
              </button>
            </div>
          </div>

        </div>

        {/* Right Col: Sticky Action Box, Bidding & Dealer Card */}
        <div className="space-y-6 lg:sticky lg:top-24 h-fit">

          {/* Purchase / Bidding Action Card */}
          <div className="p-6 rounded-3xl bg-white border border-[#D7E7E4] shadow-lg space-y-5">

            {/* Price Header */}
            <div className="space-y-3 border-b border-[#D7E7E4] pb-4">
              <span className="text-[10px] font-bold text-[#64748b] uppercase tracking-wider block">
                Listed Purchase Price
              </span>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-3xl font-black text-navy-600 font-serif">
                  KSh {vehicle.price.toLocaleString()}
                </span>
                {/* STAGE 10M FIX: gated on the real, authoritative
                    vehicle.dutyPaid field (cars.duty_status === 'duty_paid',
                    written only by the NTSA verification workflow) instead
                    of rendering unconditionally for every vehicle. */}
                {vehicle.dutyPaid && (
                  <span className="text-xs text-emerald-700 font-extrabold bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200 shrink-0">
                    Duty Paid
                  </span>
                )}
              </div>

              {/* Buy Now Direct Protection CTA Button (Primary Action) */}
              <button
                onClick={handlePurchaseAction}
                className="w-full py-3.5 px-4 rounded-xl bg-navy-600 hover:bg-navy-900 text-white font-extrabold text-xs tracking-wider uppercase flex items-center justify-center gap-2 transition-all shadow-md border border-navy-600 cursor-pointer mt-2"
              >
                <Lock className="w-4 h-4 text-[var(--kayard-cyan)]" />
                <span>{isEscrowApplicable(vehicle) ? 'Review escrow availability' : 'Contact seller to arrange purchase'}</span>
              </button>

              <p className="text-[11px] text-[#64748b] text-center leading-normal font-medium pt-1">
                No payment is initiated here. Escrow availability and deal terms must be confirmed before paying; otherwise contact the seller to agree the next step.
              </p>

              {/* Set Price Alert Callout */}
              <button
                type="button"
                onClick={() => setIsAlertModalOpen(true)}
                className={`w-full py-2.5 px-3 rounded-2xl border text-xs font-bold flex items-center justify-between transition-all cursor-pointer mt-1 ${
                  existingAlert
                    ? 'bg-[var(--kayard-cyan)]/15 text-navy-600 border-[var(--kayard-cyan)]/40 hover:bg-[var(--kayard-cyan)]/25'
                    : 'bg-[#EEF7F5] text-navy-600 border-[#D7E7E4] hover:bg-[#D7E7E4]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <BellRing className={`w-4 h-4 ${existingAlert ? 'text-[var(--kayard-cyan)] animate-pulse' : 'text-[#64748b]'}`} />
                  <span className="truncate">
                    {existingAlert ? `Price Alert: < KSh ${existingAlert.targetPrice.toLocaleString()}` : 'Get notified if price drops'}
                  </span>
                </div>
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--kayard-cyan)] underline shrink-0">
                  {existingAlert ? 'Manage' : 'Set Alert'}
                </span>
              </button>
            </div>

            {/* Auction Bidding Form — STAGE 11 PHASE F: this block was
                gated only on vehicle.listingType (auction CAPABILITY),
                not vehicle.auctionLifecycle, so a scheduled or already-
                ended auction could render an unconditional "Live Auction"
                badge and an active, submittable bid form — the same class
                of defect Stage 10 fixed on the marketplace grid card,
                present here too. Now the bid form itself only renders
                when the auction is actually live; a draft/ended auction
                shows a lifecycle-accurate status instead, matching the
                "Auction or Fixed Price Status Badge" above on this same
                page. */}
            {(vehicle.listingType === 'auction' || vehicle.listingType === 'both') && (
              vehicle.auctionLifecycle === 'live' ? (
                <div className="space-y-4 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#64748b] uppercase tracking-wider">
                      Current High Bid
                    </span>
                    <Badge variant="amber" icon={<Gavel className="w-3 h-3" />}>
                      Live Auction
                    </Badge>
                  </div>
                  <p className="text-2xl font-black text-navy-600 font-serif">
                    KSh {currentPrice.toLocaleString()}
                  </p>

                  {/* STAGE 12 PHASE B: a screen-reader user placing a bid
                      here previously had no way to know the bid succeeded
                      or failed short of re-reading this part of the page --
                      this was the documented Stage 11 carry-forward gap.
                      bidSuccess gets a polite status announcement (an
                      expected, non-urgent confirmation of what the user
                      just asked for); bidError gets an assertive alert
                      (the user needs to know the submit did not go through
                      so they can retry), matching how errors are already
                      announced elsewhere in the app (e.g. the toast
                      system's role="alert" items). No change to when/why
                      either message appears -- that's still entirely
                      driven by the awaited placeBid() result from Stage 11
                      Phase F. */}
                  {bidSuccess && (
                    <p role="status" aria-live="polite" className="text-xs font-bold text-navy-600 bg-[var(--kayard-cyan)]/20 p-2.5 rounded-xl border border-[var(--kayard-cyan)]/40">
                      {bidSuccess}
                    </p>
                  )}
                  {bidError && (
                    <p role="alert" aria-live="assertive" className="text-xs font-bold text-[#DC3545] bg-[#DC3545]/10 p-2.5 rounded-xl border border-[#DC3545]/20">
                      {bidError}
                    </p>
                  )}

                  <form onSubmit={handlePlaceBid} className="space-y-3">
                    <Input
                      label={`Your Bid (Min: KSh ${minNextBid.toLocaleString()})`}
                      type="number"
                      placeholder={`e.g. ${minNextBid}`}
                      value={bidInput}
                      onChange={e => setBidInput(e.target.value)}
                      disabled={placingDetailBid}
                    />
                    <button
                      type="submit"
                      disabled={placingDetailBid}
                      aria-busy={placingDetailBid}
                      className="w-full py-3.5 rounded-xl bg-[var(--kayard-cyan)] hover:bg-[var(--kayard-cyan)] text-navy-600 font-extrabold text-xs tracking-wider uppercase transition-all shadow-md cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {placingDetailBid ? 'Placing bid…' : 'Place Binding Bid'}
                    </button>
                  </form>
                </div>
              ) : (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#64748b] uppercase tracking-wider">
                      {vehicle.auctionLifecycle === 'draft' ? 'Starting Price' : 'Final Price'}
                    </span>
                    <Badge
                      variant={vehicle.auctionLifecycle === 'draft' ? 'blue' : 'neutral'}
                      icon={<Gavel className="w-3 h-3" />}
                    >
                      {vehicle.auctionLifecycle === 'draft' ? 'Upcoming Auction' : 'Auction Ended'}
                    </Badge>
                  </div>
                  <p className="text-2xl font-black text-navy-600 font-serif">
                    KSh {currentPrice.toLocaleString()}
                  </p>
                  <p className="text-xs text-[#64748b]">
                    {vehicle.auctionLifecycle === 'draft'
                      ? 'Bidding opens once this auction goes live.'
                      : 'This auction has closed and is no longer accepting bids.'}
                  </p>
                </div>
              )
            )}

            {/* Buy Now Escrow Button */}
            {vehicle.buyNowPrice && (
              <div className="pt-2 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#64748b] uppercase tracking-wider">
                    Buy Now Instant Price
                  </span>
                  <span className="text-lg font-black text-navy-600 font-serif">
                    KSh {vehicle.buyNowPrice.toLocaleString()}
                  </span>
                </div>
                <button
                  onClick={handlePurchaseAction}
                  className="w-full py-3.5 rounded-xl bg-navy-600 hover:bg-navy-900 text-white font-extrabold text-xs tracking-wider uppercase flex items-center justify-center gap-2 transition-all shadow-md border border-navy-600 cursor-pointer"
                >
                  <Lock className="w-4 h-4 text-[var(--kayard-cyan)]" />
                  <span>{isEscrowApplicable(vehicle) ? 'Review escrow availability' : 'Contact seller to arrange purchase'}</span>
                </button>
                <p className="text-[11px] text-[#64748b] text-center leading-normal font-medium">
                  This button does not start a payment. Where escrow is available, review the current programme status and the terms for your specific deal first.
                </p>
              </div>
            )}
          </div>

          {/* Verified Dealer Card */}
          <div className="p-6 rounded-3xl bg-navy-600 text-white border border-navy-600 space-y-4 shadow-md">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-[var(--kayard-cyan)]/20 border border-[var(--kayard-cyan)]/40 flex items-center justify-center text-[var(--kayard-cyan)] shrink-0 font-bold text-xl font-serif">
                {vehicle.sellerName.charAt(0)}
              </div>
              <div>
                <p className="text-xs text-[#BDE5DE] font-semibold">Listed by {vehicle.sellerType || 'Seller'}</p>
                <h2 className="text-base font-bold text-white font-serif">{vehicle.sellerName}</h2>
                {vehicle.sellerRating > 0 ? (
                  <p className="text-xs text-[var(--kayard-cyan)] font-bold">★ {vehicle.sellerRating}</p>
                ) : (
                  <p className="text-xs text-[#BDE5DE] font-medium">Seller rating not yet available</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => openChat(vehicle.id)}
                className="py-2.5 px-3 rounded-xl bg-[var(--kayard-cyan)] hover:bg-[var(--kayard-cyan)] text-navy-600 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-all shadow-xs cursor-pointer"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>Chat Dealer</span>
              </button>

              {vehicle.sellerPhone ? (
                <a
                  href={`tel:${vehicle.sellerPhone}`}
                  className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 border border-white/20 transition-all cursor-pointer"
                >
                  <Phone className="w-3.5 h-3.5 text-[var(--kayard-cyan)]" />
                  <span>Call Seller</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => showToast('Seller phone number is not available for this listing.')}
                  className="py-2.5 px-3 rounded-xl bg-white/10 text-[#BDE5DE] font-extrabold text-xs flex items-center justify-center gap-1.5 border border-white/20 cursor-not-allowed"
                >
                  <Phone className="w-3.5 h-3.5 text-[#94A3B8]" />
                  <span>Phone Unavailable</span>
                </button>
              )}
            </div>

            <button
              className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-[#BDE5DE] font-bold text-xs border border-white/10 transition-all cursor-pointer"
              onClick={() => navigateTo('dealer_profile')}
            >
              View Dealer Profile & Inventory
            </button>
          </div>

          {/* Financing Estimator */}
          <div className="p-6 rounded-3xl bg-white border border-[#D7E7E4] space-y-4 shadow-xs">
            <div className="flex items-center gap-2 font-bold text-navy-600 text-sm font-serif">
              <Calculator className="w-4 h-4 text-[var(--kayard-cyan)]" />
              <span>Financing Calculator (KSh)</span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[#176b87] font-bold block mb-1">Down Payment (KSh)</label>
                <input
                  type="number"
                  value={downPayment}
                  onChange={e => setDownPayment(e.target.value)}
                  className="w-full p-2.5 bg-[#EEF7F5] border border-[#D7E7E4] rounded-xl font-bold text-navy-600 focus:outline-none focus:ring-1 focus:ring-[var(--kayard-cyan)]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[#176b87] font-bold block mb-1">Term (Months)</label>
                  <select
                    value={loanTerm}
                    onChange={e => setLoanTerm(parseInt(e.target.value))}
                    className="w-full p-2.5 bg-[#EEF7F5] border border-[#D7E7E4] rounded-xl font-bold text-navy-600 focus:outline-none focus:ring-1 focus:ring-[var(--kayard-cyan)]"
                  >
                    <option value={36}>36 Months</option>
                    <option value={48}>48 Months</option>
                    <option value={60}>60 Months</option>
                    <option value={72}>72 Months</option>
                  </select>
                </div>
                <div>
                  <label className="text-[#176b87] font-bold block mb-1">APR Rate (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={interestRate}
                    onChange={e => setInterestRate(parseFloat(e.target.value))}
                    className="w-full p-2.5 bg-[#EEF7F5] border border-[#D7E7E4] rounded-xl font-bold text-navy-600 focus:outline-none focus:ring-1 focus:ring-[var(--kayard-cyan)]"
                  />
                </div>
              </div>

              <div className="p-3 rounded-2xl bg-[#EEF7F5] border border-[#D7E7E4] text-center">
                <span className="text-[10px] text-[#64748b] font-bold uppercase block">Estimated Monthly Payment</span>
                <span className="text-2xl font-black text-navy-600 font-serif">KSh {estimatedMonthly.toLocaleString()}/mo</span>
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* Floating Bottom Action Bar for Mobile Devices */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-navy-600/95 backdrop-blur-lg border-t border-white/10 p-3.5 shadow-2xl flex items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-mono text-[var(--kayard-cyan)] font-bold block uppercase">Price</span>
          <span className="text-base font-black text-white font-serif">
            KSh {(vehicle.buyNowPrice || vehicle.price).toLocaleString()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => openChat(vehicle.id)}
            className="p-3 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-xs flex items-center justify-center cursor-pointer"
            title="Chat Dealer"
          >
            <MessageSquareText className="w-4 h-4 text-[var(--kayard-cyan)]" />
          </button>

          <button
            onClick={handlePurchaseAction}
            className="py-3 px-4 rounded-xl bg-[var(--kayard-cyan)] hover:bg-[var(--kayard-cyan)] text-navy-600 font-black text-xs flex items-center gap-1.5 shadow-md uppercase tracking-wider cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{isEscrowApplicable(vehicle) ? 'Review escrow availability' : 'Contact seller'}</span>
          </button>
        </div>
      </div>

      {/* Fullscreen Lightbox Gallery Modal */}
      {isFullscreen && (
        <div className="fixed inset-0 z-50 bg-[#0A3340]/95 backdrop-blur-2xl flex flex-col justify-between p-4 sm:p-6 animate-in fade-in duration-200">

          {/* Modal Top Bar */}
          <div className="flex items-center justify-between text-white border-b border-white/10 pb-4">
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-extrabold font-serif text-white">
                {vehicle.title}
              </h3>
              <p className="text-xs text-[var(--kayard-cyan)] font-mono font-bold">
                Picture {activeImgIndex + 1} of {totalImages} • Use ← → or Esc keys
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsZoomed(!isZoomed)}
                className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer"
                title={isZoomed ? "Zoom Out" : "Zoom In"}
              >
                {isZoomed ? <ZoomOut className="w-5 h-5 text-[var(--kayard-cyan)]" /> : <ZoomIn className="w-5 h-5 text-[var(--kayard-cyan)]" />}
              </button>

              <button
                onClick={() => {
                  setIsFullscreen(false);
                  setIsZoomed(false);
                }}
                className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer"
                title="Close Fullscreen (Esc)"
              >
                <X className="w-6 h-6 text-white" />
              </button>
            </div>
          </div>

          {/* Modal Main Image Display */}
          <div className="relative flex-1 flex items-center justify-center my-4 overflow-hidden select-none">
            <img
              src={images[activeImgIndex] || ''}
              alt={`Fullscreen ${vehicle.title} ${activeImgIndex + 1}`}
              width={800}
              height={600}
              loading="lazy"
              decoding="async"
              className={`max-h-full max-w-full object-contain transition-transform duration-300 ${
                isZoomed ? 'scale-150 cursor-grab' : 'scale-100'
              }`}
            />

            {/* Left/Right Modal Arrows */}
            <button
              onClick={handlePrevImage}
              className="absolute left-2 sm:left-6 p-3 rounded-full bg-[#0A3340]/60 hover:bg-[#0A3340]/90 text-white border border-white/20 backdrop-blur-md transition-all cursor-pointer"
              aria-label="Previous"
            >
              <ChevronLeft className="w-7 h-7" />
            </button>
            <button
              onClick={handleNextImage}
              className="absolute right-2 sm:right-6 p-3 rounded-full bg-[#0A3340]/60 hover:bg-[#0A3340]/90 text-white border border-white/20 backdrop-blur-md transition-all cursor-pointer"
              aria-label="Next"
            >
              <ChevronRight className="w-7 h-7" />
            </button>
          </div>

          {/* Modal Bottom Thumbnail Bar */}
          <div className="flex items-center justify-center gap-2 overflow-x-auto pt-3 border-t border-white/10 no-scrollbar">
            {images.map((img, idx) => (
              <button
                key={idx}
                onClick={() => setActiveImgIndex(idx)}
                className={`relative w-20 h-14 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                  activeImgIndex === idx
                    ? 'border-[var(--kayard-cyan)] scale-105 shadow-lg ring-2 ring-[var(--kayard-cyan)]/50'
                    : 'border-transparent opacity-50 hover:opacity-100'
                }`}
              >
                <img src={img} alt={`Modal thumb ${idx + 1}`} width={80} height={56} loading="lazy" decoding="async" className="w-full h-full object-cover object-center bg-[#EEF7F5]" />
              </button>
            ))}
          </div>

        </div>
      )}

      {/* Price Alert Configuration Modal */}
      <PriceAlertModal
        isOpen={isAlertModalOpen}
        onClose={() => setIsAlertModalOpen(false)}
        vehicle={vehicle}
        existingAlert={existingAlert}
        onShowToast={showToast}
      />

    </div>
  );
};

