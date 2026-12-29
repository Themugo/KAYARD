import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, within, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let authUser: any;
vi.mock('../../../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, isAuth: true, loading: false, sessionStatus: 'ready' }),
  SessionRecovery: () => null,
}));
vi.mock('../../../context/SocketContext', () => ({ useSocket: () => ({ connected: false, on: vi.fn(() => () => {}) }) }));
vi.mock('../../../api/api', () => ({ adminAPI: { alerts: vi.fn().mockResolvedValue({ unreadCount: 4, alerts: [] }), stats: vi.fn().mockResolvedValue({ stats: {} }) } }));

import AdminLayout from '../../../components/admin/AdminLayout';

const mount = (path: string) => render(
  <MemoryRouter initialEntries={[path]}><AdminLayout><div>page-body</div></AdminLayout></MemoryRouter>,
);

beforeEach(() => { authUser = { id: 'u1', name: 'Amina Otieno', role: 'superadmin', permissions: [], platformRecovery: true }; });
afterEach(() => cleanup());

describe('Super Admin shell', () => {
  it('renders one canonical sidebar, header and content region', () => {
    mount('/admin/users');
    expect(screen.getAllByRole('complementary', { name: 'Administration navigation' })).toHaveLength(1);
    expect(screen.getAllByRole('banner')).toHaveLength(1);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByText('page-body')).toBeTruthy();
  });

  it('shows the authenticated identity in the header, never a placeholder', () => {
    mount('/admin');
    const identity = screen.getByRole('group', { name: /Signed in as Amina Otieno, Super Admin/ });
    expect(within(identity).getByText('Amina Otieno')).toBeTruthy();
    expect(within(identity).getByText('AO')).toBeTruthy();
  });

  it('uses readable breadcrumb labels including acronyms', () => {
    mount('/admin/ntsa-queue');
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByText('NTSA queue')).toBeTruthy();
    expect(within(crumbs).getByText('NTSA queue').getAttribute('aria-current')).toBe('page');
  });

  it('offers a way back to the marketplace', () => {
    mount('/admin');
    expect(screen.getByRole('link', { name: /View marketplace/ }).getAttribute('href')).toBe('/');
  });

  it('gives every direct sidebar entry a recognizable icon', () => {
    mount('/admin');
    const links = Array.from(document.querySelectorAll('.admin-sidebar__links a, .admin-sidebar__settings')).filter((a) => a.getAttribute('href') !== '/');
    expect(links.length).toBeGreaterThanOrEqual(15);
    const icons = links.map((a) => Array.from(a.querySelector('svg')!.classList).find((c) => c.startsWith('lucide-') && c !== 'lucide')!);
    expect(icons.every(Boolean)).toBe(true);
    expect(new Set(icons).size).toBeGreaterThanOrEqual(15);
  });

  it('does not show superadmin-only destinations to other staff', () => {
    authUser = { id: 'u2', name: 'Moses', role: 'marketing', permissions: [] };
    mount('/admin');
    expect(screen.queryByText('Staff Permissions')).toBeNull();
    expect(screen.queryByText('Panic Room')).toBeNull();
    expect(screen.queryByText('Webhoist')).toBeNull();
  });
});

describe('Header workspace context and notifications', () => {
  it('names the current workspace and offers only real destinations (no inert controls)', () => {
    mount('/admin');
    const nav = screen.getByRole('navigation', { name: 'Workspaces' });
    expect(within(nav).getByText('Admin Console').getAttribute('aria-current')).toBe('true');
    const hrefs = within(nav).getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/', '/?nav=auctions', '/?nav=inspections']);
  });
  it('the notification bell links to the real alerts panel and shows only the verified unread count', async () => {
    mount('/admin');
    const bell = await screen.findByRole('link', { name: /Notifications, 4 unread/ });
    expect(bell.getAttribute('href')).toBe('/admin#admin-alerts');
    await waitFor(() => expect(screen.getByTestId('header-bell-count').textContent).toBe('4'));
  });
});

describe('permission-scoped administration page search', () => {
  it('shows allowed destinations only and navigates using the actual route', () => {
    authUser = {id:'a',name:'Staff',role:'admin',effectivePermissions:['view_logs']};
    mount('/admin');
    const input = screen.getByRole('textbox', {name:'Search admin pages'});
    fireEvent.focus(input);
    fireEvent.change(input,{target:{value:'users'}});
    expect(screen.getByText('No permitted pages match your search.')).toBeTruthy();
    fireEvent.change(input,{target:{value:'security log'}});
    const result = screen.getByRole('button',{name:/Security Log/});
    fireEvent.click(result);
    expect(screen.getByRole('navigation',{name:'Breadcrumb'}).textContent?.toLowerCase()).toContain('security log');
    expect(screen.queryByRole('button',{name:/Security Log/})).toBeNull();
  });
});
