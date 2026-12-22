import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const auth = vi.hoisted(() => ({ user: { id: 'a', role: 'admin', grantedPermissions: [] as string[] } }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: auth.user }) }));
const api = vi.hoisted(() => ({ getProviderFees: vi.fn(), setProviderFees: vi.fn() }));
vi.mock('../../../services/adminApplicationsApi', () => api);
import ProviderFeesPanel from '../../../pages/admin/ProviderFeesPanel';

const state = { current: { id: 't1', mode: 'per_deal', commissionPercent: 10, flatFee: 200, minFee: 300, maxFee: 1500, accountFeeMonthly: 0, effectiveFrom: '2026-12-01T00:00:00Z', accountFeeCollected: false }, upcoming: [], history: [] };
beforeEach(() => { api.getProviderFees.mockReset().mockResolvedValue(state); api.setProviderFees.mockReset().mockResolvedValue({}); auth.user = { id: 'a', role: 'admin', grantedPermissions: [] }; });

describe('ProviderFeesPanel', () => {
  it('shows the current terms read-only to an admin without the fee permission', async () => {
    render(<ProviderFeesPanel providerId="p1" />);
    expect((await screen.findByTestId('fee-current')).textContent).toMatch(/10% \+ KES 200.*min KES 300.*cap KES 1,500/);
    expect(screen.queryByRole('button', { name: /Save fee terms/i })).toBeNull();
    expect(screen.getByText(/needs the .*Set provider platform fees/i)).toBeTruthy();
  });
  it('a superadmin without the assignment is also read-only', async () => {
    auth.user = { id: 's', role: 'superadmin', grantedPermissions: [] };
    render(<ProviderFeesPanel providerId="p1" />);
    await screen.findByTestId('fee-current');
    expect(screen.queryByRole('button', { name: /Save fee terms/i })).toBeNull();
  });
  it('an assigned admin saves terms with a reason; the button waits for a reason', async () => {
    auth.user = { id: 'a', role: 'admin', grantedPermissions: ['provider_fee_manage'] };
    render(<ProviderFeesPanel providerId="p1" />);
    const save = await screen.findByRole('button', { name: /Save fee terms/i });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    await userEvent.clear(screen.getByLabelText(/Percentage/i)); await userEvent.type(screen.getByLabelText(/Percentage/i), '12');
    await userEvent.type(screen.getByLabelText(/Reason/i), 'Agreed in the March review');
    await userEvent.click(save);
    await waitFor(() => expect(api.setProviderFees).toHaveBeenCalledWith('p1', expect.objectContaining({ mode: 'per_deal', commissionPercent: 12, reason: 'Agreed in the March review' })));
    expect(await screen.findByText(/provider has been notified/i)).toBeTruthy();
  });
  it('shows the server refusal instead of claiming success', async () => {
    auth.user = { id: 'a', role: 'admin', grantedPermissions: ['provider_fee_manage'] };
    api.setProviderFees.mockRejectedValue(new Error('Missing permission: provider_fee_manage'));
    render(<ProviderFeesPanel providerId="p1" />);
    await userEvent.type(await screen.findByLabelText(/Reason/i), 'Agreed in the March review');
    await userEvent.click(screen.getByRole('button', { name: /Save fee terms/i }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText(/has been notified/i)).toBeNull();
  });
});
