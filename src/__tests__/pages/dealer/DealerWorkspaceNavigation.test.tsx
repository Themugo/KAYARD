import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, within, fireEvent, act } from '@testing-library/react';

vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ signOut: vi.fn(), retrySession: vi.fn() }) }));
vi.mock('../../../services/dealerPlatformApi', () => ({
  getDealerDashboard: vi.fn().mockResolvedValue({ success: true, data: { overview: { totalListings: 4, totalViews: 1200, leads: { total: 6, new: 3 }, revenue: { total: 0 } } } }),
  getCommandCentre: vi.fn().mockResolvedValue({ success: true, data: { approval: "approved", listings: { total: 4, active: 3, pendingApproval: 0, draft: 1, sold: 0, hidden: 0, reserved: 0 }, leads: { totalLeads: 6, newEnquiries: 3, unansweredLeads: 0, offersAwaitingDecision: 0 }, financial: { releasedRevenue: { amount: 0, count: 0 } } } }),
  getLeads: vi.fn().mockImplementation(async ({ page = 1, limit = 25 } = {}) => ({ success: true, data: {
    items: [{ id: 'l1', buyer: { name: 'Wanjiru K', email: 'wk@example.test' }, vehicle: { title: 'Toyota Prado' }, stage: 'new', lead_revision: 0 }],
    pagination: { page, limit, total: 1, pages: 1 }, sources: [], assignees: [],
    stats: { total: 1, open: 1, completed: 0, new: 1, contacted: 0, negotiating: 0, test_drive: 0, inspectionBooked: 0, reserved: 0, escrow_started: 0, sold: 0, lost: 0 },
  } })),
  getCustomers: vi.fn().mockResolvedValue({ success: true, data: { items: [{ id: 'u9', name: 'Wanjiru K', email: 'w@example.test', purchases:1,totalSpent:3000000 }], stats:{total:1,repeat:0,newThisMonth:1,completedPurchases:1,unknownFirstPurchaseDates:0,lifetimeValue:3000000},coverage:{releasedEscrows:1,marketplacePurchases:0,completedAuctions:0},pagination:{page:1,limit:20,total:1,pages:1} } }),
  getAuctionInventory: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getInspectionOrders: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getFinanceApplications: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getTeamMembers: vi.fn().mockResolvedValue({ data: [] }), getEmploymentRecords: vi.fn().mockResolvedValue({ data: { events: [] } }), getTeamRoles: vi.fn().mockRejectedValue(new Error('x')),
  getReputation: vi.fn().mockResolvedValue({ data: {} }),
  getMarketingCampaigns: vi.fn().mockResolvedValue({ success: true, data: { items: [{ id: 'm1', name: 'Spring promo', status: 'draft' }] } }),
  getDealerAnalytics: vi.fn().mockResolvedValue({ data: { overview: { totalViews: 1200 } } }),
  updateLead: vi.fn(),
  createCampaign: vi.fn(),
  updateCampaign: vi.fn(),
}));
vi.mock('../../../services/vehicleApi', () => ({ getMyListings: vi.fn().mockResolvedValue([]) }));
vi.mock('../../../features/escrow/ParticipantEscrowDesk', () => ({ ParticipantEscrowDesk: () => <div>escrow desk</div> }));

import DealerDashboard from '../../../pages/dealer/dashboard/DealerDashboard';

const user = { id: 'd1', name: 'Amani Motors', role: 'dealer', status: 'approved', accessState: 'active', dealerApprovalStatus: 'approved', dealerCanPublish: true };
const renderIt = () => render(<DealerDashboard user={user} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);
const nav = () => screen.findByRole('navigation', { name: 'Dealer workspace' });

describe('Dealer workspace navigation (Phase 14.2)', () => {
  beforeEach(() => { window.history.replaceState({}, '', '/?nav=dealer-dashboard'); });
  afterEach(() => { cleanup(); });

  it('never presents a platform administrator as the dealership owner or loads dealer records', async () => {
    const api = await import('../../../services/dealerPlatformApi');
    const vehicles = await import('../../../services/vehicleApi');
    vi.mocked(api.getCommandCentre).mockClear();
    vi.mocked(api.getDealerDashboard).mockClear();
    vi.mocked(vehicles.getMyListings).mockClear();
    render(<DealerDashboard user={{ ...user, role: 'superadmin', name: 'Platform admin' }} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Dealer account required' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open administration listings' }).getAttribute('href')).toBe('/admin/cars');
    expect(screen.queryByTestId('dealer-command-overview')).toBeNull();
    expect(api.getCommandCentre).not.toHaveBeenCalled();
    expect(api.getDealerDashboard).not.toHaveBeenCalled();
    expect(vehicles.getMyListings).not.toHaveBeenCalled();
  });

  it('retains actual owner rows when a stale aggregate incorrectly reports zero', async () => {
    const api = await import('../../../services/dealerPlatformApi');
    const vehicles = await import('../../../services/vehicleApi');
    vi.mocked(api.getCommandCentre).mockResolvedValueOnce({ success: true, data: { approval: 'approved', listings: { total: 0, active: 0, pendingApproval: 0, draft: 0, sold: 0, hidden: 0, reserved: 0 } } } as any);
    vi.mocked(vehicles.getMyListings).mockResolvedValueOnce(Array.from({ length: 12 }, (_, i) => ({ id: 'car-' + i, brand: 'TestMake', model: 'Model ' + i, year: 2020, status: 'available', price: 1234567, views: 1, images: [] } as any)));
    renderIt();
    await waitFor(() => expect(screen.getByTestId('kpi-inventory-value').textContent).toBe('12'));
    expect(within(screen.getByRole('tabpanel')).getByRole('rowheader', { name: 'TestMake Model 0' })).toBeTruthy();
    expect(screen.getByText(/Inventory records and summary could not be reconciled/)).toBeTruthy();
    expect(screen.queryByText('No vehicles yet')).toBeNull();
  });

  it('does not advertise a first vehicle when the summary reports stock but inventory returns empty', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByTestId('tab-error')).toBeTruthy());
    expect(screen.getByTestId('kpi-inventory-value').textContent).toBe('4');
    expect(screen.queryByText('No vehicles yet')).toBeNull();
  });

  it('refreshes the summary once per inventory or overview revisit, without duplicate requests', async () => {
    const api = await import('../../../services/dealerPlatformApi');
    const vehicles = await import('../../../services/vehicleApi');
    renderIt();
    await screen.findByTestId('tab-error');
    vi.mocked(api.getCommandCentre).mockClear();
    vi.mocked(vehicles.getMyListings).mockClear();
    fireEvent.click(within(await nav()).getByRole('button', { name: /^Inventory/ }));
    await screen.findByText(/Your dashboard reports existing vehicles/);
    expect(api.getCommandCentre).toHaveBeenCalledTimes(1);
    expect(vehicles.getMyListings).toHaveBeenCalledTimes(1);
    vi.mocked(api.getCommandCentre).mockClear();
    vi.mocked(vehicles.getMyListings).mockClear();
    fireEvent.click(within(await nav()).getByRole('button', { name: 'Dashboard' }));
    await screen.findByTestId('tab-error');
    expect(api.getCommandCentre).toHaveBeenCalledTimes(1);
    expect(vehicles.getMyListings).toHaveBeenCalledTimes(1);
  });

  it('groups the existing sections under the task-based Command Centre groups', async () => {
    renderIt();
    const n = await nav();
    const groups = within(n).getAllByRole('group').map((g) => g.getAttribute('aria-labelledby'));
    expect(groups).toEqual(['dealer-nav-overview', 'dealer-nav-sell', 'dealer-nav-buyers', 'dealer-nav-money', 'dealer-nav-business']);
    const names = (id: string) => within(within(n).getByRole('group', { name: id })).getAllByRole('button').map((b) => b.querySelector('span.font-medium')?.textContent).filter(Boolean);
    expect(names('Overview')).toEqual(['Dashboard']);
    expect(names('Sales & inventory')).toEqual(['Inventory', 'Auctions', 'Marketing']);
    expect(names('Customer relationships')).toEqual(['Leads', 'Customers', 'Reputation']);
    expect(names('Financial operations')).toEqual(['Escrow', 'Payouts', 'Finance', 'Inspections']);
    expect(names('Business')).toEqual(['Team & Permissions', 'Reports & Analytics', 'Settings']);
  });

  it('limits a pending dealer to the dashboard, private inventory and profile settings until administrator approval', async () => {
    const api = await import('../../../services/dealerPlatformApi');
    const { getCommandCentre, getDealerDashboard, getLeads } = api as any;
    getCommandCentre.mockClear(); getDealerDashboard.mockClear(); getLeads.mockClear();
    getDealerDashboard.mockRejectedValueOnce(Object.assign(new Error('approval required'), { status: 403 }));
    getCommandCentre.mockResolvedValueOnce({ success: true, data: {
      listings: { total: 2, active: 0, pendingApproval: 0, draft: 2, sold: 0, hidden: 0, reserved: 0 },
      leads: null, financial: null, auctions: null, team: null, attention: [],
    } });
    render(<DealerDashboard user={{ ...user, status: 'pending', dealerApprovalStatus: 'pending', accessState: 'active' }} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);
    const n = await nav();
    const names = within(n).getAllByRole('button').map((b) => b.querySelector('span.font-medium')?.textContent).filter(Boolean);
    expect(names).toEqual(['Dashboard', 'Inventory', 'Settings']);
    expect(within(n).queryByRole('button', { name: /^Leads/ })).toBeNull();
    expect(within(n).queryByRole('button', { name: /^Customers/ })).toBeNull();
    expect(within(n).queryByRole('button', { name: /^Auctions/ })).toBeNull();
    expect(await screen.findByText(/private drafts that only you can see/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /refresh approval status/i })).toBeTruthy();
    expect(getCommandCentre).toHaveBeenCalled();
    expect(getLeads).not.toHaveBeenCalled();
  });

  it('treats a stale approved user row as pending when the server-derived dealer approval projection is not approved', async () => {
    const api = await import('../../../services/dealerPlatformApi');
    (api as any).getCommandCentre.mockClear(); (api as any).getDealerDashboard.mockClear();
    (api as any).getDealerDashboard.mockRejectedValueOnce(Object.assign(new Error('approval required'), { status: 403 }));
    (api as any).getCommandCentre.mockResolvedValueOnce({ success: true, data: { listings: { total: 0, active: 0, pendingApproval: 0, draft: 0, sold: 0, hidden: 0, reserved: 0 }, leads: null, financial: null } });
    render(<DealerDashboard user={{ ...user, status: 'approved', dealerApprovalStatus: 'pending', dealerVerificationStatus: 'not_submitted' }} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);
    const n = await nav();
    const names = within(n).getAllByRole('button').map((b) => b.querySelector('span.font-medium')?.textContent).filter(Boolean);
    expect(names).toEqual(['Dashboard', 'Inventory', 'Settings']);
    expect(await screen.findByText(/complete your dealer application/i)).toBeTruthy();
    expect(screen.getByRole('link', { name: /complete application/i })).toHaveAttribute('href', '/dealer/onboarding');
  });

  it('redirects a pending dealer away from a direct link to an approval-gated section', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=leads');
    const api = await import('../../../services/dealerPlatformApi');
    (api as any).getCommandCentre.mockClear(); (api as any).getDealerDashboard.mockClear();
    (api as any).getDealerDashboard.mockRejectedValueOnce(Object.assign(new Error('approval required'), { status: 403 }));
    (api as any).getCommandCentre.mockResolvedValueOnce({ success: true, data: { listings: { total: 0, active: 0, pendingApproval: 0, draft: 0, sold: 0, hidden: 0, reserved: 0 }, leads: null } });
    render(<DealerDashboard user={{ ...user, status: 'pending', dealerApprovalStatus: 'pending', accessState: 'active' }} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Dealer Command Centre' })).toBeTruthy();
    expect(window.location.search).not.toContain('section=leads');
  });

  it('keeps all 14 original sections reachable plus the new Banking item (none removed)', async () => {
    renderIt();
    const n = await nav();
    // 15 destinations + 4 collapsible group headings (the Overview group has no heading)
    expect(within(n).getAllByRole('button')).toHaveLength(18);
  });

  it('marks exactly one item as the current page and shows the real new-lead badge', async () => {
    renderIt();
    const n = await nav();
    expect(n.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(await within(n).findByText('3 new')).toBeTruthy();
  });

  it('selecting a section updates header, breadcrumb, current page and URL', async () => {
    renderIt();
    const n = await nav();
    fireEvent.click(within(n).getByRole('button', { name: 'Team & Permissions' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Team & Employment' })).toBeTruthy();
    expect(window.location.search).toContain('section=team');
    expect(window.location.search).toContain('nav=dealer-dashboard');
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByText('Business')).toBeTruthy();
    expect(crumbs.querySelector('[aria-current="page"]')?.textContent).toBe('Team & Permissions');
    expect(within(n).getByRole('button', { name: 'Team & Permissions' }).getAttribute('aria-current')).toBe('page');
  });

  it('opens the section named in the URL on load (refresh / direct link) and ignores unknown sections', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=reputation');
    renderIt();
    expect(await screen.findByRole('heading', { level: 2, name: 'Reputation' })).toBeTruthy();
    cleanup();
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=not-a-section');
    renderIt();
    expect(await screen.findByRole('heading', { level: 2, name: 'Dealer Command Centre' })).toBeTruthy();
  });

  it('browser Back and Forward move between sections', async () => {
    renderIt();
    const n = await nav();
    fireEvent.click(within(n).getByRole('button', { name: /^Inventory/ }));
    fireEvent.click(within(n).getByRole('button', { name: /^Customers/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Customers Centre' })).toBeTruthy();
    act(() => { window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=inventory'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(await screen.findByRole('heading', { level: 2, name: 'Inventory' })).toBeTruthy();
    act(() => { window.history.replaceState({}, '', '/?nav=dealer-dashboard'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(await screen.findByRole('heading', { level: 2, name: 'Dealer Command Centre' })).toBeTruthy();
  });

  it('leaving the escrow section drops escrowId from the URL', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=escrow&escrowId=abc');
    renderIt();
    const n = await nav();
    fireEvent.click(within(n).getByRole('button', { name: 'Team & Permissions' }));
    expect(window.location.search).not.toContain('escrowId');
  });

  it('breadcrumb parent returns to the overview', async () => {
    renderIt();
    const n = await nav();
    fireEvent.click(within(n).getByRole('button', { name: 'Finance' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByRole('button', { name: /Dealer Hub/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Dealer Command Centre' })).toBeTruthy();
    expect(window.location.search).not.toContain('section=');
  });

  it('Auctions links to the existing dealer auction routes', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=auctions');
    renderIt();
    const ops = await screen.findByRole('link', { name: /Auction operations/ });
    expect(ops.getAttribute('href')).toBe('/dealer/auction-operations');
    expect(screen.getByRole('link', { name: /Set up an auction/ }).getAttribute('href')).toBe('/dealer/auction-setup');
  });

  it('the notification control opens the real notifications route', async () => {
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign, search: original.search, href: original.href, pathname: original.pathname, hash: '' } });
    try {
      renderIt();
      await nav();
      fireEvent.click(screen.getByTestId('dealer-topbar-bell'));
      expect(assign).toHaveBeenCalledWith('/notifications');
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });

  it('overview metrics come from the backend body { success, data } shape', async () => {
    renderIt();
    expect((await screen.findAllByText('4')).length).toBeGreaterThan(0);
    expect(screen.queryByText('1,200')).toBeNull();
    fireEvent.click(within(await nav()).getByRole('button', { name: 'Reports & Analytics' }));
    expect(await screen.findByText('1,200')).toBeTruthy();
  });

  it('Leads, Customers and Marketing read { data: { items } } and render the records instead of a load error', async () => {
    renderIt();
    const n = await nav();
    fireEvent.click(within(n).getByRole('button', { name: /^Leads/ }));
    expect(await screen.findByText(/Wanjiru K/)).toBeTruthy();
    expect(screen.queryByText(/Could not load your leads/)).toBeNull();
    fireEvent.click(within(n).getByRole('button', { name: 'Customers' }));
    expect(await screen.findByText('w@example.test')).toBeTruthy();
    fireEvent.click(within(n).getByRole('button', { name: 'Marketing' }));
    expect(await screen.findByText('Spring promo')).toBeTruthy();
    expect(screen.queryByText(/Could not load your campaigns/)).toBeNull();
  });

  it('keeps the campaign editor open after an explicit API rejection, then reloads the saved record', async () => {
    const api = await import('../../../services/dealerPlatformApi');
    const update = vi.mocked(api.updateCampaign);
    update.mockResolvedValueOnce({ success: false, message: 'Campaign rejected' } as any);
    update.mockResolvedValueOnce({ success: true, data: { id: 'm1', name: 'Updated promo', budget: 1500, status: 'draft' } } as any);
    renderIt();
    fireEvent.click(within(await nav()).getByRole('button', { name: 'Marketing' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit campaign Spring promo' }));
    fireEvent.change(screen.getByLabelText('Campaign name'), { target: { value: 'Updated promo' } });
    fireEvent.change(screen.getByLabelText('Recorded budget (KES)'), { target: { value: '1500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('form', { name: 'Edit campaign' })).toBeTruthy();
    vi.mocked(api.getMarketingCampaigns).mockResolvedValueOnce({ success: true, data: { items: [{ id: 'm1', name: 'Updated promo', budget: 1500, status: 'draft' }] } } as any);
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Updated promo')).toBeTruthy();
    expect(update).toHaveBeenLastCalledWith('m1', { name: 'Updated promo', budget: 1500, status: 'draft' });
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Edit campaign' })).toBeNull());
  });

  it('no legacy "Add Listing" control exists; Manage Inventory opens the inventory, which offers the real Add vehicle form (Phase 14.4)', async () => {
    const onNavigate = vi.fn();
    render(<DealerDashboard user={user} onOpenAuth={vi.fn()} onNavigate={onNavigate} />);
    await nav();
    expect(screen.queryByRole('button', { name: /Add Listing/i })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /Total Inventory/i }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Inventory' })).toBeTruthy();
    expect(screen.queryByText(/not available in this workspace yet/)).toBeNull();
    expect(screen.getByRole('button', { name: /Add vehicle/i })).toBeTruthy();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('KPI cards with a real destination are buttons; cards without one stay plain; labels match the backend meaning', async () => {
    renderIt();
    await nav();
    expect(screen.queryByText('Total Leads')).toBeNull(); // the old duplicate card is gone; Active Leads is the one lead figure
    // The command-centre KPI is the open pipeline (new → reserved), a different figure from the legacy all-time "Total Leads" card.
    expect(screen.getByText('Active Leads')).toBeTruthy();
    expect(screen.queryByText('Revenue (released escrow, all time)')).toBeNull();
    expect(screen.getByTestId('fin-revenue')).toBeTruthy();
    expect(screen.queryByText(/This Month/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Total Views/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Active Leads/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Leads Centre' })).toBeTruthy();
    fireEvent.click(within(await nav()).getByRole('button', { name: 'Dashboard' }));
    fireEvent.click(await screen.findByRole('button', { name: /Total Inventory/ }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Inventory' })).toBeTruthy();
  });

  // Reproduce the real browser race: React mounts before the cookie session resolves.
  // Let the signed-out placeholder finish its effects before supplying the approved session.
  it.each([
    ['leads', 'Leads Centre', 'leads'],
    ['customers', 'Customers Centre', 'customers'],
    ['banking', 'Payouts & banking', 'banking'],
    ['pipeline', 'Leads Centre', 'leads'],
  ])('preserves the %s deep link through delayed session verification', async (section, heading, active) => {
    const api = await import('../../../services/dealerPlatformApi');
    const vehicles = await import('../../../services/vehicleApi');
    vi.mocked(api.getCommandCentre).mockClear();
    vi.mocked(api.getDealerDashboard).mockClear();
    vi.mocked(api.getLeads).mockClear();
    vi.mocked(api.getCustomers).mockClear();
    vi.mocked(vehicles.getMyListings).mockClear();
    const href = '/?nav=dealer-dashboard&section=' + section;
    window.history.replaceState({}, '', href);
    const props = { onOpenAuth: vi.fn(), onNavigate: vi.fn() };
    const { rerender, container } = render(<DealerDashboard user={null} {...props} />);
    expect(await screen.findByText('Sign in to manage your dealership.')).toBeTruthy();
    // The request has not been authorized: no section or private API is accessible.
    expect(container.querySelector('[data-dealer-section]')).toBeNull();
    expect(api.getCommandCentre).not.toHaveBeenCalled();
    expect(api.getDealerDashboard).not.toHaveBeenCalled();
    expect(api.getLeads).not.toHaveBeenCalled();
    expect(api.getCustomers).not.toHaveBeenCalled();
    expect(vehicles.getMyListings).not.toHaveBeenCalled();
    expect(window.location.pathname + window.location.search).toBe(href);

    rerender(<DealerDashboard user={user} {...props} />);
    expect(await screen.findByRole('heading', { level: 2, name: heading })).toBeTruthy();
    expect(container.querySelector('[data-dealer-section]')?.getAttribute('data-dealer-section')).toBe(active);
    expect(window.location.pathname + window.location.search).toBe(href);
  });

  it('retains a gated deep link after an unavailable approval check but unlocks only on verified approval', async () => {
    const api = await import('../../../services/dealerPlatformApi');
    vi.mocked(api.getLeads).mockClear();
    vi.mocked(api.getCustomers).mockClear();
    vi.mocked(api.getDealerDashboard).mockRejectedValueOnce(Object.assign(new Error('temporary outage'), { status: 503 }));
    vi.mocked(api.getCommandCentre).mockRejectedValueOnce(Object.assign(new Error('temporary outage'), { status: 503 }));
    const href = '/?nav=dealer-dashboard&section=customers';
    window.history.replaceState({}, '', href);
    const props = { onOpenAuth: vi.fn(), onNavigate: vi.fn() };
    const { rerender, container } = render(<DealerDashboard user={{ ...user, dealerApprovalStatus: 'unavailable' }} {...props} />);
    expect(await screen.findByText(/could not confirm your dealer approval status/i)).toBeTruthy();
    // Await the settled failed dashboard, rather than just its initial loading render.
    await screen.findByText('Could not load your dashboard. Please try again.');
    expect(container.querySelector('[data-dealer-section]')?.getAttribute('data-dealer-section')).toBe('overview');
    expect(api.getLeads).not.toHaveBeenCalled();
    expect(api.getCustomers).not.toHaveBeenCalled();
    expect(window.location.pathname + window.location.search).toBe(href);

    rerender(<DealerDashboard user={user} {...props} />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Customers Centre' })).toBeTruthy();
    expect(window.location.pathname + window.location.search).toBe(href);
  });

  it('an approved dealer whose session lacks the approval projection keeps a deep link (no bounce to the overview)', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=team');
    const partial = { id: 'd1', name: 'Amani Motors', role: 'dealer', status: 'approved', accessState: 'active' };
    render(<DealerDashboard user={partial} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Team & Employment' })).toBeTruthy();
    expect(screen.queryByText(/could not confirm your dealer approval/i)).toBeNull();
    expect(new URLSearchParams(window.location.search).get('section')).toBe('team');
  });

  it('retains approved navigation when dashboard and command centre are temporarily unavailable', async () => {
    const api = await import('../../../services/dealerPlatformApi');
    vi.mocked(api.getDealerDashboard).mockRejectedValueOnce(Object.assign(new Error('temporary outage'), { status: 503 }));
    vi.mocked(api.getCommandCentre).mockRejectedValueOnce(Object.assign(new Error('temporary outage'), { status: 503 }));
    renderIt();
    const n = await nav();
    expect(within(n).getByRole('button', { name: 'Team & Permissions' })).toBeTruthy();
    expect(within(n).getByRole('button', { name: 'Auctions' })).toBeTruthy();
  });

  it('shows a sign-in prompt, not the workspace, when signed out', async () => {
    render(<DealerDashboard user={null} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);
    expect(await screen.findByText('Sign in to manage your dealership.')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Dealer workspace' })).toBeNull();
  });
});
