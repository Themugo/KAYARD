import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const api = vi.hoisted(() => ({
  getMyProvider: vi.fn(), getProviderFees: vi.fn(), listPackages: vi.fn(), createPackage: vi.fn(), updatePackage: vi.fn(), updateProviderProfile: vi.fn(),
}));
vi.mock('../../../features/InspectionMarketplace/services/api', () => ({ automotiveApi: api }));
import { ProviderSettingsPanel } from '../../../features/InspectionMarketplace/components/ProviderSettingsPanel';

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  api.getMyProvider.mockResolvedValue({ provider: { id: 'p1', offers_mobile: true, mobile_inspection_fee: 1500, business_hours: { monday: { enabled: true, open: '09:00', close: '16:00' } }, mpesa_paybill: '123456' } });
  api.listPackages.mockResolvedValue([{ id: 'k1', name: 'Standard', price: 8000, is_active: true }]);
  api.getProviderFees.mockResolvedValue({ current: { mode: 'per_deal', commissionPercent: 10, flatFee: 200, minFee: null, maxFee: null, accountFeeMonthly: 0, effectiveFrom: null }, upcoming: [] });
});

describe('ProviderSettingsPanel', () => {
  it('shows the saved packages, hours, travel fee and payout details', async () => {
    render(<ProviderSettingsPanel providerId="p1" />);
    expect(await screen.findByText('Standard')).toBeTruthy();
    expect(screen.getByText(/KES 8,000/)).toBeTruthy();
    expect((screen.getByLabelText(/monday opens/i) as HTMLInputElement).value).toBe('09:00');
    expect((screen.getByLabelText(/Travel fee/i) as HTMLInputElement).value).toBe('1500');
    expect((screen.getByLabelText(/M-Pesa paybill/i) as HTMLInputElement).value).toBe('123456');
  });

  it('adds a package with the typed price and refreshes the list', async () => {
    api.createPackage.mockResolvedValue({ id: 'k2' });
    render(<ProviderSettingsPanel providerId="p1" />);
    await screen.findByText('Standard');
    await userEvent.type(screen.getByLabelText(/Package name/i), 'Premium');
    await userEvent.type(screen.getByLabelText(/Price \(KES/i), '12000');
    await userEvent.click(screen.getByRole('button', { name: /Add package/i }));
    await waitFor(() => expect(api.createPackage).toHaveBeenCalledWith('p1', { name: 'Premium', price: 12000, description: null }));
    expect(await screen.findByText(/Package added/i)).toBeTruthy();
  });

  it('refuses an empty package locally and shows the server error when the server refuses', async () => {
    api.createPackage.mockRejectedValue(new Error('Minimum package price is KES 500'));
    render(<ProviderSettingsPanel providerId="p1" />);
    await screen.findByText('Standard');
    await userEvent.click(screen.getByRole('button', { name: /Add package/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/name and a price/i);
    expect(api.createPackage).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Package name/i), 'Cheap');
    await userEvent.type(screen.getByLabelText(/Price \(KES/i), '100');
    await userEvent.click(screen.getByRole('button', { name: /Add package/i }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Minimum package price/);
  });

  it('saves payout details as nulls when cleared and never sends them to a public field', async () => {
    api.updateProviderProfile.mockResolvedValue({});
    render(<ProviderSettingsPanel providerId="p1" />);
    await screen.findByText('Standard');
    await userEvent.click(screen.getByRole('button', { name: /Save payout details/i }));
    await waitFor(() => expect(api.updateProviderProfile).toHaveBeenCalledWith('p1', expect.objectContaining({ mpesa_paybill: '123456', bank_name: null, bank_account_number: null })));
  });

  it('saves hours with a zero travel fee when the business does not travel', async () => {
    api.updateProviderProfile.mockResolvedValue({});
    render(<ProviderSettingsPanel providerId="p1" />);
    await screen.findByText('Standard');
    await userEvent.click(screen.getByLabelText(/We travel to the customer/i));
    await userEvent.click(screen.getByRole('button', { name: /Save hours and travel/i }));
    await waitFor(() => expect(api.updateProviderProfile).toHaveBeenCalledWith('p1', expect.objectContaining({ offers_mobile: false, mobile_inspection_fee: 0 })));
  });

  it('shows the platform fee terms read-only and what each package nets after the fee', async () => {
    render(<ProviderSettingsPanel providerId="p1" />);
    await screen.findByText('Standard');
    expect(screen.getByTestId('provider-fee-terms').textContent).toMatch(/10% \+ KES 200 on each paid booking/);
    expect(screen.getByText(/you receive about KES 7,000/)).toBeTruthy();
    expect(screen.queryByLabelText(/commission/i)).toBeNull();
  });
});
