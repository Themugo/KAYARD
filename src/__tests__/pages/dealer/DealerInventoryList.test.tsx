import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, within, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ signOut: vi.fn() }) }));
const bulkInventoryStatus = vi.hoisted(() => vi.fn());
vi.mock('../../../services/dealerPlatformApi', () => ({
  bulkInventoryStatus,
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
  { id: 'a', title: 'Toyota Land Cruiser', brand: 'Toyota', model: 'Land Cruiser', year: 2016, price: 3500000, mileage: 165000, city: 'Nairobi', status: 'available', listingNumber: 1, views: 3, createdAt: '2026-11-01T10:00:00Z', images: [{ url: 'https://x.test/1.jpg' }, { url: 'https://x.test/2.jpg' }] },
  { id: 'b', title: 'Mazda Demio', brand: 'Mazda', model: 'Demio', year: 2018, price: 900000, status: 'pending', listingNumber: 2, views: 10, createdAt: '2026-11-02T10:00:00Z', images: [] },
]);
const markCarSold = vi.hoisted(() => vi.fn());
vi.mock('../../../services/vehicleApi', () => ({ getMyListings: vi.fn().mockResolvedValue(cars), deleteCar: vi.fn(), markCarSold }));
vi.mock('../../../features/escrow/ParticipantEscrowDesk', () => ({ ParticipantEscrowDesk: () => <div /> }));

import DealerDashboard from '../../../pages/dealer/dashboard/DealerDashboard';
import { getMyListings } from '../../../services/vehicleApi';

const renderIt = () => render(<DealerDashboard user={{ id: 'd1', name: 'Amani', role: 'dealer', dealerApprovalStatus: 'approved', accessState: 'active' }} onOpenAuth={vi.fn()} onNavigate={vi.fn()} />);

describe('Dealer inventory list', () => {
  beforeEach(() => { window.history.replaceState({}, '', '/?nav=dealer-dashboard&section=inventory'); bulkInventoryStatus.mockReset(); });
  afterEach(() => cleanup());

  it('numbers rows, shows thumbnail photo count and the seller-entered details only', async () => {
    renderIt();
    await screen.findByText('Toyota Land Cruiser');
    expect(screen.getAllByTestId('inventory-row-number').map((n) => n.textContent)).toEqual(['#2', '#1']); // newest first; each row keeps its permanent number
    expect(screen.getByText('2 photos')).toBeTruthy();
    const details = screen.getAllByTestId('inventory-details').map((n) => n.textContent);
    expect(details.some((d) => d === '2016 · 165,000 km · Nairobi')).toBe(true);
    expect(details.some((d) => d === '2018')).toBe(true);
    expect(screen.getByTestId('inventory-count').textContent).toContain('Showing 1–2 of 2 matching · 2 non-sold');
  });

  it('searches, filters by status and sorts; listing numbers never change with the view', async () => {
    renderIt();
    await screen.findByText('Toyota Land Cruiser');
    fireEvent.change(screen.getByLabelText('Search your inventory'), { target: { value: 'demio' } });
    expect(screen.queryByText('Toyota Land Cruiser')).toBeNull();
    // permanent number: the Demio is still #2 when it is the only visible row
    expect(screen.getAllByTestId('inventory-row-number').map((n) => n.textContent)).toEqual(['#2']);
    fireEvent.change(screen.getByLabelText('Search your inventory'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'published' } });
    expect(screen.queryByText('Mazda Demio')).toBeNull();
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'sold' } });
    expect(screen.getByTestId('inventory-no-match')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Sort inventory'), { target: { value: 'price_desc' } });
    const first = screen.getAllByTestId('inventory-row-number')[0].closest('[data-testid="inventory-row"]') as HTMLElement;
    expect(within(first).getByText('Toyota Land Cruiser')).toBeTruthy();
  });

  it('Mark sold asks to confirm, then the sold vehicle leaves the active list and the others keep their numbers', async () => {
    markCarSold.mockResolvedValue({ success: true });
    renderIt();
    await screen.findByText('Toyota Land Cruiser');
    fireEvent.click(screen.getByRole('button', { name: /Mark Toyota Land Cruiser as sold/ }));
    const dialog = screen.getByRole('alertdialog', { name: /Confirm marking/ });
    fireEvent.change(within(dialog).getByLabelText('Buyer name'), { target: { value: 'Wanjiru' } });
    fireEvent.change(within(dialog).getByLabelText('Final sale price'), { target: { value: '3,400,000' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, mark as sold' }));
    await waitFor(() => expect(markCarSold).toHaveBeenCalledWith('a', { buyerName: 'Wanjiru', salePrice: 3400000 }));
    await waitFor(() => expect(screen.queryByText('Toyota Land Cruiser', { selector: 'p.font-medium' })).toBeNull());
    expect(screen.getAllByTestId('inventory-row-number').map((n) => n.textContent)).toEqual(['#2']);
    expect(screen.getByTestId('inventory-count').textContent).toContain('Showing 1–1 of 1 matching · 1 non-sold');
    // collapsed Sold section holds it
    const sold = screen.getByTestId('sold-section');
    expect(within(sold).getByRole('button', { name: /Sold vehicles \(1\)/ }).getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(within(sold).getByRole('button', { name: /Sold vehicles/ }));
    expect(within(sold).getByText('Toyota Land Cruiser')).toBeTruthy();
  });

  it.each([300, 1000])('paginates %i listings and restricts selection to the current page', async (size) => {
    vi.mocked(getMyListings).mockResolvedValueOnce(Array.from({ length: size }, (_, i) => ({
      id: `stock-${i+1}`, title: `Capacity vehicle ${i+1}`, brand: 'Toyota', model: 'Prado', year: 2020, price: 1000000,
      status: 'available', listingNumber: i+1, views: 0, images: [], createdAt: new Date(1700000000000+i*1000).toISOString(),
      ...(i === size - 1 ? { isAuction: true } : {}),
    })) as any);
    renderIt();
    expect(await screen.findByText(`#${size}`, { selector: "[data-testid=inventory-row-number]" })).toBeTruthy();
    expect(screen.getAllByTestId('inventory-row')).toHaveLength(25);
    expect(screen.getByTestId('inventory-count')).toHaveTextContent(`Showing 1–25 of ${size} matching`);
    fireEvent.click(screen.getByTestId('bulk-select-all'));
    expect(screen.getByTestId('bulk-count')).toHaveTextContent('24 selected');
    const pagination = within(screen.getByRole('navigation', { name: 'Inventory pagination' }));
    fireEvent.click(pagination.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByTestId('bulk-count')).toHaveTextContent('0 selected'));
    expect(screen.getByTestId('inventory-count')).toHaveTextContent(`Showing 26–50 of ${size} matching`);
    fireEvent.click(screen.getByTestId('bulk-select-all'));
    expect(screen.getByTestId('bulk-count')).toHaveTextContent('25 selected');
    const expectedIds = Array.from({ length: 25 }, (_, i) => `stock-${size - 25 - i}`);
    bulkInventoryStatus.mockResolvedValueOnce({ updatedIds: expectedIds, skipped: [] });
    fireEvent.click(screen.getByTestId('bulk-pause'));
    await waitFor(() => expect(bulkInventoryStatus).toHaveBeenCalledWith(expectedIds, 'hidden'));
    expect(await screen.findByTestId('bulk-report')).toHaveTextContent('25 listings paused');
    expect(bulkInventoryStatus).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Vehicles per page'), { target: { value: '100' } });
    await waitFor(() => expect(screen.getAllByTestId('inventory-row')).toHaveLength(100));
    fireEvent.change(screen.getByLabelText('Search your inventory'), { target: { value: '#1' } });
    await waitFor(() => expect(screen.getByTestId('bulk-count')).toHaveTextContent('0 selected'));
    expect(screen.getAllByTestId('inventory-row').length).toBeLessThanOrEqual(100);
  });

  it('a failed Mark sold is reported and nothing leaves the list', async () => {
    markCarSold.mockRejectedValue(new Error('This vehicle has a live auction.'));
    renderIt();
    await screen.findByText('Toyota Land Cruiser');
    fireEvent.click(screen.getByRole('button', { name: /Mark Toyota Land Cruiser as sold/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, mark as sold' }));
    expect((await screen.findByRole('alert')).textContent).toContain('live auction');
    expect(screen.getAllByTestId('inventory-row-number')).toHaveLength(2);
  });
});
