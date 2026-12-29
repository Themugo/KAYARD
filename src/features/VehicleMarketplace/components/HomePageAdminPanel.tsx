import React, { useState } from 'react';
import { formatListingPrice } from '../../../utils/listingPrice';
import { HERO_NUMERIC_LIMITS, isSafeHeroImageUrl, sanitizeHeroPresentation } from '../utils/heroPresentationSafety';
import { X, Settings, RotateCcw, Eye, EyeOff, ShieldAlert, History, LayoutGrid, List, PanelLeftOpen, CarFront } from 'lucide-react';
import { HomePageConfig, ACCENT_THEME_OPTIONS, sanitizePriceSteps, sanitizeYearFrom } from '../hooks/useHomePageConfig';
import {
  EscrowRulesConfig,
  SellerEscrowRequirement,
  readEscrowRulesConfig,
  writeEscrowRulesConfig,
} from '../../Admin/hooks/escrowRulesConfig';
import { readLogEntries } from '../../Admin/hooks/adminAuditLog';
import type { Vehicle } from '../../../types';
import type { HeroPresentationConfig, HeroFloatingCard, HeroShowcaseVehicle } from '../types/heroPresentation';
import { normalizeHeroExtras } from '../types/heroPresentation';

interface HomePageAdminPanelProps {
  config: HomePageConfig;
  onUpdate: (updater: (prev: HomePageConfig) => HomePageConfig) => void;
  onReset: () => void;
  onClose: () => void;
  /** The signed-in admin's identity, used only to attribute escrow-rule
   * changes in the immutable audit log - not stored or modified by
   * this panel otherwise. */
  adminUser: { id: string; name: string };
  featuredVehicles: Vehicle[];
  campaignVehicles?: Vehicle[];
  heroFeaturedMode: 'all' | 'selected';
  heroFeaturedIds: string[];
  heroPresentation: HeroPresentationConfig;
  heroCardContent: Record<string, { eyebrow?: string; message?: string; detail?: string; ctaLabel?: string; ctaLink?: string; heroImage?: string; displaySeconds?: number }>;
  onSaveHeroVehicleSelection: (mode: 'all' | 'selected', ids: string[]) => Promise<void>;
  onSaveHeroPresentation: (presentation: HeroPresentationConfig, cardContent: Record<string, { eyebrow?: string; message?: string; detail?: string; ctaLabel?: string; ctaLink?: string; heroImage?: string; displaySeconds?: number }>) => Promise<void>;
}

const SECTION_LABELS: Record<keyof HomePageConfig['sectionVisibility'], string> = {
  searchTrustCard: 'Hero & Search Discovery',
  featuredPicks: 'Additional Featured Vehicles (local preview default)',
  savedSearchesAndInventoryHeader: 'Saved Searches, Inventory Count & Sort Controls',
  sponsorCardsInGrid: 'Sponsor/Partner Cards in Grid',
  recentlyViewed: 'Recently Viewed Carousel',
};

const REQUIREMENT_OPTIONS: { value: SellerEscrowRequirement; label: string }[] = [
  { value: 'mandatory', label: 'Mandatory' },
  { value: 'optional', label: 'Optional (seller opts in)' },
  { value: 'disabled', label: 'Disabled' },
];

/**
 * Admin-only panel for customizing the home page's existing sections,
 * text, and accent color. Not a general page builder - see
 * useHomePageConfig.ts's own top comment for the scope reasoning. Every
 * control here maps to a real, working piece of HomePageConfig; nothing
 * in this panel is decorative or non-functional.
 */
function formatAdminPrice(value: number) {
  return formatListingPrice(value);
}

export const HomePageAdminPanel: React.FC<HomePageAdminPanelProps> = ({
  config, onUpdate, onReset, onClose, adminUser, featuredVehicles, campaignVehicles = [], heroFeaturedMode, heroFeaturedIds, heroPresentation, heroCardContent, onSaveHeroVehicleSelection, onSaveHeroPresentation
}) => {
  // Escrow rules have their own separate config/storage/audit-log
  // mechanism from HomePageConfig (readEscrowRulesConfig/
  // writeEscrowRulesConfig in escrowRulesConfig.ts) since
  // isEscrowApplicable() - a plain function called from many places,
  // not just the home page - reads it directly, independent of
  // whatever page happens to host this settings UI. Loaded into local
  // state here (not lifted into HomePageConfig) since it's genuinely a
  // different, cross-cutting business-rule config, not a home-page
  // display setting.
  const [escrowConfig, setEscrowConfig] = useState<EscrowRulesConfig>(readEscrowRulesConfig);
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [heroMode, setHeroMode] = useState<'all' | 'selected'>(heroFeaturedMode);
  const [heroIds, setHeroIds] = useState<string[]>(heroFeaturedIds);
  const [savingHeroSelection, setSavingHeroSelection] = useState(false);
  const [heroLayout, setHeroLayout] = useState(heroPresentation);
  const [heroCopy, setHeroCopy] = useState(heroCardContent);
  const editorialVehicles = [...new Map([...campaignVehicles, ...featuredVehicles].map(vehicle => [vehicle.id, vehicle])).values()];
  const timingVehicles = campaignVehicles.length ? campaignVehicles : heroMode === 'selected' ? featuredVehicles.filter(v => heroIds.includes(v.id)) : featuredVehicles;
  const [heroCopyVehicleId, setHeroCopyVehicleId] = useState<string>(campaignVehicles[0]?.id || heroFeaturedIds[0] || featuredVehicles[0]?.id || '');
  const [savingHeroPresentation, setSavingHeroPresentation] = useState(false);

  const toggleHeroVehicle = (id: string) => {
    setHeroIds((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]);
  };

  const moveHeroVehicle = (id: string, offset: number) => {
    setHeroIds(prev => {
      const from = prev.indexOf(id), to = from + offset;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };

  const saveHeroSelection = async () => {
    setSavingHeroSelection(true);
    try {
      await onSaveHeroVehicleSelection(heroMode, heroIds);
    } finally {
      setSavingHeroSelection(false);
    }
  };

  const saveHeroPresentation = async () => {
    setSavingHeroPresentation(true);
    try {
      const clamped: HeroPresentationConfig = {
        ...heroLayout,
        showFeaturedRail: heroLayout.showFeaturedRail ?? config.sectionVisibility.featuredPicks,
        stageHeightPct: Math.max(70, Math.min(120, Number(heroLayout.stageHeightPct) || 100)),
        stageMaxWidthPct: Math.max(90, Math.min(100, Number(heroLayout.stageMaxWidthPct) || 100)),
        cardScalePct: 100,
        cardWidthPct: Math.max(28, Math.min(50, Number(heroLayout.cardWidthPct) || 38)),
        cardOffsetXPct: Math.max(-10, Math.min(10, Number(heroLayout.cardOffsetXPct) || 0)),
        cardOffsetYPct: Math.max(-10, Math.min(10, Number(heroLayout.cardOffsetYPct) || 0)),
        cardBgOpacityPct: Math.max(70, Math.min(100, Number(heroLayout.cardBgOpacityPct) || 95)),
        cardBlurPx: Math.max(0, Math.min(40, (Number.isFinite(Number(heroLayout.cardBlurPx)) ? Number(heroLayout.cardBlurPx) : 18))),
        backgroundPositionX: Math.max(0, Math.min(100, Number(heroLayout.backgroundPositionX) || 50)),
        backgroundPositionY: Math.max(0, Math.min(100, Number(heroLayout.backgroundPositionY) || 50)),
        backgroundScalePct: Math.max(100, Math.min(130, Number(heroLayout.backgroundScalePct) || 100)),
        overlayOpacityPct: Math.max(0, Math.min(60, (Number.isFinite(Number(heroLayout.overlayOpacityPct)) ? Number(heroLayout.overlayOpacityPct) : 8))),
        secondaryOverlayOpacityPct: Math.max(0, Math.min(60, (Number.isFinite(Number(heroLayout.secondaryOverlayOpacityPct)) ? Number(heroLayout.secondaryOverlayOpacityPct) : 10))),
        leftOffsetPct: Math.max(0, Math.min(30, Number(heroLayout.leftOffsetPct) || 0)),
        rightOffsetPct: Math.max(0, Math.min(30, Number(heroLayout.rightOffsetPct) || 0)),
        leftVehicleNudgePct: Math.max(0, Math.min(40, (Number.isFinite(Number(heroLayout.leftVehicleNudgePct)) ? Number(heroLayout.leftVehicleNudgePct) : 28))),
        rightVehicleNudgePct: Math.max(0, Math.min(40, (Number.isFinite(Number(heroLayout.rightVehicleNudgePct)) ? Number(heroLayout.rightVehicleNudgePct) : 28))),
        vehicleScalePct: Math.max(75, Math.min(125, Number(heroLayout.vehicleScalePct) || 100)),
        vehicleTopPct: Math.max(35, Math.min(65, Number(heroLayout.vehicleTopPct) || 50)),
        vehicleWidthPct: Math.max(32, Math.min(48, Number(heroLayout.vehicleWidthPct) || 43)),
        tickerEnabled: heroLayout.tickerEnabled !== false,
        ...normalizeHeroExtras(heroLayout),
        tickerBackgroundColor: heroLayout.tickerBackgroundColor || '#0A3340', tickerTextColor: heroLayout.tickerTextColor || '#FFFFFF', tickerHeightPx: Math.max(28, Math.min(60, Number(heroLayout.tickerHeightPx) || 36)), tickerScrollSeconds: Math.max(10, Math.min(90, Number(heroLayout.tickerScrollSeconds) || 34)), tickerDirection: heroLayout.tickerDirection || 'left', tickerTransition: heroLayout.tickerTransition || 'scroll',
        vehicleSource: heroLayout.vehicleSource === 'selected' ? 'selected' : 'featured',
        showcaseFallbackEnabled: false,
        showcaseVehicles: Array.isArray(heroLayout.showcaseVehicles) ? heroLayout.showcaseVehicles.slice(0, 6) : [],
        floatingCards: Array.isArray(heroLayout.floatingCards) ? heroLayout.floatingCards.slice(0, 8) : [],
      };
      const safeLayout = sanitizeHeroPresentation(clamped);
      await onSaveHeroPresentation(safeLayout, heroCopy);
      setHeroLayout(safeLayout);
    } finally {
      setSavingHeroPresentation(false);
    }
  };

  const activeCopy = heroCopyVehicleId ? (heroCopy[heroCopyVehicleId] || {}) : {};
  const updateActiveCopy = (field: 'eyebrow' | 'message' | 'detail' | 'ctaLabel' | 'ctaLink' | 'heroImage', value: string) => {
    if (!heroCopyVehicleId) return;
    setHeroCopy((prev) => ({ ...prev, [heroCopyVehicleId]: { ...(prev[heroCopyVehicleId] || {}), [field]: value } }));
  };

  const updateShowcaseVehicle = (index: number, patch: Partial<HeroShowcaseVehicle>) => {
    setHeroLayout((prev) => ({ ...prev, showcaseVehicles: prev.showcaseVehicles.map((item, i) => i === index ? { ...item, ...patch } : item) }));
  };
  const addFloatingCard = () => {
    const next: HeroFloatingCard = { id: `floating-${Date.now()}`, enabled: true, eyebrow: 'KAYARD.KE', title: 'Your message here', body: 'Add a short commercial message.', leftPct: 5, topPct: 12, widthPct: 18, backgroundColor: 'rgba(7,31,42,.78)', textColor: '#FFFFFF', borderColor: 'rgba(255,255,255,.18)', opacityPct: 100, blurPx: 12 };
    setHeroLayout((prev) => ({ ...prev, floatingCards: [...prev.floatingCards, next] }));
  };
  const updateFloatingCard = (id: string, patch: Partial<HeroFloatingCard>) => {
    setHeroLayout((prev) => ({ ...prev, floatingCards: prev.floatingCards.map((card) => card.id === id ? { ...card, ...patch } : card) }));
  };
  const removeFloatingCard = (id: string) => {
    setHeroLayout((prev) => ({ ...prev, floatingCards: prev.floatingCards.filter((card) => card.id !== id) }));
  };

  const updateEscrowConfig = (next: EscrowRulesConfig) => {
    writeEscrowRulesConfig(next, adminUser); // also appends the immutable audit log entry
    setEscrowConfig(next);
  };

  const toggleSection = (key: keyof HomePageConfig['sectionVisibility']) => {
    onUpdate((prev) => ({
      ...prev,
      sectionVisibility: { ...prev.sectionVisibility, [key]: !prev.sectionVisibility[key] },
    }));
  };

  const updatePillarText = (
    pillar: keyof HomePageConfig['trustPillars'],
    field: 'heading' | 'subtext',
    value: string
  ) => {
    onUpdate((prev) => ({
      ...prev,
      trustPillars: {
        ...prev.trustPillars,
        [pillar]: { ...prev.trustPillars[pillar], [field]: value },
      },
    }));
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#0A3340]/40" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-xl border border-[#D7E7E4] w-full max-w-lg max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 border-b border-[#D7E7E4] sticky top-0 bg-white rounded-t-2xl">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#0A3340]" />
            <h2 className="text-sm font-black text-[#0A3340]">Customize Home Page (Admin)</h2>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[#EEF7F5] text-[#4B5D6E]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-5 text-xs">
          {/* Section visibility */}
          <div className="space-y-2">
            <h3 className="font-bold text-[#12576D] uppercase text-[10px] tracking-wide">Sections</h3>
            {(Object.keys(SECTION_LABELS) as (keyof HomePageConfig['sectionVisibility'])[]).filter(key => key !== 'featuredPicks').map((key) => (
              <button
                key={key}
                onClick={() => toggleSection(key)}
                className="w-full flex items-center justify-between p-2.5 rounded-xl border border-[#D7E7E4] hover:border-[#BDE5DE] transition-colors"
              >
                <span className="font-semibold text-[#12576D]">{SECTION_LABELS[key]}</span>
                {config.sectionVisibility[key] ? (
                  <Eye className="w-4 h-4 text-emerald-600" />
                ) : (
                  <EyeOff className="w-4 h-4 text-[#94A3B8]" />
                )}
              </button>
            ))}
          </div>

          {/* Accent color */}
          <div className="space-y-2">
            <h3 className="font-bold text-[#12576D] uppercase text-[10px] tracking-wide">Accent Color</h3>
            <div className="flex gap-2">
              {ACCENT_THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => onUpdate((prev) => ({ ...prev, accentTheme: opt.id }))}
                  className={`flex-1 flex flex-col items-center gap-1.5 p-2.5 rounded-xl border transition-all ${
                    config.accentTheme === opt.id ? 'border-[#176B87] bg-[#DDF4F0]' : 'border-[#D7E7E4]'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full border border-[#12576D]/10" style={{ backgroundColor: opt.swatch }} />
                  <span className="font-semibold text-[#64748B] text-[10px]">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Hero featured vehicle selection - uses real promoted listings only. */}
          <div className="space-y-3 rounded-2xl border border-[#B8D9D6] bg-[#F6FAF9] p-3.5">
            <div className="flex items-start gap-2">
              <CarFront className="mt-0.5 h-4 w-4 text-[#176B87] shrink-0" />
              <div>
                <h3 className="font-bold text-[#0A3340] uppercase text-[10px] tracking-wide">Hero Featured Vehicles</h3>
                <p className="text-[11px] leading-relaxed text-[#64748B] mt-1">Scheduled campaigns take precedence. Select the promoted fallback vehicles here; manage campaign timing and ordering in Featured Vehicles.</p>
              </div>
            </div>

            {campaignVehicles.length > 0 && <div className="rounded-xl border border-[#B8D9D6] bg-white p-2.5">
              <p className="text-xs font-bold">Active campaign order</p>
              <ol className="mt-1 space-y-1 text-[11px]">{campaignVehicles.map((v,i) => <li key={v.id}>{i+1}. {v.year} {v.make} {v.model}</li>)}</ol>
              <a href="/admin/featured-vehicles" className="mt-2 inline-block text-xs font-bold text-[#176B87] underline">Manage featured campaigns</a>
            </div>}
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setHeroMode('all')} className={`rounded-xl border p-2.5 text-left ${heroMode === 'all' ? 'border-[#176B87] bg-white text-[#12576D]' : 'border-[#D7E7E4] bg-white text-[#64748B]'}`}>
                <span className="block text-xs font-black">All featured</span>
                <span className="block text-[10px] mt-0.5 text-[#94A3B8]">Auto-use every promoted car</span>
              </button>
              <button type="button" onClick={() => setHeroMode('selected')} className={`rounded-xl border p-2.5 text-left ${heroMode === 'selected' ? 'border-[#176B87] bg-white text-[#12576D]' : 'border-[#D7E7E4] bg-white text-[#64748B]'}`}>
                <span className="block text-xs font-black">Selective</span>
                <span className="block text-[10px] mt-0.5 text-[#94A3B8]">Choose exact hero cars</span>
              </button>
            </div>

            {heroMode === 'selected' && (
              <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-[#D7E7E4] bg-white p-2">
                {featuredVehicles.length === 0 ? (
                  <p className="p-3 text-[11px] text-[#64748B]">No promoted vehicles are currently available.</p>
                ) : featuredVehicles.map((vehicle) => (
                  <label key={vehicle.id} className="flex cursor-pointer items-center gap-2 rounded-lg p-2 hover:bg-[#F6FAF9]">
                    <input type="checkbox" checked={heroIds.includes(vehicle.id)} onChange={() => toggleHeroVehicle(vehicle.id)} className="accent-[#176B87]" />
                    <img src={vehicle.images?.[0]} alt="" className="h-9 w-12 rounded-md object-cover bg-[#EEF7F5]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-bold text-[#0A3340]">{vehicle.year} {vehicle.make} {vehicle.model}</span>
                      <span className="block truncate text-[10px] text-[#94A3B8]">{vehicle.location || 'Location not specified'} · {formatAdminPrice(vehicle.price)}</span>
                    </span>
                  </label>
                ))}
              </div>
            )}

            {heroMode === 'selected' && heroIds.length > 0 && (
              <div className="space-y-1 rounded-xl border border-[#D7E7E4] bg-white p-2.5">
                <h4 className="text-[11px] font-bold text-[#0A3340]">Selected order (promoted fallback)</h4>
                {heroIds.map((id, index) => {
                  const vehicle = featuredVehicles.find(v => v.id === id);
                  const name = vehicle ? [vehicle.year, vehicle.make, vehicle.model].join(' ') : 'Unavailable selection';
                  return <div key={id} className="flex items-center gap-2 text-[11px]">
                    <span className="min-w-0 flex-1 truncate">{index + 1}. {name}</span>
                    <button type="button" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => moveHeroVehicle(id, -1)} className="rounded border px-2 py-1 disabled:opacity-40">↑</button>
                    <button type="button" aria-label={`Move ${name} down`} disabled={index === heroIds.length - 1} onClick={() => moveHeroVehicle(id, 1)} className="rounded border px-2 py-1 disabled:opacity-40">↓</button>
                  </div>;
                })}
              </div>
            )}

            <div className="space-y-1.5 rounded-xl border border-[#D7E7E4] bg-white p-2.5" data-testid="hero-per-car-timing">
              <div className="text-[10px] font-black uppercase tracking-wide text-[#176B87]">Screen time per car (seconds)</div>
              <p className="text-[10px] leading-relaxed text-[#64748B]">Each car stays on the hero for its own time. Leave a box empty to use the default ({heroLayout.rotationSeconds > 0 ? `${heroLayout.rotationSeconds}s` : '6.5s'}). Saved with “Save hero presentation” below. Rotation only runs when automatic rotation is on and two or more cars are shown.</p>
              {timingVehicles.map((vehicle) => (
                <label key={vehicle.id} className="flex items-center gap-2 rounded-lg bg-[#F6FAF9] p-1.5">
                  <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-[#0A3340]">{vehicle.year} {vehicle.make} {vehicle.model}</span>
                  <input
                    type="number" min={3} max={60} step={0.5} inputMode="decimal"
                    aria-label={`Screen time in seconds for ${vehicle.year} ${vehicle.make} ${vehicle.model}`}
                    data-testid={`hero-seconds-${vehicle.id}`}
                    placeholder="default"
                    value={heroCopy[vehicle.id]?.displaySeconds ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setHeroCopy((prev) => ({ ...prev, [vehicle.id]: { ...(prev[vehicle.id] || {}), displaySeconds: raw === '' ? undefined : Math.max(3, Math.min(60, Number(raw) || 3)) } }));
                    }}
                    className="w-20 rounded-md border border-[#D7E7E4] bg-white px-2 py-1 text-xs font-bold"
                  />
                </label>
              ))}
            </div>

            <button type="button" disabled={savingHeroSelection || (heroMode === 'selected' && heroIds.length === 0)} onClick={() => void saveHeroSelection()} className="w-full rounded-xl bg-[#176B87] px-3 py-2.5 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-50">
              {savingHeroSelection ? 'Saving hero selection…' : 'Save hero vehicle selection'}
            </button>
          </div>

          {/* Unified hero composition controls: backend-persisted through platform_config. */}
          <div className="space-y-3 rounded-2xl border border-[#B8D9D6] bg-[#F6FAF9] p-3.5">
            <div>
              <h3 className="font-bold text-[#0A3340] uppercase text-[10px] tracking-wide">Hero Composition & Commercial Card</h3>
              <p className="text-[11px] leading-relaxed text-[#64748B] mt-1">The redesigned KAYARD.KE hero uses one responsive layout, so size and position controls marked “legacy – inactive” are kept only for saved-configuration compatibility. Active controls: hero copy and CTAs, vehicle source and selection, hero photo choice, rotation, arrows/dots, background image, button colours and the vehicle info chip.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                ['stageHeightPct','Hero stage minimum height (legacy – inactive)','70–120% (the stage always grows to fit its content)'],
                ['cardWidthPct','Center card width (legacy – inactive)','28–50%'],
                ['leftOffsetPct','Left vehicle outward (legacy – inactive)','0–30%'],
                ['rightOffsetPct','Right vehicle outward (legacy – inactive)','0–30%'],
              ].map(([key,label,hint]) => (
                <label key={key} className="rounded-xl border border-[#D7E7E4] bg-white p-2.5">
                  <span className="block text-[9px] font-black uppercase tracking-wide text-[#64748B]">{label}</span>
                  <input type="number" min={HERO_NUMERIC_LIMITS[key]?.[0] ?? 0} max={HERO_NUMERIC_LIMITS[key]?.[1] ?? 30} value={(heroLayout as any)[key]} onChange={(e) => setHeroLayout((prev) => ({ ...prev, [key]: Number(e.target.value) }))} className="mt-1 w-full rounded-lg border border-[#D7E7E4] px-2.5 py-2 text-xs font-bold text-[#0A3340]" />
                  <span className="mt-1 block text-[9px] text-[#94A3B8]">{hint}</span>
                </label>
              ))}
            </div>
            <label className="flex items-center justify-between rounded-xl border border-[#D7E7E4] bg-white p-3">
              <span><span className="block text-xs font-bold text-[#0A3340]">Broadcast ticker</span><span className="block text-[10px] text-[#94A3B8]">Keep the dark TV-style notice strip above navigation.</span></span>
              <input type="checkbox" checked={heroLayout.tickerEnabled} onChange={(e) => setHeroLayout((prev) => ({ ...prev, tickerEnabled: e.target.checked }))} className="accent-[#176B87] h-4 w-4" />
            </label>

            <div className="rounded-xl border border-[#B8D9D6] bg-[#F6FAF9] p-3 space-y-3">
              <div><div className="text-[10px] font-black uppercase tracking-wide text-[#176B87]">Hero Marketing System</div><div className="text-[10px] text-[#64748B] mt-1">Control the visual system here. No code changes are required for future campaigns.</div></div>
              <label className="block"><span className="block text-[9px] font-bold uppercase text-[#64748B] mb-1">Vehicle source</span><select value={heroLayout.vehicleSource === 'showcase' ? 'featured' : heroLayout.vehicleSource} onChange={(e) => setHeroLayout((p) => ({ ...p, vehicleSource: e.target.value as HeroPresentationConfig['vehicleSource'] }))} className="w-full rounded-lg border border-[#D7E7E4] px-2.5 py-2 text-xs font-bold"><option value="featured">Featured listings (all)</option><option value="selected">Selected featured listings</option></select></label>
              <p className="text-[10px] leading-relaxed text-[#64748B]">The homepage displays actual eligible featured listings only. If no listings are available, it shows the existing empty state. Historical showcase artwork is retained below for reference but no longer substitutes for real vehicles.</p>
              <div className="grid grid-cols-2 gap-2">
                {([['stageMaxWidthPct','Hero width (legacy – inactive)','90–100'],['cardWidthPct','Card width (legacy – inactive)','28–50'],['vehicleScalePct','Vehicle scale (legacy – inactive)','75–125'],['leftVehicleNudgePct','Left car outward (legacy – inactive)','0–40'],['rightVehicleNudgePct','Right car outward (legacy – inactive)','0–40'],['vehicleTopPct','Vehicle vertical (legacy – inactive)','35–65'],['vehicleWidthPct','Vehicle stage width (legacy – inactive)','32–48'],['backgroundScalePct','Background scale','100–130'],['backgroundPositionX','Background X','0–100'],['backgroundPositionY','Background Y','0–100'],['cardOffsetXPct','Card X offset (legacy – inactive)','-10–10'],['cardOffsetYPct','Card Y offset (legacy – inactive)','-10–10'],['cardBgOpacityPct','Card opacity (legacy – inactive)','70–100'],['cardBlurPx','Card blur (legacy – inactive)','0–40']] as const).map(([key,label,hint]) => <label key={key} className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">{label}</span><input type="number" value={Number((heroLayout as any)[key])} onChange={(e) => setHeroLayout((p) => ({ ...p, [key]: Number(e.target.value) }))} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-xs font-bold" /><span className="block text-[8px] text-[#94A3B8] mt-0.5">{hint}</span></label>)}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Custom hero background (optional)</span><input value={heroLayout.backgroundUrl} onChange={(e) => setHeroLayout((p) => ({ ...p, backgroundUrl: e.target.value }))} placeholder="Leave empty for the KAYARD.KE showroom" aria-describedby="hero-bg-hint" aria-invalid={heroLayout.backgroundUrl !== '' && !isSafeHeroImageUrl(heroLayout.backgroundUrl)} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px]" /><span id="hero-bg-hint" className={`mt-1 block text-[9px] ${heroLayout.backgroundUrl !== '' && !isSafeHeroImageUrl(heroLayout.backgroundUrl) ? 'text-[#B42318]' : 'text-[#64748B]'}`}>{heroLayout.backgroundUrl !== '' && !isSafeHeroImageUrl(heroLayout.backgroundUrl) ? 'Not allowed: use an app image path such as /hero/name.webp or an https image URL. It will be ignored when saved.' : 'Empty = the approved KAYARD.KE showroom. Only app image paths or https URLs are accepted.'}</span></label>
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Ticker fallback text</span><input value={heroLayout.tickerFallbackText} onChange={(e) => setHeroLayout((p) => ({ ...p, tickerFallbackText: e.target.value }))} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px]" /></label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Ticker background</span><input type="color" value={heroLayout.tickerBackgroundColor} onChange={(e) => setHeroLayout((p) => ({ ...p, tickerBackgroundColor: e.target.value }))} className="mt-1 h-8 w-full rounded-md border border-[#D7E7E4]" /></label>
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Ticker text</span><input type="color" value={heroLayout.tickerTextColor} onChange={(e) => setHeroLayout((p) => ({ ...p, tickerTextColor: e.target.value }))} className="mt-1 h-8 w-full rounded-md border border-[#D7E7E4]" /></label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([['primaryButtonColor','Primary button'],['secondaryButtonBorderColor','Secondary button border'],['cardTextColor','Hero card text'],['secondaryOverlayColor','Secondary overlay']] as const).map(([key,label]) => <label key={key} className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">{label}</span><input type="color" value={/^#[0-9a-fA-F]{6}$/.test(String(heroLayout[key])) ? String(heroLayout[key]) : '#0a3340'} onChange={(e) => setHeroLayout((p) => ({ ...p, [key]: e.target.value }))} className="mt-1 h-8 w-full rounded-md border border-[#D7E7E4]" /></label>)}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Ticker movement</span><select value={heroLayout.tickerDirection || 'left'} onChange={(e) => setHeroLayout((p) => ({ ...p, tickerDirection: e.target.value as HeroPresentationConfig['tickerDirection'] }))} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-xs font-bold"><option value="left">Left to right screen flow (marquee left)</option><option value="right">Right to left screen flow (marquee right)</option></select></label>
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Ticker transition</span><select value={heroLayout.tickerTransition || 'scroll'} onChange={(e) => setHeroLayout((p) => ({ ...p, tickerTransition: e.target.value as HeroPresentationConfig['tickerTransition'] }))} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-xs font-bold"><option value="scroll">Continuous ticker</option><option value="fade">Fade between messages</option><option value="pop">Fade + pop</option><option value="slide">Slide between messages</option></select></label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Ticker height</span><input type="number" min={28} max={60} value={heroLayout.tickerHeightPx} onChange={(e) => setHeroLayout((p) => ({ ...p, tickerHeightPx: Number(e.target.value) }))} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-xs font-bold" /></label>
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Ticker speed (sec)</span><input type="number" min={10} max={90} value={heroLayout.tickerScrollSeconds} onChange={(e) => setHeroLayout((p) => ({ ...p, tickerScrollSeconds: Number(e.target.value) }))} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-xs font-bold" /></label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Overlay color</span><input type="color" value={heroLayout.overlayColor} onChange={(e) => setHeroLayout((p) => ({ ...p, overlayColor: e.target.value }))} className="mt-1 h-8 w-full rounded-md border border-[#D7E7E4]" /></label>
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Card border</span><input type="color" value={heroLayout.cardBorderColor} onChange={(e) => setHeroLayout((p) => ({ ...p, cardBorderColor: e.target.value }))} className="mt-1 h-8 w-full rounded-md border border-[#D7E7E4]" /></label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([['showVehicleInfoCards','Vehicle info cards'],['showFeaturedRail','Additional featured vehicles'],['showVehicleLabels','Vehicle labels'],['arrowEnabled','Navigation arrows'],['dotsEnabled','Rotation dots']] as const).map(([key,label]) => <label key={key} className="flex items-center justify-between rounded-lg border border-[#D7E7E4] bg-white p-2.5"><span className="text-[10px] font-bold text-[#64748B]">{label}</span><input type="checkbox" checked={key === 'showFeaturedRail' ? (heroLayout.showFeaturedRail ?? config.sectionVisibility.featuredPicks) : Boolean((heroLayout as any)[key])} onChange={(e) => setHeroLayout((p) => ({ ...p, [key]: e.target.checked }))} className="accent-[#176B87]" /></label>)}
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#D7E7E4] bg-[#F3FBF9] p-2" data-testid="hero-rotation-controls">
                <label className="flex items-center justify-between rounded-lg border border-[#D7E7E4] bg-white p-2.5"><span className="text-[10px] font-bold text-[#64748B]">Automatic rotation enabled (keeps the duration and all campaigns)</span><input type="checkbox" data-testid="hero-rotation-enabled" checked={heroLayout.rotationEnabled !== false} onChange={(e) => setHeroLayout((p) => ({ ...p, rotationEnabled: e.target.checked }))} className="accent-[#176B87]" /></label>
                <label className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">Rotation mode</span>
                  <select data-testid="hero-rotation-mode" value={heroLayout.rotationMode || 'auto'} onChange={(e) => setHeroLayout((p) => ({ ...p, rotationMode: e.target.value as HeroPresentationConfig['rotationMode'] }))} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-xs font-bold">
                    <option value="auto">Automatic: change every slide-duration seconds</option>
                    <option value="manual">Manual: visitors use arrows and dots</option>
                    <option value="single">Single: show only the first vehicle (campaign order)</option>
                  </select></label>
                <p className="col-span-2 text-[10px] leading-relaxed text-[#64748B]">Slide duration is set by “Hero auto-rotate (sec)”. Campaign start/end dates and display order are managed in Featured Vehicles and are never changed here. Rotation only ever cycles through campaigns that are active, unpaused and still available.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([['mobileStageMinPx','Mobile pair image min height (px) (legacy – inactive)',120,160],['mobileStageMaxPx','Mobile pair image max height (px) (legacy – inactive)',168,200],['mobileTransitionMs','Mobile slide speed (ms, 0 = instant) (legacy – inactive)',0,1000],['rotationSeconds','Hero auto-rotate (sec, 0 = off; pause control always available)',0,60]] as const).map(([key,label,min,max]) => <label key={key} className="rounded-lg border border-[#D7E7E4] bg-white p-2"><span className="block text-[9px] font-bold uppercase text-[#64748B]">{label}</span><input type="number" min={min} max={max} step={key === 'rotationSeconds' ? 0.5 : 1} value={heroLayout[key]} onChange={(e) => setHeroLayout((p) => ({ ...p, [key]: e.target.value === '' ? 0 : Number(e.target.value) }))} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-xs font-bold" /></label>)}
              </div>
            </div>

            <fieldset disabled className="rounded-xl border border-[#B8D9D6] bg-[#F6FAF9] p-3 space-y-3">
              <div><div className="text-[10px] font-black uppercase tracking-wide text-[#176B87]">Curated Showcase Pair (legacy — inactive)</div><p className="mt-1 text-[10px] leading-relaxed text-[#64748B]">These two visual assets are stored in the existing admin platform configuration, not the vehicle listings table. They have no price, seller, or transaction status. Retained for historical reference only. Manage actual eligible featured inventory in Featured Vehicles.</p></div>
              {heroLayout.showcaseVehicles.slice(0, 2).map((item, index) => <div key={item.id || index} className="rounded-xl border border-[#D7E7E4] bg-white p-2.5 space-y-2">
                <div className="flex items-center justify-between"><span className="text-[10px] font-black text-[#0A3340]">Showcase vehicle {index + 1}</span><label className="flex items-center gap-1.5 text-[9px] font-bold text-[#64748B]"><input type="checkbox" checked={item.enabled !== false} onChange={(e) => updateShowcaseVehicle(index, { enabled: e.target.checked })} className="accent-[#176B87]" />Visible</label></div>
                <div className="grid grid-cols-2 gap-2"><input aria-label={`Showcase ${index + 1} make`} value={item.make} onChange={(e) => updateShowcaseVehicle(index, { make: e.target.value })} placeholder="Make" className="min-w-0 rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px]"/><input aria-label={`Showcase ${index + 1} model`} value={item.model} onChange={(e) => updateShowcaseVehicle(index, { model: e.target.value })} placeholder="Model" className="min-w-0 rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px]"/></div>
                <input aria-label={`Showcase ${index + 1} desktop image`} value={item.image} onChange={(e) => updateShowcaseVehicle(index, { image: e.target.value })} placeholder="Desktop transparent image path" className="w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px]"/>
                <input aria-label={`Showcase ${index + 1} mobile image`} value={item.mobileImage || ''} onChange={(e) => updateShowcaseVehicle(index, { mobileImage: e.target.value })} placeholder="Mobile transparent image path" className="w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px]"/>
                <input aria-label={`Showcase ${index + 1} descriptor`} value={item.tagline || ''} onChange={(e) => updateShowcaseVehicle(index, { tagline: e.target.value })} placeholder="Descriptor (no price or listing claims)" className="w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px]"/>
              </div>)}
            </fieldset>

            <div className="rounded-xl border border-[#B8D9D6] bg-white p-3 space-y-3">
              <div className="flex items-center justify-between"><div><div className="text-[10px] font-black uppercase tracking-wide text-[#176B87]">Floating Marketing Cards</div><div className="text-[10px] text-[#64748B]">Add, position, edit or remove promotional cards without code.</div></div><button type="button" onClick={addFloatingCard} className="rounded-lg bg-[#0A3340] px-2.5 py-1.5 text-[10px] font-black text-white">+ Add card</button></div>
              {heroLayout.floatingCards.map((card) => <div key={card.id} className="rounded-lg border border-[#D7E7E4] p-2.5 space-y-2">
                <div className="grid grid-cols-2 gap-2"><input value={card.eyebrow || ''} onChange={(e) => updateFloatingCard(card.id, { eyebrow: e.target.value })} placeholder="Eyebrow" className="rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px]" /><input value={card.title} onChange={(e) => updateFloatingCard(card.id, { title: e.target.value })} placeholder="Title" className="rounded-md border border-[#D7E7E4] px-2 py-1.5 text-xs font-bold" /><textarea value={card.body || ''} onChange={(e) => updateFloatingCard(card.id, { body: e.target.value })} placeholder="Message" rows={2} className="col-span-2 rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px] resize-none" /></div>
                <div className="grid grid-cols-4 gap-2">{([['leftPct','X'],['topPct','Y'],['widthPct','Width'],['opacityPct','Opacity']] as const).map(([key,label]) => <label key={key}><span className="block text-[8px] font-bold uppercase text-[#94A3B8]">{label}</span><input type="number" value={Number((card as any)[key] ?? 0)} onChange={(e) => updateFloatingCard(card.id, { [key]: Number(e.target.value) } as Partial<HeroFloatingCard>)} className="mt-1 w-full rounded-md border border-[#D7E7E4] px-2 py-1.5 text-[10px]" /></label>)}</div>
                <div className="flex items-center justify-between"><label className="flex items-center gap-2 text-[10px] font-bold text-[#64748B]"><input type="checkbox" checked={card.enabled !== false} onChange={(e) => updateFloatingCard(card.id, { enabled: e.target.checked })} className="accent-[#176B87]" /> Visible</label><button type="button" onClick={() => removeFloatingCard(card.id)} className="text-[10px] font-black text-rose-600">Remove</button></div>
              </div>)}
              {!heroLayout.floatingCards.length && <div className="rounded-lg bg-[#F6FAF9] p-3 text-[10px] text-[#94A3B8]">No floating cards. Add one only when a campaign needs it.</div>}
            </div>

            <div className="rounded-xl border border-[#D7E7E4] bg-white p-3 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-wide text-[#64748B]">Per-vehicle hero card message</div>
              <select value={heroCopyVehicleId} onChange={(e) => setHeroCopyVehicleId(e.target.value)} className="w-full rounded-lg border border-[#D7E7E4] px-2.5 py-2 text-xs">
                <option value="">Select featured vehicle</option>
                {editorialVehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.year} {vehicle.make} {vehicle.model}{vehicle.isAuction ? ' · Auction' : ''}</option>)}
              </select>
              {heroCopyVehicleId && <div className="space-y-2">
                <label className="block rounded-lg border border-[#D7E7E4] bg-[#F6FAF9] p-2.5">
                  <span className="block text-[10px] font-black uppercase tracking-wide text-[#176B87]">This vehicle's screen time (seconds)</span>
                  <input
                    aria-label="Vehicle display duration in seconds"
                    data-testid="hero-vehicle-display-seconds"
                    type="number"
                    min={3}
                    max={60}
                    step={0.5}
                    value={activeCopy.displaySeconds ?? heroLayout.rotationSeconds}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setHeroCopy((prev) => ({
                        ...prev,
                        [heroCopyVehicleId]: {
                          ...(prev[heroCopyVehicleId] || {}),
                          displaySeconds: raw === '' ? undefined : Math.max(3, Math.min(60, Number(raw) || 3)),
                        },
                      }));
                    }}
                    className="mt-1 w-full rounded-lg border border-[#D7E7E4] px-2.5 py-2 text-xs font-bold"
                  />
                  <span className="mt-1 block text-[9px] text-[#64748B]">Saved separately for this vehicle. Leave at the global default to use the general rotation duration.</span>
                </label>
                <input value={activeCopy.eyebrow || ''} onChange={(e) => updateActiveCopy('eyebrow', e.target.value)} placeholder="Eyebrow / campaign label" className="w-full rounded-lg border border-[#D7E7E4] px-2.5 py-2 text-xs" />
                <textarea value={activeCopy.message || ''} onChange={(e) => updateActiveCopy('message', e.target.value)} placeholder="Hero message shown with this vehicle" rows={3} className="w-full rounded-lg border border-[#D7E7E4] px-2.5 py-2 text-xs resize-none" />
                <input value={activeCopy.detail || ''} onChange={(e) => updateActiveCopy('detail', e.target.value)} placeholder="Supporting detail / promotion" className="w-full rounded-lg border border-[#D7E7E4] px-2.5 py-2 text-xs" />
                <div className="grid grid-cols-2 gap-2">
                  <input value={activeCopy.ctaLabel || ''} onChange={(e) => updateActiveCopy('ctaLabel', e.target.value)} placeholder="CTA label" className="rounded-lg border border-[#D7E7E4] px-2.5 py-2 text-xs" />
                  <input value={activeCopy.ctaLink || ''} onChange={(e) => updateActiveCopy('ctaLink', e.target.value)} placeholder="CTA link / route" className="rounded-lg border border-[#D7E7E4] px-2.5 py-2 text-xs" />
                </div>
                {(() => {
                  // R-10: choose which of the listing's OWN gallery photos is used in the hero. The listing and its gallery order are never changed.
                  const gallery = editorialVehicles.find((vehicle) => vehicle.id === heroCopyVehicleId)?.images || [];
                  if (gallery.length < 2) return <p className="text-[10px] text-[#64748B]">Hero photo: this listing has one photo, so it is used as is.</p>;
                  return (
                    <fieldset className="rounded-xl border border-[#D7E7E4] bg-white p-2.5">
                      <legend className="px-1 text-[9px] font-black uppercase tracking-wide text-[#64748B]">Hero photo (this vehicle)</legend>
                      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Hero photo for this vehicle">
                        <button type="button" role="radio" aria-checked={!activeCopy.heroImage} onClick={() => updateActiveCopy('heroImage', '')} className={`min-h-[44px] rounded-lg border px-2 text-[10px] font-bold ${!activeCopy.heroImage ? 'border-[#176B87] bg-[#DDF4F0] text-[#0A3340]' : 'border-[#D7E7E4] text-[#475569]'}`}>Primary photo</button>
                        {gallery.slice(0, 12).map((url, index) => (
                          <button key={url} type="button" role="radio" aria-checked={activeCopy.heroImage === url} aria-label={`Use photo ${index + 1} as hero photo`} onClick={() => updateActiveCopy('heroImage', url)} className={`h-11 w-16 overflow-hidden rounded-lg border-2 ${activeCopy.heroImage === url ? 'border-[#176B87]' : 'border-transparent'}`}>
                            <img src={url} alt="" className="h-full w-full object-contain bg-[#F6FAF9]" loading="lazy" />
                          </button>
                        ))}
                      </div>
                      <p className="mt-1 text-[10px] text-[#64748B]">Shown in full, never cropped. Falls back to the primary photo if the chosen photo is removed.</p>
                    </fieldset>
                  );
                })()}
              </div>}
            </div>

            <button type="button" disabled={savingHeroPresentation} onClick={() => void saveHeroPresentation()} className="w-full rounded-xl bg-[#0A3340] px-3 py-2.5 text-xs font-black text-white disabled:opacity-50">{savingHeroPresentation ? 'Saving hero presentation…' : 'Save hero composition & messages'}</button>
          </div>

          {/* Inventory presentation - existing marketplace controls only */}
          <div className="space-y-3">
            <div>
              <h3 className="font-bold text-[#12576D] uppercase text-[10px] tracking-wide">Inventory Presentation</h3>
              <p className="text-[11px] leading-relaxed text-[#64748B] mt-1">Choose how the existing vehicle inventory is arranged. These settings change presentation only; vehicle data, filters and business rules stay untouched.</p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {([
                { value: 'grid', label: 'Dense grid', icon: LayoutGrid },
                { value: 'list', label: 'List view', icon: List },
              ] as const).map((option) => {
                const Icon = option.icon;
                const active = config.inventoryLayout.viewMode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onUpdate((prev) => ({ ...prev, inventoryLayout: { ...prev.inventoryLayout, viewMode: option.value } }))}
                    className={`flex items-center gap-2 p-3 rounded-xl border text-left transition-colors ${active ? 'border-[#176B87] bg-[#176B87]/10 text-[#12576D]' : 'border-[#D7E7E4] text-[#64748B] hover:border-[#BDE5DE]'}`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-bold">{option.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-bold text-[#64748B] mb-1">Desktop columns</label>
                <select
                  aria-label="Desktop inventory columns"
                  value={config.inventoryLayout.columns}
                  onChange={(e) => onUpdate((prev) => ({ ...prev, inventoryLayout: { ...prev.inventoryLayout, columns: Number(e.target.value) as 3 | 4 | 5 } }))}
                  className="w-full px-2.5 py-2 border border-[#D7E7E4] rounded-lg font-semibold text-[#12576D] focus:outline-none focus:ring-1 focus:ring-[#176B87]"
                >
                  <option value={3}>3 columns</option>
                  <option value={4}>4 columns</option>
                  <option value={5}>5 columns</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-[#64748B] mb-1">Card density</label>
                <select
                  aria-label="Inventory card density"
                  value={config.inventoryLayout.cardDensity}
                  onChange={(e) => onUpdate((prev) => ({ ...prev, inventoryLayout: { ...prev.inventoryLayout, cardDensity: e.target.value as HomePageConfig['inventoryLayout']['cardDensity'] } }))}
                  className="w-full px-2.5 py-2 border border-[#D7E7E4] rounded-lg font-semibold text-[#12576D] focus:outline-none focus:ring-1 focus:ring-[#176B87]"
                >
                  <option value="compact">Compact · more cars</option>
                  <option value="standard">Standard · balanced</option>
                  <option value="comfortable">Comfortable · larger cards</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              aria-pressed={config.inventoryLayout.showSidebar}
              aria-label="Show desktop inventory filter sidebar"
              onClick={() => onUpdate((prev) => ({ ...prev, inventoryLayout: { ...prev.inventoryLayout, showSidebar: !prev.inventoryLayout.showSidebar } }))}
              className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${config.inventoryLayout.showSidebar ? 'border-[#176B87] bg-[#176B87]/10 text-[#12576D]' : 'border-[#D7E7E4] bg-white text-[#64748B]'}`}
            >
              <span className="text-xs font-bold">Desktop filter sidebar</span>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold">
                {config.inventoryLayout.showSidebar ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
                {config.inventoryLayout.showSidebar ? 'Visible' : 'Hidden'}
              </span>
            </button>

            <div className="rounded-xl border border-[#D7E7E4] p-3 space-y-2.5">
              <div>
                <h4 className="text-[10px] font-bold uppercase tracking-wide text-[#12576D]">Search filter choices</h4>
                <p className="mt-1 text-[10.5px] leading-relaxed text-[#64748B]">Set the price steps and the earliest year shoppers can pick in the homepage search bar and filter panel. Presentation only; no listing or price is changed.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#64748B] mb-1" htmlFor="kayard-price-steps">Price steps (Ksh, comma separated)</label>
                  <input
                    id="kayard-price-steps"
                    key={config.filterOptions.priceSteps.join(',')}
                    defaultValue={config.filterOptions.priceSteps.join(', ')}
                    onBlur={(e) => onUpdate((prev) => ({ ...prev, filterOptions: { ...prev.filterOptions, priceSteps: sanitizePriceSteps(e.target.value) } }))}
                    inputMode="numeric"
                    className="w-full px-2.5 py-2 border border-[#D7E7E4] rounded-lg font-semibold text-[#12576D] tabular-nums focus:outline-none focus:ring-1 focus:ring-[#176B87]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#64748B] mb-1" htmlFor="kayard-year-from">Earliest year offered</label>
                  <input
                    id="kayard-year-from"
                    key={config.filterOptions.yearFrom}
                    type="number"
                    min={1950}
                    max={new Date().getFullYear()}
                    defaultValue={config.filterOptions.yearFrom}
                    onBlur={(e) => onUpdate((prev) => ({ ...prev, filterOptions: { ...prev.filterOptions, yearFrom: sanitizeYearFrom(e.target.value) } }))}
                    className="w-full px-2.5 py-2 border border-[#D7E7E4] rounded-lg font-semibold text-[#12576D] tabular-nums focus:outline-none focus:ring-1 focus:ring-[#176B87]"
                  />
                </div>
              </div>
            </div>

            <div className="w-full flex items-center justify-between p-3 rounded-xl border border-[#176B87]/20 bg-[#176B87]/5">
              <span className="flex items-center gap-2">
                <PanelLeftOpen className="w-4 h-4 text-[#176B87]" />
                <span className="text-left">
                  <span className="block text-xs font-bold text-[#12576D]">Desktop filter sidebar</span>
                  <span className="block text-[10px] text-[#64748B] mt-0.5">Required marketplace panel · always visible on desktop</span>
                </span>
              </span>
              <span className="text-[10px] font-black px-2 py-1 rounded-full bg-[#176B87] text-white">ON</span>
            </div>
          </div>

          {/* Escrow rules & activation */}
          <div className="space-y-2">
            <h3 className="font-bold text-[#12576D] uppercase text-[10px] tracking-wide flex items-center gap-1.5">
              <ShieldAlert className="w-3 h-3" /> Escrow Rules & Activation
            </h3>
            <div className="p-2.5 rounded-xl border border-[#D7E7E4] space-y-2.5">
              <button
                type="button"
                aria-label={`Escrow Live Mode: ${escrowConfig.liveMode ? 'ON' : 'OFF'}`}
                onClick={() => updateEscrowConfig({ ...escrowConfig, liveMode: !escrowConfig.liveMode })}
                className={`w-full flex items-center justify-between p-2 rounded-lg border ${
                  escrowConfig.liveMode ? 'border-emerald-300 bg-emerald-50' : 'border-[#BDE5DE] bg-[#F3FAF9]'
                }`}
              >
                <span className="font-bold text-[#12576D] text-left">
                  Escrow Live Mode
                  <span className="block font-normal text-[10px] text-[#64748B] mt-0.5">
                    {escrowConfig.liveMode
                      ? 'Live - real escrow guarantee shown to buyers'
                      : 'Preview mode - pending CBK certification'}
                  </span>
                </span>
                <span className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ml-2 ${
                  escrowConfig.liveMode ? 'bg-emerald-500 text-white' : 'bg-[#13B8A6] text-[#0A3340]'
                }`}>
                  {escrowConfig.liveMode ? 'ON' : 'OFF'}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#64748B] mb-1">Verified Dealers</label>
                  <select
                    aria-label="Verified dealer escrow requirement"
                    value={escrowConfig.dealerRequirement}
                    onChange={(e) => updateEscrowConfig({ ...escrowConfig, dealerRequirement: e.target.value as SellerEscrowRequirement })}
                    className="w-full px-2 py-1.5 border border-[#D7E7E4] rounded-lg font-semibold text-[#12576D] focus:outline-none focus:ring-1 focus:ring-[#176B87]"
                  >
                    {REQUIREMENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#64748B] mb-1">Private Sellers</label>
                  <select
                    aria-label="Private seller escrow requirement"
                    value={escrowConfig.privateSellerRequirement}
                    onChange={(e) => updateEscrowConfig({ ...escrowConfig, privateSellerRequirement: e.target.value as SellerEscrowRequirement })}
                    className="w-full px-2 py-1.5 border border-[#D7E7E4] rounded-lg font-semibold text-[#12576D] focus:outline-none focus:ring-1 focus:ring-[#176B87]"
                  >
                    {REQUIREMENT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Immutable audit log viewer - append-only by design (see
              adminAuditLog.ts's own top comment). This panel only ever
              reads entries; there is no edit/delete control anywhere
              here, intentionally. */}
          <div className="space-y-2">
            <button
              onClick={() => setShowAuditLog(!showAuditLog)}
              className="w-full flex items-center justify-between text-left"
            >
              <h3 className="font-bold text-[#12576D] uppercase text-[10px] tracking-wide flex items-center gap-1.5">
                <History className="w-3 h-3" /> Admin Change Log (Immutable)
              </h3>
              <span className="text-[10px] text-[#94A3B8] font-semibold">{showAuditLog ? 'Hide' : 'Show'}</span>
            </button>
            {showAuditLog && (
              <div className="max-h-40 overflow-y-auto space-y-1.5 border border-[#D7E7E4] rounded-xl p-2">
                {readLogEntries().length === 0 ? (
                  <p className="text-[#94A3B8] text-center py-2">No changes logged yet.</p>
                ) : (
                  [...readLogEntries()].reverse().map((entry) => (
                    <div key={entry.id} className="p-2 bg-[#F6FAF9] rounded-lg">
                      <p className="text-[#12576D] font-semibold">{entry.summary}</p>
                      <p className="text-[10px] text-[#94A3B8] mt-0.5">
                        {entry.adminName} · {new Date(entry.timestamp).toLocaleString('en-KE')} · {entry.area}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Trust pillar text */}
          <div className="space-y-2">
            <h3 className="font-bold text-[#12576D] uppercase text-[10px] tracking-wide">Trust Pillar Text</h3>
            {(Object.keys(config.trustPillars) as (keyof HomePageConfig['trustPillars'])[]).map((pillar) => (
              <div key={pillar} className="p-2.5 rounded-xl border border-[#D7E7E4] space-y-1.5">
                <input
                  value={config.trustPillars[pillar].heading}
                  onChange={(e) => updatePillarText(pillar, 'heading', e.target.value)}
                  className="w-full px-2 py-1.5 border border-[#D7E7E4] rounded-lg font-bold text-[#0A3340] focus:outline-none focus:ring-1 focus:ring-[#176B87]"
                  placeholder="Heading"
                />
                <input
                  value={config.trustPillars[pillar].subtext}
                  onChange={(e) => updatePillarText(pillar, 'subtext', e.target.value)}
                  className="w-full px-2 py-1.5 border border-[#D7E7E4] rounded-lg text-[#64748B] focus:outline-none focus:ring-1 focus:ring-[#176B87]"
                  placeholder="Subtext"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="p-4 border-t border-[#D7E7E4] flex justify-between items-center">
          <button
            onClick={onReset}
            className="flex items-center gap-1.5 text-[#64748B] hover:text-[#12576D] font-semibold text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset to Defaults
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-[#176B87] hover:bg-[#12576D] text-white rounded-xl font-bold text-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};

export default HomePageAdminPanel;
