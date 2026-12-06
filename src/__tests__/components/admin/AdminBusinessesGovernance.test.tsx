import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 's', role: 'superadmin' } }) }));
vi.mock('../../../context/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
const api = vi.hoisted(() => ({ listBusinesses: vi.fn(), getBusiness: vi.fn(), getGovernanceOverview: vi.fn(), listPrivilegedAccounts: vi.fn(), getGovernanceAudit: vi.fn(), getSecuritySignals: vi.fn(), listApplications: vi.fn(), getApplication: vi.fn(), decideApplication: vi.fn() }));
vi.mock('../../../services/adminApplicationsApi', () => api);
import AdminBusinesses from '../../../pages/admin/AdminBusinesses';
import AdminGovernance from '../../../pages/admin/AdminGovernance';

const row = (o: any = {}) => ({ kind: 'garage_business', id: 'g1', businessName: 'Fix It Garage', ownerName: 'Pat', ownerEmail: 'pat@example.com', status: 'active', location: 'Nairobi', staffCount: 2, createdAt: '2026-12-01T10:00:00Z', transferable: true, ...o });
const list = (items: any[]) => ({ items, byKind: { dealer: 0, inspection_company: 0, garage_business: items.length }, pagination: { page: 1, limit: 20, total: items.length, pages: 1 } });
beforeEach(() => Object.values(api).forEach((f: any) => f.mockReset())); afterEach(() => cleanup());

describe('AdminBusinesses', () => {
  it('lists businesses with owner and staff, and the type filter re-queries the server', async () => {
    api.listBusinesses.mockResolvedValue(list([row()]));
    render(<MemoryRouter><AdminBusinesses /></MemoryRouter>);
    expect(await screen.findByText('Fix It Garage')).toBeTruthy();
    expect(screen.getByText(/pat@example.com/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Business type'), { target: { value: 'dealer' } });
    await waitFor(() => expect(api.listBusinesses).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'dealer', page: 1 })));
  });
  it('detail dialog shows owner, members, transfers and history; Escape closes it', async () => {
    api.listBusinesses.mockResolvedValue(list([row()]));
    api.getBusiness.mockResolvedValue({ kind: 'garage_business', id: 'g1', businessName: 'Fix It Garage', owner: { name: 'Pat', email: 'pat@example.com' }, status: 'active', location: 'Nairobi', createdAt: '2026-12-01T10:00:00Z', members: [{ name: 'Sam', role: 'mechanic', status: 'confirmed' }], transfers: [{ id: 't1', status: 'completed', from: 'a@x.co', to: 'b@x.co', initiatedAt: '2026-12-02T10:00:00Z', completedAt: '2026-12-03T10:00:00Z' }], history: [], ownershipNote: null });
    render(<MemoryRouter><AdminBusinesses /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Details/ }));
    const dlg = await screen.findByRole('dialog');
    expect(await within(dlg).findByText(/mechanic/)).toBeTruthy();
    expect(within(dlg).getByText(/a@x.co/)).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('a failed load shows an error, never an empty list', async () => {
    api.listBusinesses.mockRejectedValue(new Error('Network down'));
    render(<MemoryRouter><AdminBusinesses /></MemoryRouter>);
    expect((await screen.findByRole('alert')).textContent).toContain('Network down');
    expect(screen.queryByText('No businesses match')).toBeNull();
  });
});

describe('AdminGovernance', () => {
  const overview = { privilegedAccess: { activeSuperadmins: 1, activeAdmins: 3, lastSuperadminProtected: true, note: 'Only one active superadmin: they cannot be suspended or demoted until another is active.' }, enforcement: { suspendedAccounts: 2 }, onboardingAuthority: { dealerDecisionAuthority: 'owner_only', policySource: 'database', pendingDealerApplications: 4 }, ownershipTransfers: { open: 1, completedLast30Days: 5 }, recentActivity: [{ at: '2026-12-06T10:00:00Z', action: 'verification_approve', actor: 'Admin One', actorRole: 'admin', target: 'DealerVerification' }], generatedAt: '2026-12-06T10:01:00Z' };
  it('shows only real figures from the server, including the last-superadmin note', async () => {
    api.getGovernanceOverview.mockResolvedValue(overview);
    render(<MemoryRouter><AdminGovernance /></MemoryRouter>);
    expect(await screen.findByText('Active superadmins')).toBeTruthy();
    expect(screen.getByText(/cannot be suspended or demoted/)).toBeTruthy();
    expect(screen.getByText('Platform owner only')).toBeTruthy();
    expect(screen.getByText(/verification_approve/)).toBeTruthy();
  });
  it('a refused request (not a superadmin) surfaces the server message', async () => {
    api.getGovernanceOverview.mockRejectedValue(new Error('Forbidden'));
    render(<MemoryRouter><AdminGovernance /></MemoryRouter>);
    expect((await screen.findByRole('alert')).textContent).toContain('Forbidden');
  });
});

describe('AdminGovernance tabs', () => {
  const overview = { privilegedAccess: { activeSuperadmins: 2, activeAdmins: 3, note: null }, enforcement: { suspendedAccounts: 1 }, onboardingAuthority: { pendingDealerApplications: 4, dealerDecisionAuthority: 'owner_only', source: 'database' }, ownershipTransfers: { open: 0, completedLast30Days: 1 }, recentActivity: [], generatedAt: new Date().toISOString() };
  it('roster, audit history (server-filtered) and security signals load real data from their endpoints', async () => {
    api.getGovernanceOverview.mockResolvedValue(overview);
    api.listPrivilegedAccounts.mockResolvedValue([{ id: 'a1', name: 'Ada Admin', email: 'ada@example.com', role: 'admin', status: 'approved', lastActive: null, createdAt: '2026-01-01' }]);
    api.getGovernanceAudit.mockResolvedValue({ items: [{ id: 'x1', at: '2026-12-01T10:00:00Z', action: 'ownership_transfer_complete', actorId: 'u', actorName: 'Pat', actorRole: 'user', entityType: 'business', entityId: 'b', details: { outcome: 'success' } }], total: 1, page: 1, limit: 20 });
    api.getSecuritySignals.mockResolvedValue({ windowDays: 7, since: '', refusedActions: [{ action: 'User ban refused: insufficient rank', count: 3 }], bannedAccounts: 2, bansInWindow: 1, suspendedDealers: 0, generatedAt: new Date().toISOString() });
    render(<MemoryRouter><AdminGovernance /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Privileged accounts' }));
    expect(await screen.findByText('Ada Admin')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Audit history' }));
    expect(await screen.findByText('ownership_transfer_complete')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Filter by action'), { target: { value: 'ban' } });
    await waitFor(() => expect(api.getGovernanceAudit).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'ban', page: 1 })));
    fireEvent.click(screen.getByRole('tab', { name: 'Security signals' }));
    expect(await screen.findByText('User ban refused: insufficient rank')).toBeTruthy();
  });
  it('a failing section shows an error, not an empty table', async () => {
    api.getGovernanceOverview.mockResolvedValue(overview);
    api.listPrivilegedAccounts.mockRejectedValue(new Error('Roster unavailable'));
    render(<MemoryRouter><AdminGovernance /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Privileged accounts' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Roster unavailable');
  });
});
