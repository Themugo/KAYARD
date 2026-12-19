import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const getPolicy = vi.fn();
const updatePolicy = vi.fn();
vi.mock('../../../api/api', () => ({ adminAPI: { getEscrowReleasePolicy: (...a) => getPolicy(...a), updateEscrowReleasePolicy: (...a) => updatePolicy(...a) } }));
import AdminSettingsEscrowRelease from '../../../pages/admin/AdminSettingsEscrowRelease';

const policy = (o = {}) => ({ success: true, data: { releaseDays: 1, releaseOnBuyerConfirmation: false, requiresOwnerConfirmation: true, ...o } });
beforeEach(() => { vi.clearAllMocks(); getPolicy.mockResolvedValue(policy()); });

describe('AdminSettingsEscrowRelease', () => {
  it('loads the server policy and shows the toggle off by default', async () => {
    render(<AdminSettingsEscrowRelease />);
    const toggle = await screen.findByLabelText('Release when the buyer confirms receipt');
    expect(toggle).not.toBeChecked();
    expect(screen.getByLabelText('Escrow release after days')).toHaveValue(1);
    expect(screen.getByTestId('escrow-release-confirm-note')).toBeInTheDocument();
  });
  it('Save stays disabled until something changed AND a reason of 5+ characters is given', async () => {
    render(<AdminSettingsEscrowRelease />);
    const toggle = await screen.findByLabelText('Release when the buyer confirms receipt');
    const save = screen.getByRole('button', { name: /Save escrow release/i });
    expect(save).toBeDisabled();
    await userEvent.click(toggle);
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Reason for escrow release change'), 'abc');
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Reason for escrow release change'), 'de');
    expect(save).toBeEnabled();
  });
  it('sends the switch, the days and the reason, then shows the saved server value', async () => {
    updatePolicy.mockResolvedValue({ success: true, message: 'Saved.', data: { releaseDays: 1, releaseOnBuyerConfirmation: true, requiresOwnerConfirmation: false } });
    render(<AdminSettingsEscrowRelease />);
    await userEvent.click(await screen.findByLabelText('Release when the buyer confirms receipt'));
    await userEvent.type(screen.getByLabelText('Reason for escrow release change'), 'owner decision');
    await userEvent.click(screen.getByRole('button', { name: /Save escrow release/i }));
    await waitFor(() => expect(updatePolicy).toHaveBeenCalledWith({ releaseDays: 1, releaseOnBuyerConfirmation: true, reason: 'owner decision' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(screen.queryByTestId('escrow-release-confirm-note')).toBeNull();
    expect(screen.getByLabelText('Release when the buyer confirms receipt')).toBeChecked();
  });
  it('refuses out-of-range days client-side', async () => {
    render(<AdminSettingsEscrowRelease />);
    const days = await screen.findByLabelText('Escrow release after days');
    await userEvent.clear(days); await userEvent.type(days, '120');
    await userEvent.type(screen.getByLabelText('Reason for escrow release change'), 'owner decision');
    expect(screen.getByText(/whole number from 1 to 90/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save escrow release/i })).toBeDisabled();
  });
  it('shows the server error and keeps the unsaved edit when saving is refused', async () => {
    updatePolicy.mockRejectedValue({ response: { status: 403, data: { message: 'Permission denied' } } });
    render(<AdminSettingsEscrowRelease />);
    await userEvent.click(await screen.findByLabelText('Release when the buyer confirms receipt'));
    await userEvent.type(screen.getByLabelText('Reason for escrow release change'), 'owner decision');
    await userEvent.click(screen.getByRole('button', { name: /Save escrow release/i }));
    expect(await screen.findByText('Permission denied')).toBeInTheDocument();
    expect(screen.getByLabelText('Release when the buyer confirms receipt')).toBeChecked();
  });
  it('shows a retry when the policy cannot be loaded', async () => {
    getPolicy.mockRejectedValueOnce(new Error('x'));
    render(<AdminSettingsEscrowRelease />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not load/i);
    await userEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(await screen.findByLabelText('Release when the buyer confirms receipt')).toBeInTheDocument();
  });
});
