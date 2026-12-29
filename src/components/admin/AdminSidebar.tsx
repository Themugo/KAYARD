import BrandMark from '../BrandMark';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Settings, PanelRight, ChevronLeft, Bell, X, ChevronDown, Store, ChartNoAxesCombined, ChartColumn, ShieldCheck, Star, Gavel, ClipboardPen, Globe, LayoutTemplate, UserRound, Building2, BadgeCheck, ContactRound, FileCheck2, CreditCard, MessageSquareText, MessagesSquare, Flag, ClipboardList, Send, Mail, Share2, ShieldAlert, KeyRound, UsersRound, Fingerprint, UserCog, Server, type LucideIcon } from 'lucide-react';
import { useState, useEffect } from 'react';
import { adminAPI } from '../../api/api';
import { ADMIN_NAVIGATION_GROUPS, ADMIN_SETTINGS_SECTION, permittedAdminPaths } from './adminNavigation';
import { canonicalAdminPath, getEffectivePermissions } from '../../utils/permissions';
import { useSocket } from '../../context/SocketContext';

interface LinkItem {
  /** Stable route id for counters and test ids. */
  id: string;
  /** Direct page destination. */
  to: string;
  icon: LucideIcon;
  label: string;
  danger?: boolean;
  /** Canonical path used for active state and counts. */
  memberPaths: string[];
}

interface NavigationGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  links: LinkItem[];
}

const isOnPath = (pathname: string, to: string) => canonicalAdminPath(pathname) === to;

// Badges render only for a verified count above zero (a verified zero needs no badge; an unavailable metric never becomes a zero).
// Link counters come only from the authoritative /admin/stats response. A metric the server reports as unavailable (null) shows no
// counter at all: unavailable is never rendered as zero. Group counters sum only the verified link counters inside the group.
// Distinct semantic icons for direct links; section icon remains a fallback.
const PAGE_ICONS: Record<string, LucideIcon> = {
  '/admin/traffic-analytics': ChartNoAxesCombined, '/admin/market-data': ChartColumn,
  '/admin/moderation': ShieldCheck, '/admin/featured-vehicles': Star,
  '/admin/auctions': Gavel, '/admin/bids': ClipboardPen,
  '/admin/public-platform': Globe, '/admin/site-designs': LayoutTemplate,
  '/admin/users': UserRound, '/admin/sellers': Building2, '/admin/dealer-verifications': BadgeCheck,
  '/admin/private-seller-applications': ContactRound, '/admin/inspector-applications': FileCheck2,
  '/admin/transactions': CreditCard, '/admin/feedback': MessageSquareText, '/admin/chats': MessagesSquare,
  '/admin/reports': Flag, '/admin/reviews': ClipboardList, '/admin/broadcast': Send,
  '/admin/communications': Mail, '/admin/referrals': Share2, '/admin/security-log': ShieldAlert,
  '/admin/platform-recovery': KeyRound, '/admin/staff': UsersRound, '/admin/staff-permissions': Fingerprint,
  '/admin/owners': UserCog, '/admin/webhoist': Server,
};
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

  const permissionScope = [user?._id || user?.id, user?.role, ...getEffectivePermissions(user).sort()].join("|");
  useEffect(() => {
    setNavStats(null);
    setAlertCount(0);
    let active = true;
    const refreshAlerts = () => {
      if (document.visibilityState !== 'visible') return;
      adminAPI.alerts({ limit: 1, read: 'false' })
        .then(data => { if (active && Number.isFinite(Number(data?.unreadCount))) setAlertCount(Math.max(0, Number(data.unreadCount))); })
        .catch(error => { if (active && error?.response?.status === 403) setAlertCount(0); });
    };
    const refreshCounters = () => {
      if (document.visibilityState !== 'visible') return;
      Promise.resolve(adminAPI.stats?.())
        .then(data => { if (active && data?.stats && typeof data.stats === 'object') setNavStats(data.stats); })
        .catch(error => { if (active && error?.response?.status === 403) setNavStats(null); });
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
  }, [realtimeConnected, on, permissionScope]);

  useEffect(() => {
    if (mobileOpen) setCollapsed(false);
  }, [mobileOpen]);

  // Each authorized destination has its own link. Section tabs remain contextual shortcuts.
  const permittedPaths = permittedAdminPaths(user);
  const toLinks = (section: typeof ADMIN_SETTINGS_SECTION): LinkItem[] =>
    section.members.filter(m => permittedPaths.has(m.to)).map(m => ({
      id: m.to === '/admin' ? 'dashboard' : m.to.split('/').pop()!,
      to: m.to, icon: PAGE_ICONS[m.to] || section.icon, label: m.label, memberPaths: [m.to], danger: m.danger,
    }));
  const visibleGroups: NavigationGroup[] = ADMIN_NAVIGATION_GROUPS.map(group => ({
    id: group.id, label: group.label, icon: group.icon,
    links: group.sections.flatMap(toLinks),
  })).filter(group => group.links.length > 0);
  const settingsLink = toLinks(ADMIN_SETTINGS_SECTION)[0] ?? null;

  // Keep the group containing the current route discoverable, including nested routes.
  const activeGroup = visibleGroups.find(group => group.links.some(link => link.memberPaths.some(path => isOnPath(location.pathname, path))));
  useEffect(() => {
    if (activeGroup) setExpandedGroups(current => ({ ...current, [activeGroup.id]: true }));
  }, [activeGroup?.id, location.pathname]);

  // On mobile, open only the group containing the current page. This keeps the
  // first drawer view short and prevents later groups from appearing trapped
  // beneath the pinned footer; every other group remains one tap away.
  useEffect(() => {
    if (!mobileOpen) return;
    setExpandedGroups(Object.fromEntries(
      visibleGroups.map(group => [group.id, group.id === activeGroup?.id]),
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

  const linkCount = (link: LinkItem): number | null => {
    const known = link.memberPaths.map(path => (LINK_COUNTERS[path] ? counterValue(navStats, LINK_COUNTERS[path]) : null)).filter((n): n is number => n !== null);
    return known.length ? known.reduce((a, b) => a + b, 0) : null;
  };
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
            const groupHasActiveRoute = group.links.some(link => link.memberPaths.some(path => isOnPath(location.pathname, path)));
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
                      const sectionActive = link.memberPaths.some(path => isOnPath(location.pathname, path));
                      return (
                        <NavLink
                          key={link.id}
                          to={link.to}
                          end={link.to === '/admin'}
                          aria-current={sectionActive ? 'page' : undefined}
                          className={() => `admin-sidebar__link${sectionActive ? ' is-active' : ''}${link.danger ? ' is-danger' : ''}`}
                          title={collapsed ? link.label : undefined}
                          aria-label={collapsed ? link.label : undefined}
                          onClick={() => { if (mobileOpen) onToggle(); }}
                        >
                          <LinkIcon size={16} aria-hidden="true" />
                          {!collapsed && <span>{link.label}</span>}
                          {!collapsed && (linkCount(link) ?? 0) > 0 && <b className="admin-sidebar__count" data-testid={`link-count-${link.id}`}>{linkCount(link)}</b>}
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
          {settingsLink && (
            <NavLink
              to={settingsLink.to}
              className={({ isActive }) => `admin-sidebar__link admin-sidebar__settings${isActive ? ' is-active' : ''}`}
              title={collapsed ? settingsLink.label : undefined}
              aria-label={collapsed ? settingsLink.label : undefined}
              onClick={() => { if (mobileOpen) onToggle(); }}
            >
              <Settings size={16} aria-hidden="true" />
              {!collapsed && <span>{settingsLink.label}</span>}
            </NavLink>
          )}
        </div>
      </aside>
    </>
  );
}
