import React, { useRef, useCallback, useEffect } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Car, CarFront, Pause, Play, ShieldCheck, Handshake, Lock, Star } from 'lucide-react';
import useMediaQuery from '../../hooks/useMediaQuery';
import { applyHeroPhotoFit } from './heroPhotoFit';
import './premium-hero.css';
import './premium-hero-showcase.css';

/**
 * KAYARD.KE signature hero. Presentation only: every piece of content (copy, CTA labels, vehicle, slide state) is supplied by the
 * marketplace, which already owns the admin hero configuration, the eligible-vehicle policy and the carousel state. This component
 * never fetches anything and never decides which vehicle is shown, so there is exactly one featured-vehicle system.
 *
 * Marketplace composition (shortcuts supplied): copy, the complete original photograph of the selected featured vehicle, a legible information overlay
 * within the stage, the four shortcut actions and the carousel controls. Photo proportions are retained in a stable stage, with a soft image-derived fill for tall or unusually wide photos. The image, title, detail, price and destination always come
 * from the same `vehicle` record (one slide index), so they cannot drift apart.
 */
export type PremiumHeroVehicle = {
  key: string;
  title: string;
  /** Alt text, already worded for real vs illustrative artwork. */
  alt: string;
  imageSrc: string;
  mobileSrc?: string;
  /** Real photographs use an adaptive photo presentation; artwork keeps its own proportions. */
  isPhoto: boolean;
  illustrative: boolean;
  eyebrow: string;
  detail: string;
  /** Pre-formatted price of the SAME record; supplied only when the record carries a valid price. */
  price?: string;
  /** True only when the selected listing's photograph has failed; the error state then replaces the photo and details overlay. */
  broken: boolean;
  ariaLabel: string;
};

export type PremiumHeroShortcut = {
  label: string;
  ariaLabel: string;
  icon: React.ReactNode;
  description?: string;
  onClick: () => void;
  /** Phone-only replacement (<600px). Desktop and tablet keep the primary definition above. */
  phone?: { label: string; ariaLabel: string; icon?: React.ReactNode; onClick?: () => void };
};

export type PremiumHeroPresentationState = 'loading' | 'featured' | 'empty' | 'error';

export interface PremiumHeroProps {
  eyebrow: string;
  headline: React.ReactNode;
  /** SEO: a vehicle deep link owns the page's single <h1>; the hero headline is then rendered as a paragraph. */
  titleTag?: 'h1' | 'p';
  /** Explicitly separates a real empty result and feed failure from the initial loading state. */
  presentationState?: PremiumHeroPresentationState;
  supportCopy: string;
  primaryLabel: string;
  primaryAria: string;
  secondaryLabel: string;
  secondaryAria: string;
  onPrimary: () => void;
  onSecondary: () => void;
  vehicle?: PremiumHeroVehicle;
  onVehicleSelect: () => void;
  onVehicleBroken: () => void;
  slideCount: number;
  slideIndex: number;
  onPrev: () => void;
  onNext: () => void;
  onGo: (index: number) => void;
  showArrows: boolean;
  showDots: boolean;
  autoplay: boolean;
  paused: boolean;
  onTogglePause: () => void;
  showVehicleInfo: boolean;
  backgroundUrl?: string;
  backgroundStyle?: React.CSSProperties;
  primaryColor?: string;
  secondaryBorderColor?: string;
  floating?: React.ReactNode;
  stageHandlers?: React.HTMLAttributes<HTMLDivElement>;
  environment: 'custom' | 'brand';
  /** Optional canonical marketplace actions rendered inside the hero instead of large CTAs. */
  shortcuts?: PremiumHeroShortcut[];
  /** Homepage discovery content is rendered outside the fixed hero canvas. */
  discoveryContent?: React.ReactNode;
  separateDiscovery?: boolean;
  /** Label of the panel's listing action (rendered only for a real, non-illustrative listing). */
  listingLabel?: string;
  /** Compact label for the approved phone caption; the accessible name still describes the full destination. */
  compactListingLabel?: string;
  /** Opens the existing dealer featuring request flow; never submits a request or creates a charge. */
  onRequestFeaturing?: () => void;
}

/** CSS url() for the blurred environment fill. JSON quoting keeps any quote, space or bracket in a stored image URL inert. */
const cssUrl = (src: string) => `url(${JSON.stringify(src)})`;

const MARKETPLACE_TRUST = [
  { icon: Car, label: 'Vehicle listings' },
  { icon: Handshake, label: 'Seller profiles' },
  { icon: ShieldCheck, label: 'Eligible escrow' },
];

const TRUST = [
  { icon: ShieldCheck, label: 'Verified Listings' },
  { icon: Handshake, label: 'Trusted Sellers' },
  { icon: Lock, label: 'Secure Transactions' },
];

export default function PremiumHero(p: PremiumHeroProps) {
  const requestedVehicle = p.vehicle;
  const requestedState = p.presentationState ?? (requestedVehicle ? (requestedVehicle.broken ? 'error' : 'featured') : 'empty');
  const state: PremiumHeroPresentationState = requestedState === 'featured' && (!requestedVehicle || requestedVehicle.broken) ? 'error' : requestedState;
  const v = state === 'featured' ? requestedVehicle : undefined;
  const canvasRef = useRef<HTMLDivElement>(null);
  // Fitting changes the photo inside the viewport, never the viewport dimensions.
  // Measure the actual picture, not the larger stage (which starts beneath
  // the diagonal). Retain the existing geometry and protect severe mismatches.
  const updatePhotoFit = useCallback((image: HTMLImageElement) => {
    const canvas = image.closest<HTMLDivElement>('.kk-hero__image-canvas');
    if (!canvas || !image.naturalWidth || !image.naturalHeight) return;
    const ratio = image.naturalWidth / image.naturalHeight;
    const shape = ratio > 2.7 ? 'panorama' : ratio > 1.35 ? 'landscape' : ratio < 0.85 ? 'portrait' : 'square';
    image.dataset.sourceShape = shape;
    canvas.dataset.sourceShape = shape;
    // Only the desktop marketplace stylesheet consumes this value. Keep the
    // photo's native ratio available to its layout, not to the phone fitting.
    canvas.closest<HTMLElement>('.kk-hero')?.style.setProperty('--kk-photo-ratio', String(ratio));
    if (!image.classList.contains('kk-hero__img--photo')) return;
    const picture = image.closest('picture');
    const pane = picture?.clientWidth && picture.clientHeight ? picture : canvas;
    const result = applyHeroPhotoFit(image, pane, 'complete');
    if (result) canvas.dataset.imageFit = result.fit;
  }, []);
  const onVehicleImageLoad = (event: React.SyntheticEvent<HTMLImageElement>) => updatePhotoFit(event.currentTarget);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!v || !canvas) return;
    const syncFit = () => { const image = canvas.querySelector('img'); if (image) updatePhotoFit(image); };
    syncFit();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(syncFit);
    observer?.observe(canvas);
    const picture = canvas.querySelector('picture');
    if (picture) observer?.observe(picture);
    if (!observer) window.addEventListener('resize', syncFit);
    return () => { observer?.disconnect(); if (!observer) window.removeEventListener('resize', syncFit); };
  }, [v?.key, v?.imageSrc, v?.mobileSrc, updatePhotoFit]);
  // The responsive photo frame owns its dimensions. Source-image metadata must never resize the hero.
  const multi = p.slideCount > 1;
  const dotsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dots = dotsRef.current;
    const current = dots?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!dots || !current) return;
    // Keep the current indicator visible without scrolling the document.
    const parent = dots.getBoundingClientRect();
    const active = current.getBoundingClientRect();
    if (active.left < parent.left) dots.scrollLeft += active.left - parent.left;
    else if (active.right > parent.right) dots.scrollLeft += active.right - parent.right;
  }, [p.slideIndex, p.slideCount, p.showDots]);
  const showControls = multi && (p.showArrows || p.showDots || p.autoplay);
  const showcase = Boolean(p.shortcuts?.length);
  const compactLayout = useMediaQuery('(max-width: 899px)');
  const phoneLayout = useMediaQuery('(max-width: 599px)');
  const detailId = v ? `kk-hero-detail-${v.key}` : undefined;
  const browseAction = p.shortcuts?.find((item) => item.label === 'Find a Car')?.onClick ?? p.onPrimary;
  const sellAction = p.shortcuts?.find((item) => item.label === 'Sell a Car')?.onClick ?? p.onSecondary;
  const prevBtn = <button type="button" onClick={p.onPrev} className="kk-hero__ctl kk-hero__ctl--prev" aria-label="Previous featured vehicle"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>;
  const nextBtn = <button type="button" onClick={p.onNext} className="kk-hero__ctl kk-hero__ctl--next" aria-label="Next featured vehicle"><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>;
  const controls = showControls ? (
    <div className="kk-hero__controls" role="group" aria-label="Featured vehicle controls">
      {p.showArrows && prevBtn}
      {showcase && <span className="kk-hero__count" aria-hidden="true">{p.slideIndex + 1} / {p.slideCount}</span>}
      {p.autoplay && <button type="button" onClick={p.onTogglePause} aria-pressed={p.paused} className="kk-hero__ctl kk-hero__ctl--pause" aria-label={p.paused ? 'Resume automatic vehicle rotation' : 'Pause automatic vehicle rotation'}>{p.paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}</button>}
      {p.showDots && <div ref={dotsRef} className="kk-hero__dots" data-many={p.slideCount > 5 ? 'true' : undefined} data-huge={p.slideCount > 12 ? 'true' : undefined} role="group" aria-label="Choose featured vehicle">{Array.from({ length: p.slideCount }).map((_, i) => <button key={i} type="button" onClick={() => p.onGo(i)} aria-label={`Show featured vehicle ${i + 1} of ${p.slideCount}`} aria-current={i === p.slideIndex ? 'true' : undefined} className="kk-hero__dot"><span /></button>)}</div>}
      {p.showArrows && nextBtn}
    </div>
  ) : null;

  const shortcutNav = (
<nav className="kk-hero__shortcuts" aria-label="Marketplace shortcuts">
            {p.shortcuts?.map((base) => {
              const item = phoneLayout && base.phone ? { ...base, ...base.phone, description: undefined } : base;
              const descriptions: Record<string, string> = {
                'Find a Car': 'Discover your next vehicle',
                'Auto Services': 'Inspections and care',
                'Sell a Car': 'List and reach more buyers',
                Auctions: 'Bid on great deals',
                Verified: 'Buy with confidence',
              };
              return (
                <button key={item.label} type="button" onClick={item.onClick} aria-label={item.ariaLabel} className="kk-hero__shortcut">
                  <span className="kk-hero__shortcut-icon" aria-hidden="true">{item.icon}</span>
                  <span className="kk-hero__shortcut-label">{item.label}</span>
                  <span className="kk-hero__shortcut-description">{item.description ?? descriptions[item.label] ?? item.ariaLabel}</span>
                  <span className="kk-hero__shortcut-arrow" aria-hidden="true"><ArrowRight /></span>
                </button>
              );
            })}
          </nav>
  );

  return (
    <>
    <section
      className={`kayard-public-hero kk-hero ${showcase ? 'kk-hero--showcase' : ''} relative left-1/2 w-screen -translate-x-1/2 overflow-hidden text-white`}
      aria-roledescription={multi ? "carousel" : undefined}
      aria-label="Featured vehicles"
      data-hero-environment={p.environment}
      data-testid="premium-hero"
      data-hero-state={state}
      data-detached-discovery={p.separateDiscovery || undefined}
      data-vehicle-id={v?.key}
    >
      <div className="kk-hero__bg" aria-hidden="true" />
      {p.backgroundUrl && <div className="kk-hero__custom-bg" style={p.backgroundStyle} aria-hidden="true" />}
      <div className="kk-hero__arc" aria-hidden="true" />
      <div className="kk-hero__arc kk-hero__arc--2" aria-hidden="true" />
      <div className="kk-hero__fade" aria-hidden="true" />

      <div className="kk-hero__inner">
        <div className="kk-hero__copy">
          <p className="kk-hero__eyebrow">{p.eyebrow}</p>
          {p.titleTag === 'p' ? <p className="kk-hero__title">{p.headline}</p> : <h1 className="kk-hero__title">{p.headline}</h1>}
          <p className="kk-hero__lead">{p.supportCopy}</p>
          <div className="kk-hero__ctas">
                <button type="button" onClick={p.onPrimary} aria-label={p.primaryAria} className="kk-hero__cta kk-hero__cta--primary" style={p.primaryColor ? { backgroundColor: p.primaryColor } : undefined}>
                  <span className="min-w-0 truncate">{p.primaryLabel}</span><ArrowRight className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                </button>
                <button type="button" onClick={p.onSecondary} aria-label={p.secondaryAria} className="kk-hero__cta kk-hero__cta--secondary" style={p.secondaryBorderColor ? { borderColor: p.secondaryBorderColor } : undefined}>
                  <Car className="h-[18px] w-[18px] shrink-0" aria-hidden="true" /><span className="min-w-0 truncate">{p.secondaryLabel}</span>
                </button>
          </div>
          {!showcase && (
              <ul className="kk-hero__trust" aria-label="Why buyers choose KAYARD.KE">
                {TRUST.map(({ icon: Icon, label }) => <li key={label}><Icon className="h-[18px] w-[18px] shrink-0 text-[#12D6CB]" aria-hidden="true" /><span>{label}</span></li>)}
              </ul>
          )}
        </div>
        {showcase && (
          <ul className="kk-hero__trust" aria-label="Why buyers choose KAYARD.KE">
            {MARKETPLACE_TRUST.map(({ icon: Icon, label }) => <li key={label}><Icon aria-hidden="true" /><span>{label}</span></li>)}
          </ul>
        )}

        {/* The featured vehicle stage is one visual unit: responsive photo and information overlay;
            carousel navigation stays attached to this stage and never changes the admin-owned slide data or order. */}
        <div className="kk-hero__stage" data-testid="hero-stage" data-presentation-state={state} data-show-info={p.showVehicleInfo && !!v ? "true" : undefined} {...p.stageHandlers}>
          <div className="kk-hero__frame" data-testid="hero-image-frame" data-vehicle-kind={v ? (v.isPhoto ? 'photograph' : 'cutout') : 'placeholder'}>
            <div key={v?.key ?? state} ref={canvasRef} className="kk-hero__image-canvas" data-testid="vehicle-presentation-canvas" data-image-kind={v ? (v.isPhoto ? 'photograph' : 'cutout') : 'placeholder'}>
            {v && (
              <button type="button" onClick={p.onVehicleSelect} className="kk-hero__vehicle group" aria-label={v.ariaLabel} aria-describedby={p.showVehicleInfo && v.detail ? detailId : undefined} data-testid="hero-vehicle" data-vehicle-id={v.key} data-illustrative={v.illustrative ? 'true' : undefined} key={v.key}>
                <span key={`photo-${v.key}`} className="kk-hero__photo-shell" data-image-kind={v.isPhoto ? 'photograph' : 'cutout'}>
                  {v.isPhoto && <span aria-hidden="true" className="kk-hero__photo-backdrop" style={{ "--kk-photo-desktop": cssUrl(v.imageSrc), "--kk-photo-mobile": cssUrl(v.mobileSrc || v.imageSrc) } as React.CSSProperties} />}
                  <picture>
                    {v.mobileSrc && v.mobileSrc !== v.imageSrc && <source media="(max-width: 1023.98px)" srcSet={v.mobileSrc} type={v.mobileSrc.toLowerCase().endsWith('.webp') ? 'image/webp' : undefined} />}
                    <img
                      src={v.imageSrc}
                      alt={v.alt}
                      width={1200}
                      height={720}
                      className={`kk-hero__img ${v.isPhoto ? 'kk-hero__img--photo' : 'kk-hero__img--cutout'}`}
                      // The visible hero vehicle is the page's largest image: load it first and never lazily.
                      loading="eager"
                      decoding="async"
                      fetchPriority="high"
                      onLoad={onVehicleImageLoad}
                      onError={p.onVehicleBroken}
                    />
                  </picture>
                </span>
              </button>
            )}
            </div>
            {state === "empty" && showcase && <div className="kk-hero__promo-art" aria-hidden="true" style={p.backgroundUrl ? p.backgroundStyle : undefined} />}
            {!v && (
              <div className={`kk-hero__promo kk-hero__promo--${state}`} data-testid={`hero-${state}-state`} role={state === 'error' ? 'alert' : 'status'} aria-live={state === 'error' ? 'assertive' : 'polite'}>
                {state !== "empty" && <CarFront className="kk-hero__promo-icon" aria-hidden="true" />}
                {state === 'loading' ? (
                  <>
                    <span className="kk-hero__promo-title">Loading featured vehicles…</span>
                    <span className="kk-hero__promo-loader" aria-hidden="true" />
                  </>
                ) : state === 'error' ? (
                  <>
                    <span className="kk-hero__promo-title">FEATURED VEHICLES TEMPORARILY UNAVAILABLE</span>
                    <span className="kk-hero__promo-body">We're having trouble loading featured listings right now.</span>
                    <span className="kk-hero__promo-description">Browse the marketplace or add your vehicle today.</span>
                    <span className="kk-hero__promo-actions">
                      <button type="button" className="kk-hero__state-action kk-hero__state-action--primary" onClick={browseAction}>Browse Vehicles <ArrowRight aria-hidden="true" /></button>
                      <button type="button" className="kk-hero__state-action kk-hero__state-action--secondary" onClick={sellAction}>Sell Your Vehicle</button>
                    </span>
                  </>
                ) : (
                  <>
                    <span className="kk-hero__promo-eyebrow">Dealer promotions</span>
                    <span className="kk-hero__promo-title">Your next spotlight <span>starts here.</span></span>
                    <span className="kk-hero__promo-body">Dealers can request to feature a vehicle on the KAYARD.KE homepage.</span>
                    <span className="kk-hero__promo-actions">
                      {p.onRequestFeaturing ? (
                        <button type="button" className="kk-hero__state-action kk-hero__state-action--primary" onClick={p.onRequestFeaturing}>Request featuring <ArrowRight aria-hidden="true" /></button>
                      ) : (
                        <button type="button" className="kk-hero__state-action kk-hero__state-action--primary" onClick={browseAction}>Browse Vehicles <ArrowRight aria-hidden="true" /></button>
                      )}
                      {!p.onRequestFeaturing && <button type="button" className="kk-hero__state-action kk-hero__state-action--secondary" onClick={sellAction}>Sell Your Vehicle</button>}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {v && p.showVehicleInfo && (
            <div key={`details-${v.key}`} className="kk-hero__panel" data-testid="hero-caption">
              <span className="kk-hero__panel-text" data-testid="vehicle-information-content">
                <span className="kk-hero__panel-eyebrow"><Star aria-hidden="true" /><span>{v.eyebrow}</span></span>
                <span className="kk-hero__panel-title" title={v.title}>{v.title}</span>
                {v.detail && <span className="kk-hero__panel-detail" id={detailId}>{v.detail}</span>}
                {v.price && <span className="kk-hero__panel-price">{v.price}</span>}
              </span>
              {!v.illustrative && (
                <>
                  <span className="kk-hero__panel-rule" aria-hidden="true" />
                  <button type="button" onClick={p.onVehicleSelect} className="kk-hero__panel-cta" aria-label={v.ariaLabel} data-testid="hero-listing-link">{phoneLayout && p.compactListingLabel ? <span className="kk-hero__compact-listing-label" aria-hidden="true"><span>{p.compactListingLabel}</span></span> : (p.listingLabel ?? 'View Listing')}<ArrowRight aria-hidden="true" /></button>
                </>
              )}
            </div>
          )}

          {p.floating}
          {controls}
        </div>

        {showcase && !p.separateDiscovery && shortcutNav}

      </div>
      <p className="sr-only" aria-live={p.paused || !p.autoplay ? 'polite' : 'off'} aria-atomic="true">{v ? `Featured vehicle ${p.slideIndex + 1} of ${Math.max(1, p.slideCount)}: ${v.title}` : state === 'empty' ? 'No featured vehicle at the moment.' : state === 'error' ? 'Featured vehicles are temporarily unavailable.' : state === 'loading' ? 'Loading featured vehicles.' : ''}</p>
    </section>
    {showcase && p.separateDiscovery && <div className="kk-home-discovery">
      {(compactLayout ? ['featured', 'shortcuts'] : ['shortcuts', 'featured']).map(key =>
        <React.Fragment key={key}>{key === 'featured' ? p.discoveryContent : shortcutNav}</React.Fragment>)}
    </div>}
    </>
  );
}
