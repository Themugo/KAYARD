// Sidebar organisation: every destination exactly once, workflow groups, Settings pinned last and outside every group,
// permissions and active-route behaviour unchanged. Uses the REAL AdminSidebar and permission tables.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';

let authUser: any;
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: authUser, isAuth: true, loading: false, sessionStatus: 'ready' }) }));
vi.mock('../../../api/api', () => ({ adminAPI: { alerts: vi.fn().mockResolvedValue({ unreadCount: 0, alerts: [] }), stats: vi.fn().mockResolvedValue({ stats: { verificationQueue: 3, openEscrows: null, supportQueue: 0 } }) } }));
vi.mock('../../../context/SocketContext', () => ({ useSocket: () => ({ connected: false, on: vi.fn(() => () => {}) }) }));

import AdminSidebar from '../../../components/admin/AdminSidebar';
import { ADMIN_NAVIGATION_GROUPS, ALL_ADMIN_SECTIONS } from '../../../components/admin/adminNavigation';
import { getEffectivePermissions, PAGE_PERMISSIONS, SUPERADMIN_ONLY } from '../../../utils/permissions';

// The complete inventory from the product brief (31 original destinations + Traffic Analytics, added with the visitor analytics requirement).
const INVENTORY: Record<string, string> = {
  '/admin': 'Dashboard', '/admin/users': 'Users', '/admin/sellers': 'Dealers', '/admin/private-seller-applications': 'Personal Accounts',
  '/admin/cars': 'Listings', '/admin/moderation': 'Moderation', '/admin/auctions': 'Auctions', '/admin/bids': 'Bids', '/admin/escrows': 'Escrows',
  '/admin/transactions': 'Transactions', '/admin/ntsa-queue': 'NTSA Queue', '/admin/inspections': 'Inspections', '/admin/dealer-verifications': 'Dealer Verifications', '/admin/applications': 'Registration Applications', '/admin/businesses': 'Businesses & Ownership', '/admin/platform-governance': 'Platform Governance',
  '/admin/inspector-applications': 'Inspector Applications', '/admin/reviews': 'Reviews', '/admin/referrals': 'Referrals', '/admin/chats': 'Chats', '/admin/reports': 'Reports',
  '/admin/support-tickets': 'Support Tickets', '/admin/feedback': 'Feedback', '/admin/market-data': 'Market Data', '/admin/ads': 'Ad Manager', '/admin/broadcast': 'Broadcast',
  '/admin/security-log': 'Security Log', '/admin/settings': 'Settings', '/admin/control-room': 'Control Room', '/admin/staff': 'Staff', '/admin/staff-permissions': 'Staff Permissions',
  '/admin/traffic-analytics': 'Traffic Analytics', '/admin/site-designs': 'Site Designs', '/admin/featured-vehicles': 'Featured Vehicles', '/admin/public-platform': 'Public Platform', '/admin/panic-room': 'Panic Room', '/admin/platform-recovery': 'Platform Recovery', '/admin/webhoist': 'System Overview',
};
const mount = (route = '/admin', props: Partial<{ mobileOpen: boolean }> = {}) =>
  render(<MemoryRouter initialEntries={[route]}><AdminSidebar mobileOpen={!!props.mobileOpen} onToggle={() => {}} /></MemoryRouter>);
afterEach(() => cleanup());
const superadmin = () => { authUser = { id: 's', role: 'superadmin', permissions: [], platformRecovery: true }; };

describe('destinations', () => {
  const members = ALL_ADMIN_SECTIONS.flatMap((section) => section.members.map((m) => m.to));
  it('every one of the 35 original destinations belongs to exactly one section (none dropped, none duplicated)', () => {
    expect(members.filter((to, i) => members.indexOf(to) !== i)).toEqual([]);
    for (const to of Object.keys(INVENTORY)) expect(members, to).toContain(to);
  });
  it('the sidebar has one direct link per registered navigation member, with none duplicated', () => {
    superadmin(); mount();
    const hrefs = Array.from(document.querySelectorAll('aside a')).map(a => a.getAttribute('href')).filter(h => h !== '/');
    expect(hrefs).toHaveLength(members.length);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const to of members) expect(hrefs).toContain(to);
  });
  it('every section member is registered with the admin route surface (no dead links)', () => {
    const surface = fs.readFileSync(path.resolve(process.cwd(), 'src/components/admin/AdminRouteSurface.tsx'), 'utf8');
    const registered = new Set([...surface.matchAll(/'((?:\/admin)[^']*)': \{ component:/g)].map((m) => m[1]));
    for (const to of members) expect(to === '/admin' || registered.has(to), to).toBe(true);
  });
});

describe('grouping', () => {
  it('uses six workflow groups in operating order, each with concise labels and no empty group', () => {
    superadmin(); mount();
    const labels = Array.from(document.querySelectorAll('.admin-sidebar__group-toggle')).map((b) => b.textContent!.trim());
    expect(labels).toEqual(ADMIN_NAVIGATION_GROUPS.map((g) => g.label));
    expect(labels).toEqual(['Command Centre', 'Marketplace', 'Accounts & Businesses', 'Finance', 'Customers & Growth', 'Platform & Security']);
    for (const l of labels) expect(l.length).toBeLessThanOrEqual(24);
    for (const g of Array.from(document.querySelectorAll('.admin-sidebar__group'))) expect(g.querySelectorAll('a').length).toBeGreaterThan(0);
  });
  it('related work sits together (applications, people, money, customer care)', () => {
    superadmin(); mount();
    const group = (name: string) => within(screen.getByRole('button', { name: new RegExp(`^${name}`) }).closest('section') as HTMLElement);
    expect(group('Accounts & Businesses').getAllByRole('link').map((a) => a.textContent)).toEqual(['Applications', 'Dealer Verification', 'Personal Accounts', 'Inspector Applications', 'Users', 'Dealers', 'Businesses & Ownership']);
    expect(group('Finance').getAllByRole('link').map((a) => a.textContent)).toEqual(['Escrow & Payments', 'Transactions']);
    expect(group('Customers & Growth').getAllByRole('link').map((a) => a.textContent)).toEqual(['Support Tickets', 'Feedback', 'Reports', 'Chats', 'Reviews', 'Ad Manager', 'Broadcast', 'Messaging Rules', 'Referrals']);
  });
  it('the four application queues are one section whose tabs reach each of them', () => {
    const applications = ALL_ADMIN_SECTIONS.find((s) => s.id === 'applications')!;
    expect(applications.members.map((m) => m.to)).toEqual(['/admin/applications', '/admin/dealer-verifications', '/admin/private-seller-applications', '/admin/inspector-applications']);
  });
});

describe('counters come only from verified stats', () => {
  it('shows verified non-zero counters, omits zero and unavailable ones (null is not 0) and sums only verified counters per group', async () => {
    superadmin(); mount();
    expect((await screen.findByTestId('link-count-dealer-verifications')).textContent).toBe('3');
    expect(screen.queryByTestId('link-count-support-tickets')).toBeNull(); // a verified zero needs no badge
    expect(screen.queryByTestId('link-count-escrows')).toBeNull();
    expect(screen.getByTestId('group-count-accounts-onboarding').textContent).toBe('3');
    expect(screen.queryByTestId('group-count-finance')).toBeNull();
  });
  it('group collapse is independent: collapsing one group leaves the others expanded', () => {
    superadmin(); mount();
    const toggles = Array.from(document.querySelectorAll('.admin-sidebar__group-toggle')) as HTMLElement[];
    fireEvent.click(toggles[3]);
    expect(toggles[3].getAttribute('aria-expanded')).toBe('false');
    expect(toggles.filter((t, i) => i !== 3).every((t) => t.getAttribute('aria-expanded') === 'true')).toBe(true);
  });
});

describe('Settings is standalone and pinned last', () => {
  it('is not inside any group and is the very last link in the sidebar', () => {
    superadmin(); mount();
    const settings = screen.getByRole('link', { name: 'Settings' });
    expect(settings.closest('.admin-sidebar__group')).toBeNull();
    expect(settings.closest('.admin-sidebar__navigation')).toBeNull();
    expect(settings.getAttribute('href')).toBe('/admin/settings');
    const all = Array.from(document.querySelectorAll('aside a, aside button'));
    expect(all[all.length - 1]).toBe(settings);
  });
  it('stays visible and reachable when every group is collapsed, and when the sidebar itself is collapsed', () => {
    superadmin(); mount('/admin/settings');
    for (const b of Array.from(document.querySelectorAll('.admin-sidebar__group-toggle')) as HTMLElement[]) if (b.getAttribute('aria-expanded') === 'true') fireEvent.click(b);
    for (const b of Array.from(document.querySelectorAll('.admin-sidebar__group-toggle')) as HTMLElement[]) expect(b.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('link', { name: 'Settings' }).closest('[hidden]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Collapse admin sidebar/ }));
    const collapsed = screen.getByRole('link', { name: 'Settings' });
    expect(collapsed.getAttribute('aria-label')).toBe('Settings'); // icon-only mode keeps an accessible name
  });
  it('is pinned on the mobile drawer too and closes the drawer on use', () => {
    superadmin();
    const toggled = vi.fn();
    render(<MemoryRouter initialEntries={['/admin']}><AdminSidebar mobileOpen onToggle={toggled} /></MemoryRouter>);
    const settings = screen.getByRole('link', { name: 'Settings' });
    expect(settings.closest('.admin-sidebar__pinned')).not.toBeNull();
    fireEvent.click(settings);
    expect(toggled).toHaveBeenCalled();
  });
  it('is highlighted on the canonical settings route with trailing slashes', () => {
    superadmin(); mount('/admin/settings///');
    expect(screen.getByRole('link', { name: 'Settings' }).className).toContain('is-active');
  });
});

describe('authorization behaviour is unchanged', () => {
  it('superadmin-only and danger destinations stay hidden from other staff; Settings follows its existing permission rule', () => {
    authUser = { id: 'm', role: 'marketing', permissions: [] };
    mount();
    for (const label of ['Staff & Access']) expect(screen.queryByRole('link', { name: label })).toBeNull();
    const perms = getEffectivePermissions(authUser);
    const required = PAGE_PERMISSIONS['/admin/settings'];
    const expectVisible = !SUPERADMIN_ONLY.has('/admin/settings') && (!required || perms.includes(required));
    expect(!!screen.queryByRole('link', { name: 'Settings' })).toBe(expectVisible);
  });
  it('admin role sees exactly what its permissions allow, and the pinned footer never lists a link the role cannot open', () => {
    authUser = { id: 'a', role: 'admin', permissions: [] };
    mount();
    const perms = getEffectivePermissions(authUser);
    for (const a of Array.from(document.querySelectorAll('aside a')) as HTMLAnchorElement[]) {
      const to = a.getAttribute('href')!;
      if (to === '/') continue;
      expect(SUPERADMIN_ONLY.has(to), to).toBe(false);
      const required = PAGE_PERMISSIONS[to];
      if (required) expect(perms.includes(required), to).toBe(true);
    }
  });
});

// Route-registry completeness: every registered admin route is either in the sidebar, an alias of a sidebar destination, or listed (with an honest
// status) in the Super Admin capability inventory, so no admin page is orphaned. No destination appears twice in the sidebar.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEPARTMENT_CAPABILITIES } from '../../../features/AdminDepartmentCapabilities';

describe('Admin route registry has no orphans or duplicate sidebar destinations', () => {
  const registry = readFileSync(resolve(__dirname, '../../../components/admin/AdminRouteSurface.tsx'), 'utf8');
  const sidebar = readFileSync(resolve(__dirname, '../../../components/admin/adminNavigation.ts'), 'utf8');
  const routes = Array.from(registry.matchAll(/'(\/admin[^']*)':\s*\{/g)).map((m) => m[1]);
  const nav = Array.from(sidebar.matchAll(/to: '(\/admin[^']*)'/g)).map((m) => m[1]);
  const inventory = new Set(DEPARTMENT_CAPABILITIES.flatMap((d) => d.capabilities.map((c) => c.href).filter(Boolean) as string[]));
  // Aliases / surfaces reached from the dashboard rather than the sidebar (documented in the route audit matrix).
  const DASHBOARD_REACHED = new Set<string>();

  it('lists no sidebar destination twice', () => {
    expect(nav.filter((to, i) => nav.indexOf(to) !== i)).toEqual([]);
  });
  it('every registered route is reachable from the sidebar, the dashboard or the capability inventory', () => {
    const orphans = routes.filter((r) => r !== '/admin' && !nav.includes(r) && !inventory.has(r) && !DASHBOARD_REACHED.has(r));
    expect(orphans).toEqual([]);
  });
  it('every sidebar destination is a registered route', () => {
    expect(nav.filter((to) => to !== '/admin' && !routes.includes(to))).toEqual([]);
  });
});
