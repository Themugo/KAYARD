import React, { useEffect, useMemo, useState } from 'react';
import { getVisibleAdSlots, AdDisplayMode, AdSlot } from '../services/adApi';
import { adminAPI } from '../api/api';

/**
 * KAYARD's broadcast notice board. Content, ordering, colors, visibility and
 * animation behavior are persisted through the admin Ad Manager.
 */
const kenyaOnlyTickerCopy = (value?: string | null) => (value || '').replace(/East Africa/gi, 'Kenya');

/** Only allow same-site relative links and ordinary HTTP(S) destinations from CMS/admin content. */
export function safeTickerHref(value?: string | null): string | null {
  const candidate = String(value || '').trim();
  if (!candidate || candidate.startsWith('//') || /[\u0000-\u001f\u007f]/.test(candidate)) return null; // eslint-disable-line no-control-regex -- deliberately rejects control characters
  if (candidate.startsWith('/') && !candidate.startsWith('\\')) return candidate;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export const TopNoticeStrip: React.FC<{ supportCompact?: boolean }> = ({ supportCompact = false }) => {
  const [slots, setSlots] = useState<AdSlot[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [fadeIndex, setFadeIndex] = useState(0);
  const [fadeVisible, setFadeVisible] = useState(true);
  const [paused, setPaused] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches));
  const [heroTickerConfig, setHeroTickerConfig] = useState({ enabled: true, fallbackText: 'KAYARD.KE · Vehicle listings across Kenya · Live auctions · Transparent bidding · Eligible escrow services', backgroundColor: 'var(--kt-ocean)', textColor: '#FFFFFF', heightPx: 36, scrollSeconds: 34, direction: 'left' as 'left' | 'right', transition: 'scroll' as 'scroll' | 'fade' | 'pop' | 'slide' });

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const syncMotionPreference = () => setPaused(media.matches);
    media.addEventListener?.('change', syncMotionPreference);
    return () => media.removeEventListener?.('change', syncMotionPreference);
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([getVisibleAdSlots('top_ticker'), adminAPI.getPublicConfig()])
      .then(([adsResult, configResult]) => {
        if (cancelled) return;
        if (adsResult.status === 'fulfilled') setSlots(adsResult.value);
        if (configResult.status === 'fulfilled') {
          const cfg = (configResult.value as any)?.config || configResult.value || {};
          const hp = cfg?.heroPresentation || {};
          setHeroTickerConfig((prev) => ({
            ...prev,
            enabled: hp.tickerEnabled !== false,
            fallbackText: kenyaOnlyTickerCopy(hp.tickerFallbackText || prev.fallbackText),
            backgroundColor: hp.tickerBackgroundColor || prev.backgroundColor,
            textColor: hp.tickerTextColor || prev.textColor,
            heightPx: Math.max(28, Math.min(60, Number(hp.tickerHeightPx) || prev.heightPx)),
            scrollSeconds: Math.max(10, Math.min(90, Number(hp.tickerScrollSeconds) || prev.scrollSeconds)),
            direction: hp.tickerDirection === 'right' ? 'right' : 'left',
            transition: ['scroll', 'fade', 'pop', 'slide'].includes(hp.tickerTransition) ? hp.tickerTransition : 'scroll',
          }));
        }
      })
      .catch(() => { /* notice board must never block the main site */ })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  const mode: AdDisplayMode = useMemo(() => heroTickerConfig.transition === 'fade' || heroTickerConfig.transition === 'pop' || heroTickerConfig.transition === 'slide' ? 'fade' : (slots[0]?.displayMode || 'scroll'), [slots, heroTickerConfig.transition]);
  const activeFadeDuration = Math.max(1200, slots[0]?.fadeDurationMs || 4500);
  const scrollDuration = Math.max(10, slots[0]?.scrollDurationSeconds || 28);

  useEffect(() => {
    if (mode !== 'fade' || slots.length < 2 || paused) return;
    let swapTimer: number | undefined;
    const timer = window.setInterval(() => {
      setFadeVisible(false);
      swapTimer = window.setTimeout(() => {
        setFadeIndex((current) => (current + 1) % slots.length);
        setFadeVisible(true);
      }, 350);
    }, activeFadeDuration);
    return () => {
      window.clearInterval(timer);
      if (swapTimer !== undefined) window.clearTimeout(swapTimer);
    };
  }, [mode, activeFadeDuration, slots.length, paused]);

  useEffect(() => {
    if (fadeIndex >= slots.length) setFadeIndex(0);
  }, [fadeIndex, slots.length]);

  if (!heroTickerConfig.enabled) return null;

  // The support entry does not use a promotional fallback/marquee. Real
  // admin-published notices are preserved and displayed exactly once.
  if (supportCompact) {
    if (!loaded || slots.length === 0) return null;
    return <div role="region" aria-label="KAYARD.KE notices" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 px-4 py-1.5 text-xs" style={{backgroundColor:heroTickerConfig.backgroundColor,color:heroTickerConfig.textColor}}>
      {slots.map(slot => {
        const href = safeTickerHref(slot.buttonUrl);
        const copy = <><strong>{kenyaOnlyTickerCopy(slot.title)}</strong>{slot.tagline && <> — {kenyaOnlyTickerCopy(slot.tagline)}</>}{slot.buttonText && <> · {kenyaOnlyTickerCopy(slot.buttonText)}</>}</>;
        return href ? <a key={slot.id} href={href} className="underline underline-offset-2">{copy}</a> : <span key={slot.id}>{copy}</span>;
      })}
    </div>;
  }

  // Translate only historical built-in Slate Teal defaults. A deliberately
  // published custom notice colour remains authoritative.
  const classicTicker = ['#0a3340', '#073b46', '#073f46', 'var(--color-navy-900)', 'var(--kt-ocean)'].includes(String(heroTickerConfig.backgroundColor).trim().toLowerCase());
  const tickerBackground = classicTicker ? 'var(--kt-ocean)' : heroTickerConfig.backgroundColor;
  const pauseControl = (
    <button type="button" onClick={() => setPaused((value) => !value)} aria-pressed={paused} aria-label={paused ? 'Resume KAYARD.KE notices' : 'Pause KAYARD.KE notices'}
      className="absolute right-1 top-1 z-10 rounded border border-white/15 bg-[#073F46] px-2 py-1 text-[10px] font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
      {paused ? 'Resume notices' : 'Pause notices'}
    </button>
  );

  if (!loaded || slots.length === 0) {
    const fallback = heroTickerConfig.fallbackText.split(' · ').filter(Boolean);
    return (
      <div className="kayard-top-ticker w-full overflow-hidden border-b border-white/10 relative" data-classic-teal={classicTicker || undefined} style={{ height: heroTickerConfig.heightPx, backgroundColor: tickerBackground, ['--kayard-ticker-height' as any]: `${heroTickerConfig.heightPx}px` }} role="region" aria-label="KAYARD.KE notices">
        {pauseControl}
        <div className="flex min-w-0 h-full animate-marquee whitespace-nowrap pr-28" style={{ animationDuration: `${heroTickerConfig.scrollSeconds}s`, animationDirection: heroTickerConfig.direction === 'right' ? 'reverse' : 'normal', animationPlayState: paused ? 'paused' : 'running' }}>
          {[0, 1].map((copy) => (
            <div key={`fallback-track-${copy}`} className="flex h-full min-w-full shrink-0 items-center justify-around" aria-hidden={copy === 1 ? true : undefined}>
              {fallback.map((item, index) => (
                <span key={`${item}-${index}`} className="flex shrink-0 items-center gap-6 px-5 py-2 text-[11px] sm:text-xs font-semibold tracking-[0.01em]" style={{ color: heroTickerConfig.textColor }}>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#13B8A6]" aria-hidden="true" />
                  {item}
                  <span className="text-white/25" aria-hidden="true">|</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const renderSlot = (slot: AdSlot, extraClass = '') => {
    const content = (
      <span className={`flex items-center justify-center gap-2 px-5 sm:px-8 py-2 text-[11px] sm:text-xs font-semibold tracking-[0.01em] ${extraClass}`}>
        <span className="font-bold">{kenyaOnlyTickerCopy(slot.title)}</span>
        {slot.tagline && <span className="opacity-80 font-normal">— {kenyaOnlyTickerCopy(slot.tagline)}</span>}
        {slot.priceTag && <span className="font-bold">{kenyaOnlyTickerCopy(slot.priceTag)}</span>}
        {slot.buttonText && <span className="font-bold underline underline-offset-2">{kenyaOnlyTickerCopy(slot.buttonText)}</span>}
      </span>
    );

    const safeHref = safeTickerHref(slot.buttonUrl);
    return safeHref ? (
      <a href={safeHref} className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-white" aria-label={kenyaOnlyTickerCopy(slot.title)}>{content}</a>
    ) : content;
  };

  if (mode === 'fade') {
    const slot = slots[fadeIndex];
    return (
      <div
        className="kayard-top-ticker w-full overflow-hidden border-b border-white/10 relative" data-classic-teal={classicTicker || undefined} style={{ height: heroTickerConfig.heightPx, backgroundColor: tickerBackground, ['--kayard-ticker-height' as any]: `${heroTickerConfig.heightPx}px` }}
        role="region"
        aria-label="KAYARD.KE notices"
        aria-live={paused ? 'off' : 'polite'}
      >
        {pauseControl}
        <div
          className={`h-full flex items-center justify-center transition-all duration-700 ease-in-out ${heroTickerConfig.transition === 'pop' ? (fadeVisible ? 'scale-100' : 'scale-95') : ''} ${heroTickerConfig.transition === 'slide' ? (fadeVisible ? 'translate-y-0' : 'translate-y-2') : ''}`}
          key={slot.id}
          style={{
            opacity: (fadeVisible ? 1 : 0) * (slot.opacity / 100),
            backgroundColor: slot.backgroundColor || '#0A3340',
            color: slot.textColor || '#FFFFFF',
          }}
        >
          {renderSlot(slot)}
        </div>
      </div>
    );
  }

  return (
    <div
      className="kayard-top-ticker w-full overflow-hidden border-b border-white/10 relative" data-classic-teal={classicTicker || undefined} style={{ height: heroTickerConfig.heightPx, backgroundColor: tickerBackground, ['--kayard-ticker-height' as any]: `${heroTickerConfig.heightPx}px` }}
      role="region"
      aria-label="KAYARD.KE notices"
    >
      {pauseControl}
      <div
        className="flex min-w-0 h-full animate-marquee whitespace-nowrap pr-28"
        style={{ animationDuration: `${Math.max(10, heroTickerConfig.scrollSeconds || scrollDuration)}s`, animationDirection: heroTickerConfig.direction === 'right' ? 'reverse' : 'normal', animationPlayState: paused ? 'paused' : 'running', transform: heroTickerConfig.transition === 'slide' ? 'translateZ(0)' : undefined }}
      >
        {[0, 1].map((copy) => (
          <div key={`ad-track-${copy}`} className="flex h-full min-w-full shrink-0 items-center justify-around" aria-hidden={copy === 1 ? true : undefined} inert={copy === 1}>
            {slots.map((slot) => (
              <span key={`${slot.id}-${copy}`} style={{ backgroundColor: slot.backgroundColor || '#0A3340', color: slot.textColor || '#FFFFFF', opacity: slot.opacity / 100 }}>
                {renderSlot(slot)}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

export default TopNoticeStrip;
