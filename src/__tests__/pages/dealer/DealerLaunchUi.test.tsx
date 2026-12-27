import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor, within, fireEvent } from '@testing-library/react';

const api = vi.hoisted(() => ({
  getDealerDashboard: vi.fn().mockResolvedValue({ success: true, data: { overview: { totalListings: 1, totalViews: 8, leads: { total: 1, new: 1 }, revenue: { total: 0 } } } }),
  getLeads: vi.fn().mockResolvedValue({ success: true, data: { items: [{ id: 'l1', lead_revision:0, source: 'chat', buyer: { id: 'b1', name: 'Wanjiru K', email: 'wk@example.test' }, vehicle: { title: 'Toyota Prado' }, stage: 'new' }, { id: 'l2', lead_revision:0, source: 'manual', buyer: { id: 'b2', name: 'Otieno' }, vehicle: { title: 'Mazda' }, stage: 'new' }], stats: { total: 2, open: 2, completed: 0, new: 1, contacted: 0, negotiating: 0, test_drive: 1, inspectionBooked: 0, reserved: 0, escrow_started: 0, sold: 0, lost: 0 }, sources: ['chat','manual','web'], assignees: [], pagination: {page:1,limit:25,total:2,pages:1} } }),
  getLeadActivities: vi.fn().mockResolvedValue({success:true,data:{items:[]}}),
  getLeadMessages: vi.fn().mockResolvedValue({ success: true, messages: [{ id: 'm1', text: 'Is it available?', sender: { id: 'b1', name: 'Wanjiru K' }, createdAt: '2026-11-23T08:00:00Z' }] }),
  sendLeadMessage: vi.fn().mockResolvedValue({ id: 'm2' }),
  getVehicleRequests: vi.fn().mockResolvedValue({ data: { items: [{ id: 'c1', subject: '[Vehicle request] Feature request: 360 camera', status: 'open', createdAt: '2026-11-23T08:00:00Z' }] } }),
  createVehicleRequest: vi.fn().mockResolvedValue({ data: { note: 'KAYARD.KE will review this.' } }),
  getCustomers: vi.fn().mockResolvedValue({ success: true, data: { items: [] } }),
  getAuctionInventory: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getInspectionOrders: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getFinanceApplications: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getTeamMembers: vi.fn().mockResolvedValue({ data: [] }), getEmploymentRecords: vi.fn().mockResolvedValue({ data: { events: [] } }), getTeamRoles: vi.fn().mockRejectedValue(new Error('x')),
  getReputation: vi.fn().mockResolvedValue({ data: {} }),
  getMarketingCampaigns: vi.fn().mockResolvedValue({ success: true, data: { items: [] } }),
  getDealerAnalytics: vi.fn().mockResolvedValue({ data: {} }),
  updateLead: vi.fn(), createCampaign: vi.fn(),
  bulkInventoryDelete: vi.fn().mockResolvedValue({ deleted: 1, deletedIds: ['c-live'], skipped: [{ id: 'c-hid', code: 'LISTING_DELETE_BLOCKED', message: 'Has an auction.' }] }),
  bulkInventoryStatus: vi.fn().mockResolvedValue({ updated: 1, updatedIds: ['c-live'], skipped: [] }),
}));
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ signOut: vi.fn() }) }));
vi.mock('../../../services/dealerPlatformApi', () => api);
vi.mock('../../../services/vehicleApi', () => ({
  getMyListings: vi.fn().mockResolvedValue([
    { id: 'c-live', title: 'Live Prado', status: 'available', price: 1, images: [] },
    { id: 'c-pend', title: 'Pending Mazda', status: 'pending', price: 1, images: [] },
    { id: 'c-hid', title: 'Hidden Axio', status: 'hidden', price: 1, images: [] },
    { id: 'c-dr', title: 'Draft Note', status: 'draft', price: 1, images: [] },
  ]),
}));
vi.mock('../../../features/escrow/ParticipantEscrowDesk', () => ({ ParticipantEscrowDesk: () => <div>escrow desk</div> }));

import DealerDashboard from '../../../pages/dealer/dashboard/DealerDashboard';

const user = { id: 'd1', name: 'Eric Kamau', businessName: 'ABC Motors', role: 'dealer', status: 'approved', dealerApprovalStatus: 'approved', accessState: 'active', city: 'Nairobi' };
const renderIt = (u: any = user) => render(<DealerDashboard user={u} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);

describe('Dealer launch UI', () => {
  beforeEach(() => { window.history.replaceState({}, '', '/?nav=dealer-dashboard'); try { window.localStorage.removeItem('kayard.dealer.sidebar'); } catch { /* */ } api.sendLeadMessage.mockClear(); api.createVehicleRequest.mockClear(); });
  afterEach(() => cleanup());

  it('shows the Command Centre heading, verified chip and real business identity', async () => {
    renderIt();
    expect(await screen.findByRole('heading', { level: 2, name: 'Dealer Command Centre' })).toBeTruthy();
    expect(screen.getByTestId('dealer-verified-chip').textContent).toContain('Verified Dealer');
    expect(screen.getByTestId('dealer-sidebar-identity').textContent).toContain('ABC Motors');
    expect(screen.getByTestId('dealer-identity').textContent).toContain('Eric Kamau');
    expect(screen.getByText(/Welcome back, Eric Kamau/)).toBeTruthy();
    expect(screen.queryByText('Inventory, customer activity and completed transactions.')).toBeNull();
  });

  it('does not show the Verified chip for a dealer who is still pending', async () => {
    renderIt({ ...user, status: 'pending', dealerApprovalStatus: 'pending' });
    await screen.findByRole('heading', { level: 2, name: 'Dealer Command Centre' });
    expect(screen.queryByTestId('dealer-verified-chip')).toBeNull();
  });

  it('collapses and expands the desktop sidebar, keeping every item reachable and labelled', async () => {
    renderIt();
    const nav = await screen.findByRole('navigation', { name: 'Dealer workspace' });
    const toggle = screen.getByTestId('dealer-sidebar-toggle');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(within(nav).getAllByRole('button')).toHaveLength(14);
    expect(within(nav).getByRole('button', { name: 'Team & Permissions' })).toBeTruthy();
    expect(screen.getByTitle('Sign out')).toBeTruthy(); // sidebar entry; the header also has its own Sign out for small screens
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });

  it('the top-bar search opens Inventory filtered by the typed text', async () => {
    renderIt();
    await screen.findByRole('heading', { level: 2, name: 'Dealer Command Centre' });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search your vehicles' }), { target: { value: 'Prado' } });
    fireEvent.submit(screen.getByRole('search'));
    await waitFor(() => expect(window.location.search).toContain('section=inventory'));
    expect(await screen.findByText('Live Prado')).toBeTruthy();
    expect(screen.queryByText('Pending Mazda')).toBeNull();
  });

  it('every inventory status explains what it means for buyers', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=inventory');
    renderIt();
    await screen.findByText('Live Prado');
    const hints = screen.getAllByTestId('inventory-status-hint').map((h) => h.textContent);
    expect(hints).toEqual(expect.arrayContaining([
      'Visible to buyers.',
      expect.stringContaining('does not review listings one by one'),
      expect.stringContaining('Republish it when you are ready'),
      expect.stringContaining('Not published yet'),
    ]));
  });

  it('replies to a chat enquiry from Leads with an idempotency key, and offers no reply for non-chat leads', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=leads');
    renderIt();
    fireEvent.click(await screen.findByRole('button', { name: /Otieno/ }));
    expect(screen.getByText('No linked chat conversation.')).toBeTruthy();
    expect(screen.queryByRole('button', {name:/Reply to enquiry/})).toBeNull();
    fireEvent.click(screen.getByRole('button', {name:/Wanjiru K/}));
    fireEvent.click(screen.getByRole('button', {name:/Reply to enquiry/}));
    expect(await screen.findByText('Is it available?')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Write your reply to the buyer'), { target: { value: 'Yes, viewing tomorrow?' } });
    fireEvent.click(screen.getByRole('button', { name: /Send reply/ }));
    await waitFor(() => expect(api.sendLeadMessage).toHaveBeenCalledTimes(1));
    const [leadId, content, key] = api.sendLeadMessage.mock.calls[0];
    expect(leadId).toBe('l1'); expect(content).toBe('Yes, viewing tomorrow?'); expect(String(key).length).toBeGreaterThan(20);
  });

  it('a failed reply keeps the text and says it will not be sent twice', async () => {
    api.sendLeadMessage.mockRejectedValueOnce(new Error('net'));
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=leads');
    renderIt();
    fireEvent.click(await screen.findByRole('button', {name:/Wanjiru K/}));
    fireEvent.click(screen.getByRole('button', {name:/Reply to enquiry/}));
    const box = await screen.findByPlaceholderText('Write your reply to the buyer');
    fireEvent.change(box, { target: { value: 'Hello there' } });
    fireEvent.click(screen.getByRole('button', { name: /Send reply/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('not be sent twice');
    expect((box as HTMLTextAreaElement).value).toBe('Hello there');
  });

  it('opens the existing featuring request panel from the homepage deep link without submitting', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=inventory&mode=feature');
    renderIt();
    await screen.findByText('Live Prado');
    const panel = screen.getByTestId('vehicle-requests') as HTMLDetailsElement;
    await waitFor(() => expect(panel.open).toBe(true));
    expect(await within(panel).findByLabelText('Vehicle')).toBeTruthy();
    expect(api.createVehicleRequest).not.toHaveBeenCalled();
    expect(window.location.search).not.toContain('mode=feature');
  });

  it('does not automatically open or submit the featuring request for a pending dealer', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=inventory&mode=feature');
    renderIt({ ...user, status: 'pending', dealerApprovalStatus: 'pending' });
    await screen.findByText('Live Prado');
    expect((screen.queryByTestId('vehicle-requests') as HTMLDetailsElement | null)?.open ?? false).toBe(false);
    expect(api.createVehicleRequest).not.toHaveBeenCalled();
  });

  it('sends a vehicle-specific request and states that a request is not an approval', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=inventory');
    renderIt();
    await screen.findByText('Live Prado');
    const panel = screen.getByTestId('vehicle-requests') as HTMLDetailsElement;
    panel.open = true; fireEvent(panel, new Event('toggle'));
    const select = await within(panel).findByLabelText('Vehicle');
    fireEvent.change(select, { target: { value: 'c-live' } });
    fireEvent.change(within(panel).getByLabelText('Short title'), { target: { value: '360 camera' } });
    fireEvent.change(within(panel).getByLabelText('What do you need?'), { target: { value: 'Please add the 360 camera feature.' } });
    expect(within(panel).getByText(/A request is not an approval/)).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Send request' }));
    await waitFor(() => expect(api.createVehicleRequest).toHaveBeenCalledWith({ vehicleId: 'c-live', type: 'feature', title: '360 camera', details: 'Please add the 360 camera feature.' }));
    expect(await within(panel).findByText('Received')).toBeTruthy();
  });

  it('sidebar groups open and close on their own, and navigating re-opens the active group', async () => {
    try { window.localStorage.removeItem('kayard.dealer.navClosed'); } catch { /* */ }
    renderIt();
    const nav = await screen.findByRole('navigation', { name: 'Dealer workspace' });
    const sales = within(nav).getByTestId('nav-group-sell');
    const people = within(nav).getByTestId('nav-group-business');
    expect(sales.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(sales);
    expect(sales.getAttribute('aria-expanded')).toBe('false');
    expect(people.getAttribute('aria-expanded')).toBe('true');
    expect(within(nav).queryByRole('button', { name: /^Inventory/ })).toBeNull();
    // Opening a page that lives in a closed group re-opens that group.
    fireEvent.click(await screen.findByRole('button', { name: /Total Inventory/i }));
    await waitFor(() => expect(within(nav).getByTestId('nav-group-sell').getAttribute('aria-expanded')).toBe('true'));
    expect(screen.getByTitle('Sign out')).toBeTruthy(); // sidebar entry; the header also has its own Sign out for small screens
  });

  it('inventory multi-select: select all eligible, count, clear, confirm and report a partial result', async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=inventory');
    renderIt();
    const all = await screen.findByTestId('bulk-select-all');
    expect(screen.getByTestId('bulk-count').textContent).toContain('0 selected');
    fireEvent.click(all);
    await waitFor(() => expect(screen.getByTestId('bulk-count').textContent).toContain('4 selected'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.getByTestId('bulk-count').textContent).toContain('0 selected');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Live Prado' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Hidden Axio' }));
    fireEvent.click(screen.getByTestId('bulk-delete'));
    expect(screen.getByRole('alertdialog', { name: 'Confirm removing selected vehicles' })).toBeTruthy();
    expect(api.bulkInventoryDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('bulk-delete-confirm'));
    await waitFor(() => expect(api.bulkInventoryDelete).toHaveBeenCalledWith(['c-live', 'c-hid']));
    const report = await screen.findByTestId('bulk-report');
    expect(report.textContent).toContain('1 listing removed; 1 could not be changed');
    expect(report.textContent).toContain('Hidden Axio');
  });
});
