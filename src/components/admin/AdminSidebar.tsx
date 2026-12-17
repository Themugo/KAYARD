import BrandMark from '../BrandMark';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Settings, PanelRight, ChevronLeft, Bell, X, ChevronDown, Store, type LucideIcon } from 'lucide-react';
import { useState, useEffect } from 'react';
import { adminAPI } from '../../api/api';
import { ADMIN_NAVIGATION_GROUPS, ADMIN_SETTINGS_SECTION, permittedAdminPaths } from './adminNavigation';
import { useSocket } from '../../context/SocketContext';

interface LinkItem {
  /** Section id (stable, used for counters and test ids). */
  id: string;
  /** Destination of the entry: the first member this administrator may open. */
  to: string;
  icon: LucideIcon;
  label: string;
  danger?: boolean;
  /** Every permitted member path of the section: the entry is active on any of them, and its badge sums their counters. */
  memberPaths: string[];
}

interface NavigationGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  links: LinkItem[];
}

const isOnPath = (pathname: string, to: string) => (to === '/admin' ? pathname === '/admin' : pathname === to || pathname.startsWith(`${to}/`));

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

  // One entry per section (a family of related destinations). Entries appear only when the administrator may open at least one member.
  const permittedPaths = permittedAdminPaths(user);
  const toLink = (section: (typeof ADMIN_SETTINGS_SECTION)): LinkItem | null => {
    const memberPaths = section.members.filter(m => permittedPaths.has(m.to)).map(m => m.to);
    if (!memberPaths.length) return null;
    const current = memberPaths.find(path => isOnPath(location.pathname, path));
    return { id: section.id, to: current ?? memberPaths[0], icon: section.icon, label: section.label, memberPaths, danger: section.members.every(m => m.danger) };
  };
  const visibleGroups: NavigationGroup[] = ADMIN_NAVIGATION_GROUPS.map(group => ({
    id: group.id, label: group.label, icon: group.icon,
    links: group.sections.map(toLink).filter((link): link is LinkItem => link !== null),
  })).filter(group => group.links.length > 0);
  const settingsLink = toLink(ADMIN_SETTINGS_SECTION);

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
