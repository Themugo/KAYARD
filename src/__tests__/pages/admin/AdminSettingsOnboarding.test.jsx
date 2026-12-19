import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const getOnboardingSettings = vi.fn();
const updateOnboardingSettings = vi.fn();
vi.mock('../../../api/api', () => ({ adminAPI: { getOnboardingSettings: (...a) => getOnboardingSettings(...a), updateOnboardingSettings: (...a) => updateOnboardingSettings(...a), getDealerPaperwork: () => Promise.resolve({ items: [], revision: 0, canChange: false }) } }));

import AdminSettingsOnboarding from '../../../pages/admin/AdminSettingsOnboarding';

const policy = (over = {}) => ({
  privateSellerRegistration: 'enabled', privateSellerApprovalMode: 'disabled', privateSellerPackageMode: 'free',
  dealerOnboardingMode: 'self_onboarding', listingModeration: 'auto_publish',
  dealerDecisionAuthority: 'owner_only', listingDecisionAuthority: 'owner_only',
  revision: 0, source: 'default', updatedAt: null, emailVerificationRequiredForSellers: true, ...over,
});

beforeEach(() => { vi.clearAllMocks(); });

describe('AdminSettingsOnboarding', () => {
  test('shows the current server values and that email verification cannot be disabled', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy(), canChange: true });
    render(<AdminSettingsOnboarding />);
    expect(await screen.findByLabelText(/Personal account packages/i)).toHaveValue('free');
    expect(screen.queryByLabelText(/Private seller approval/i)).toBeNull();
    expect(screen.getByLabelText(/Dealer onboarding/i)).toHaveValue('self_onboarding');
    expect(screen.getByText(/private drafts visible only to the business owner/i)).toBeInTheDocument();
    expect(screen.getByText(/administrator approves the dealership/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Listing approval/i)).toBeNull();
    expect(screen.getByText(/cannot be switched off/i)).toBeInTheDocument();
    expect(screen.getByText(/launch defaults/i)).toBeInTheDocument();
  });

  test('states the one-time approval policy exactly (owner wording)', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy(), canChange: false });
    render(<AdminSettingsOnboarding />);
    const t = await screen.findByTestId('one-time-approval-policy');
    expect(t.textContent.trim()).toBe('KAYARD.KE approves dealers once during initial onboarding. Approved dealers independently manage their normal business operations. Platform-wide policy enforcement remains applicable.');
  });

  test('non-owner sees read-only controls and no save button', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy(), canChange: false });
    render(<AdminSettingsOnboarding />);
    const select = await screen.findByLabelText(/Dealer onboarding/i);
    expect(select).toBeDisabled();
    expect(screen.queryByRole('button', { name: /save/i })).toBeNull();
    expect(screen.getAllByText(/Only the platform owner can change them/i).length).toBeGreaterThan(0); // the onboarding panel and the dealer-paperwork panel each state it
  });

  test('saves only the changed fields with the loaded revision and shows the server-confirmed result', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy({ revision: 4, source: 'database' }), canChange: true });
    updateOnboardingSettings.mockResolvedValue({ policy: policy({ revision: 5, source: 'database', dealerOnboardingMode: 'closed' }) });
    render(<AdminSettingsOnboarding />);
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText(/Dealer onboarding/i), 'closed');
    await user.click(screen.getByRole('button', { name: /Save 1 change/i }));
    await waitFor(() => expect(updateOnboardingSettings).toHaveBeenCalledWith({ dealerOnboardingMode: 'closed', expectedRevision: 4 }));
    expect(await screen.findByText(/Saved\. The new settings apply/i)).toBeInTheDocument();
    expect(screen.getByText(/Revision 5/)).toBeInTheDocument();
  });

  test('personal selling has no administrator approval control', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy({ revision: 4, source: 'database' }), canChange: true });
    render(<AdminSettingsOnboarding />);
    expect(await screen.findByLabelText(/Personal account packages/i)).toHaveValue('free');
    expect(screen.queryByLabelText(/Private seller approval/i)).toBeNull();
  });

  test('a failed save says nothing was changed and keeps the server values', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy(), canChange: true });
    updateOnboardingSettings.mockRejectedValue({ response: { status: 500, data: { message: 'Could not save settings' } } });
    render(<AdminSettingsOnboarding />);
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText(/Dealer onboarding/i), 'closed');
    await user.click(screen.getByRole('button', { name: /Save 1 change/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Not saved.*Nothing was changed/i);
  });

  test('a conflict (409) shows the latest values and asks the owner to review', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy(), canChange: true });
    updateOnboardingSettings.mockRejectedValue({ response: { status: 409, data: { current: policy({ revision: 7, source: 'database', dealerOnboardingMode: 'self_onboarding', listingDecisionAuthority: 'admins' }) } } });
    render(<AdminSettingsOnboarding />);
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByLabelText(/Dealer onboarding/i), 'closed');
    await user.click(screen.getByRole('button', { name: /Save 1 change/i }));
    expect(await screen.findByText(/changed by someone else/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Dealer onboarding/i)).toHaveValue('self_onboarding');
    expect(screen.getByLabelText(/Who can moderate legacy pending or flagged listings/i)).toHaveValue('admins');
  });

  test('unavailable settings are displayed as restrictive, never as open', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy({ source: 'unavailable', privateSellerRegistration: 'disabled', dealerOnboardingMode: 'closed' }), canChange: true });
    render(<AdminSettingsOnboarding />);
    expect(await screen.findByLabelText(/Dealer onboarding/i)).toHaveValue('closed');
    expect(screen.getByText(/could not be read/i)).toBeInTheDocument();
  });

  test('a load failure is shown with a retry, not as empty settings', async () => {
    getOnboardingSettings.mockRejectedValue({ response: { data: { message: 'nope' } } });
    render(<AdminSettingsOnboarding />);
    expect(await screen.findByRole('alert')).toHaveTextContent('nope');
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('offers only real choices: no dead legacy switch, paid packages and invitation-only are shown but not selectable', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy(), canChange: true });
    render(<AdminSettingsOnboarding />);
    await screen.findByLabelText(/Dealer onboarding/i);
    expect(screen.queryByLabelText(/legacy setting/i)).toBeNull();
    const onboarding = screen.getByLabelText(/Dealer onboarding/i);
    const inv = Array.from(onboarding.querySelectorAll('option')).find((o) => /Invitation only/i.test(o.textContent));
    expect(inv).toBeTruthy();
    expect(inv.disabled).toBe(true);
    const pkg = screen.getByLabelText(/Personal account packages/i);
    const paid = Array.from(pkg.querySelectorAll('option')).filter((o) => /Paid package/i.test(o.textContent));
    expect(paid).toHaveLength(2);
    expect(paid.every((o) => o.disabled)).toBe(true);
  });

  it('dealer approval authority is shown as the delegated permission, not as a setting that widens authority', async () => {
    getOnboardingSettings.mockResolvedValue({ policy: policy(), canChange: true });
    render(<AdminSettingsOnboarding />);
    const box = await screen.findByTestId('dealer-approval-authority');
    expect(box).toHaveTextContent(/Approve or reject dealer applications/);
    expect(box).toHaveTextContent(/Nobody has either by default/);
    expect(screen.queryByLabelText(/Who approves or rejects dealer business verification/i)).toBeNull();
  });
});
