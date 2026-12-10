import React from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Car, CarFront, Pause, Play, ShieldCheck, Handshake, Lock, Star } from 'lucide-react';
import './premium-hero.css';
import './premium-hero-showcase.css';

/**
 * KAYARD KE signature hero. Presentation only: every piece of content (copy, CTA labels, vehicle, slide state) is supplied by the
 * marketplace, which already owns the admin hero configuration, the eligible-vehicle policy and the carousel state. This component
 * never fetches anything and never decides which vehicle is shown, so there is exactly one featured-vehicle system.
 *
 * Marketplace composition (shortcuts supplied): copy, the complete original photograph of the selected featured vehicle, a compact information rail
 * directly beneath it, the four shortcut actions and the carousel controls. The photograph is never cropped, stretched, flipped or masked: it is
 * proportionally scaled with object-fit: contain inside a stable photo stage. The image, title, detail, price and destination always come
 * from the same `vehicle` record (one slide index), so they cannot drift apart.
 */
export type PremiumHeroVehicle = {
  key: string;
  title: string;
  /** Alt text, already worded for real vs illustrative artwork. */
  alt: string;
  imageSrc: string;
  mobileSrc?: string;
  /** Real listing photos keep their whole frame; transparent artwork is padded inside the frame instead. */
  isPhoto: boolean;
  illustrative: boolean;
  eyebrow: string;
  detail: string;
  /** Pre-formatted price of the SAME record; supplied only when the record carries a valid price. */
  price?: string;
  /** True only when the selected listing's photograph has failed; the empty state then replaces the photo and details rail. */
  broken: boolean;
  ariaLabel: string;
};

export type PremiumHeroShortcut = {
  label: string;
  ariaLabel: string;
  icon: React.ReactNode;
  description?: string;
  onClick: () => void;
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
  /** Label of the panel's listing action (rendered only for a real, non-illustrative listing). */
  listingLabel?: string;
}

/** CSS url() for the blurred environment fill. JSON quoting keeps any quote, space or bracket in a stored image URL inert. */
const cssUrl = (src: string) => `url(${JSON.stringify(src)})`;

const TRUST = [
  { icon: ShieldCheck, label: 'Verified Listings' },
  { icon: Handshake, label: 'Trusted Sellers' },
  { icon: Lock, label: 'Secure Transactions' },
];

export default function PremiumHero(p: PremiumHeroProps) {
  const requestedVehicle = p.vehicle;
  const requestedState = p.presentationState ?? (requestedVehicle && !requestedVehicle.broken ? 'featured' : 'empty');
  const state: PremiumHeroPresentationState = requestedState === 'featured' && (!requestedVehicle || requestedVehicle.broken) ? 'empty' : requestedState;
  const v = state === 'featured' ? requestedVehicle : undefined;
  // Inspect only the photograph's outer border bands. Feathering is enabled per edge
  // only when that band is visually quiet; detailed/contrasting edges remain untouched.
  // Canvas read failures (e.g. a non-CORS remote image) fail closed: show the full photo.
  const onVehicleImageLoad = (event: React.SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    const ratio = image.naturalWidth > 0 && image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 0;
    const shape = ratio > 1.35 ? 'landscape' : ratio > 0 && ratio < 0.85 ? 'portrait' : 'square';
    image.dataset.sourceShape = shape;
    const canvasHost = image.closest('.kk-hero__image-canvas');
    canvasHost?.setAttribute('data-source-shape', shape);
    const shell = image.closest('.kk-hero__photo-shell') as HTMLElement | null;
    if (!shell || !ratio) return;

    shell.style.setProperty('--kk-photo-fit', ratio.toFixed(4));
    const disableFeather = () => {
      shell.dataset.featherReady = 'false';
      for (const edge of ['top', 'right', 'bottom', 'left']) shell.style.setProperty(`--kk-feather-${edge}`, '0px');
    };
    try {
      const sampleWidth = ratio >= 1 ? 128 : Math.max(32, Math.round(128 * ratio));
      const sampleHeight = ratio >= 1 ? Math.max(32, Math.round(128 / ratio)) : 128;
      const canvas = document.createElement('canvas');
      canvas.width = sampleWidth;
      canvas.height = sampleHeight;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) { disableFeather(); return; }
      context.drawImage(image, 0, 0, sampleWidth, sampleHeight);
      const pixels = context.getImageData(0, 0, sampleWidth, sampleHeight).data;
      const luminance = (x: number, y: number) => {
        const offset = (y * sampleWidth + x) * 4;
        return .2126 * pixels[offset] + .7152 * pixels[offset + 1] + .0722 * pixels[offset + 2];
      };
      const analyseEdge = (edge: 'top' | 'right' | 'bottom' | 'left') => {
        const horizontal = edge === 'top' || edge === 'bottom';
        const length = horizontal ? sampleWidth : sampleHeight;
        const depth = horizontal ? sampleHeight : sampleWidth;
        const band = Math.max(3, Math.round(depth * .09));
        const values: number[] = [];
        let gradientTotal = 0;
        let gradientCount = 0;
        let outerTotal = 0;
        let innerTotal = 0;
        for (let along = 2; along < length - 2; along += 2) {
          for (let inward = 0; inward < band; inward++) {
            const x = edge === 'left' ? inward : edge === 'right' ? sampleWidth - 1 - inward : along;
            const y = edge === 'top' ? inward : edge === 'bottom' ? sampleHeight - 1 - inward : along;
            const lx = luminance(x, y);
            values.push(lx);
            const nx = edge === 'left' ? Math.min(sampleWidth - 1, x + 1) : edge === 'right' ? Math.max(0, x - 1) : x;
            const ny = edge === 'top' ? Math.min(sampleHeight - 1, y + 1) : edge === 'bottom' ? Math.max(0, y - 1) : y;
            gradientTotal += Math.abs(lx - luminance(nx, ny));
            gradientCount++;
          }
          const ox = edge === 'left' ? 0 : edge === 'right' ? sampleWidth - 1 : along;
          const oy = edge === 'top' ? 0 : edge === 'bottom' ? sampleHeight - 1 : along;
          const ix = edge === 'left' ? Math.min(sampleWidth - 1, band) : edge === 'right' ? Math.max(0, sampleWidth - 1 - band) : along;
          const iy = edge === 'top' ? Math.min(sampleHeight - 1, band) : edge === 'bottom' ? Math.max(0, sampleHeight - 1 - band) : along;
          outerTotal += luminance(ox, oy);
          innerTotal += luminance(ix, iy);
        }
        const mean = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
        const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, values.length);
        const gradient = gradientTotal / Math.max(1, gradientCount);
        const boundaryDelta = Math.abs(outerTotal - innerTotal) / Math.max(1, Math.ceil((length - 4) / 2));
        // Conservative thresholds: if the edge contains texture, a strong silhouette,
        // or a colour boundary, preserve it rather than risk fading a vehicle detail.
        const safe = gradient < 9 && Math.sqrt(variance) < 22 && boundaryDelta < 18;
        if (!safe) return 0;
        const confidence = 1 - Math.min(1, (gradient / 9 + Math.sqrt(variance) / 22 + boundaryDelta / 18) / 3);
        return Math.round(10 + confidence * 22);
      };
      const widths = {
        top: analyseEdge('top'),
        right: analyseEdge('right'),
        bottom: analyseEdge('bottom'),
        left: analyseEdge('left'),
      };
      shell.dataset.featherReady = Object.values(widths).some(Boolean) ? 'true' : 'false';
      for (const [edge, width] of Object.entries(widths)) shell.style.setProperty(`--kk-feather-${edge}`, `${width}px`);
    } catch {
      disableFeather();
    }
  };
  // The responsive photo frame owns its dimensions. Source-image metadata must never resize the hero.
  const multi = p.slideCount > 1;
  const showControls = multi && (p.showArrows || p.showDots || p.autoplay);
  const showcase = Boolean(p.shortcuts?.length);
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
      {p.showDots && <div className="kk-hero__dots" data-many={p.slideCount > 5 ? 'true' : undefined} data-huge={p.slideCount > 12 ? 'true' : undefined} role="group" aria-label="Choose featured vehicle">{Array.from({ length: p.slideCount }).map((_, i) => <button key={i} type="button" onClick={() => p.onGo(i)} aria-label={`Show featured vehicle ${i + 1} of ${p.slideCount}`} aria-current={i === p.slideIndex ? 'true' : undefined} className="kk-hero__dot"><span /></button>)}</div>}
      {p.showArrows && nextBtn}
    </div>
  ) : null;

  return (
    <section
      className={`kayad-public-hero kk-hero ${showcase ? 'kk-hero--showcase' : ''} relative left-1/2 w-screen -translate-x-1/2 overflow-hidden text-white`}
      aria-roledescription="carousel"
      aria-label="Featured vehicles"
      data-hero-environment={p.environment}
      data-testid="premium-hero"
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
          {!showcase && (
            <>
              <div className="kk-hero__ctas">
                <button type="button" onClick={p.onPrimary} aria-label={p.primaryAria} className="kk-hero__cta kk-hero__cta--primary" style={p.primaryColor ? { backgroundColor: p.primaryColor } : undefined}>
                  <span className="min-w-0 truncate">{p.primaryLabel}</span><ArrowRight className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                </button>
                <button type="button" onClick={p.onSecondary} aria-label={p.secondaryAria} className="kk-hero__cta kk-hero__cta--secondary" style={p.secondaryBorderColor ? { borderColor: p.secondaryBorderColor } : undefined}>
                  <Car className="h-[18px] w-[18px] shrink-0" aria-hidden="true" /><span className="min-w-0 truncate">{p.secondaryLabel}</span>
                </button>
              </div>
              <ul className="kk-hero__trust" aria-label="Why buyers choose KAYARD KE">
                {TRUST.map(({ icon: Icon, label }) => <li key={label}><Icon className="h-[18px] w-[18px] shrink-0 text-[#12D6CB]" aria-hidden="true" /><span>{label}</span></li>)}
              </ul>
            </>
          )}
        </div>
        {showcase && (
          <ul className="kk-hero__trust" aria-label="Why buyers choose KAYARD KE">
            {TRUST.map(({ icon: Icon, label }) => <li key={label}><Icon aria-hidden="true" /><span>{label}</span></li>)}
          </ul>
        )}

        {/* The featured vehicle stage is one visual unit: proportional source photo first; compact details rail directly beneath it;
            carousel navigation stays attached to this stage and never changes the admin-owned slide data or order. */}
        <div className="kk-hero__stage" data-testid="hero-stage" {...p.stageHandlers}>
          <div className="kk-hero__frame" data-testid="hero-image-frame" data-vehicle-kind={v ? (v.isPhoto ? 'photograph' : 'cutout') : 'placeholder'}>
            <div className="kk-hero__image-canvas" data-testid="vehicle-presentation-canvas" data-image-kind={v ? (v.isPhoto ? 'photograph' : 'cutout') : 'placeholder'}>
            {v && (
              <button type="button" onClick={p.onVehicleSelect} className="kk-hero__vehicle group" aria-label={v.ariaLabel} aria-describedby={p.showVehicleInfo && v.detail ? detailId : undefined} data-testid="hero-vehicle" data-illustrative={v.illustrative ? 'true' : undefined} key={v.key}>
                <span key={`photo-${v.key}`} className="kk-hero__photo-shell" data-image-kind={v.isPhoto ? 'photograph' : 'cutout'}>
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
            {!v && (
              <div className={`kk-hero__promo kk-hero__promo--${state}`} data-testid={`hero-${state}-state`} role={state === 'error' ? 'alert' : 'status'} aria-live={state === 'error' ? 'assertive' : 'polite'}>
                <CarFront className="kk-hero__promo-icon" aria-hidden="true" />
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
                    <span className="kk-hero__promo-title">NO FEATURED VEHICLE AT THE MOMENT</span>
                    <span className="kk-hero__promo-body">We're updating our featured listings.</span>
                    <span className="kk-hero__promo-description">Browse our latest vehicles, auctions or add your vehicle today.</span>
                    <span className="kk-hero__promo-actions">
                      <button type="button" className="kk-hero__state-action kk-hero__state-action--primary" onClick={browseAction}>Browse Vehicles <ArrowRight aria-hidden="true" /></button>
                      <button type="button" className="kk-hero__state-action kk-hero__state-action--secondary" onClick={sellAction}>Sell Your Vehicle</button>
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {v && p.showVehicleInfo && (
            <div key={`details-${v.key}`} className="kk-hero__panel" data-testid="hero-caption">
              <span className="kk-hero__panel-text" data-testid="vehicle-information-content">
                <span className="kk-hero__panel-eyebrow"><Star aria-hidden="true" />{v.eyebrow}</span>
                <span className="kk-hero__panel-title" title={v.title}>{v.title}</span>
                {v.detail && <span className="kk-hero__panel-detail" id={detailId}>{v.detail}</span>}
                {v.price && <span className="kk-hero__panel-price">{v.price}</span>}
              </span>
              {!v.illustrative && (
                <>
                  <span className="kk-hero__panel-rule" aria-hidden="true" />
                  <button type="button" onClick={p.onVehicleSelect} className="kk-hero__panel-cta" aria-label={v.ariaLabel} data-testid="hero-listing-link">{p.listingLabel ?? 'View Listing'}<ArrowRight aria-hidden="true" /></button>
                </>
              )}
            </div>
          )}

          {p.floating}
          {controls}
        </div>

        {showcase && (
          <nav className="kk-hero__shortcuts" aria-label="Marketplace shortcuts">
            {p.shortcuts!.map((item) => {
              const descriptions: Record<string, string> = {
                'Find a Car': 'Discover your next vehicle',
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
        )}
      </div>
      <p className="sr-only" aria-live={p.paused || !p.autoplay ? 'polite' : 'off'} aria-atomic="true">{v ? `Featured vehicle ${p.slideIndex + 1} of ${Math.max(1, p.slideCount)}: ${v.title}` : state === 'empty' ? 'No featured vehicle at the moment.' : state === 'error' ? 'Featured vehicles are temporarily unavailable.' : state === 'loading' ? 'Loading featured vehicles.' : ''}</p>
    </section>
  );
}
