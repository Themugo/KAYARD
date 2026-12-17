import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';

vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ signOut: vi.fn() }) }));
vi.mock('../../../services/dealerPlatformApi', () => ({
  getDealerDashboard: vi.fn().mockResolvedValue({ success: true, data: { overview: {} } }),
  getLeads: vi.fn().mockResolvedValue({ success: true, data: { items: [] } }),
  getCustomers: vi.fn().mockResolvedValue({ success: true, data: { items: [] } }),
  getAuctionInventory: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getInspectionOrders: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getFinanceApplications: vi.fn().mockResolvedValue({ data: { items: [] } }),
  getTeamMembers: vi.fn().mockResolvedValue({ data: [] }),
  getReputation: vi.fn().mockResolvedValue({ data: {} }),
  getMarketingCampaigns: vi.fn().mockResolvedValue({ success: true, data: { items: [] } }),
  getDealerAnalytics: vi.fn().mockResolvedValue({ data: {} }),
  updateLead: vi.fn(),
  createCampaign: vi.fn(),
}));
const cars = vi.hoisted(() => [
  { id: 'd1', title: '2019 Private Draft', brand: 'Toyota', model: 'Fortuner', year: 2019, price: 4800000, status: 'draft', listingNumber: 3, views: 0, createdAt: '2026-12-02T10:00:00Z', images: [{ url: 'x' }] },
]);
vi.mock('../../../services/vehicleApi', () => ({ getMyListings: vi.fn().mockResolvedValue(cars), deleteCar: vi.fn(), markCarSold: vi.fn(), setCarVisibility: vi.fn() }));
vi.mock('../../../features/escrow/ParticipantEscrowDesk', () => ({ ParticipantEscrowDesk: () => <div /> }));
import DealerDashboard from '../../../pages/dealer/dashboard/DealerDashboard';

describe('Dealer private draft inventory (Slice 3)', () => {
  beforeEach(() => { window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=inventory'); });
  afterEach(() => cleanup());
  const open = async (status: string) => { render(<DealerDashboard user={{ id: 'u1', name: 'Amani', role: 'dealer', status, dealerApprovalStatus: status === 'pending' ? 'pending' : 'approved', accessState: 'active' }} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />); await screen.findByText('2019 Private Draft'); return screen.getAllByTestId('inventory-row')[0]; };

  it('a dealer pending approval sees a private draft with no Publish button and a clear reason', async () => {
    const row = await open('pending');
    expect(within(row).getByText('Draft')).toBeTruthy();
    expect(within(row).queryByTestId('listing-publish')).toBeNull();
    expect(within(row).getByTestId('draft-awaiting-approval').textContent).toMatch(/publishing opens after approval/i);
  });
  it('the draft cannot be marked sold', async () => {
    const row = await open('pending');
    expect(within(row).queryByText(/mark sold/i)).toBeNull();
  });
  it('an approved dealer sees the same draft with a Publish button (publishing is their explicit action)', async () => {
    const row = await open('approved');
    expect(within(row).getByTestId('listing-publish').textContent).toMatch(/Publish/);
    expect(within(row).queryByTestId('draft-awaiting-approval')).toBeNull();
  });
  it('the pending banner says drafts are private and approval does not publish them', async () => {
    await open('pending');
    expect(screen.getByText(/saved as private drafts that only you can see/i)).toBeTruthy();
    expect(screen.getByText(/approval never publishes a draft by itself/i)).toBeTruthy();
  });
});
