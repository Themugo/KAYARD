import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
const auth = vi.hoisted(() => ({ value: { isAuth: true, loading: false } }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth.value }));
const api = vi.hoisted(() => ({ loadTransfers: vi.fn(), startTransfer: vi.fn(), acceptTransfer: vi.fn(), declineTransfer: vi.fn(), cancelTransfer: vi.fn() }));
vi.mock('../../services/ownershipTransferApi', () => api);
import OwnershipTransferPage from '../../pages/OwnershipTransferPage';

const biz = { id: 'b1', name: 'Fix It Garage', kind: 'garage_business', status: 'active' };
const incoming = { id: 't1', business_id: 'b2', businessName: 'Rival Garage', status: 'pending', direction: 'incoming', expires_at: '2027-01-01T00:00:00Z', created_at: '2026-12-01T00:00:00Z' };
beforeEach(() => { Object.values(api).forEach((f: any) => f.mockReset()); auth.value = { isAuth: true, loading: false }; }); afterEach(() => cleanup());

describe('OwnershipTransferPage', () => {
  it('asks anonymous visitors to sign in and loads nothing', async () => {
    auth.value = { isAuth: false, loading: false }; render(<OwnershipTransferPage />);
    expect(screen.getAllByText(/Sign in/i).length).toBeGreaterThan(0); expect(api.loadTransfers).not.toHaveBeenCalled();
  });
  it('initiating needs the owner password and sends exactly the entered details', async () => {
    api.loadTransfers.mockResolvedValue({ transfers: [], businesses: [biz] }); api.startTransfer.mockResolvedValue({});
    render(<OwnershipTransferPage />);
    await screen.findByLabelText('Business');
    fireEvent.change(screen.getByLabelText(/New owner's email/), { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'Str0ng!Pass1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send transfer request' }));
    await waitFor(() => expect(api.startTransfer).toHaveBeenCalledWith(expect.objectContaining({ businessId: 'b1', toEmail: 'new@example.com', password: 'Str0ng!Pass1' })));
  });
  it('a refused request shows the server message and keeps the form (no silent success)', async () => {
    api.loadTransfers.mockResolvedValue({ transfers: [], businesses: [biz] }); api.startTransfer.mockRejectedValue(new Error('Password is incorrect'));
    render(<OwnershipTransferPage />);
    await screen.findByLabelText('Business');
    fireEvent.change(screen.getByLabelText(/New owner's email/), { target: { value: 'new@example.com' } });
    fireEvent.change(screen.getByLabelText('Your password'), { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send transfer request' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Password is incorrect');
  });
  it('accepting an incoming offer is disabled until the password is typed, then calls accept with it', async () => {
    api.loadTransfers.mockResolvedValue({ transfers: [incoming], businesses: [] }); api.acceptTransfer.mockResolvedValue({});
    render(<OwnershipTransferPage />);
    const accept = await screen.findByRole('button', { name: 'Accept ownership' });
    expect((accept as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText('Your password'), { target: { value: 'Str0ng!Pass1' } });
    expect((accept as HTMLButtonElement).disabled).toBe(false); fireEvent.click(accept);
    await waitFor(() => expect(api.acceptTransfer).toHaveBeenCalledWith('t1', 'Str0ng!Pass1'));
  });
});
