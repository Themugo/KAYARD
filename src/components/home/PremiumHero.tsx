import React, { useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Car, Pause, Play, ShieldCheck, Handshake, Lock, Star } from 'lucide-react';
import './premium-hero.css';
import './premium-hero-showcase.css';

/**
 * KAYARD KE signature hero. Presentation only: every piece of content (copy, CTA labels, vehicle, slide state) is supplied by the
 * marketplace, which already owns the admin hero configuration, the eligible-vehicle policy and the carousel state. This component
 * never fetches anything and never decides which vehicle is shown, so there is exactly one featured-vehicle system.
 *
 * Marketplace composition (shortcuts supplied): copy, a framed ORIGINAL photograph of the selected featured vehicle, a featured-vehicle
 * information panel, the four shortcut actions and the carousel controls. The photograph is never cropped, stretched, scaled or masked:
 * it is fitted with object-fit: contain inside a fixed-proportion frame, and the image, title, detail, price and destination always come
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
  broken: boolean;
  ariaLabel: string;
};

export type PremiumHeroShortcut = {
  label: string;
  ariaLabel: string;
  icon: React.ReactNode;
  onClick: () => void;
};

export interface PremiumHeroProps {
  eyebrow: string;
  headline: React.ReactNode;
  /** SEO: a vehicle deep link owns the page's single <h1>; the hero headline is then rendered as a paragraph. */
  titleTag?: 'h1' | 'p';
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
  /** Message shown (and announced) when no vehicle is configured / eligible yet. */
  emptyNote?: string;
  floating?: React.ReactNode;
  stageHandlers?: React.HTMLAttributes<HTMLDivElement>;
  environment: 'custom' | 'brand';
  /** Optional canonical marketplace actions rendered inside the hero instead of large CTAs. */
  shortcuts?: PremiumHeroShortcut[];
  /** Label of the panel's listing action (rendered only for a real, non-illustrative listing). */
  listingLabel?: string;
  /** Branded promotional message shown in the right hero layer when no featured vehicle is available (marketplace composition only). */
  promo?: { eyebrow?: string; title: string; body?: string; ctaLabel?: string; onCta?: () => void };
}

const DEFAULT_PROMO = { eyebrow: 'KAYARD KE', title: 'Find your next vehicle on KAYARD', body: 'Discover quality vehicles from trusted sellers across Kenya.', ctaLabel: 'Browse vehicles' };

/** CSS url() for the blurred environment fill. JSON quoting keeps any quote, space or bracket in a stored image URL inert. */
const cssUrl = (src: string) => `url(${JSON.stringify(src)})`;

const TRUST = [
  { icon: ShieldCheck, label: 'Verified Listings' },
  { icon: Handshake, label: 'Trusted Sellers' },
  { icon: Lock, label: 'Secure Transactions' },
];

/** Neutral automotive silhouette for the "nothing configured" state: never a broken image, never a fake listing. */
function FallbackVisual() {
  return (
    <svg className="kk-hero__fallback" viewBox="0 0 640 300" role="img" aria-label="Vehicle illustration placeholder" data-testid="hero-fallback-visual">
      <defs>
        <linearGradient id="kk-fb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#12D6CB" stopOpacity=".55" /><stop offset="1" stopColor="#0A3545" stopOpacity=".15" /></linearGradient>
      </defs>
      <ellipse cx="320" cy="262" rx="250" ry="14" fill="#031821" opacity=".45" />
      <path d="M92 214c-4-30 6-52 30-60l78-26c18-18 44-34 82-38h86c38 2 70 18 96 44l52 14c26 8 34 24 34 46v20c0 8-6 14-14 14h-24a42 42 0 0 0-84 0H224a42 42 0 0 0-84 0h-34c-8 0-14-6-14-14z" fill="url(#kk-fb)" stroke="#12D6CB" strokeOpacity=".55" strokeWidth="2" />
      <path d="M214 132l24-30c10-6 24-8 40-8h62c20 2 38 14 52 38z" fill="#082B40" opacity=".55" stroke="#12D6CB" strokeOpacity=".35" />
      <circle cx="182" cy="226" r="34" fill="#031821" stroke="#12D6CB" strokeOpacity=".6" strokeWidth="3" /><circle cx="182" cy="226" r="14" fill="#0A3545" />
      <circle cx="458" cy="226" r="34" fill="#031821" stroke="#12D6CB" strokeOpacity=".6" strokeWidth="3" /><circle cx="458" cy="226" r="14" fill="#0A3545" />
    </svg>
  );
}

export default function PremiumHero(p: PremiumHeroProps) {
  const v = p.vehicle;
  // Natural aspect ratio of the CURRENT photograph (measured on load, reset per vehicle). The contained image is wrapped at exactly this ratio so
  // there are no bars to blend; until it loads a typical 3:2 is assumed (the layer is absolutely positioned, so nothing shifts).
  const [ratio, setRatio] = useState<{ key: string; value: number } | undefined>(undefined);
  const photoRatio = v && ratio?.key === v.key ? ratio.value : undefined;
  const multi = p.slideCount > 1;
  const showControls = multi && (p.showArrows || p.showDots || p.autoplay);
  const showcase = Boolean(p.shortcuts?.length);
  const detailId = v ? `kk-hero-detail-${v.key}` : undefined;
  const prevBtn = <button type="button" onClick={p.onPrev} className={showcase ? 'kk-hero__arrow kk-hero__arrow--prev' : 'kk-hero__ctl'} aria-label="Previous featured vehicle"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>;
  const nextBtn = <button type="button" onClick={p.onNext} className={showcase ? 'kk-hero__arrow kk-hero__arrow--next' : 'kk-hero__ctl'} aria-label="Next featured vehicle"><ChevronRight className="h-5 w-5" aria-hidden="true" /></button>;
  const controls = showControls ? (
    <div className="kk-hero__controls" role="group" aria-label="Featured vehicle controls">
      {showcase && <span className="kk-hero__count" aria-hidden="true">{p.slideIndex + 1} / {p.slideCount}</span>}
      {p.showArrows && !showcase && prevBtn}
      {p.autoplay && <button type="button" onClick={p.onTogglePause} aria-pressed={p.paused} className="kk-hero__ctl" aria-label={p.paused ? 'Resume automatic vehicle rotation' : 'Pause automatic vehicle rotation'}>{p.paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}</button>}
      {p.showDots && <div className="kk-hero__dots" data-many={p.slideCount > 5 ? 'true' : undefined} data-huge={p.slideCount > 12 ? 'true' : undefined} role="group" aria-label="Choose featured vehicle">{Array.from({ length: p.slideCount }).map((_, i) => <button key={i} type="button" onClick={() => p.onGo(i)} aria-label={`Show featured vehicle ${i + 1} of ${p.slideCount}`} aria-current={i === p.slideIndex ? 'true' : undefined} className="kk-hero__dot"><span /></button>)}</div>}
      {p.showArrows && !showcase && nextBtn}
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
        {showcase && (
          <div className="kk-hero__veil" aria-hidden="true" data-testid="hero-veil"><svg className="kk-hero__veil-svg" viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
            <defs>
              <linearGradient id="kk-veil-wide" x1="0" y1="0" x2="1" y2="1"><stop offset="0" className="kk-veil-s0" /><stop offset=".6" className="kk-veil-s1" /><stop offset="1" className="kk-veil-s2" /></linearGradient>
              <linearGradient id="kk-veil-tall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" className="kk-veil-s0" /><stop offset=".65" className="kk-veil-s1" /><stop offset="1" className="kk-veil-s2" /></linearGradient>
            </defs>
            <path className="kk-hero__veil-fill kk-hero__veil-fill--wide" d="M0 0H92C100 30 96 62 78 100H0Z" fill="url(#kk-veil-wide)" />
            <path className="kk-hero__veil-rim kk-hero__veil-rim--wide" d="M92 0C100 30 96 62 78 100" />
            <path className="kk-hero__veil-fill kk-hero__veil-fill--tall" d="M0 0H100V76C70 82 36 88 0 100Z" fill="url(#kk-veil-tall)" />
            <path className="kk-hero__veil-rim kk-hero__veil-rim--tall" d="M100 76C70 82 36 88 0 100" />
          </svg></div>
        )}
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

        {/* In the marketplace composition the stage is layout-transparent (display: contents) so the photo frame, the information panel
            and the controls each take their own grid area while still sharing one hover/focus region for pause-on-interaction. */}
        <div className="kk-hero__stage" data-testid="hero-stage" {...p.stageHandlers}>
          <div className="kk-hero__frame">
            {/* The vehicle's OWN photograph also fills the layer behind the contained image (blurred), so every vehicle keeps its own
                environment and the full-bleed layer never shows empty bars. Decorative only. */}
            {showcase && v && !v.broken && v.isPhoto && <div className="kk-hero__env" style={{ backgroundImage: cssUrl(v.imageSrc) }} aria-hidden="true" data-testid="hero-env" />}
            {v ? (
              <button type="button" onClick={p.onVehicleSelect} className="kk-hero__vehicle group" aria-label={v.ariaLabel} aria-describedby={p.showVehicleInfo && v.detail ? detailId : undefined} data-testid="hero-vehicle" data-illustrative={v.illustrative ? 'true' : undefined} key={v.key}>
                {v.broken ? (
                  <span className="kk-hero__broken" role="img" aria-label={`Photo of ${v.title} is unavailable`} data-testid="hero-desktop-image-fallback"><FallbackVisual /></span>
                ) : (
                  <picture style={photoRatio ? ({ ['--kk-ratio' as string]: String(photoRatio) } as React.CSSProperties) : undefined}>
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
                      onLoad={(e) => { const { naturalWidth: w, naturalHeight: h } = e.currentTarget; if (w > 0 && h > 0 && v) setRatio({ key: v.key, value: Math.min(3, Math.max(0.6, w / h)) }); }}
                      onError={p.onVehicleBroken}
                    />
                  </picture>
                )}
              </button>
            ) : (
              <div className="kk-hero__vehicle kk-hero__vehicle--empty" data-testid="hero-empty-visual"><FallbackVisual /></div>
            )}
            {!v && showcase && (
              <div className="kk-hero__promo" data-testid="hero-promo">
                <span className="kk-hero__promo-eyebrow"><Star aria-hidden="true" />{(p.promo ?? DEFAULT_PROMO).eyebrow ?? DEFAULT_PROMO.eyebrow}</span>
                <span className="kk-hero__promo-title">{(p.promo ?? DEFAULT_PROMO).title}</span>
                {(p.promo ?? DEFAULT_PROMO).body && <span className="kk-hero__promo-body">{(p.promo ?? DEFAULT_PROMO).body}</span>}
                <button type="button" className="kk-hero__panel-cta" onClick={p.promo?.onCta ?? p.onPrimary} data-testid="hero-promo-cta">{(p.promo ?? DEFAULT_PROMO).ctaLabel ?? DEFAULT_PROMO.ctaLabel}<ArrowRight aria-hidden="true" /></button>
              </div>
            )}
            {!v && p.emptyNote && <p className="kk-hero__empty-note" data-testid="hero-empty-note">{p.emptyNote}</p>}
            {showcase && v && <div className="kk-hero__scrim" aria-hidden="true" />}
            {showcase && showControls && p.showArrows && (<>{prevBtn}{nextBtn}</>)}
            {v && p.showVehicleInfo && (
              <div className="kk-hero__panel" data-testid="hero-caption">
                <span className="kk-hero__panel-text">
                  <span className="kk-hero__panel-eyebrow"><Star aria-hidden="true" />{v.eyebrow}</span>
                  <span className="kk-hero__panel-title">{v.title}</span>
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
          </div>

          {p.floating}
          {controls}
        </div>

        {showcase && (
          <nav className="kk-hero__shortcuts" aria-label="Marketplace shortcuts">
            {p.shortcuts!.map((item) => (
              <button key={item.label} type="button" onClick={item.onClick} aria-label={item.ariaLabel} className="kk-hero__shortcut">
                <span className="kk-hero__shortcut-icon" aria-hidden="true">{item.icon}</span>
                <span className="kk-hero__shortcut-label">{item.label}</span>
              </button>
            ))}
          </nav>
        )}
      </div>
      <p className="sr-only" aria-live={p.paused || !p.autoplay ? 'polite' : 'off'} aria-atomic="true">{v ? `Featured vehicle ${p.slideIndex + 1} of ${Math.max(1, p.slideCount)}: ${v.title}` : ''}</p>
    </section>
  );
}
