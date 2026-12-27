import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const request = vi.fn();
vi.mock('../../api/httpRequest', () => ({ request: (...a) => request(...a) }));
vi.mock('../../api/api', () => ({ formatKES: (n) => `KES ${Number(n).toLocaleString('en-KE')}` }));
const toast = vi.fn();
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ toast }) }));

import AuctionRefundCard from '../../components/auction/AuctionRefundCard';
import DealerAuctionMoney from '../../pages/dealer/DealerAuctionMoney';

beforeEach(() => { request.mockReset(); toast.mockReset(); });
afterEach(cleanup);

describe('AuctionRefundCard (bidder who lost)', () => {
  it('requests the refund once and shows the confirmation with the amount', async () => {
    request.mockResolvedValue({ refund: { amount: 50000 } });
    render(<AuctionRefundCard auctionId="car-1" />);
    fireEvent.click(screen.getByRole('button', { name: /request my refund/i }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/KES 50,000/));
    expect(request).toHaveBeenCalledWith('/api/auctions/car-1/refund-request', { method: 'POST', body: {} });
    expect(screen.queryByRole('button', { name: /request my refund/i })).toBeNull();
  });
  it('hides itself when the bidder has no refundable commitment (404) and explains wallet-held money (409)', async () => {
    request.mockRejectedValueOnce({ response: { status: 404, data: { message: 'none' } } });
    const { container } = render(<AuctionRefundCard auctionId="car-1" />);
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(container.textContent).toMatch(/No refundable dealer commitment/));
    cleanup();
    request.mockRejectedValueOnce({ response: { status: 409, data: { message: 'Held by KAYARD.KE: use your wallet' } } });
    render(<AuctionRefundCard auctionId="car-2" />);
    fireEvent.click(screen.getByRole('button'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/KAYARD.KE/));
  });
});

describe('DealerAuctionMoney (refund desk + fees)', () => {
  const load = (refunds, fees) => request.mockImplementation(async (path) => path.includes('refunds') ? refunds : fees);
  it('shows empty states without breaking', async () => {
    load({ refunds: [], totals: { owed: 0, requested: 0, refunded: 0 } }, { fees: [], totals: { owed: 0, paid: 0, waived: 0 } });
    render(<MemoryRouter><DealerAuctionMoney /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/No refunds to send/i)).toBeTruthy());
    expect(screen.getByText(/No fees yet/i)).toBeTruthy();
  });
  it('shows the pay-back number only for a requested refund and records it with a reference', async () => {
    load({ refunds: [
      { holdId: 'h1', vehicle: 'Prado', bidder: 'K-AAA', amount: 50000, status: 'requested', payBackTo: '254711000111' },
      { holdId: 'h2', vehicle: 'Prado', bidder: 'K-BBB', amount: 50000, status: 'owed', payBackTo: null },
    ], totals: { owed: 100000, requested: 50000, refunded: 0 } }, { fees: [{ id: 'f1', winningAmount: 2500000, ratePercent: 3, feeAmount: 75000, status: 'accrued' }], totals: { owed: 75000 } });
    render(<MemoryRouter><DealerAuctionMoney /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/254711000111/)).toBeTruthy());
    expect(screen.getAllByText(/254711/).length).toBe(1);
    expect(screen.getByText(/KES 75,000/, { selector: 'strong' })).toBeTruthy();
    const btn = screen.getByRole('button', { name: /mark as refunded/i });
    expect(btn.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/payment reference/i), { target: { value: 'QWERTY1234' } });
    expect(btn.disabled).toBe(false);
    request.mockImplementation(async () => ({}));
    fireEvent.click(btn);
    await waitFor(() => expect(request).toHaveBeenCalledWith('/api/dealer/auction-refunds/h1/mark-refunded', { method: 'POST', body: { method: 'mpesa', reference: 'QWERTY1234' } }));
  });
  it('reports a load failure with a retry instead of an empty desk', async () => {
    request.mockRejectedValue({ message: 'boom' });
    render(<MemoryRouter><DealerAuctionMoney /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/boom/));
    expect(screen.getByRole('button', { name: /retry/i })).toBeTruthy();
  });
});
