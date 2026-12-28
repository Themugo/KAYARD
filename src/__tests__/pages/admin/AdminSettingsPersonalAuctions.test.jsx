import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const api = vi.hoisted(() => ({ getPersonalAuctionSellingPolicy: vi.fn(), setPersonalAuctionSellingPolicy: vi.fn(), personalAuctionGrants: vi.fn(), users: vi.fn(), getPersonalAuction: vi.fn(), setPersonalAuction: vi.fn() }));
vi.mock('../../../api/api', () => ({ adminAPI: api }));
import AdminSettingsPersonalAuctions from '../../../pages/admin/AdminSettingsPersonalAuctions';

const U = { id: 'u1', name: 'Mary W', email: 'mary@example.com', role: 'user' };
beforeEach(() => {
  vi.clearAllMocks();
  api.getPersonalAuctionSellingPolicy.mockResolvedValue({ data: { enabled: false } });
  api.personalAuctionGrants.mockResolvedValue({ data: [] });
  api.users.mockResolvedValue({ users: [U, { id: 'd1', name: 'Dealer', email: 'd@x.com', role: 'dealer' }] });
  api.getPersonalAuction.mockResolvedValue({ data: { status: 'none' } });
});
const open = async () => {
  render(<AdminSettingsPersonalAuctions />);
  await userEvent.type(await screen.findByLabelText('Find personal account'), 'mary');
  await userEvent.click(screen.getByRole('button', { name: /Find account/i }));
  await userEvent.click(await screen.findByRole('button', { name: /Mary W/ }));
};

describe('AdminSettingsPersonalAuctions', () => {
  it('without permission shows a clear message and no controls', async () => {
    api.personalAuctionGrants.mockRejectedValue({ response: { status: 403 } });
    render(<AdminSettingsPersonalAuctions />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/do not have permission/i);
    expect(screen.queryByLabelText('Find personal account')).toBeNull();
  });
  it('lists only personal accounts from the search (never a dealer)', async () => {
    await open();
    expect(api.users).toHaveBeenCalledWith(expect.objectContaining({ role: 'user' }));
    expect(screen.getByTestId('grant-target')).toHaveTextContent('Mary W');
    expect(screen.getByTestId('grant-target')).toHaveTextContent('OFF (never enabled)');
  });
  it('switching ON needs a reason of 5+ characters, then sends it', async () => {
    api.setPersonalAuction.mockResolvedValue({ data: { after: 'granted' }, message: 'Auctions switched on for this account.' });
    await open();
    const on = screen.getByRole('button', { name: /Switch auctions on/i });
    expect(on).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Reason for auction access change'), 'abc');
    expect(on).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Reason for auction access change'), 'de ID checked');
    await userEvent.click(on);
    await waitFor(() => expect(api.setPersonalAuction).toHaveBeenCalledWith('u1', { enabled: true, reason: 'abcde ID checked' }));
    expect(await screen.findByText('Auctions switched on for this account.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Switch auctions off/i })).toBeInTheDocument();
  });
  it('an account that already has auctions ON offers switch-off', async () => {
    api.getPersonalAuction.mockResolvedValue({ data: { status: 'granted' } });
    api.setPersonalAuction.mockResolvedValue({ data: { after: 'revoked' }, message: 'Auctions switched off for this account.' });
    await open();
    expect(screen.getByTestId('grant-target')).toHaveTextContent('ON');
    await userEvent.type(screen.getByLabelText('Reason for auction access change'), 'complaint received');
    await userEvent.click(screen.getByRole('button', { name: /Switch auctions off/i }));
    await waitFor(() => expect(api.setPersonalAuction).toHaveBeenCalledWith('u1', { enabled: false, reason: 'complaint received' }));
  });
  it('a server refusal is shown and the screen keeps its state', async () => {
    api.setPersonalAuction.mockRejectedValue({ response: { data: { message: 'This account is not in good standing.' } } });
    await open();
    await userEvent.type(screen.getByLabelText('Reason for auction access change'), 'owner decision');
    await userEvent.click(screen.getByRole('button', { name: /Switch auctions on/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('not in good standing');
  });
  it('short search text is refused before calling the server', async () => {
    render(<AdminSettingsPersonalAuctions />);
    await userEvent.type(await screen.findByLabelText('Find personal account'), 'ma');
    await userEvent.click(screen.getByRole('button', { name: /Find account/i }));
    expect(api.users).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 3/i);
  });
});
