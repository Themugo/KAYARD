import BrandMark from '../BrandMark';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  LayoutDashboard, Users, Car, ShieldCheck, LifeBuoy, Gavel, Lock, DollarSign, UserCheck, Star, Shield, Crown, PanelRight, ChevronLeft,
  Activity, Megaphone, Settings, AlertTriangle, ClipboardCheck, ClipboardList, Landmark, Scale, BarChart3,
  Gift, MessageSquare, TrendingUp, Bell, X, type LucideIcon, Flag, TicketCheck,
  Radio, ChevronDown, BriefcaseBusiness, Building2, Wrench,
  BadgeCheck, UserSearch, IdCard, Gauge, Server, KeyRound, MessageSquareText, Store, Globe, Palette, Sparkles, PanelsTopLeft,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import { adminAPI } from '../../api/api';
import { getEffectivePermissions, canOpenAdminPage } from '../../utils/permissions';
import { useSocket } from '../../context/SocketContext';

interface LinkItem {
  to: string;
  icon: LucideIcon;
  label: string;
  superadmin?: boolean;
  danger?: boolean;
}

interface NavigationGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  links: LinkItem[];
}

// Grouped by the work an administrator is doing, in the order a day usually runs: look at the platform, run the marketplace, onboard and
// verify the people who sell on it, handle money, look after customers, grow the business, then administer the platform itself.
// Every destination from the previous four-group layout is kept exactly once; only grouping and order changed. Settings is NOT in a
// group: it is pinned to the bottom of the sidebar (see SETTINGS_LINK) so it is reachable whatever is expanded or collapsed.
const NAVIGATION_GROUPS: NavigationGroup[] = [
  {
    id: 'command-centre', label: 'Command Centre', icon: LayoutDashboard,
    links: [
      { to: '/admin', icon: LayoutDashboard, label: 'Dashboard' },
      { to: '/admin/traffic-analytics', icon: Globe, label: 'Traffic Analytics', superadmin: true },
    ],
  },
  {
    id: 'marketplace', label: 'Marketplace', icon: Car,
    links: [
      { to: '/admin/cars', icon: Car, label: 'Listings' },
      { to: '/admin/moderation', icon: ShieldCheck, label: 'Moderation' },
      { to: '/admin/public-platform', icon: PanelsTopLeft, label: 'Public Platform' },
      { to: '/admin/featured-vehicles', icon: Sparkles, label: 'Featured Vehicles' },
      { to: '/admin/auctions', icon: Activity, label: 'Auctions' },
      { to: '/admin/bids', icon: Gavel, label: 'Bids' },
      { to: '/admin/inspections', icon: BarChart3, label: 'Inspections' },
      { to: '/admin/ntsa-queue', icon: ClipboardCheck, label: 'NTSA Queue' },
    ],
  },
  {
    id: 'accounts-onboarding', label: 'Accounts & Onboarding', icon: UserCheck,
    links: [
      { to: '/admin/applications', icon: ClipboardList, label: 'Registration Applications' },
      { to: '/admin/businesses', icon: Landmark, label: 'Businesses & Ownership' },
      { to: '/admin/users', icon: Users, label: 'Users' },
      // Route paths are unchanged (bookmarks, permissions and history keep working); only the labels follow the business rules:
      // dealers are a business identity, and personal accounts are free/open with no approval (the page keeps restrictions + history).
      { to: '/admin/sellers', icon: UserCheck, label: 'Dealers' },
      { to: '/admin/dealer-verifications', icon: BadgeCheck, label: 'Dealer Verifications' },
      { to: '/admin/private-seller-applications', icon: IdCard, label: 'Personal Accounts' },
      { to: '/admin/inspector-applications', icon: UserSearch, label: 'Inspector Applications' },
    ],
  },
  {
    id: 'finance', label: 'Finance', icon: DollarSign,
    links: [
      { to: '/admin/escrows', icon: Lock, label: 'Escrows' },
      { to: '/admin/transactions', icon: DollarSign, label: 'Transactions' },
    ],
  },
  {
    id: 'customer-care', label: 'Customer Care', icon: Building2,
    links: [
      { to: '/admin/support-tickets', icon: TicketCheck, label: 'Support Tickets' },
      { to: '/admin/reports', icon: Flag, label: 'Reports' },
      { to: '/admin/chats', icon: MessageSquare, label: 'Chats' },
      { to: '/admin/reviews', icon: Star, label: 'Reviews' },
      { to: '/admin/feedback', icon: MessageSquareText, label: 'Feedback' },
    ],
  },
  {
    id: 'growth', label: 'Growth & Insight', icon: TrendingUp,
    links: [
      { to: '/admin/market-data', icon: TrendingUp, label: 'Market Data' },
      { to: '/admin/ads', icon: Megaphone, label: 'Ad Manager' },
      { to: '/admin/broadcast', icon: Radio, label: 'Broadcast' },
      { to: '/admin/referrals', icon: Gift, label: 'Referrals' },
    ],
  },
  {
    id: 'platform-security', label: 'Platform & Security', icon: Wrench,
    links: [
      { to: '/admin/security-log', icon: Shield, label: 'Security Log' },
      { to: '/admin/control-room', icon: Gauge, label: 'Control Room' },
      { to: '/admin/platform-governance', icon: Scale, label: 'Platform Governance', superadmin: true },
      { to: '/admin/staff', icon: Crown, label: 'Staff', superadmin: true },
      { to: '/admin/staff-permissions', icon: KeyRound, label: 'Staff Permissions', superadmin: true },
      { to: '/admin/panic-room', icon: AlertTriangle, label: 'Panic Room', danger: true },
      { to: '/admin/site-designs', icon: Palette, label: 'Site Designs' },
      { to: '/admin/platform-recovery', icon: LifeBuoy, label: 'Platform Recovery' },
      { to: '/admin/webhoist', icon: Server, label: 'System Overview', superadmin: true },
    ],
  },
];

// Standalone, never inside a collapsible group, rendered last in the sidebar. Same route and same permission rule as before.
const SETTINGS_LINK: LinkItem = { to: '/admin/settings', icon: Settings, label: 'Settings' };

// Badges render only for a verified count above zero (a verified zero needs no badge; an unavailable metric never becomes a zero).
// Link counters come only from the authoritative /admin/stats response. A metric the server reports as unavailable (null) shows no
// counter at all: unavailable is never rendered as zero. Group counters sum only the verified link counters inside the group.
const LINK_COUNTERS: Record<string, string> = {
  '/admin/dealer-verifications': 'verificationQueue',
  '/admin/escrows': 'openEscrows',
  '/admin/support-tickets': 'supportQueue',
};
const counterValue = (stats: Record<string, unknown> | null, key: string): number | null => {
  const value = stats?.[key];
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
};

const ELIGIBLE_ROLES = ['superadmin', 'admin', 'moderator', 'escrow_officer', 'marketing', 'ad_manager', 'accounts', 'technical_support', 'hr', 'ghost_checker'];

const roleLinks = (user: { role?: string; permissions?: string[] }): LinkItem[] => {
  const role = user?.role;
  const everyLink = [...NAVIGATION_GROUPS.flatMap(group => group.links), SETTINGS_LINK];
  if (role === 'superadmin') return everyLink;
  const perms = getEffectivePermissions(user);
  return everyLink.filter(link => {
    if (link.danger || link.superadmin) return false;
    return canOpenAdminPage(user, link.to, perms);
  });
};

interface AdminSidebarProps {
  mobileOpen: boolean;
  onToggle: () => void;
}

export default function AdminSidebar({ mobileOpen, onToggle }: AdminSidebarProps) {
  const { user } = useAuth();
  const { connected: realtimeConnected, on } = useSocket();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    'command-centre': true,
    'marketplace': true,
    'accounts-onboarding': true,
    'finance': true,
    'customer-care': true,
    'growth': true,
    'platform-security': true,
  });
  const [alertCount, setAlertCount] = useState(0);
  const [navStats, setNavStats] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    let active = true;
    const refreshAlerts = () => {
      if (document.visibilityState !== 'visible') return;
      adminAPI.alerts({ limit: 1, read: 'false' })
        .then(data => { if (active && Number.isFinite(Number(data?.unreadCount))) setAlertCount(Math.max(0, Number(data.unreadCount))); })
        .catch(() => { /* Keep the last verified count; a failed request is not zero alerts. */ });
    };
    const refreshCounters = () => {
      if (document.visibilityState !== 'visible') return;
      Promise.resolve(adminAPI.stats?.())
        .then(data => { if (active && data?.stats && typeof data.stats === 'object') setNavStats(data.stats); })
        .catch(() => { /* Keep the last verified counters; a failed request is not zero. */ });
    };
    refreshAlerts();
    refreshCounters();
    const interval = window.setInterval(() => { refreshAlerts(); refreshCounters(); }, 60_000);
    document.addEventListener('visibilitychange', refreshAlerts);
    const offAlert = realtimeConnected ? on('adminAlert', refreshAlerts) : undefined;
    const offControlPlane = realtimeConnected ? on('controlPlaneUpdated', refreshAlerts) : undefined;
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshAlerts);
      offAlert?.();
      offControlPlane?.();
    };
  }, [realtimeConnected, on]);

  useEffect(() => {
    if (mobileOpen) setCollapsed(false);
  }, [mobileOpen]);

  const permittedLinks = new Set(user ? roleLinks(user).map(link => link.to) : []);
  const visibleGroups = NAVIGATION_GROUPS.map(group => ({
    ...group,
    links: group.links.filter(link => permittedLinks.has(link.to)),
  })).filter(group => group.links.length > 0);

  // Keep the group containing the current route discoverable, including nested routes.
  const activeGroup = visibleGroups.find(group => group.links.some(link =>
    link.to === '/admin' ? location.pathname === '/admin' : location.pathname === link.to || location.pathname.startsWith(`${link.to}/`),
  ));
  useEffect(() => {
    if (activeGroup) setExpandedGroups(current => ({ ...current, [activeGroup.id]: true }));
  }, [activeGroup?.id, location.pathname]);

  // On mobile, open only the group containing the current page. This keeps the
  // first drawer view short and prevents later groups from appearing trapped
  // beneath the pinned footer; every other group remains one tap away.
  useEffect(() => {
    if (!mobileOpen) return;
    setExpandedGroups(Object.fromEntries(
      NAVIGATION_GROUPS.map(group => [group.id, group.id === activeGroup?.id]),
    ));
  }, [mobileOpen, activeGroup?.id]);

  // When the drawer opens, bring the current destination into view inside the
  // scrollable navigation region without scrolling the page behind the drawer.
  useEffect(() => {
    if (!mobileOpen) return;
    const frame = window.requestAnimationFrame(() => {
      const navigation = document.querySelector<HTMLElement>('.admin-sidebar__navigation');
      const activeLink = navigation?.querySelector<HTMLElement>('.admin-sidebar__link.is-active');
      if (!navigation || !activeLink) return;
      const navRect = navigation.getBoundingClientRect();
      const linkRect = activeLink.getBoundingClientRect();
      if (linkRect.top < navRect.top || linkRect.bottom > navRect.bottom) {
        navigation.scrollTop += linkRect.top - navRect.top - Math.max(12, (navRect.height - linkRect.height) / 2);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [mobileOpen, activeGroup?.id, location.pathname, expandedGroups]);

  const linkCount = (link: LinkItem): number | null => (LINK_COUNTERS[link.to] ? counterValue(navStats, LINK_COUNTERS[link.to]) : null);
  const groupCount = (group: NavigationGroup): number | null => {
    const known = group.links.map(linkCount).filter((n): n is number => n !== null);
    return known.length ? known.reduce((a, b) => a + b, 0) : null;
  };

  if (!user || !ELIGIBLE_ROLES.includes(user.role || '')) return null;

  return (
    <>
      {mobileOpen && <button type="button" className="admin-sidebar-backdrop" onClick={onToggle} aria-label="Close admin navigation" />}
      <aside
        id="admin-sidebar-navigation"
        className={`admin-sidebar${mobileOpen ? ' open' : ''}${collapsed ? ' is-collapsed' : ''}`}
        aria-label="Administration navigation"
        role={mobileOpen ? 'dialog' : undefined}
        aria-modal={mobileOpen ? true : undefined}
        aria-describedby={mobileOpen ? 'admin-sidebar-navigation-help' : undefined}
        aria-labelledby={mobileOpen ? 'admin-sidebar-title' : undefined}
        tabIndex={mobileOpen ? -1 : undefined}
      >
        <div className="admin-sidebar__brand">
          {!collapsed && (
            <div className="admin-sidebar__brand-copy">
              <span className="admin-sidebar__eyebrow"><BrandMark tone="dark" size={26} nameClassName="admin-sidebar__brand-name" /></span>
              <span className="admin-sidebar__brand-title" id="admin-sidebar-title">Admin Console</span>
            </div>
          )}
          <div className="admin-sidebar__controls">
            {mobileOpen && (
              <button type="button" className="admin-sidebar__icon-button admin-sidebar__mobile-close" onClick={onToggle} aria-label="Close sidebar">
                <X size={17} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="admin-sidebar__icon-button admin-sidebar__collapse"
              onClick={() => setCollapsed(value => !value)}
              aria-label={collapsed ? 'Expand admin sidebar' : 'Collapse admin sidebar'}
              aria-expanded={!collapsed}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelRight size={17} aria-hidden="true" /> : <ChevronLeft size={17} aria-hidden="true" />}
            </button>
          </div>
        </div>

        <nav className="admin-sidebar__navigation" aria-label="Admin sections" id="admin-sidebar-navigation-help">
          {visibleGroups.map(group => {
            const GroupIcon = group.icon;
            const isExpanded = expandedGroups[group.id] ?? true;
            const groupHasActiveRoute = group.links.some(link =>
              link.to === '/admin' ? location.pathname === '/admin' : location.pathname === link.to || location.pathname.startsWith(`${link.to}/`),
            );
            return (
              <section className={`admin-sidebar__group${groupHasActiveRoute ? ' has-active-route' : ''}`} key={group.id}>
                {!collapsed ? (
                  <button
                    type="button"
                    className="admin-sidebar__group-toggle"
                    aria-label={`${group.label} navigation`}
                    aria-expanded={isExpanded}
                    aria-controls={`admin-nav-group-${group.id}`}
                    onClick={() => setExpandedGroups(current => ({ ...current, [group.id]: !(current[group.id] ?? true) }))}
                  >
                    <GroupIcon size={14} aria-hidden="true" />
                    <span>{group.label}</span>
                    {(groupCount(group) ?? 0) > 0 && <b className="admin-sidebar__count" data-testid={`group-count-${group.id}`} aria-label={`${groupCount(group)} items need attention`}>{groupCount(group)}</b>}
                    <ChevronDown className="admin-sidebar__group-chevron" size={14} aria-hidden="true" />
                  </button>
                ) : (
                  <div className="admin-sidebar__collapsed-group-label" title={group.label} aria-label={group.label}>
                    <GroupIcon size={15} aria-hidden="true" />
                  </div>
                )}
                <div className="admin-sidebar__links" id={`admin-nav-group-${group.id}`} hidden={!collapsed && !isExpanded}>
                    {group.links.map(link => {
                      const LinkIcon = link.icon;
                      return (
                        <NavLink
                          key={link.to}
                          to={link.to}
                          end={link.to === '/admin'}
                          className={({ isActive }) => `admin-sidebar__link${isActive ? ' is-active' : ''}${link.danger ? ' is-danger' : ''}`}
                          title={collapsed ? link.label : undefined}
                          aria-label={collapsed ? link.label : undefined}
                          onClick={() => { if (mobileOpen) onToggle(); }}
                        >
                          <LinkIcon size={16} aria-hidden="true" />
                          {!collapsed && <span>{link.label}</span>}
                          {!collapsed && (linkCount(link) ?? 0) > 0 && <b className="admin-sidebar__count" data-testid={`link-count-${link.to}`}>{linkCount(link)}</b>}
                        </NavLink>
                      );
                    })}
                </div>
              </section>
            );
          })}
        </nav>

        {alertCount > 0 && (
          <div className="admin-sidebar__alerts" role="status" aria-live="polite" title={`${alertCount} unread alert${alertCount !== 1 ? 's' : ''}`}>
            <Bell size={15} aria-hidden="true" />
            {!collapsed && <span>{alertCount} unread alert{alertCount !== 1 ? 's' : ''}</span>}
            {collapsed && <span className="admin-sidebar__alert-dot" aria-hidden="true" />}
          </div>
        )}

        {/* Pinned footer: outside every group, so it stays visible however the groups above are expanded or collapsed. Settings is the last item. */}
        <div className="admin-sidebar__footer admin-sidebar__pinned">
          <Link className="admin-sidebar__link" to="/" title={collapsed ? 'View marketplace' : undefined} aria-label={collapsed ? 'View marketplace' : undefined} onClick={() => { if (mobileOpen) onToggle(); }}>
            <Store size={16} aria-hidden="true" />
            {!collapsed && <span>View marketplace</span>}
          </Link>
          {permittedLinks.has(SETTINGS_LINK.to) && (
            <NavLink
              to={SETTINGS_LINK.to}
              className={({ isActive }) => `admin-sidebar__link admin-sidebar__settings${isActive ? ' is-active' : ''}`}
              title={collapsed ? SETTINGS_LINK.label : undefined}
              aria-label={collapsed ? SETTINGS_LINK.label : undefined}
              onClick={() => { if (mobileOpen) onToggle(); }}
            >
              <Settings size={16} aria-hidden="true" />
              {!collapsed && <span>{SETTINGS_LINK.label}</span>}
            </NavLink>
          )}
        </div>
      </aside>
    </>
  );
}
