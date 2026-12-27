import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act, within } from '@testing-library/react';

// Response bodies below mirror backend/controllers/dealerPlatformController.js (`res.json({ success, data })`).
const api = vi.hoisted(() => ({
  getDealerDashboard: vi.fn(), getLeads: vi.fn(), getLeadActivities: vi.fn().mockResolvedValue({success:true,data:{items:[]}}), getCustomers: vi.fn(), getAuctionInventory: vi.fn(),
  getInspectionOrders: vi.fn(), getFinanceApplications: vi.fn(), getTeamMembers: vi.fn(), getReputation: vi.fn(),
  getMarketingCampaigns: vi.fn(), getDealerAnalytics: vi.fn(), updateLead: vi.fn(), createCampaign: vi.fn(),
  getDealerProfile: vi.fn(), updateDealerProfile: vi.fn(), getVerificationStatus: vi.fn(),
  inviteTeamMember: vi.fn(), updateTeamMember: vi.fn(), removeTeamMember: vi.fn(),
  getTeamRoles: vi.fn().mockRejectedValue(new Error('roles unavailable')), getEmploymentRecords: vi.fn().mockResolvedValue({ data: { events: [] } }),
  getTeamMemberDetail: vi.fn().mockResolvedValue({ data: { identity: {}, effectivePermissions: [], events: [] } }), applyEmploymentAction: vi.fn(), setMemberBusinessEmail: vi.fn(),
}));
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ signOut: vi.fn() }) }));
vi.mock('../../../services/dealerPlatformApi', () => api);
vi.mock('../../../services/vehicleApi', () => ({ getMyListings: vi.fn().mockResolvedValue([]) }));
vi.mock('../../../features/escrow/ParticipantEscrowDesk', () => ({ ParticipantEscrowDesk: () => <div>escrow desk</div> }));

import DealerDashboard from '../../../pages/dealer/dashboard/DealerDashboard';

const user = { id: 'd1', name: 'Amani Motors', role: 'dealer', dealerApprovalStatus: 'approved', accessState: 'active' };
const mount = (section: string) => {
  window.history.replaceState({}, '', `/?nav=dealer-dashboard&section=${section}`);
  render(<DealerDashboard user={user} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);
};
const open = async (section: string) => {
  mount(section);
  await screen.findByRole('navigation', { name: 'Dealer workspace' });
};

describe('Dealer section response contracts (Phase 14.3)', () => {
  beforeEach(() => {
    api.getDealerDashboard.mockResolvedValue({ success: true, data: { overview: { totalListings: 0, totalViews: 0, leads: { total: 0, new: 0 }, revenue: { total: 0 } } } });
  });
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('genuine zeros render as 0, not as unavailable', async () => {
    await open('overview');
    expect((await screen.findAllByText('0')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Ksh 0')).toBeTruthy();
  });

  it('a payload without overview figures stays unavailable, never zero', async () => {
    api.getDealerDashboard.mockResolvedValue({ success: true, data: { overview: {} } });
    await open('overview');
    expect((await screen.findAllByText('—')).length).toBeGreaterThanOrEqual(4);
    expect(screen.queryByText('Ksh 0')).toBeNull();
  });

  it('a failed dashboard request shows the error with retry, not empty data; retry recovers', async () => {
    api.getDealerDashboard.mockRejectedValueOnce(new Error('boom'));
    mount('overview');
    expect(await screen.findByText('Could not load your dashboard. Please try again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByRole('navigation', { name: 'Dealer workspace' })).toBeTruthy();
  });

  it('a 403 on the dashboard says permission is missing, offers no useless retry; 401 says the session expired', async () => {
    api.getDealerDashboard.mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status: 403 }));
    mount('overview');
    expect(await screen.findByText('You do not have permission to view this dealership dashboard.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try Again' })).toBeNull();
    expect(screen.queryByText('Could not load your dashboard. Please try again.')).toBeNull();
    cleanup();
    api.getDealerDashboard.mockRejectedValueOnce(Object.assign(new Error('Unauthorized'), { status: 401 }));
    mount('overview');
    expect(await screen.findByText('Your session has expired. Please sign in again.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try Again' })).toBeNull();
  });

  it('a 200 response with no data is treated as a failure, not as an empty dashboard', async () => {
    api.getDealerDashboard.mockResolvedValue({ success: true });
    mount('overview');
    expect(await screen.findByText('Could not load your dashboard. Please try again.')).toBeTruthy();
  });

  it('Leads: a 403 is reported as missing permission, not as a generic load failure', async () => {
    api.getLeads.mockRejectedValueOnce(Object.assign(new Error('Forbidden'), { status: 403 }));
    await open('leads');
    expect(await screen.findByText(/You do not have permission to view your leads/)).toBeTruthy();
    expect(screen.queryByText('Could not load your leads. Please try again.')).toBeNull();
  });

  it('Leads: empty list is an empty state; rejected request is an error with working retry', async () => {
    api.getLeads.mockResolvedValueOnce({ success: true, data: { items: [], stats: { total: 2, open: 2, completed: 0, new: 1, contacted: 0, negotiating: 0, test_drive: 1, inspectionBooked: 0, reserved: 0, escrow_started: 0, sold: 0, lost: 0 }, sources: ['chat','manual','web'], assignees: [], pagination: {page:1,limit:25,total:0,pages:0} } });
    await open('leads');
    expect(await screen.findByText(/No leads/i)).toBeTruthy();
    cleanup();
    api.getLeads.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ success: true, data: { items: [{ id: 'l1', lead_revision: 0, buyer: { name: 'Wanjiru K' }, vehicle: { title: 'Prado' }, stage: 'new' }], stats: { total: 2, open: 2, completed: 0, new: 1, contacted: 0, negotiating: 0, test_drive: 1, inspectionBooked: 0, reserved: 0, escrow_started: 0, sold: 0, lost: 0 }, sources: ['chat','manual','web'], assignees: [], pagination: {page:1,limit:25,total:1,pages:1} } });
    await open('leads');
    expect(await screen.findByText('Could not load your leads. Please try again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('Wanjiru K')).toBeTruthy();
  });

  it('Lead stage update carries the expected revision and refreshes the authoritative record', async () => {
    const initial = { success: true, data: { items: [{ id: 'l1', lead_revision: 0, buyer: { name: 'Wanjiru K' }, vehicle: { title: 'Prado' }, stage: 'new' }], stats: { total: 2, open: 2, completed: 0, new: 1, contacted: 0, negotiating: 0, test_drive: 1, inspectionBooked: 0, reserved: 0, escrow_started: 0, sold: 0, lost: 0 }, sources: ['chat','manual','web'], assignees: [], pagination: {page:1,limit:25,total:1,pages:1} } };
    api.getLeads.mockResolvedValue(initial);
    api.updateLead.mockImplementationOnce(async () => {
      const changed = { ...initial.data.items[0], lead_revision: 1, stage: 'contacted' };
      api.getLeads.mockResolvedValue({ ...initial, data: { ...initial.data, items: [changed] } });
      return { success: true, data: changed };
    });
    await open('pipeline');
    fireEvent.click(await screen.findByRole('button', {name:/Wanjiru K/}));
    fireEvent.change(await screen.findByLabelText('Update stage'), {target:{value:'contacted'}});
    fireEvent.click(screen.getByRole('button', {name:'Save stage'}));
    await vi.waitFor(() => expect(api.updateLead).toHaveBeenCalledWith('l1', { stage: 'contacted', expectedRevision: 0 }));
    await waitFor(() => expect(screen.getByTestId('lead-details')).toHaveTextContent('Contacted'));
  });

  it('Auctions, Inspections and Finance read { data: { items } } from the body', async () => {
    api.getAuctionInventory.mockResolvedValue({ success: true, data: { items: [{ id: 'a1', title: 'Subaru Forester', bidsCount: 3, views: 40, startingBid: 1000000, status: 'live' }] } });
    await open('auctions');
    expect(await screen.findByText('Subaru Forester')).toBeTruthy();
    cleanup();
    api.getInspectionOrders.mockResolvedValue({ success: true, data: { items: [{ id: 'i1', vehicle: 'Mazda CX-5', status: 'scheduled' }] } });
    await open('inspections');
    expect(await screen.findByText('Mazda CX-5')).toBeTruthy();
    cleanup();
    api.getFinanceApplications.mockResolvedValue({ success: true, data: { items: [{ id: 'f1', vehicle: 'Toyota Axio', applicantName: 'J Doe', status: 'pending' }] } });
    await open('finance');
    expect(await screen.findByText('Toyota Axio')).toBeTruthy();
  });

  it('ignores a late error from a different operations page and retries the requested page', async () => {
    let rejectAuctions!: (error: Error) => void;
    api.getAuctionInventory.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectAuctions = reject; }));
    api.getFinanceApplications.mockResolvedValueOnce({ success: true, data: { items: [{ id: 'f1', vehicle: 'Toyota Axio', status: 'pending' }] } });
    await open('overview');
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Dealer workspace' })).getByRole('button', { name: 'Auctions' }));
    await waitFor(() => expect(api.getAuctionInventory).toHaveBeenCalled());
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Dealer workspace' })).getByRole('button', { name: 'Finance' }));
    expect(await screen.findByText('Toyota Axio')).toBeTruthy();
    await act(async () => rejectAuctions(new Error('late auction failure')));
    expect(screen.queryByText(/Could not load auctions/)).toBeNull();
    expect(screen.getByText('Toyota Axio')).toBeTruthy();
    api.getAuctionInventory.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: true, data: { items: [] } });
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Dealer workspace' })).getByRole('button', { name: 'Auctions' }));
    expect(await screen.findByText('Could not load auctions. Please try again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('No auctions found for this dealership.')).toBeTruthy();
  });

  it('Analytics shows real zeros as 0 but absent fields as unavailable', async () => {
    api.getDealerAnalytics.mockResolvedValue({ success: true, data: { overview: { totalViews: 0, totalSales: 0 }, performance: {}, topVehicles: [] } });
    await open('analytics');
    expect(await screen.findByText('Total Views')).toBeTruthy();
    expect(screen.getAllByText('0').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(2);
  });

  it('Reputation reads the authoritative paginated projection and keeps an absent rating unavailable', async () => {
    api.getReputation.mockResolvedValue({ success: true, data: { overall: { rating: null, totalReviews: 0, verifiedReviews: 0 }, recentReviews: [], distribution: [5,4,3,2,1].map(stars => ({ stars, count: 0 })), trends: [], pagination: { page: 1, limit: 20, total: 0, pages: 0 }, moderation: { pending: 0, rejected: 0 } } });
    await open('reputation');
    expect(await screen.findByText('No approved reviews match these filters.')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(0);
    expect(screen.getByText(/0 matching reviews/)).toBeTruthy();
  });

  it('Team reads members from the normalised service result; failure shows error', async () => {
    api.getTeamMembers.mockResolvedValue({ members: [{ id: 'm1', inviteEmail: 'sales@amani.test', role: 'sales', status: 'invited' }], stats: {}, success: true });
    await open('team');
    fireEvent.click(await screen.findByRole('tab', { name: /^Invitations/ }));
    expect(await screen.findByText('sales@amani.test')).toBeTruthy();
    cleanup();
    api.getTeamMembers.mockRejectedValue(new Error('x'));
    await open('team');
    expect(await screen.findByText('Could not load your team. Please try again.')).toBeTruthy();
  });

  it('Settings loads the real profile (no placeholder, no simulated records); a failed load shows retry', async () => {
    api.getVerificationStatus.mockResolvedValue({ success: true, onboardingStage: 'pending_approval' });
    api.getDealerProfile.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ success: true, data: { id: 'd1', businessName: 'Amani Motors', location: 'Nairobi', bio: null } });
    await open('settings');
    expect(await screen.findByText('Could not load your dealership profile. Please try again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(((await screen.findByLabelText(/Business name/)) as HTMLInputElement).value).toBe('Amani Motors');
    expect(screen.queryByText(/not backed by a canonical dealer-scoped data contract yet/)).toBeNull();
  });
});
