import { useEffect, useState } from 'react';
import { House, CarFront, Gavel, ShieldCheck, UserRound } from 'lucide-react';
import '../styles/kayard-mobile-menu.css';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';

/** Event the Navbar listens for to open its existing mobile menu (single menu implementation). */
export const OPEN_MOBILE_MENU_EVENT = 'kayard:open-mobile-menu';
/** Dispatched when a dock destination is chosen so an open menu (which sits above the dock) closes. */
export const CLOSE_MOBILE_MENU_EVENT = 'kayard:close-mobile-menu';

interface MobileBottomNavProps {
  /** Retained for call-site compatibility. Account identity does not select a different mobile dock. */
  authUser?: { id?: string; _id?: string; role?: string } | null;
  activeNav: string;
  activeSection?: string;
  onNavigate: (nav: string) => void;
  /** Kept for call-site compatibility; secondary destinations remain in the canonical account/navigation surfaces. */
  onOpenCompare?: () => void;
  onOpenAuth?: () => void;
}

/**
 * One KAYARD personal-account dock for buying and selling.
 * A person's account identity is not switched when they move between marketplace,
 * selling tools, messages or account management. Business tools remain capability-
 * and permission-gated inside the existing destinations, not by a second dock.
 */
export default function MobileBottomNav({ authUser, activeNav, activeSection = 'overview', onNavigate }: MobileBottomNavProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [selectedTab, setSelectedTab] = useState('home');

  useEffect(() => {
    const previousPadding = document.body.style.paddingBottom;
    const syncSafeSpace = () => {
      document.body.style.paddingBottom = window.innerWidth < 1024
        ? 'calc(72px + env(safe-area-inset-bottom))'
        : previousPadding;
    };
    syncSafeSpace();
    window.addEventListener('resize', syncSafeSpace);
    return () => {
      window.removeEventListener('resize', syncSafeSpace);
      document.body.style.paddingBottom = previousPadding;
    };
  }, []);

  useEffect(() => {
    if (['marketplace', 'saved', 'financing', 'finance'].includes(activeNav)) setSelectedTab(activeNav === 'marketplace' || activeNav === 'saved' ? 'home' : 'buysell');
    else if (['discovery', 'auctions'].includes(activeNav)) setSelectedTab('auctions');
    else if (['inspections', 'inspection-marketplace'].includes(activeNav)) setSelectedTab('services');
    else if (activeNav === 'dashboard') {
      setSelectedTab(['my-vehicles', 'create-listing', 'performance'].includes(activeSection) ? 'buysell' : 'account');
    }
    else if (['seller-platform', 'seller-dashboard', 'seller', 'sell'].includes(activeNav)) setSelectedTab('buysell');
    else if (['profile', 'buyer-platform', 'chat'].includes(activeNav)) setSelectedTab('account');
  }, [activeNav, activeSection]);

  const scrollToResults = () => {
    window.requestAnimationFrame(() => {
      document.getElementById('market-results')?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    });
  };

  // Dealer organizations retain their own independent workspace navigation and mobile drawer.
  // The personal five-item dock must never replace or obscure that business navigation.
  if (String(authUser?.role || '').toLowerCase() === 'dealer') return null;

  // Every item reuses a destination that already exists (nothing here creates a route): Home and Buy/Sell are the marketplace
  // (selling starts from the marketplace's Sell Vehicle action and the menu), Auctions is auction discovery, Services is the
  // Auto Services hub, Account is the personal account (signed-out visitors are sent through the existing sign-in gate).
  const choose = (key: string, run: () => void) => () => {
    setSelectedTab(key);
    window.dispatchEvent(new Event(CLOSE_MOBILE_MENU_EVENT));
    run();
  };
  const items = [
    { key: 'home', label: 'Home', icon: House,
      action: choose('home', () => { onNavigate('marketplace'); window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' }); }) },
    { key: 'buysell', label: 'Buy/Sell', icon: CarFront,
      action: choose('buysell', () => { onNavigate('marketplace'); scrollToResults(); }) },
    { key: 'auctions', label: 'Auctions', icon: Gavel,
      action: choose('auctions', () => onNavigate('discovery')) },
    { key: 'services', label: 'Services', icon: ShieldCheck,
      action: choose('services', () => onNavigate('inspections')) },
    { key: 'account', label: 'Account', icon: UserRound,
      action: choose('account', () => onNavigate('dashboard:account')) },
  ];

  return (
    <nav className="kayard-mobile-bottom-nav lg:hidden" aria-label="Personal account navigation">
      {items.map(({ key, label, icon: Icon, action }) => {
        const active = selectedTab === key;
        return (
          <button
            key={key}
            type="button"
            onClick={action}
            className={`kayard-mobile-bottom-nav__item kayard-mobile-bottom-nav__item--${key} ${active ? 'is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <span className="kayard-mobile-bottom-nav__icon" aria-hidden="true">
              <Icon size={24} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
