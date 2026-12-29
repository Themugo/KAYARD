import fs from 'node:fs';

const read = (path) => fs.readFileSync(path, 'utf8');
const sidebar = read('src/components/admin/AdminSidebar.tsx') + '\n' + read('src/components/admin/adminNavigation.ts');
const layout = read('src/components/admin/AdminLayout.tsx');
const styles = read('src/styles/kayard-admin-shell.css');
const permissions = read('src/utils/permissions.ts');
const compatibilityLayout = read('src/components/layout/AdminLayout.tsx');
const compatibilitySidebar = read('src/components/layout/AdminSidebar.tsx');
const packageJson = JSON.parse(read('package.json'));
const checks = [];
const add = (label, passed) => checks.push([label, Boolean(passed)]);

const expectedPaths = [
  '/admin', '/admin/users', '/admin/sellers', '/admin/cars', '/admin/moderation',
  '/admin/auctions', '/admin/bids', '/admin/escrows', '/admin/reviews', '/admin/referrals',
  '/admin/chats', '/admin/reports', '/admin/support-tickets', '/admin/feedback',
  '/admin/market-data', '/admin/transactions', '/admin/ntsa-queue', '/admin/inspections',
  '/admin/dealer-verifications', '/admin/inspector-applications', '/admin/security-log',
  '/admin/ads', '/admin/broadcast', '/admin/settings', '/admin/control-room',
  '/admin/staff', '/admin/staff-permissions', '/admin/panic-room', '/admin/webhoist',
  // Phase 13H: destination added by the approved Phase 13E private-seller review work. The 29 original destinations are all still
  // required; the match stays exact, so any further unplanned addition or any removal still fails this check.
  '/admin/private-seller-applications',
  // Maintenance-scope work: permission-only destination. It is visible solely to staff holding the explicit platform_recovery grant
  // (ADMIN_PAGE_ROLES gives no role access), so the 30 established destinations are unchanged for everyone else. Match stays exact.
  '/admin/platform-recovery',
  // Visitor analytics requirement (2026-11-01): superadmin-only Traffic Analytics under Command Centre. Match stays exact.
  '/admin/traffic-analytics',
  '/admin/site-designs',
  '/admin/featured-vehicles',
  // Governance slices 1-3 (owner-approved): application review queue, business directory and platform governance.
  '/admin/applications',
  '/admin/businesses',
  '/admin/platform-governance',
  // Public Platform Management (owner-authorised 2026-12-16): central hub for public content, footer and settings. Match stays exact.
  '/admin/public-platform',
  // Navigation consolidation (2026-12-17): destinations that already existed as registered routes but were only reachable from the dashboard
  // (Provider Governance, Messaging Rules, Owners) are now section tabs. The support duplicate is a redirect, not a destination. Match stays exact.
  '/admin/provider-governance', '/admin/communications', '/admin/owners',
];
const actualPaths = [...sidebar.matchAll(/\{ to: '(\/admin[^']*)'/g)].map(match => match[1]);
const routeSurface = read('src/components/admin/AdminRouteSurface.tsx');
const registeredPaths = new Set([...routeSurface.matchAll(/'((?:\/admin)[^']*)': \{ component:/g)].map(match => match[1]));
add('All 41 navigation destinations (38 established + 3 previously dashboard-only) (29 original + approved private-seller review + permission-only platform recovery + superadmin Traffic Analytics + admin Site Designs + approved Featured Vehicles + governance Applications, Businesses and Platform Governance + Public Platform Management) remain present exactly once', actualPaths.length === expectedPaths.length && new Set(actualPaths).size === expectedPaths.length && expectedPaths.every(path => actualPaths.includes(path)));
add('Every sidebar destination remains registered or resolves to the canonical command centre', actualPaths.every(path => path === '/admin' || registeredPaths.has(path)));
add('Six workflow groups are present (Command Centre, Marketplace, Accounts & Businesses, Finance, Customers & Growth, Platform & Security)', ['Command Centre', 'Marketplace', 'Accounts & Businesses', 'Finance', 'Customers & Growth', 'Platform & Security'].every(label => sidebar.includes(`label: '${label}'`)));
add('Settings is a standalone pinned item outside every group and is the last element of the sidebar', sidebar.includes('ADMIN_SETTINGS_SECTION') && !/links: \[[^\]]*\/admin\/settings/.test(sidebar) && sidebar.indexOf('admin-sidebar__settings') > sidebar.indexOf('View marketplace') && sidebar.indexOf('admin-sidebar__pinned') > sidebar.indexOf('</nav>'));
add('Expandable groups expose aria-expanded and aria-controls', sidebar.includes('aria-expanded={isExpanded}') && sidebar.includes('aria-controls={`admin-nav-group-${group.id}`}'));
add('Current route group is expanded and canonical aliases are recognized', sidebar.includes('canonicalAdminPath(pathname) === to') && sidebar.includes('setExpandedGroups(current => ({ ...current, [activeGroup.id]: true }))'));
add('Existing role/permission filtering and super-admin-only protections remain wired', sidebar.includes('getEffectivePermissions') && sidebar.includes('canOpenAdminPage') && sidebar.includes('canOpenAdminPage(user, member.to, perms)') && permissions.includes('export const PAGE_PERMISSIONS') && permissions.includes('export const SUPERADMIN_ONLY'));
add('Unread alert count remains sourced from the existing alerts API', sidebar.includes("adminAPI.alerts({ limit: 1, read: 'false' })") && sidebar.includes('data.unreadCount'));
add('Mobile drawer includes labelled backdrop and Escape/focus/body-scroll handling', sidebar.includes('className="admin-sidebar-backdrop"') && layout.includes("event.key === 'Escape'") && layout.includes("document.body.style.overflow = 'hidden'") && layout.includes('sidebarToggleRef.current?.focus('));
add('Header identity and role are derived from authenticated user context', layout.includes('const { user, isAuth, loading, sessionStatus } = useAuth()') && layout.includes('user?.name?.trim()') && layout.includes('ROLE_LABELS[user?.role || \'\']'));
add('Responsive and reduced-motion styles remain defined', styles.includes('@media (max-width: 767px)') && styles.includes('@media (prefers-reduced-motion: reduce)'));
add('Compatibility layout/sidebar files remain re-exports of canonical components', compatibilityLayout.includes("from '../admin/AdminLayout'") && compatibilitySidebar.includes("from '../admin/AdminSidebar'"));
add('No new icon dependency was introduced', !packageJson.dependencies?.['@fortawesome/react-fontawesome'] && !packageJson.dependencies?.['@heroicons/react']);

let failed = 0;
for (const [label, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'}: ${label}`);
  if (!passed) failed++;
}
console.log(`Super Admin Phase 1 navigation validation: ${checks.length - failed}/${checks.length} PASS`);
if (failed) process.exit(1);
