import React from 'react';
import AppearanceToggle from '../../ui/AppearanceToggle';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Car, LogOut, RefreshCw, Settings2, ShoppingBag } from 'lucide-react';

type Props = {
  variant: 'overview' | 'section';
  title: string;
  firstName?: string;
  refreshing: boolean;
  density: 'comfortable' | 'compact';
  onRefresh: () => void;
  onSell: () => void;
  onBrowse: () => void;
  onToggleDensity: () => void;
  showDensityToggle?: boolean;
  showRefresh?: boolean;
  /** Leaves a section and returns to Overview. Shown only on section banners. */
  onBack?: () => void;
  /** Visible sign-out in the banner (confirms first); also available in the sidebar on wide screens. */
  onSignOut?: () => Promise<unknown>;
};

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'; };
const ghost = '[&>svg]:shrink-0 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 text-xs font-bold text-white hover:bg-white/15 disabled:opacity-60';
/** Utility actions (refresh, density, sign out): quieter than the two primary actions, so they never compete with Sell / Browse. */
const utility = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold text-white/80 max-sm:gap-1 max-sm:px-1.5 hover:bg-white/10 hover:text-white disabled:opacity-60 sm:text-xs';

/** Navy/teal banner. Full greeting on Overview, compact title on other sections; same actions either way. */
export default function PersonalGreetingBanner({ variant, title, firstName, refreshing, density, onRefresh, onSell, onBrowse, onToggleDensity, showDensityToggle = true, showRefresh = true, onBack, onSignOut }: Props) {
  const navigate = useNavigate();
  const overview = variant === 'overview';
  return (
    <header className={`rounded-2xl bg-gradient-to-r from-[#082B40] via-[#0A4A5C] to-[#0D766F] text-white shadow-sm ${overview ? 'p-5 sm:p-7' : 'p-5 sm:p-6'}`} data-kayard-personal-banner={variant}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-[.18em] text-[#9FE9E1]">KAYARD.KE · Personal account</p>
          <h1 className="mt-1 text-2xl font-black sm:text-3xl">{overview ? `Good ${greeting()}, ${firstName || 'there'}` : title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-white/75"><span className="max-sm:hidden">Buy and sell privately from one account. </span>Your personal activity stays separate from every business you work with.</p>
          {overview && <span className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold text-white/90"><span className="h-1.5 w-1.5 rounded-full bg-[#12D6CB]" aria-hidden="true" />One personal account · Buy and sell privately</span>}
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {!overview && onBack && <button type="button" onClick={onBack} data-testid="personal-section-back" className={`${ghost} col-span-2 sm:col-span-1`}><ArrowLeft size={15} aria-hidden="true" /> Back to overview</button>}
            <button type="button" onClick={onSell} className="[&>svg]:shrink-0 inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#11B8A6] px-3 text-[13px] font-black sm:gap-2 sm:px-4 sm:text-sm text-[#082B40] hover:bg-[#12D6CB]"><Car size={17} aria-hidden="true" /> Sell a vehicle</button>
            <button type="button" onClick={onBrowse} className={`${ghost} whitespace-nowrap text-[13px] sm:text-sm`}><ShoppingBag size={17} aria-hidden="true" /> Browse vehicles</button>
          </div>
          <div className="flex flex-wrap items-center gap-1 border-t border-white/10 pt-2 sm:border-0 sm:pt-0">
            <AppearanceToggle />
            {showRefresh && <button type="button" onClick={onRefresh} disabled={refreshing} className={utility}><RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" /> Refresh</button>}
            {showDensityToggle && <button type="button" onClick={onToggleDensity} className={utility}><Settings2 size={14} aria-hidden="true" />{density === 'comfortable' ? 'Compact view' : 'Comfortable view'}</button>}
            {onSignOut && <button type="button" data-testid="personal-banner-sign-out" onClick={async () => { if (!window.confirm('Are you sure you want to sign out?')) return; const result: any = await onSignOut(); if (!result || result.ok !== false) navigate('/', { replace: true }); }} className={`${utility} sm:ml-0`}><LogOut size={14} aria-hidden="true" /> Sign out</button>}
          </div>
        </div>
      </div>
    </header>
  );
}
