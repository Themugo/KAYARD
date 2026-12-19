import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const api = vi.hoisted(() => ({ status: vi.fn(), myVehicles: vi.fn(), save: vi.fn(), publish: vi.fn(), getSetup: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('../../../api/api', () => ({ personalAuctionAPI: api }));
vi.mock('../../../context/ToastContext', () => ({ useToast: () => ({ toast }) }));
import PersonalAuctionSetup from '../../../pages/account/PersonalAuctionSetup';

const fixed = { bidIncrement: 5000, commitmentPercent: 5, commitmentHeldBy: 'KAYARD.KE', antiSnipe: true, antiSnipeWindowSeconds: 120, maxExtensions: 3, settlement: 'escrow', paymentDeadlineHours: 48 };
beforeEach(() => {
  vi.clearAllMocks();
  api.status.mockResolvedValue({ granted: true, fixedRules: fixed });
  api.myVehicles.mockResolvedValue({ cars: [{ id: 'c1', title: 'Mazda CX-5' }] });
  api.getSetup.mockResolvedValue({ setup: null });
});
const fill = async () => {
  await userEvent.selectOptions(await screen.findByLabelText('Vehicle'), 'c1');
  await userEvent.type(await screen.findByLabelText('Starting bid'), '800000');
  await userEvent.type(screen.getByLabelText('Reserve price'), '900000');
  await userEvent.type(screen.getByLabelText('Auction starts'), '2027-01-10T08:00');
  await userEvent.type(screen.getByLabelText('Auction ends'), '2027-01-14T08:00');
  await userEvent.type(screen.getByLabelText('Collection location'), 'Nairobi CBD');
  await userEvent.click(screen.getByLabelText('I accept the auction terms'));
};

describe('PersonalAuctionSetup', () => {
  it('without a grant: explains, offers fixed-price listing, shows no form', async () => {
    api.status.mockResolvedValue({ granted: false, fixedRules: fixed });
    render(<PersonalAuctionSetup />);
    expect(await screen.findByTestId('auction-not-granted')).toBeInTheDocument();
    expect(screen.getByText(/fixed price/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('Starting bid')).toBeNull();
    expect(api.myVehicles).not.toHaveBeenCalled();
  });
  it('shows the rules KAYARD.KE fixes, and offers no control for them', async () => {
    render(<PersonalAuctionSetup />);
    const box = await screen.findByTestId('fixed-rules');
    expect(box).toHaveTextContent('KES 5,000'); expect(box).toHaveTextContent('5%, held by KAYARD.KE'); expect(box).toHaveTextContent('Escrow');
    expect(screen.queryByLabelText(/increment/i)).toBeNull();
    expect(screen.queryByLabelText(/commitment/i)).toBeNull();
  });
  it('saves ONLY the seller-controlled fields', async () => {
    api.save.mockResolvedValue({ setup: { publication_status: 'ready' }, validationErrors: [], readiness: { blockers: [] } });
    render(<PersonalAuctionSetup />);
    await fill();
    await userEvent.click(screen.getByRole('button', { name: /Save draft/i }));
    await waitFor(() => expect(api.save).toHaveBeenCalled());
    const [id, body] = api.save.mock.calls[0];
    expect(id).toBe('c1');
    expect(Object.keys(body).sort()).toEqual(['collectionInstructions', 'collectionLocation', 'endsAt', 'reservePrice', 'startingBid', 'startsAt', 'termsAccepted']);
    expect(body).toMatchObject({ startingBid: 800000, reservePrice: 900000, termsAccepted: true });
    expect(api.publish).not.toHaveBeenCalled();
  });
  it('Save and publish: publishes only when the setup is clean, then locks the form', async () => {
    api.save.mockResolvedValue({ setup: { publication_status: 'ready' }, validationErrors: [], readiness: { blockers: [] } });
    api.publish.mockResolvedValue({ setup: { publication_status: 'published' } });
    render(<PersonalAuctionSetup />);
    await fill();
    await userEvent.click(screen.getByRole('button', { name: /Save and publish/i }));
    await waitFor(() => expect(api.publish).toHaveBeenCalledWith('c1'));
    expect(await screen.findByTestId('setup-status')).toHaveTextContent('published');
    expect(screen.getByLabelText('Starting bid')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Save and publish/i })).toBeNull();
  });
  it('blockers (inspection, ownership...) stop publishing and are listed in plain words', async () => {
    api.save.mockResolvedValue({ setup: { publication_status: 'draft' }, validationErrors: [], readiness: { blockers: ['Vehicle inspection is not passed'] } });
    render(<PersonalAuctionSetup />);
    await fill();
    await userEvent.click(screen.getByRole('button', { name: /Save and publish/i }));
    expect(await screen.findByTestId('auction-problems')).toHaveTextContent('Vehicle inspection is not passed');
    expect(api.publish).not.toHaveBeenCalled();
  });
  it('a server refusal (e.g. grant revoked) is shown, nothing pretends to succeed', async () => {
    api.save.mockRejectedValue({ response: { data: { message: 'Auctions are not switched on for your account.' } } });
    render(<PersonalAuctionSetup />);
    await fill();
    await userEvent.click(screen.getByRole('button', { name: /Save draft/i }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Auctions are not switched on for your account.', 'error'));
  });
  it('loads an existing saved setup into the form', async () => {
    api.getSetup.mockResolvedValue({ setup: { publication_status: 'ready', config: { startingBid: 700000, reservePrice: null, termsAccepted: true, winnerFulfilment: { collectionLocation: 'Karen' } } } });
    render(<PersonalAuctionSetup />);
    await userEvent.selectOptions(await screen.findByLabelText('Vehicle'), 'c1');
    await waitFor(() => expect(screen.getByLabelText('Starting bid')).toHaveValue(700000));
    expect(screen.getByLabelText('Collection location')).toHaveValue('Karen');
  });
  it('status check failure offers a retry; an unverifiable grant says so', async () => {
    api.status.mockRejectedValueOnce(new Error('x'));
    render(<PersonalAuctionSetup />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not load/i);
    await userEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(await screen.findByTestId('fixed-rules')).toBeInTheDocument();
  });
});
