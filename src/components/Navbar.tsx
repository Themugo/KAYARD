import { Sun, Moon } from 'lucide-react';
import { readThemePreference, resolveTheme, saveThemePreference, watchSystemTheme } from '../theme/themePreference';
import { KenyaFlag } from './CountryBadge';
import { useMyDealership } from '../features/DealershipWorkspace/useMyDealership';
import { hasSessionHint } from '../utils/sessionHint';
import { isStaffRole, staffRoleLabel } from '../utils/staffRoles';
import { isSellerRole } from '../utils/authRoutes';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import {
  Car,
  PlusCircle,
  Menu,
  Search,
  X,
  MapPin,
  ShieldCheck,
  User,
  ChevronDown,
  Gavel,
  CreditCard,
  HelpCircle,
  Heart,
  Bell,
  LogOut,
  LayoutDashboard,
  MessageSquare,
  Building2,
  Settings,
  BarChart3,
  Layers,
  Calendar,
  FileText,
  Sliders,
  Landmark,
  Sparkles,
  CarFront,
  Headset,
  Lock,
  ChevronRight,
  ArrowRight,
} from 'lucide-react';
import { UserProfile } from '../types';
import { useBranding, onBrandLogoError, DEFAULT_LOGO_URL, DEFAULT_LOGO_DARK_URL } from '../context/BrandingContext';
import { usePrefersReducedMotion } from '../hooks/useMediaQuery';
import { applyNavigationConfig, visibleChildren, type NavPrimary } from './navigation/navConfig';
import '../styles/kayard-navigation.css';
import '../styles/kayard-mobile-menu.css';

/** Drawer row icons: one consistent outline set (the desktop navigation keeps navConfig's own icons). */
const DRAWER_ICONS: Record<string, React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' }>> = {
  marketplace: CarFront, auction: Gavel, inspection: ShieldCheck, escrow: Lock, support: Headset,
};

interface AccountAvatarProps { src?: string | null; name?: string | null; className: string }

/** A real account image when available; initials are the deterministic fallback. */
function AccountAvatar({ src, name, className }: AccountAvatarProps) {
  const [failed, setFailed] = useState(!src);
  useEffect(() => { setFailed(!src); }, [src]);
  const initials = (name || 'KAYARD.KE').trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'K';
  if (!src || failed) {
    return <span className={`${className} inline-flex items-center justify-center bg-[#DDF4F0] text-[#0A3340] font-bold`} aria-hidden="true">{initials}</span>;
  }
  return <img src={src} alt="" aria-hidden="true" className={className} loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

interface NavbarProps {
  user: UserProfile | null;
  savedCount?: number;
  activeNav: string;
  onNavClick: (nav: string) => void;
  selectedCounty: string;
  onCountyChange: (county: string) => void;
  onOpenAuth: () => void;
  onOpenAlerts: () => void;
  onOpenCompare?: () => void;
  onLogout?: () => void;
  unreadCount?: number;
  notificationUnreadCount?: number;
  /** STAGE 4 ACCOUNT/SESSION/IDENTITY CONVERGENCE FIX: whether the
   * authoritative session check (AuthContext's mount-time getMe()) is
   * still in flight. `user` is always null during this window regardless
   * of whether the visitor is actually signed in - rendering off `user`
   * alone, as this component previously did unconditionally, means an
   * already-authenticated customer sees the "Sign In / Sign Up" button
   * flash on every reload until that request resolves. Optional and
   * defaulted to false so any caller that doesn't track loading state
   * keeps today's exact behavior. */
  authLoading?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  savedCount = 0,
  activeNav,
  onNavClick,
  selectedCounty,
  onCountyChange,
  onOpenAuth,
  onOpenAlerts,
  onOpenCompare,
  onLogout,
  unreadCount = 0,
  notificationUnreadCount = 0,
  authLoading = false,
}) => {
  const { branding, navigation } = useBranding();
  const [darkBrand, setDarkBrand] = useState(() => typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark');
  useEffect(() => {
    const sync = () => setDarkBrand(document.documentElement.getAttribute('data-theme') === 'dark');
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {attributes:true,attributeFilter:['data-theme']});
    sync();
    return () => observer.disconnect();
  }, []);
  // Admin-controlled presentation state over the code-owned destinations;
  // falls back to the canonical navigation for any missing/invalid config.
  const navItems = useMemo(() => applyNavigationConfig(navigation), [navigation]);
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // A wide, self-contained logo (lock-up with wordmark + descriptor) is drawn alone at its natural aspect ratio;
  // a square mark keeps the mark + live wordmark + tagline layout. Decided from the loaded image, so any admin-uploaded logo works.
  const [brandWide, setBrandWide] = useState(false);
  const onBrandLogoLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth, naturalHeight } = e.currentTarget;
    setBrandWide(naturalHeight > 0 && naturalWidth / naturalHeight >= 1.8);
  }, []);
  const [mobileExpandedGroups, setMobileExpandedGroups] = useState<Record<string, boolean>>({});
  const [showCountyDropdown, setShowCountyDropdown] = useState(false);
  const countyRef = useRef<HTMLDivElement>(null);
  const userButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const hamburgerRef = useRef<HTMLButtonElement>(null);

  // Expand the current section when the drawer opens; keep other sections
  // collapsed until requested so the menu remains short and scannable.
  // Runs ONLY when the drawer opens. It must not depend on navItems/activeNav: those change identity whenever the navigation
  // configuration or the signed-in account finishes loading, and re-running this would reset the groups the person has just
  // expanded — the menu would "open and collapse immediately", most visibly for a personal account whose data loads after sign-in.
  const latestNav = useRef({ navItems, activeNav });
  latestNav.current = { navItems, activeNav };
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const { navItems: items, activeNav: current } = latestNav.current;
    const currentSection = items.find((item) =>
      item.match.includes(current) || item.children?.some((child) => child.navId === current),
    );
    // The plain home surface opens fully collapsed (the approved reference); any deeper page opens its own section.
    setMobileExpandedGroups(currentSection && current !== 'marketplace' ? { [currentSection.id]: true } : {});
  }, [mobileMenuOpen]);

  const openMobileMenu = useCallback(() => setMobileMenuOpen(true), []);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  // A menu opened by an explicit click/keypress is "pinned": pointer-leave must not
  // close it, and the next click on its toggle closes it. Hover-opened menus are not pinned.
  const pinnedMenu = useRef<string | null>(null);
  // STAGE 11 REDUCED-MOTION CONVERGENCE: reuse the shared hook instead of a
  // local matchMedia implementation (decorative/presentational only — does
  // not affect any auction/bid/payment/escrow state).
  const prefersReducedMotion = usePrefersReducedMotion();

  // The mobile dock's Menu tab opens this same drawer (no second menu implementation).
  useEffect(() => {
    const openMenu = () => {
      openMobileMenu();
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    };
    window.addEventListener('kayard:open-mobile-menu', openMenu);
    return () => window.removeEventListener('kayard:open-mobile-menu', openMenu);
  }, [openMobileMenu, prefersReducedMotion]);

  // The mobile dock closes the menu when one of its destinations is chosen (the menu sits above the dock, so it is never covered).
  useEffect(() => {
    const close = () => setMobileMenuOpen(false);
    window.addEventListener('kayard:close-mobile-menu', close);
    return () => window.removeEventListener('kayard:close-mobile-menu', close);
  }, []);

  useEffect(() => {
    const body = document.body;
    const root = document.documentElement;
    const previousBodyOverflow = body.style.overflow;
    const previousRootOverflow = root.style.overflow;

    body.classList.toggle('kayard-mobile-menu-is-open', mobileMenuOpen);
    if (mobileMenuOpen) {
      // Lock both scrolling roots while the drawer is modal. The drawer's own
      // content pane remains scrollable; restoring the exact prior inline
      // values avoids overriding host-page or embedded-layout preferences.
      body.style.overflow = 'hidden';
      root.style.overflow = 'hidden';
    }

    return () => {
      body.classList.remove('kayard-mobile-menu-is-open');
      body.style.overflow = previousBodyOverflow;
      root.style.overflow = previousRootOverflow;
    };
  }, [mobileMenuOpen]);

  // Close dropdowns on click outside.
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (countyRef.current && !countyRef.current.contains(target)) {
        setShowCountyDropdown(false);
      }
      if (!(target as HTMLElement).closest?.('.kayard-nav__group')) {
        setOpenMenu(null);
        pinnedMenu.current = null;
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Escape closes whatever is open and returns focus to the control that
  // opened it, so keyboard focus never gets lost behind a closed panel.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        hamburgerRef.current?.focus();
      } else if (openMenu) {
        const toggle = document.querySelector<HTMLButtonElement>(`[data-nav-toggle="${openMenu}"]`);
        setOpenMenu(null);
        pinnedMenu.current = null;
        toggle?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen, openMenu]);

  // The mobile drawer is a real modal dialog: move focus into it on open and
  // keep Tab inside it until it closes.
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const drawer = drawerRef.current;
    drawer?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !drawer) return;
      const focusable = Array.from(
        drawer.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])'),
      ).filter((el) => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === drawer)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', trap);
    return () => document.removeEventListener('keydown', trap);
  }, [mobileMenuOpen]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const handleAuthNavigation = (path: '/login' | '/register') => {
    setMobileMenuOpen(false);
    navigate(path);
  };

  const handleAdminRoute = (path: string) => {
    setMobileMenuOpen(false);
    setOpenMenu(null);
    pinnedMenu.current = null;
    navigate(path);
  };

  const handleNavSelect = (navId: string) => {
    if (navId === 'admin') {
      handleAdminRoute('/admin');
      return;
    }
    onNavClick(navId);
    setMobileMenuOpen(false);
    setOpenMenu(null);
    pinnedMenu.current = null;
  };

  // Mobile header search: go to the catalogue and put the cursor in its (single, canonical) search box.
  const focusMobileSearch = () => {
    handleNavSelect('marketplace');
    window.setTimeout(() => {
      const box = document.querySelector<HTMLInputElement>('input[aria-label="Search vehicles by make, model or keyword"]');
      box?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      box?.focus({ preventScroll: true });
    }, 120);
  };

  // Real <a href> links that the SPA intercepts: plain clicks navigate in-app,
  // modified clicks (new tab, copy link, middle-click) keep native behaviour.
  const handleLinkClick = (e: React.MouseEvent, navId: string) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    handleNavSelect(navId);
  };

  const signedIn = Boolean(user);
  // A dealer works only in the Dealer workspace: the buyer / private-seller pages are not part of a dealer account's menu.
  const isDealerUser = user?.role === 'dealer';
  const { membership: dealershipMembership } = useMyDealership(user?.id, user?.role);
  const isStaffAccount = isStaffRole(user?.role);
  const isMechanicAccount = user?.role === 'mechanic';
  const isRestrictedWorkspace = isDealerUser || isStaffAccount;
  // A returning member sees a neutral placeholder while the session check runs; everyone else gets a working Sign In at once.
  const sessionHinted = React.useMemo(() => hasSessionHint(), []);
  const isSectionActive = (item: NavPrimary) => item.match.includes(activeNav);

  const openGroup = useCallback((id: string) => {
    window.clearTimeout(closeTimer.current);
    setOpenMenu((current) => {
      if (current !== id) pinnedMenu.current = null;
      return id;
    });
  }, []);
  const scheduleClose = useCallback((id: string) => {
    window.clearTimeout(closeTimer.current);
    if (pinnedMenu.current === id) return;
    closeTimer.current = window.setTimeout(() => setOpenMenu((current) => (current === id ? null : current)), 140);
  }, []);
  const toggleGroup = (id: string) => {
    window.clearTimeout(closeTimer.current);
    if (openMenu === id && pinnedMenu.current === id) {
      pinnedMenu.current = null;
      setOpenMenu(null);
    } else {
      pinnedMenu.current = id;
      setOpenMenu(id);
    }
  };

  const effectiveUnread = Math.max(0, Math.floor(unreadCount));
  const hasNotifications = notificationUnreadCount > 0 || effectiveUnread > 0;

  return (
    <header ref={headerRef} className={`kayard-header${activeNav === 'marketplace' ? ' kayard-header--home' : ''}${brandWide ? ' kayard-header--lockup' : ''}`}>
      {/* The broadcast notice board is rendered by TopNoticeStrip above this navigation. */}
      <div className="kayard-header__bar">

        {/* BRAND FIELD — the mark, wordmark, descriptor and country badge are
            independent elements. The mark itself contains no lettering or tagline. */}
        <a
          href="/?nav=marketplace"
          onClick={(e) => { if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); handleNavSelect('marketplace'); }}
          className={`kayard-brand group${brandWide ? ' kayard-brand--lockup' : ''}`}
          id="brand-logo"
          aria-label="KAYARD.KE marketplace home"
        >
          {(() => {
            const lockupAlt = `${branding.logoText || 'KAYARD.KE'}${branding.brandTagline ? ` – ${branding.brandTagline}` : ''}`;
            const configured = branding.logoType === 'image' && branding.logoUrl ? branding.logoUrl : DEFAULT_LOGO_URL;
            const src = darkBrand && configured === DEFAULT_LOGO_URL ? DEFAULT_LOGO_DARK_URL : configured;
            return (
              <img
                src={src}
                onError={onBrandLogoError}
                onLoad={onBrandLogoLoad}
                alt={brandWide ? lockupAlt : ''}
                aria-hidden={brandWide ? undefined : true}
                className="kayard-brand__image"
                {...(brandWide ? {} : { width: 52, height: 52 })}
                decoding="async"
              />
            );
          })()}
          <span className="kayard-brand__text">
            <span className="kayard-brand__word">
              {(branding.logoText || 'KAYARD.KE').replace(/\s*[-–]?\s*KE$/i, '')}
              <span className="kayard-brand__word-ke">KE</span>
              <KenyaFlag className="kayard-brand__kenya-flag" />
            </span>
            <span className="kayard-brand__tag kayard-brand__tag--reserved">
              {branding.brandTagline || 'VEHICLE MARKETPLACE'}
            </span>
          </span>
        </a>

        {/* NAVIGATION FIELD — primary destinations; dropdowns expose existing
            destinations only (see navigation/navConfig.ts). */}
        <nav className="kayard-navfield" aria-label="Primary">
          <ul>
            {navItems.map((item) => {
              const children = visibleChildren(item, signedIn, isRestrictedWorkspace || (item.id === 'escrow' && user?.role !== 'user'));
              const hasChildren = children.length > 0;
              const isOpen = openMenu === item.id;
              const active = isSectionActive(item);
              const Icon = item.icon;
              const panelId = `kayard-menu-${item.id}`;
              return (
                <li
                  key={item.id}
                  className={`kayard-nav__group ${hasChildren ? 'has-children' : ''} ${isOpen ? 'is-open' : ''} ${active ? 'is-active' : ''}`}
                  onMouseEnter={hasChildren ? () => openGroup(item.id) : undefined}
                  onMouseLeave={hasChildren ? () => scheduleClose(item.id) : undefined}
                  onBlur={hasChildren ? (e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) { if (pinnedMenu.current === item.id) pinnedMenu.current = null; setOpenMenu((c) => (c === item.id ? null : c)); } } : undefined}
                >
                  <a
                    href={item.href}
                    onClick={(e) => handleLinkClick(e, item.navId)}
                    className="kayard-nav__link"
                    aria-current={active ? 'page' : undefined}
                  >
                    <Icon className="kayard-nav__icon w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
                    {item.compactLabel ? (
                      <>
                        <span className="kayard-nav__label-compact" aria-hidden="true">{item.compactLabel}</span>
                        <span className="kayard-nav__label-full">{item.label}</span>
                      </>
                    ) : (
                      <span>{item.label}</span>
                    )}
                  </a>
                  {hasChildren && (
                    <>
                      <button
                        type="button"
                        className="kayard-nav__toggle"
                        data-nav-toggle={item.id}
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        aria-label={`${item.label} menu`}
                        onClick={() => toggleGroup(item.id)}
                      >
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      {isOpen && (
                        <div className="kayard-menu" id={panelId}>
                          <p className="kayard-menu__title">{item.label}</p>
                          <ul>
                            {children.map((child) => {
                              const ChildIcon = child.icon;
                              const childActive = active && child.navId.split(':')[0] === activeNav && !child.navId.includes(':');
                              return (
                                <li key={child.id}>
                                  <a
                                    href={child.href}
                                    onClick={(e) => handleLinkClick(e, child.navId)}
                                    className="kayard-menu__item"
                                    aria-current={childActive ? 'page' : undefined}
                                  >
                                    <span className="kayard-menu__icon"><ChildIcon className="w-4 h-4 stroke-[1.9]" aria-hidden="true" /></span>
                                    <span>
                                      <span className="kayard-menu__label">{child.label}</span>
                                      <span className="kayard-menu__desc">{child.description}</span>
                                    </span>
                                  </a>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        {/* UTILITY FIELD — visually separate from primary navigation. */}
        {activeNav === 'marketplace' && <HomepageThemeToggle />}
        <div className="kayard-utilities">
          {/* Communication hub (existing message utility). Hidden below 640px so the
              Sell Vehicle action and menu button always fit; the drawer lists Messages for signed-in users. */}
          <button
            type="button"
            onClick={() => handleNavSelect('chat')}
            className={`kayard-util kayard-hide-sm ${activeNav === 'chat' ? 'is-active' : ''}`}
            aria-label={effectiveUnread > 0 ? `Messages, ${effectiveUnread} unread` : 'Messages'}
            aria-current={activeNav === 'chat' ? 'page' : undefined}
            title="Messages"
          >
            <MessageSquare className="w-5 h-5 stroke-[1.75]" aria-hidden="true" />
            {effectiveUnread > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 text-[9px] font-black rounded-full bg-[#13B8A6] text-[#0A3340] shadow-2xs">
                {effectiveUnread}
              </span>
            )}
          </button>

          {/* Saved vehicles are per-user: shown only once signed in. */}
          {user && !isDealerUser && (
            <button
              type="button"
              onClick={() => handleNavSelect('saved')}
              className={`kayard-util kayard-hide-sm ${activeNav === 'saved' ? 'is-active' : ''}`}
              aria-label={savedCount > 0 ? `Saved vehicles, ${savedCount}` : 'Saved vehicles'}
              aria-current={activeNav === 'saved' ? 'page' : undefined}
              title="Saved Vehicles"
            >
              <Heart className="w-5 h-5 stroke-[1.75]" aria-hidden="true" />
              {savedCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 text-[10px] font-bold rounded-full bg-[#176B87] text-white shadow-2xs">
                  {savedCount}
                </span>
              )}
            </button>
          )}

          <span className="kayard-util__divider" aria-hidden="true" />

          <button
            type="button"
            onClick={() => handleNavSelect(isDealerUser ? 'dealer:inventory:new' : 'dashboard:create-listing')}
            className="kayard-cta"
            id="cta-sell-car"
            aria-label={isDealerUser ? 'Add Vehicle' : 'Sell Vehicle'}
          >
            <PlusCircle className="w-4 h-4 stroke-[2]" aria-hidden="true" />
            <span className="max-[359px]:hidden">{isDealerUser ? 'Add Vehicle' : 'Sell Vehicle'}</span>
            <span className="min-[360px]:hidden" aria-hidden="true">{isDealerUser ? 'Add' : 'Sell'}</span>
          </button>

            {/* STAGE 4 ACCOUNT/SESSION/IDENTITY CONVERGENCE FIX: while the
                authoritative session check is still in flight, `user` is
                always null, so rendering straight off `user` here showed
                the signed-out "Sign In / Sign Up" button to an
                already-authenticated customer on every reload until
                getMe() resolved. Render a neutral, same-sized placeholder
                instead during that window - it never claims either auth
                state, unlike both branches it replaces. */}
            {authLoading && sessionHinted ? (
              <div className="hidden sm:flex items-center gap-2" aria-hidden="true">
                <div className="w-28 h-10 rounded-xl bg-[#EEF7F5] animate-pulse" />
              </div>
            ) : user ? (
              <div className="relative">
                <button
                  type="button"
                  ref={userButtonRef}
                  onClick={() => {
                    // Account identity is a destination, not a second navigation menu.
                    // All account/workspace actions live in the canonical KAYARD drawer.
                    handleNavSelect('profile');
                  }}
                  className="flex items-center gap-2 p-1.5 pr-2.5 min-h-10 rounded-xl hover:bg-[#F0FAF8] border border-[#D7E7E4] transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#13B8A6]"
                  id="user-profile-menu-button"
                  aria-label={`Open account profile for ${user.name}`}
                >
                  <div className="relative">
                    <AccountAvatar
                      src={user.avatar}
                      name={user.name}
                      className="w-7 h-7 rounded-full object-cover border border-[#0A3340]/30 shadow-2xs text-[9px]"
                    />
                    {hasNotifications && (
                      <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-rose-500 rounded-full border border-white"></span>
                    )}
                  </div>
                  <div className="hidden sm:flex flex-col text-left">
                    <span className="text-xs font-bold text-[#0A3340] leading-none">{user.name}</span>
                    <span className="text-[10px] text-[#64748B]">{String(user.role || '').toLowerCase() === 'user' ? 'Personal account' : isStaffRole(user.role) ? staffRoleLabel(user.role) : user.role === 'dealer' ? 'Verified Dealer' : user.role === 'mechanic' ? 'NTSA Mechanic' : String(user.role || 'Account').replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())}</span>
                  </div>
                </button>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAuthNavigation('/login')}
                  className="kayard-signin"
                  id="btn-auth-main"
                >
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign In / Sign Up</span>
                </button>
              </div>
            )}

        </div>

        {/* Keep the mobile menu as the final, independent header control.
            This guarantees the mobile order: brand, utility actions, menu. */}
        <button
          type="button"
          onClick={focusMobileSearch}
          className="kayard-util kayard-search-mobile"
          aria-label="Search vehicles"
          id="btn-mobile-search"
        >
          <Search className="w-5 h-5 text-[#0A3340]" aria-hidden="true" />
        </button>
        {user && (
          <button
            type="button"
            onClick={() => navigate('/notifications')}
            className="kayard-util kayard-search-mobile kayard-bell-mobile"
            aria-label={hasNotifications ? 'Notifications, unread' : 'Notifications'}
            id="btn-mobile-notifications"
          >
            <Bell className="w-5 h-5 text-[#0A3340]" aria-hidden="true" />
            {/* Only a real unread state (same signal as the account avatar dot) is ever indicated. */}
            {hasNotifications && <span className="kayard-bell-mobile__dot" aria-hidden="true" />}
          </button>
        )}
        <button
          type="button"
          ref={hamburgerRef}
          onClick={() => { if (mobileMenuOpen) setMobileMenuOpen(false); else openMobileMenu(); }}
          className="kayard-util kayard-hamburger"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileMenuOpen}
          aria-controls="kayard-mobile-drawer"
        >
          {mobileMenuOpen ? <X className="w-6 h-6 text-[#0A3340]" aria-hidden="true" /> : <Menu className="w-6 h-6 text-[#0A3340]" aria-hidden="true" />}
        </button>
      </div>

      {/* MOBILE DRAWER NAVIGATION — one premium, scroll-safe surface. */}
      {/* Portalled to <body>: the header has a backdrop-filter, which would otherwise become the containing block of this fixed menu. */}
      {mobileMenuOpen && createPortal(
        <>

          <aside ref={drawerRef} id="kayard-mobile-drawer" tabIndex={-1} className="kayard-mobile-menu kmm-drawer lg:hidden focus:outline-none" role="dialog" aria-modal="true" aria-label="KAYARD.KE mobile navigation">
            <div className="kayard-mobile-menu__surface kmm-surface">
              <div className="kmm-header">
                <span className="kmm-brand" role="img" aria-label={`${branding.logoText || 'KAYARD.KE'} – Vehicle Marketplace`}>
                  <img src="/branding/kayard-ke-logo-dark-wordmark.png" alt="" className="kmm-header__logo" width={168} height={49} decoding="async" aria-hidden="true" />
                  <span className="kmm-brand__tagline" aria-hidden="true"><i /><b>VEHICLE MARKETPLACE</b><i /></span>
                </span>
                <button type="button" onClick={() => { setMobileMenuOpen(false); hamburgerRef.current?.focus(); }} className="kmm-header__close" aria-label="Close navigation menu"><X className="h-6 w-6" aria-hidden="true" /></button>
              </div>
              <div className="kmm-scroll">
                {authLoading && sessionHinted ? (
                  <section className="mb-4 rounded-[22px] border border-white/10 bg-white/[0.05] p-3.5" aria-label="Checking your account" role="status" aria-live="polite">
                    <div className="flex items-center gap-3">
                      <span className="h-11 w-11 shrink-0 animate-pulse rounded-2xl bg-white/10" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block h-3 w-32 max-w-full animate-pulse rounded bg-white/15" aria-hidden="true" />
                        <span className="mt-2 block h-2.5 w-44 max-w-full animate-pulse rounded bg-white/10" aria-hidden="true" />
                        <span className="sr-only">Checking your account session</span>
                      </span>
                    </div>
                  </section>
                ) : user ? (
                  <section className="mb-4 rounded-[22px] border border-white/10 bg-white/[0.07] p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        {user.avatar ? <img src={user.avatar} alt="" className="h-11 w-11 shrink-0 rounded-2xl object-cover ring-1 ring-white/15" /> : <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#0D7187]"><User className="h-5 w-5" /></div>}
                        <div className="min-w-0"><p className="truncate text-sm font-black">{user.name}</p><p className="truncate text-[10px] text-white/55">{user.email}</p><p className="mt-1 text-[9px] font-black uppercase tracking-[.14em] text-[#61D7CA]" data-testid="drawer-role-label">{isStaffRole(user.role) ? staffRoleLabel(user.role) : user.role === 'dealer' ? 'Verified Dealer' : user.role === 'mechanic' ? 'NTSA Mechanic' : 'Personal account'}</p></div>
                      </div>
                      <button type="button" onClick={() => { if (onLogout) onLogout(); setMobileMenuOpen(false); }} className="shrink-0 rounded-xl border border-rose-300/20 bg-rose-400/10 px-3 py-2 text-[10px] font-black text-rose-200">Log out</button>
                    </div>
                  </section>
                ) : null}

                <section className="kmm-nav-section" aria-label="Explore KAYARD.KE">
                  <nav className="kmm-primary" aria-label="Primary">
                    {navItems.map((item) => {
                      const Icon = DRAWER_ICONS[item.id] || item.icon;
                      const active = isSectionActive(item) && activeNav !== 'marketplace'; // the plain home surface carries no highlight (approved reference)
                      const kids = visibleChildren(item, signedIn, isRestrictedWorkspace || (item.id === 'escrow' && user?.role !== 'user'));
                      const hasKids = kids.length > 0;
                      // A row that expands never navigates. When the section's own landing page is not already one of its
                      // destinations, it is listed first so nothing that was reachable before is lost.
                      const overview = hasKids && !kids.some((c) => c.navId === item.navId) ? { id: 'overview', label: `All ${item.label}`, navId: item.navId, href: item.href } : null;
                      const expanded = !!mobileExpandedGroups[item.id];
                      const label = item.id === 'support' ? 'Support & Disputes' : item.label;
                      const rowInner = (<>
                        <Icon className="kmm-row__icon" aria-hidden="true" strokeWidth={1.75} />
                        <span className="kmm-row__label">{label}</span>
                        <ChevronRight className={`kmm-row__chev${expanded ? ' is-open' : ''}`} aria-hidden="true" strokeWidth={2} />
                      </>);
                      return (
                        <div key={item.id} className="kayard-drawer-group kmm-group">
                          {hasKids ? (
                            <button
                              type="button"
                              className={`kmm-row${active ? ' is-active' : ''}`}
                              aria-expanded={expanded}
                              aria-controls={`kayard-drawer-links-${item.id}`}
                              onClick={() => setMobileExpandedGroups((current) => ({ ...current, [item.id]: !current[item.id] }))}
                            >{rowInner}</button>
                          ) : (
                            <a href={item.href} onClick={(e) => handleLinkClick(e, item.navId)} className={`kmm-row${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>{rowInner}</a>
                          )}
                          {hasKids && (
                            <div id={`kayard-drawer-links-${item.id}`} className="kayard-drawer-group__links kmm-sub" hidden={!expanded}>
                              {[...(overview ? [overview] : []), ...kids].map((child) => (
                                <a key={child.id} href={child.href} onClick={(e) => handleLinkClick(e, child.navId)} className="kayard-drawer-chip kmm-sub__link" aria-current={activeNav === child.navId ? 'page' : undefined}>
                                  <span>{child.label}</span>
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </nav>
                </section>

                {!user && !(authLoading && sessionHinted) && (
                  <div className="kmm-actions">
                    <button type="button" onClick={() => handleAuthNavigation('/login')} className="kmm-cta" id="mobile-cta-sign-in">
                      <span>Sign In / Create Account</span><ArrowRight className="kmm-cta__arrow" aria-hidden="true" strokeWidth={2.25} />
                    </button>
                  </div>
                )}

                {user && (
                  <section className="kayard-drawer-panel mb-4 rounded-[22px] border border-white/[0.07] bg-white/[0.035] p-2" aria-labelledby="kayard-drawer-workspace">
                    <span id="kayard-drawer-workspace" className="block px-2 pb-1 pt-1 text-[9px] font-black uppercase tracking-[.2em] text-[#79A9AE]">
                      {isDealerUser ? 'Dealer workspace' : isStaffAccount ? 'Staff workspace' : isMechanicAccount ? 'Provider workspace' : 'Your KAYARD.KE'}
                    </span>
                    <div className="kayard-drawer-list">
                      {user && isDealerUser && <>
                        <button type="button" onClick={() => handleNavSelect('dealer:overview')} className="kayard-drawer-tile"><LayoutDashboard className="h-4 w-4" />Dashboard</button>
                        <button type="button" onClick={() => handleNavSelect('dealer:inventory')} className="kayard-drawer-tile"><Layers className="h-4 w-4" />Inventory</button>
                        <button type="button" onClick={() => handleNavSelect('dealer:leads')} className="kayard-drawer-tile"><MessageSquare className="h-4 w-4" />Leads</button>
                        <button type="button" onClick={() => handleNavSelect('dealer:analytics')} className="kayard-drawer-tile"><BarChart3 className="h-4 w-4" />Analytics</button>
                        <button type="button" onClick={() => handleNavSelect('dealer:settings')} className="kayard-drawer-tile"><Settings className="h-4 w-4" />Settings</button>
                        <button type="button" onClick={() => handleNavSelect('chat')} className="kayard-drawer-tile"><MessageSquare className="h-4 w-4" />Messages {effectiveUnread > 0 && <span className="kayard-drawer-count">{effectiveUnread}</span>}</button>
                        <button type="button" onClick={() => { navigate('/notifications'); setMobileMenuOpen(false); }} className="kayard-drawer-tile"><Bell className="h-4 w-4" />Notifications {notificationUnreadCount > 0 && <span className="kayard-drawer-count kayard-drawer-count--alert">{notificationUnreadCount}</span>}</button>
                      </>}
                      {user && isStaffAccount && <>
                        <button type="button" onClick={() => handleNavSelect('chat')} className="kayard-drawer-tile"><MessageSquare className="h-4 w-4" />Messages {effectiveUnread > 0 && <span className="kayard-drawer-count">{effectiveUnread}</span>}</button>
                        <button type="button" onClick={() => { navigate('/notifications'); setMobileMenuOpen(false); }} className="kayard-drawer-tile"><Bell className="h-4 w-4" />Notifications {notificationUnreadCount > 0 && <span className="kayard-drawer-count kayard-drawer-count--alert">{notificationUnreadCount}</span>}</button>
                        <button type="button" onClick={() => handleAdminRoute('/admin')} className="kayard-drawer-tile"><Settings className="h-4 w-4" />Admin Console</button>
                        <button type="button" onClick={() => handleNavSelect('profile')} className="kayard-drawer-tile"><User className="h-4 w-4" />Account Settings</button>
                      </>}
                      {user && isMechanicAccount && <>
                        <button type="button" onClick={() => handleNavSelect('dashboard')} className="kayard-drawer-tile"><LayoutDashboard className="h-4 w-4" />Dashboard</button>
                        <button type="button" onClick={() => handleNavSelect('inspections')} className="kayard-drawer-tile"><ShieldCheck className="h-4 w-4" />Inspection Portal</button>
                        <button type="button" onClick={() => handleNavSelect('chat')} className="kayard-drawer-tile"><MessageSquare className="h-4 w-4" />Messages {effectiveUnread > 0 && <span className="kayard-drawer-count">{effectiveUnread}</span>}</button>
                        <button type="button" onClick={() => { navigate('/notifications'); setMobileMenuOpen(false); }} className="kayard-drawer-tile"><Bell className="h-4 w-4" />Notifications</button>
                        <button type="button" onClick={() => handleNavSelect('profile')} className="kayard-drawer-tile"><User className="h-4 w-4" />Account Settings</button>
                        <button type="button" onClick={() => handleNavSelect('payments')} className="kayard-drawer-tile"><CreditCard className="h-4 w-4" />Payment History</button>
                      </>}
                      {user && !isRestrictedWorkspace && !isMechanicAccount && <>
                        <button type="button" onClick={() => handleNavSelect('dashboard')} className="kayard-drawer-tile"><LayoutDashboard className="h-4 w-4" />My Account</button>
                        {isSellerRole(user.role) && <button type="button" onClick={() => handleNavSelect('dashboard:my-vehicles')} className="kayard-drawer-tile"><Car className="h-4 w-4" />My Vehicles</button>}
                        <button type="button" onClick={() => handleNavSelect('profile')} className="kayard-drawer-tile"><User className="h-4 w-4" />Account Settings</button>
                        <button type="button" onClick={() => handleNavSelect('chat')} className="kayard-drawer-tile"><MessageSquare className="h-4 w-4" />Messages {effectiveUnread > 0 && <span className="kayard-drawer-count">{effectiveUnread}</span>}</button>
                        <button type="button" onClick={() => { navigate('/notifications'); setMobileMenuOpen(false); }} className="kayard-drawer-tile"><Bell className="h-4 w-4" />Notifications {notificationUnreadCount > 0 && <span className="kayard-drawer-count kayard-drawer-count--alert">{notificationUnreadCount}</span>}</button>
                        <button type="button" onClick={() => handleNavSelect('payments')} className="kayard-drawer-tile"><CreditCard className="h-4 w-4" />Payment History</button>
                      </>}
                    </div>
                  </section>
                )}

                                {!isStaffAccount && (
                  <button type="button" onClick={() => handleNavSelect(isDealerUser ? 'dealer:inventory:new' : 'dashboard:create-listing')} id="mobile-cta-sell-car" className="mb-4 flex min-h-14 w-full items-center justify-between rounded-[20px] border border-[#43D0C2]/40 bg-gradient-to-r from-[#0D7187] to-[#176B87] px-4 text-left text-white shadow-[0_16px_35px_rgba(7,57,68,.22)] active:scale-[.99]"><span className="flex items-center gap-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-white/10"><PlusCircle className="h-5 w-5" /></span><span><strong className="block text-sm font-black">{isDealerUser ? 'Add Vehicle' : 'Sell Vehicle'}</strong><small className="text-[10px] text-white/60">{isDealerUser ? 'Add stock to your inventory' : 'List your vehicle with KAYARD.KE'}</small></span></span><ChevronDown className="h-5 w-5 -rotate-90 text-[#8DE4DB]" /></button>
                )}
                <nav className="kmm-secondary" aria-label="About KAYARD.KE">
                  <a href="/how-it-works" className="kmm-secondary__btn" onClick={(e) => { e.preventDefault(); navigate('/how-it-works'); setMobileMenuOpen(false); }}>How It Works</a>
                  <a href="/about" className="kmm-secondary__btn" onClick={(e) => { e.preventDefault(); navigate('/about'); setMobileMenuOpen(false); }}>About KAYARD.KE</a>
                </nav>
                <div className="flex items-center justify-between border-t border-white/[0.08] px-1 pt-4 text-[10px] text-white/50"><span className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-[#79D8CF]" />{selectedCounty}</span></div>
              </div>
            </div>
          </aside>
        </>,
        document.body
      )}
    </header>
  );
};

export default Navbar;

/** Explicit light/dark selection: the persisted system mode still works if previously chosen. */
function HomepageThemeToggle() {
  const [dark, setDark] = useState(() => resolveTheme(readThemePreference()) === 'dark');
  useEffect(() => {
    const sync = () => setDark(document.documentElement.getAttribute('data-theme') === 'dark');
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    sync();
    const unwatch = watchSystemTheme();
    return () => { observer.disconnect(); unwatch(); };
  }, []);
  return <div className="kayard-home-theme" role="group" aria-label="Site appearance">
    <button type="button" aria-label="Light mode" aria-pressed={!dark} onClick={() => saveThemePreference('light')}><Sun aria-hidden="true" size={18} /></button>
    <button type="button" aria-label="Dark mode" aria-pressed={dark} onClick={() => saveThemePreference('dark')}><Moon aria-hidden="true" size={18} /></button>
  </div>;
}
