import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let mockUser = { id: 'd1', role: 'dealer', status: 'pending' };
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, setUser: () => {} }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('../../api/api', () => ({ dealerAPI: { getOnboarding: vi.fn().mockResolvedValue({ dealer: null }), applicationHistory: vi.fn().mockResolvedValue({ current: null }), completeOnboarding: vi.fn(), paperworkRequirements: vi.fn().mockResolvedValue({ checklist: [] }) } }));

import DealerOnboarding from '../../pages/dealer/DealerOnboarding';

describe('DealerOnboarding completion screen', () => {
  const show = () => {
    window.history.pushState({}, '', '/dealer/onboarding?complete=1');
    render(<MemoryRouter><DealerOnboarding /></MemoryRouter>);
  };
  it('says submitted for review, not "all set up", for a pending dealer', () => {
    mockUser = { id: 'd1', role: 'dealer', status: 'pending' };
    show();
    expect(screen.getByText('Business verification submitted')).toBeInTheDocument();
    expect(screen.getByText(/you can publish and manage your own vehicle listings now/i)).toBeInTheDocument();
    expect(screen.queryByText(/all set up/i)).toBeNull();
  });
  it('the ?complete=1 flag alone never claims approval', () => {
    mockUser = { id: 'd1', role: 'dealer', status: 'rejected' };
    show();
    // 14.7: a rejected account is told the truth instead of "Submitted for review".
    expect(screen.getByText('Your dealer application was not approved')).toBeInTheDocument();
    expect(screen.queryByText('Your dealer account is approved')).toBeNull();
    expect(screen.queryByText('Business verification submitted')).toBeNull();
  });
  it('a suspended account is told it is suspended and cannot list', () => {
    mockUser = { id: 'd1', role: 'dealer', status: 'suspended' };
    show();
    expect(screen.getByText('Your dealer account is suspended')).toBeInTheDocument();
    expect(screen.getByText(/cannot list vehicles until KAYARD KE reinstates/i)).toBeInTheDocument();
    expect(screen.queryByText('Your dealer account is approved')).toBeNull();
  });
  it('an approved account is told so', () => {
    mockUser = { id: 'd1', role: 'dealer', status: 'approved' };
    show();
    expect(screen.getByText('Your dealer account is approved')).toBeInTheDocument();
  });
  it('restores the submitted state from saved server data without requiring ?complete=1', async () => {
    mockUser = { id: 'd1', role: 'dealer', status: 'pending' };
    window.history.pushState({}, '', '/dealer/onboarding');
    const { dealerAPI } = await import('../../api/api');
    dealerAPI.getOnboarding.mockResolvedValue({ dealer: { onboardingComplete: true, businessName: 'Frameworks', location: 'Nairobi' } });
    dealerAPI.applicationHistory.mockResolvedValue({ current: { state: 'pending_review', submittedAt: '2026-12-10T10:00:00.000Z' } });
    render(<MemoryRouter><DealerOnboarding /></MemoryRouter>);
    expect(await screen.findByText('Business verification submitted')).toBeInTheDocument();
    expect(screen.queryByText('Business Profile')).toBeNull();
  });
});
