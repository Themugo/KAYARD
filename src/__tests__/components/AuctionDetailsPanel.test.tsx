import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

const request = vi.fn();
vi.mock('../../api/httpRequest', () => ({ request: (...a: unknown[]) => request(...a) }));
import AuctionDetailsPanel from '../../components/detail/AuctionDetailsPanel';

afterEach(() => { cleanup(); request.mockReset(); });

describe('AuctionDetailsPanel (car detail auction space)', () => {
  it('shows status, time codes, the commitment and who collects it, with a join button', async () => {
    const future = new Date(Date.now() + 3 * 86400_000).toISOString();
    request.mockResolvedValue({ room: { serverTime: new Date().toISOString(), auctionStatus: 'scheduled', biddingOpen: false, registrationOpen: true, startsAt: future, endsAt: new Date(Date.now() + 4 * 86400_000).toISOString(), bidIncrement: 10000, commitment: { required: true, type: 'fixed', amount: 50000, refundable: true, collectedBy: 'dealer' } } });
    const open = vi.fn();
    render(<AuctionDetailsPanel vehicleId="car-1" onOpenRoom={open} />);
    await waitFor(() => expect(screen.getByText(/Upcoming auction/i)).toBeTruthy());
    expect(screen.getByText(/Starts in/i)).toBeTruthy();
    expect(screen.getByText(/KES 50,000 commitment, paid by M-Pesa straight to the dealer, refunded if you do not win/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /register to bid/i })).toBeTruthy();
    expect(request).toHaveBeenCalledWith('/api/auctions/car-1/room');
  });
  it('reports manual collection without implying an automated payment prompt', async () => {
    request.mockResolvedValue({ room: { auctionStatus: 'scheduled', commitment: { required: true, amount: 5000, collectionMode: 'manual', collectedBy: 'dealer' } } });
    render(<AuctionDetailsPanel vehicleId="manual" />);
    expect(await screen.findByText(/paid using the dealer’s verified instructions/i)).toBeTruthy();
    expect(screen.queryByText(/paid by M-Pesa/i)).toBeNull();
  });
  it('does not promise dealer refunds when the effective collector is the platform', async () => {
    request.mockResolvedValue({ room: { auctionStatus: 'scheduled', commitment: { required: true, amount: 5000, collectionMode: 'automated', collectedBy: 'platform' } } });
    render(<AuctionDetailsPanel vehicleId="platform" />);
    expect(await screen.findByText(/paid by M-Pesa to KAYARD.KE/i)).toBeTruthy();
    expect(screen.queryByText(/back from the dealer/i)).toBeNull();
  });
  it('shows a live auction with its closing countdown', async () => {
    request.mockResolvedValue({ room: { serverTime: new Date().toISOString(), auctionStatus: 'live', biddingOpen: true, endsAt: new Date(Date.now() + 2 * 3600_000).toISOString(), commitment: { required: false } } });
    render(<AuctionDetailsPanel vehicleId="car-2" />);
    await waitFor(() => expect(screen.getByText(/Live auction/i)).toBeTruthy());
    expect(screen.getByText(/Ends in/i)).toBeTruthy();
    expect(screen.getByText(/No bid commitment is required/i)).toBeTruthy();
    expect(screen.queryByText(/Pay the commitment and receive/i)).toBeNull();
    expect(screen.queryByText(/refund instructions/i)).toBeNull();
  });
  it('renders nothing when the room cannot be verified (never invents an auction)', async () => {
    request.mockRejectedValue(new Error('boom'));
    const { container } = render(<AuctionDetailsPanel vehicleId="car-3" />);
    await waitFor(() => expect(request).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });
});
