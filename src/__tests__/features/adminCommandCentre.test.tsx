import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const api = vi.hoisted(() => ({
  stats: vi.fn(), trafficSummary: vi.fn(), getStaff: vi.fn(), users: vi.fn(), cars: vi.fn(), getAuditLog: vi.fn(), toggleBan: vi.fn(), approveDealer: vi.fn(), verifyDealer: vi.fn(), moderateCar: vi.fn(), verifyCar: vi.fn(),
}));
vi.mock('../../api/api.exports', () => ({ adminAPI: api }));
let authUser: any = { id: 'u1', role: 'admin', isOwner: false };
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: authUser }) }));
vi.mock('../../context/SocketContext', () => ({ useSocket: () => ({ connected: false, joinControlPlane: vi.fn(() => undefined), leaveChannel: vi.fn() }) }));
vi.mock('../../pages/admin/AdminCommunications', () => ({ default: () => <div>comms-panel</div> }));
vi.mock('../../features/AdminNavigationControl', () => ({ default: () => <div>nav-panel</div> }));
vi.mock('../../features/AdminProviderGovernance', () => ({ default: () => <div>providers-panel</div> }));
vi.mock('../../features/AdminSupportWorkspace', () => ({ default: () => <div>support-workspace-panel</div> }));
vi.mock('../../pages/admin/AdminSettingsOnboarding', () => ({ default: () => <div>onboarding-panel</div> }));
vi.mock('../../pages/admin/AdminOwnerManagement', () => ({ default: () => <div>owners-panel</div> }));

import AdminView from '../../features/AdminView';

const forbidden = () => Object.assign(new Error('forbidden'), { response: { status: 403 } });
const GOOD_STATS = { totalUsers: 120, verifiedDealers: 0, totalCars: 40, activeListings: 0, activeAuctions: 3, openEscrows: 2, pendingDealers: 4, pendingCars: 7, verificationQueue: 1, pendingReviews: 0, supportQueue: 9, pendingReports: 0, fraudAlerts: 0, activeAlerts: 5 };

beforeEach(() => {
  authUser = { id: 'u1', role: 'admin', isOwner: false };
  Object.values(api).forEach((f) => f.mockReset());
  api.stats.mockResolvedValue({ stats: GOOD_STATS });
  api.trafficSummary.mockResolvedValue({ daily: [], tracking: { hasData: false, begins: null } });
  api.users.mockResolvedValue({ users: [{ id: 'd1', name: 'Dealer One', email: 'd1@x.test', role: 'dealer', status: 'pending' }] });
  api.cars.mockResolvedValue({ cars: [{ id: 'c1', title: 'Pending Car', status: 'pending', price: 1000 }] });
  api.getAuditLog.mockResolvedValue({ entries: [] });
  api.getStaff.mockResolvedValue({ staff: [] });
});
afterEach(() => { cleanup(); window.sessionStorage.clear(); });
// AdminView renders inside the app's router in production (main.tsx); the department matrix uses <Link>.
const mount = () => render(<MemoryRouter><AdminView vehicles={[]} /></MemoryRouter>);
// KPI cards on the Super Admin dashboard are links whose <small> carries the label.
const kpi = (label: string) => screen.getByText(label, { selector: 'small' }).closest('a')!;
const openTools = () => fireEvent.click(screen.getByRole('button', { name: /specialist tools/i }));

describe('Command centre — truthful figures', () => {
  it('shows real values, including a genuine zero', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(kpi('Verified Accounts').textContent).toContain('120');
    expect(kpi('Approved Dealers').textContent).toContain('0');
    expect(kpi('Approved Dealers').textContent).not.toContain('Unavailable');
    expect(kpi('Live Auctions').textContent).toContain('3');
    expect(kpi('Open Escrows').textContent).toContain('2');
  });
  it('the sync line never claims "Connected" while the page reports unavailable data sources', async () => {
    api.stats.mockResolvedValue({ stats: { ...GOOD_STATS, totalCars: null }, unavailable: ['totalCars'] });
    api.cars.mockRejectedValue(Object.assign(new Error('bad'), { status: 500 }));
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    await waitFor(() => expect(screen.getAllByText('Some admin data sources are unavailable').length).toBeGreaterThan(0));
    expect(screen.queryByText('Connected to current admin data sources')).toBeNull();
  });
  it('a metric the server could not read (null) is "Unavailable", never 0', async () => {
    api.stats.mockResolvedValue({ stats: { ...GOOD_STATS, openEscrows: null, totalCars: null }, unavailable: ['openEscrows', 'totalCars'] });
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(kpi('Open Escrows').textContent).toContain('Unavailable');
    expect(kpi('Vehicle Records').textContent).toContain('Unavailable');
    expect(kpi('Verified Accounts').textContent).not.toContain('Unavailable');
  });
  it('a failed stats call says Unavailable for every figure (no fabricated zeros)', async () => {
    api.stats.mockRejectedValue(new Error('500'));
    mount();
    await waitFor(() => expect(screen.getAllByText('Unavailable').length).toBeGreaterThan(5));
    expect(screen.getByText(/Some operational data sources are unavailable: dashboard statistics/)).toBeTruthy();
  });
  it('malformed negative or fractional count values are unavailable rather than displayed as counts', async () => {
    api.stats.mockResolvedValue({ stats: { ...GOOD_STATS, totalUsers: -1, totalCars: 2.5 } });
    mount();
    await waitFor(() => expect(kpi('Verified Accounts').textContent).toContain('Unavailable'));
    expect(kpi('Vehicle Records').textContent).toContain('Unavailable');
    expect(screen.queryByText('-1')).toBeNull();
    expect(screen.queryByText('2.5')).toBeNull();
  });
});

describe('Command centre — business lifecycle hand-offs', () => {
  it('shows a business flow that links to existing authorized workspaces without inventing status', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: false };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    const flow = screen.getByTestId('business-flow-map');
    expect(flow.textContent).toContain('Business flow & operational hand-offs');
    const expected = [
      ['Dealer onboarding', '/admin/dealer-verifications'],
      ['Vehicle listings', '/admin/moderation'],
      ['Inspection & NTSA', '/admin/ntsa-queue'],
      ['Auctions & bids', '/admin/auctions'],
      ['Escrow', '/admin/escrows'],
      ['Transactions', '/admin/transactions'],
    ];
    for (const [label, href] of expected) {
      // Scoped to the flow map: KPI cards and approval links elsewhere on the page also mention Escrow etc.
      const link = within(flow).getByRole('link', { name: new RegExp(label) });
      expect(link.getAttribute('href')).toBe(href);
      expect(flow.contains(link)).toBe(true);
    }
    expect(flow.textContent).toContain('These are navigation shortcuts, not a new workflow or source of business status.');
  });
});

describe('Command centre — canonical destinations', () => {
  it('KPI cards link to their existing workspaces and the queue counts are the real API values', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: false };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(kpi('Verified Accounts').getAttribute('href')).toBe('/admin/users');
    expect(kpi('Active Staff').getAttribute('href')).toBe('/admin/staff');
    expect(kpi('Approved Dealers').getAttribute('href')).toBe('/admin/dealer-verifications');
    expect(kpi('Vehicle Records').getAttribute('href')).toBe('/admin/cars');
    expect(kpi('Live Auctions').getAttribute('href')).toBe('/admin/auctions');
    expect(kpi('Open Escrows').getAttribute('href')).toBe('/admin/escrows');
    const workbench = screen.getByTestId('approval-workbench');
    expect(within(workbench).getByRole('link', { name: /Dealer Applications/ }).textContent).toContain('1');
    expect(within(workbench).getByRole('link', { name: /Listing Safety/ }).textContent).toContain('7');
    expect(workbench.contains(within(workbench).getByRole('link', { name: /Dealer Applications/ }))).toBe(true);
  });
  it('the Active Staff card shows the server-reported count and never a guess', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: false };
    api.stats.mockResolvedValue({ stats: { ...GOOD_STATS, activeStaff: 9 } });
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(kpi('Active Staff').textContent).toContain('9');
    expect(kpi('Active Staff').getAttribute('href')).toBe('/admin/staff');
  });
  it('Active Staff is Unavailable (not 0) when the server does not report it', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: false };
    api.stats.mockResolvedValue({ stats: { ...GOOD_STATS, activeStaff: null }, unavailable: ['activeStaff'] });
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(kpi('Active Staff').textContent).toContain('Unavailable');
    expect(kpi('Active Staff').textContent).not.toMatch(/\b0\b/);
  });
  it('support is reached through its canonical route, not a fabricated tile', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(screen.getByRole('link', { name: 'Open support tickets queue' }).getAttribute('href')).toBe('/admin/support-tickets');
    expect(screen.queryByText('Fraud alerts')).toBeNull();
  });
});


describe('Command centre — search and operational controls', () => {
  it('submits a trimmed search to the existing users and vehicles API requests', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    openTools();
    fireEvent.click(screen.getByRole('button', { name: 'User review module' }));
    openTools();
    const input = screen.getByRole('textbox', { name: 'Search administration records' });
    fireEvent.change(input, { target: { value: '  Dealer One  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(api.users).toHaveBeenCalledWith(expect.objectContaining({ search: 'Dealer One' })));
  });

  it('keeps a data-source failure visible and retryable when a separate admin action also fails', async () => {
    api.stats.mockRejectedValue(Object.assign(new Error('stats unavailable'), { response: { status: 503 } }));
    api.toggleBan.mockRejectedValue(Object.assign(new Error('ban rejected'), { response: { status: 403, data: { message: 'Forbidden' } } }));
    mount();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('dashboard statistics'));
    openTools();
    fireEvent.click(screen.getByRole('button', { name: 'User review module' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Ban/ })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Ban/ }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Action failed:'));
    expect(screen.getByRole('alert').textContent).toContain('dashboard statistics');
    expect(screen.getByRole('button', { name: 'Retry loading unavailable data' })).toBeTruthy();
  });

  it('filters the currently returned audit records without claiming the server searched all history', async () => {
    api.getAuditLog.mockResolvedValue({ entries: [
      { id: 'a1', action: 'dealer.approved', module: 'dealers', actor: { email: 'reviewer@example.test' } },
      { id: 'a2', action: 'vehicle.hidden', module: 'vehicles', actor: { email: 'moderator@example.test' } },
    ] });
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    openTools();
    fireEvent.click(screen.getByRole('button', { name: 'Audit records module' }));
    openTools();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search administration records' }), { target: { value: 'dealer.approved' } });
    expect(screen.getByText('dealer.approved')).toBeTruthy();
    expect(screen.queryByText('vehicle.hidden')).toBeNull();
  });
});

describe('Command centre — responsive and accessible presentation', () => {
  it('provides a named administration navigation region and identifies the active module', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    openTools();
    expect(screen.getByRole('navigation', { name: 'Administration modules' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dashboard module' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: 'User review module' }));
    openTools();
    expect(screen.getByRole('button', { name: 'User review module' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: 'Dashboard module' }).getAttribute('aria-current')).toBeNull();
  });

  it('announces the loaded state and allows a manual refresh', async () => {
    mount();
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Operational data loaded'));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh administration data' }));
    await waitFor(() => expect(api.stats).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Operational data loaded'));
  });

  it('uses an alert role for partial data failures without hiding successful metrics', async () => {
    api.getAuditLog.mockRejectedValue(Object.assign(new Error('temporary failure'), { response: { status: 503 } }));
    mount();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/audit log/));
    expect(screen.getByText('120')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Some operational data unavailable or restricted');
  });
});

describe('Command centre — role boundaries', () => {
  it('a 403 from a source is reported as an access boundary, not as an outage', async () => {
    api.getAuditLog.mockRejectedValue(forbidden());
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(screen.getByRole('note').textContent).toContain('audit log');
    expect(screen.getByRole('note').textContent).toContain('access boundary');
    expect(screen.queryByText(/data sources are unavailable/)).toBeNull();
  });
  it('a 500 on one source is still reported as unavailable while the others stay visible', async () => {
    api.getAuditLog.mockRejectedValue(Object.assign(new Error('x'), { response: { status: 500 } }));
    mount();
    await waitFor(() => expect(screen.getByText(/unavailable: audit log/)).toBeTruthy());
    expect(screen.getByText('120')).toBeTruthy();
  });
  it('Owners tab is shown to owners only (display marker; the server enforces)', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    openTools();
    expect(screen.queryByText('Owner management')).toBeNull();
    cleanup();
    authUser = { id: 'o1', role: 'superadmin', isOwner: true };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    openTools();
    expect(screen.getByText('Owner management')).toBeTruthy();
  });
  it('forged client markers do not reveal the Owners tab', async () => {
    authUser = { id: 'u2', role: 'superadmin', isOwner: 'true', effectiveRole: 'webhoist' };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    openTools();
    expect(screen.queryByText('Owner management')).toBeNull();
  });
});

describe('Command centre — canonical approval workbench', () => {
  it('links to each existing specialist workflow without inventing counts or parallel routes', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    const workbench = screen.getByTestId('approval-workbench');
    const routes = ['/admin/dealer-verifications', '/admin/sellers', '/admin/inspector-applications', '/admin/moderation', '/admin/ntsa-queue', '/admin/inspections', '/admin/escrows', '/admin/support-tickets'];
    for (const href of routes) expect(workbench.querySelector(`a[href="${href}"]`)).not.toBeNull();
    expect(workbench.textContent).toContain('Priority Action Centre');
  });
});


describe('Command centre — departmental capability convergence', () => {
  it('shows the capability matrix only to a confirmed owner and links to existing workflows', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    openTools();
    expect(screen.queryByRole('button', { name: 'Departments module' })).toBeNull();

    cleanup();
    authUser = { id: 'o1', role: 'superadmin', isOwner: true };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    openTools();
    fireEvent.click(screen.getByRole('button', { name: 'Departments module' }));
    expect(screen.getByTestId('department-capability-matrix')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Accounting & Finance' })).toBeTruthy();
    expect(screen.getAllByText('IMPLEMENTED BUT UNVERIFIED').length).toBeGreaterThan(0);
    expect(screen.getByText(/This inventory does not grant access/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open existing Transaction oversight workflow' }).getAttribute('href')).toBe('/admin/transactions');
    expect(screen.getByRole('link', { name: 'Open existing Ledger and reconciliation workflow' }).getAttribute('href')).toBe('/admin/escrows');
    expect(screen.getByText(/No new records, database tables, financial totals/)).toBeTruthy();
  });

  it('does not reveal owner-only department inventory from a forged owner marker', async () => {
    authUser = { id: 'u2', role: 'admin', isOwner: 'true' };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    openTools();
    expect(screen.queryByRole('button', { name: 'Departments module' })).toBeNull();
  });
});


describe('Command centre — Phase 6 right-side administration panel', () => {
  it('preserves the established account, department and provider destinations for Super Admin', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: false };
    mount();
    await waitFor(() => expect(screen.getByTestId('admin-right-rail')).toBeTruthy());
    const rail = screen.getByTestId('admin-right-rail');
    const expected = [
      ['Operations Dashboard', '/admin'],
      ['Account Settings', '/admin/settings'],
      ['Audit & Logs', '/admin/security-log'],
      ['Staff & Departments', '/admin/staff'],
      ['Providers & Integrations', '/admin/provider-governance'],
    ];
    for (const [label, href] of expected) {
      const link = Array.from(rail.querySelectorAll('a')).find((candidate) => candidate.textContent?.includes(label));
      expect(link?.getAttribute('href')).toBe(href);
    }
    expect(screen.getByRole('navigation', { name: 'Account shortcuts' })).toBeTruthy();
  });

  it('does not fabricate account identity or claim provider connectivity when data is absent', async () => {
    authUser = { id: 'u1', role: '', name: '' };
    mount();
    await waitFor(() => expect(screen.getByTestId('admin-right-rail')).toBeTruthy());
    expect(screen.getByText('Account name unavailable')).toBeTruthy();
    expect(screen.getByText('Role unavailable')).toBeTruthy();
    expect(screen.queryByText(/Live connectivity is not verified in this summary/)).toBeNull();
    expect(screen.queryByText('Provider healthy')).toBeNull();
  });
});

describe('Command centre — recent activity', () => {
  it('lists audit entries exactly as recorded, with the genuine actor and time', async () => {
    api.getAuditLog.mockResolvedValue({ entries: [{ id: 'a1', action: 'dealer.approve', module: 'users', actor: { email: 'hr@x.test' }, createdAt: '2026-10-24T09:15:00Z' }] });
    mount();
    const heading = await screen.findByRole('heading', { name: 'Recent Activity' });
    const panel = heading.closest('section')!;
    await waitFor(() => expect(panel.textContent).toContain('dealer approve'));
    expect(panel.textContent).toContain('hr@x.test');
    expect(panel.textContent).toContain('users');
    expect(panel.textContent).toMatch(/2026/);
  });
  it('does not invent an actor or time when the record has none', async () => {
    api.getAuditLog.mockResolvedValue({ entries: [{ id: 'a2', action: 'car.moderate' }] });
    mount();
    const panel = (await screen.findByRole('heading', { name: 'Recent Activity' })).closest('section')!;
    await waitFor(() => expect(panel.textContent).toContain('car moderate'));
    expect(panel.textContent).toContain('Actor not recorded');
    expect(panel.textContent).not.toMatch(/\d{4}/);
  });
  it('distinguishes empty, failed and restricted audit sources', async () => {
    mount();
    let panel = (await screen.findByRole('heading', { name: 'Recent Activity' })).closest('section')!;
    await waitFor(() => expect(panel.textContent).toContain('No audit activity was returned'));
    cleanup();
    api.getAuditLog.mockRejectedValue(new Error('500'));
    mount();
    panel = (await screen.findByRole('heading', { name: 'Recent Activity' })).closest('section')!;
    await waitFor(() => expect(panel.textContent).toContain('unavailable right now'));
    cleanup();
    api.getAuditLog.mockRejectedValue(forbidden());
    mount();
    panel = (await screen.findByRole('heading', { name: 'Recent Activity' })).closest('section')!;
    await waitFor(() => expect(panel.textContent).toContain('restricted for this role'));
  });
});

describe('Command centre — destinations follow the role', () => {
  it('a moderator is not offered links to pages the route guard would refuse', async () => {
    authUser = { id: 'u2', role: 'moderator', isOwner: false };
    mount();
    await waitFor(() => expect(api.stats).toHaveBeenCalled());
    const quick = screen.getByLabelText('Quick Actions');
    for (const href of ['/admin/staff', '/admin/cars', '/admin/dealer-verifications', '/admin/users', '/admin/transactions']) {
      expect(quick.querySelector(`a[href="${href}"]`)).toBeNull();
      expect(document.querySelector(`[data-testid="admin-command-centre"] a[href="${href}"]`)).toBeNull();
    }
    expect(screen.queryByText('120')).toBeNull();
    expect(screen.queryByText('Active Staff', { selector: 'small' })).toBeNull();
    expect(screen.queryByText('Verified Accounts', { selector: 'small' })).toBeNull();
  });
  it('a super admin is offered every quick action', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: false };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    const quick = screen.getByLabelText('Quick Actions');
    for (const href of ['/admin/staff', '/admin/dealer-verifications', '/admin/cars', '/admin/reports']) expect(quick.querySelector(`a[href="${href}"]`)).not.toBeNull();
  });
});

describe('Command centre — hero identity', () => {
  it('uses the same role spelling as the header and falls back honestly', async () => {
    authUser = { id: 'u1', name: 'Wanjiru Kamau', role: 'superadmin', isOwner: false };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Welcome back, Wanjiru Kamau');
    expect(document.querySelector('.kayard-command-identity small')!.textContent).toBe('Super Admin');
    expect(document.querySelector('.kayard-command-identity-mark')!.textContent).toBe('WK');
    cleanup();
    authUser = { id: 'u3', role: undefined, isOwner: false };
    mount();
    await waitFor(() => expect(api.stats).toHaveBeenCalled());
    expect(document.querySelector('.kayard-command-identity small')!.textContent).toBe('Authorized Administrator');
  });
});

describe('Command centre — unavailable causes and retry', () => {
  const err = (status?: number, data?: any, code?: string) => Object.assign(new Error('x'), { code, response: status ? { status, data } : undefined });

  it('names maintenance as the cause when admin data routes answer 503 MAINTENANCE', async () => {
    api.stats.mockRejectedValue(err(503, { code: 'MAINTENANCE_MODE', message: 'System under scheduled maintenance.' }));
    api.users.mockRejectedValue(err(503, { code: 'MAINTENANCE_MODE' }));
    mount();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/platform maintenance is active/));
    expect(screen.getByRole('alert').textContent).not.toMatch(/browser could not reach/);
  });

  it('distinguishes a network failure and a missing route from maintenance', async () => {
    api.stats.mockRejectedValue(err());
    api.cars.mockRejectedValue(err(404));
    mount();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/could not reach the API/));
    expect(screen.getByRole('alert').textContent).toMatch(/not found \(HTTP 404\)/);
  });

  it('identifies malformed successful API responses as an invalid response contract', async () => {
    api.stats.mockResolvedValue({ stats: null });
    mount();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/unexpected format/));
    expect(screen.getByRole('alert').textContent).toMatch(/dashboard statistics returned an invalid response/);
    expect(screen.getByRole('alert').textContent).not.toMatch(/platform maintenance is active/);
  });

  it('Retry reloads and clears the warning once the sources recover', async () => {
    api.getAuditLog.mockRejectedValueOnce(err(500));
    mount();
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Retry loading unavailable data' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a failed source reads "unavailable" in its own panel while a healthy empty queue still reads as empty', async () => {
    api.cars.mockRejectedValue(err(500));
    api.users.mockResolvedValue({ users: [] });
    mount();
    await waitFor(() => expect(screen.getAllByText(/unavailable/i).length).toBeGreaterThan(0));
    expect(screen.getByText(/No pending dealers returned/)).toBeTruthy();
  });
});

describe('Command centre — live data synchronization', () => {
  it('shows the last checked state and allows auto-sync to be paused and resumed', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(screen.getByText(/Last checked/)).toBeTruthy();
    const pause = screen.getByRole('button', { name: 'Pause auto-sync' });
    fireEvent.click(pause);
    expect(screen.getByRole('button', { name: 'Resume auto-sync' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resume auto-sync' }));
    expect(screen.getByRole('button', { name: 'Pause auto-sync' })).toBeTruthy();
  });
});

describe('Command centre hero (reference design)', () => {
  it('has a decorative showroom visual that is hidden from assistive technology and carries no controls', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    const visual = screen.getByTestId('hero-visual');
    expect(visual.getAttribute('aria-hidden')).toBe('true');
    expect(visual.querySelectorAll('a,button,input').length).toBe(0);
    for (const img of Array.from(visual.querySelectorAll('img'))) expect(img.getAttribute('alt')).toBe('');
  });
  it('keeps identity, Nairobi time and the honest status on one status row', async () => {
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    const row = document.querySelector('.kayard-command-statusrow')!;
    expect(row.querySelector('.kayard-command-identity')).not.toBeNull();
    expect(row.textContent).toMatch(/Nairobi time/i);
    expect(row.textContent).toMatch(/Operational data loaded|Loading operational data|unavailable or restricted/);
  });
  it('shows the six authorized Quick Actions for a super admin, each a real link', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: false };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    const links = Array.from(screen.getByLabelText('Quick Actions').querySelectorAll('a'));
    expect(links.map((a) => a.textContent)).toEqual(['Add Staff', 'Review Dealers', 'View Vehicles', 'View Auctions', 'Check Escrow', 'View Reports']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/admin/staff', '/admin/dealer-verifications', '/admin/cars', '/admin/auctions', '/admin/escrows', '/admin/reports']);
  });
});


describe('Command centre — authoritative team, role and vehicle panels (no sample presented as a total)', () => {
  const STAFF = [
    { id: 's1', name: 'Amina Owner', email: 'a@x.test', role: 'superadmin', isBanned: false },
    { id: 's2', name: 'Brian Mod', email: 'b@x.test', role: 'moderator', isBanned: false },
    { id: 's3', name: 'Cate Mod', email: 'c@x.test', role: 'moderator', isBanned: false },
    { id: 's4', name: 'Dan Accounts', email: 'd@x.test', role: 'accounts', isBanned: false },
    { id: 's5', name: 'Eve Banned', email: 'e@x.test', role: 'hr', isBanned: true },
  ];
  it('Super Admin: Team Members and role counts come from the complete platform staff list, banned accounts excluded', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: true };
    api.getStaff.mockResolvedValue({ staff: STAFF });
    mount();
    const team = await screen.findByTestId('team-panel');
    await waitFor(() => expect(team.textContent).toContain('Amina Owner'));
    expect(team.textContent).toContain('Showing 3 of 4 active KAYARD platform staff');
    expect(team.textContent).not.toContain('Eve Banned');
    const rbac = screen.getByTestId('rbac-panel');
    expect(rbac.textContent).toMatch(/moderator\s*2/);
    expect(rbac.textContent).toMatch(/superadmin\s*1/);
    expect(rbac.textContent).not.toMatch(/\bhr\s*1/);
    expect(rbac.textContent).not.toMatch(/user sample/i);
    expect(screen.getByTestId('rbac-scope-note').textContent).toContain('complete staff list');
    expect(api.users).toHaveBeenCalled();
  });
  it('customer accounts and dealers are never shown as roles or team members', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: true };
    api.users.mockResolvedValue({ users: [{ id: 'd1', name: 'Dealer One', email: 'd1@x.test', role: 'dealer', status: 'pending' }, { id: 'p1', name: 'Personal One', email: 'p@x.test', role: 'user' }] });
    api.getStaff.mockResolvedValue({ staff: STAFF });
    mount();
    const rbac = await screen.findByTestId('rbac-panel');
    await waitFor(() => expect(rbac.textContent).toContain('moderator'));
    expect(rbac.querySelector('.kayard-command-role-summary')!.textContent).not.toMatch(/dealer|\buser\b/i);
    expect(screen.getByTestId('team-panel').textContent).not.toContain('Dealer One');
  });
  it('non-Super-Admin roles: staff and role-membership panels are not mounted and staff list is not requested', async () => {
    authUser = { id: 'a1', role: 'admin', isOwner: false };
    mount();
    await waitFor(() => expect(screen.getByText('120')).toBeTruthy());
    expect(api.getStaff).not.toHaveBeenCalled();
    expect(screen.queryByTestId('team-panel')).toBeNull();
    expect(screen.queryByTestId('rbac-panel')).toBeNull();
  });
  it('a failed staff request is unavailable, never an empty team or zero counts', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: true };
    api.getStaff.mockRejectedValue(Object.assign(new Error('boom'), { response: { status: 500 } }));
    mount();
    await waitFor(() => expect(screen.getByTestId('team-panel').textContent).toMatch(/Staff list unavailable/));
    expect(screen.getByTestId('team-panel').textContent).not.toMatch(/No active platform staff/);
    expect(screen.getByTestId('rbac-scope-note').textContent).toMatch(/unavailable right now; none are shown/);
  });
  it('an empty but successful staff list is a real empty state', async () => {
    authUser = { id: 'u1', role: 'superadmin', isOwner: true };
    api.getStaff.mockResolvedValue({ staff: [] });
    mount();
    await waitFor(() => expect(screen.getByTestId('team-panel').textContent).toMatch(/No active platform staff accounts were returned/));
  });
  it('Recent Listings states the server total, not the loaded sample size', async () => {
    api.cars.mockResolvedValue({ cars: [{ id: 'c1', title: 'Pending Car', status: 'pending', price: 1000 }], pagination: { total: 57 } });
    mount();
    await waitFor(() => expect(screen.getByTestId('vehicles-scope-note').textContent).toContain('Newest 1 of 57 vehicle records (server count, newest first)'));
  });
  it('without a server total the panel says the total is unavailable', async () => {
    mount();
    await waitFor(() => expect(screen.getByTestId('vehicles-scope-note').textContent).toContain('total unavailable'));
  });
});

describe('recorded marketplace performance', () => {
  it('uses selected period and excludes pre-tracking zero buckets; unauthorized roles do not request traffic', async () => {
    authUser = { id: 's', role: 'superadmin' };
    api.trafficSummary.mockResolvedValue({ tracking: { hasData: true, begins: '2026-12-15T08:00:00Z', partialPeriod: true }, daily: [
      {date:'2026-12-14',visits:0,uniqueVisitors:0,registrations:0},
      {date:'2026-12-15',visits:8,uniqueVisitors:4,registrations:1},
      {date:'2026-12-16',visits:15,uniqueVisitors:10,registrations:2},
    ] });
    mount();
    const panel = screen.getByTestId('marketplace-performance');
    await waitFor(() => expect(within(panel).getByRole('img')).toBeTruthy());
    expect(panel.textContent).toContain('earlier days are excluded');
    expect(panel.textContent).not.toContain('2026-12-14');
    expect(api.trafficSummary).toHaveBeenCalledWith({range:'30d'});
    fireEvent.click(within(panel).getByRole('button', {name:'7D'}));
    await waitFor(() => expect(api.trafficSummary).toHaveBeenCalledWith({range:'7d'}));
    cleanup();
    api.trafficSummary.mockClear();
    authUser = {id:'m',role:'marketing'};
    mount();
    expect(screen.queryByTestId('marketplace-performance')).toBeNull();
    expect(api.trafficSummary).not.toHaveBeenCalled();
  });
});
