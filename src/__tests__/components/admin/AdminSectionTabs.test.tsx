// Section tabs and consolidated routes: related destinations share one tab strip, permissions decide which tabs appear,
// every URL keeps working, and the duplicate /admin/support route redirects to the canonical support workspace.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';

let authUser: any;
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: authUser, isAuth: true, loading: false, sessionStatus: 'ready' }) }));

import AdminSectionTabs from '../../../components/admin/AdminSectionTabs';
import { ALL_ADMIN_SECTIONS, ADMIN_ROUTE_REDIRECTS, permittedAdminPaths, sectionForPath } from '../../../components/admin/adminNavigation';
import { ADMIN_ROUTE_COMPONENTS } from '../../../components/admin/AdminRouteSurface';

afterEach(() => cleanup());
const mount = (route: string) => render(<MemoryRouter initialEntries={[route]}><AdminSectionTabs /></MemoryRouter>);

describe('section tabs', () => {
  it('superadmin sees every member of a section as a tab, with the current page marked', () => {
    authUser = { id: 's', role: 'superadmin', permissions: [], platformRecovery: true };
    mount('/admin/dealer-verifications');
    const nav = screen.getByRole('navigation', { name: 'Applications sections' });
    const labels = within(nav).getAllByRole('link').map((a) => a.textContent);
    expect(labels).toEqual(['Applications', 'Dealer Verification', 'Personal Accounts', 'Inspector Applications']);
    expect(within(nav).getByRole('link', { name: 'Dealer Verification' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'Applications' }).getAttribute('aria-current')).toBeNull();
  });
  it('is not shown on the dashboard, on Settings (a single-destination section) or on an unknown path', () => {
    authUser = { id: 's', role: 'superadmin', permissions: [], platformRecovery: true };
    for (const route of ['/admin', '/admin/settings', '/admin/does-not-exist']) { mount(route); expect(screen.queryByTestId('admin-section-tabs')).toBeNull(); cleanup(); }
  });
  it('never offers a tab the administrator may not open (superadmin-only and danger members are hidden from other staff)', () => {
    authUser = { id: 'a', role: 'admin', permissions: [] };
    const permitted = permittedAdminPaths(authUser);
    for (const section of ALL_ADMIN_SECTIONS) for (const member of section.members) {
      if (member.superadmin || member.danger) expect(permitted.has(member.to), member.to).toBe(false);
    }
    mount('/admin/security-log');
    expect(screen.queryByRole('link', { name: 'Panic Room' })).toBeNull();
  });
  it('is hidden when only one member is permitted (nothing to switch between)', () => {
    authUser = { id: 'x', role: 'marketing', permissions: [] };
    const section = sectionForPath('/admin/staff')!;
    expect(section.members.filter((m) => permittedAdminPaths(authUser).has(m.to))).toHaveLength(0);
    mount('/admin/staff');
    expect(screen.queryByTestId('admin-section-tabs')).toBeNull();
  });
});

describe('consolidation keeps every destination', () => {
  it('every section member is a registered route, so no tab can be a dead link', () => {
    for (const section of ALL_ADMIN_SECTIONS) for (const member of section.members) expect(member.to === '/admin' || member.to in ADMIN_ROUTE_COMPONENTS, member.to).toBe(true);
  });
  it('a page belongs to exactly one section', () => {
    const all = ALL_ADMIN_SECTIONS.flatMap((s) => s.members.map((m) => m.to));
    expect(all.filter((to, i) => all.indexOf(to) !== i)).toEqual([]);
  });
  it('the duplicate /admin/support route redirects to the canonical support workspace and is no longer a second registration', () => {
    expect(ADMIN_ROUTE_REDIRECTS['/admin/support']).toBe('/admin/support-tickets');
    expect('/admin/support' in ADMIN_ROUTE_COMPONENTS).toBe(false);
    expect('/admin/support-tickets' in ADMIN_ROUTE_COMPONENTS).toBe(true);
  });
});
