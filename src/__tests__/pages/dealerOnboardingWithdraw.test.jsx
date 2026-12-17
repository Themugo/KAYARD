import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let mockUser = { id: 'd1', role: 'dealer', status: 'pending' };
const toast = vi.fn();
const withdrawApplication = vi.fn();
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, setUser: () => {} }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ toast }) }));
vi.mock('../../api/api', () => ({ dealerAPI: { getOnboarding: vi.fn().mockResolvedValue({ dealer: { onboardingComplete: true, verificationStatus: 'pending' } }), completeOnboarding: vi.fn(), paperworkRequirements: vi.fn().mockResolvedValue({ items: [] }), withdrawApplication: (...a) => withdrawApplication(...a) } }));

import DealerOnboarding from '../../pages/dealer/DealerOnboarding';

const show = () => { window.history.pushState({}, '', '/dealer/onboarding?complete=1'); render(<MemoryRouter><DealerOnboarding /></MemoryRouter>); };

describe('owner withdrawal of a submitted dealer application', () => {
  beforeEach(() => { toast.mockClear(); withdrawApplication.mockReset(); mockUser = { id: 'd1', role: 'dealer', status: 'pending', dealerApprovalStatus: 'pending' }; });
  it('offers withdrawal to a pending applicant, behind an explicit confirmation step', async () => {
    show();
    expect(await screen.findByTestId('withdraw-open')).toBeInTheDocument();
    expect(screen.queryByTestId('withdraw-confirm')).toBeNull();
    fireEvent.click(screen.getByTestId('withdraw-open'));
    expect(screen.getByTestId('withdraw-confirm')).toBeInTheDocument();
    expect(screen.getByText(/your details are kept/i)).toBeInTheDocument();
    expect(withdrawApplication).not.toHaveBeenCalled();
  });
  it('sends the reason, only on confirmation', async () => {
    withdrawApplication.mockResolvedValue({ changed: true });
    show();
    fireEvent.click(await screen.findByTestId('withdraw-open'));
    fireEvent.change(screen.getByLabelText(/reason/i), { target: { value: 'Changing details' } });
    fireEvent.click(screen.getByTestId('withdraw-confirm'));
    await waitFor(() => expect(withdrawApplication).toHaveBeenCalledWith('Changing details'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/withdrawn/i), 'success'));
  });
  it('shows the server refusal and claims nothing on failure', async () => {
    withdrawApplication.mockRejectedValue({ response: { data: { message: 'This application can no longer be withdrawn.' } } });
    show();
    fireEvent.click(await screen.findByTestId('withdraw-open'));
    fireEvent.click(screen.getByTestId('withdraw-confirm'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('This application can no longer be withdrawn.', 'error'));
    expect(toast).not.toHaveBeenCalledWith(expect.stringMatching(/withdrawn\. your details/i), 'success');
  });
  it('an approved dealer is never offered withdrawal', () => {
    mockUser = { id: 'd1', role: 'dealer', status: 'approved', dealerApprovalStatus: 'approved' };
    show();
    expect(screen.queryByTestId('withdraw-open')).toBeNull();
  });
});
