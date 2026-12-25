import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const { list, toast } = vi.hoisted(() => ({ list: vi.fn(), toast: vi.fn() }));
vi.mock('../../../api/api', () => ({ auctionOperationsAPI: { list, collection: vi.fn(), transfer: vi.fn(), release: vi.fn(), reaward: vi.fn() } }));
vi.mock('../../../context/ToastContext', () => ({ useToast: () => ({ toast }) }));

import DealerAuctionOperations from '../../../pages/dealer/DealerAuctionOperations';

const row = { id: 'a1', status: 'payment_due', car: { title: 'Subaru' }, winning_amount: 1000 };
const open = () => render(<MemoryRouter><DealerAuctionOperations /></MemoryRouter>);
describe('DealerAuctionOperations list loading', () => {
  afterEach(() => { cleanup(); vi.resetAllMocks(); });

  it.each([['array', [row]], ['wrapped array', { data: [row] }]])('renders verified cases for %s', async (_label, payload) => {
    list.mockResolvedValue(payload);
    open();
    expect(screen.getByRole('heading', { name: 'Auction fulfilment' })).toBeTruthy();
    expect(await screen.findByText('Subaru')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Release escrow' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([['object without a list', { items: [] }], ['null', null], ['invalid row', [null]], ['explicit failure', { success: false, data: [] }]])('reports unavailable, not zero for %s', async (_label, payload) => {
    list.mockResolvedValue(payload);
    open();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Unable to verify auction cases');
    expect(screen.queryByText('No fulfilment cases match this filter.')).toBeNull();
    expect(screen.getAllByText('—')).toHaveLength(4);
    list.mockResolvedValueOnce([row]);
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Subaru')).toBeTruthy();
  });

  it('distinguishes a valid empty collection from an unavailable one', async () => {
    list.mockResolvedValue([]);
    open();
    expect(await screen.findByText('No fulfilment cases match this filter.')).toBeTruthy();
    expect(screen.getAllByText('0')).toHaveLength(4);
  });
});
