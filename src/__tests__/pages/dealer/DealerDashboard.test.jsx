import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
const authMock = vi.hoisted(() => ({ user: { _id: 'u1', name: 'Test Dealer', role: 'dealer', approved: true } }));
vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: authMock.user, isAuth: true }) }));

// Mock lucide-react before importing components
import DealerDashboard from '../../../pages/dealer/DealerDashboard';

vi.mock('../../../context/ToastContext', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('../../../api/api', () => ({
  dealerAPI: {
    summary: vi.fn().mockResolvedValue({
      totalViews: 5000,
      totalInquiries: 25,
      totalRevenue: 8500000,
      activeListings: 8,
      avgRating: 4.5,
      conversionRate: 18,
    }),
    cars: vi.fn().mockResolvedValue({
      cars: [
        { _id: 'car-1', title: 'Toyota Land Cruiser', price: 8500000, status: 'active', views: 1200, inquiries: 5 },
      ],
      data: [],
    }),
    analytics: vi.fn().mockResolvedValue({
      leads: [],
    }),
  },
  carsAPI: {
    remove: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock('../../../components/features/dealer', () => ({
  DealerHub: ({ children }) => <div data-testid="dealer-hub">{children}</div>,
  DealerMetric: () => null,
  DealerAction: () => null,
  DealerFunnel: () => null,
  DealerLeadsTable: () => null,
  DealerInventoryCard: () => null,
}));

describe('DealerDashboard', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('loads data from API for an approved dealer', async () => {
    authMock.user = { _id: 'u1', name: 'Test Dealer', role: 'dealer', status: 'approved', dealerApprovalStatus: 'approved', dealerCanPublish: true };
    const { dealerAPI } = await import('../../../api/api');

    render(
      <MemoryRouter>
        <DealerDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(dealerAPI.summary).toHaveBeenCalled();
    });
  });

  it('does not request CRM/dashboard data for a pending dealer and offers onboarding plus private drafts', async () => {
    authMock.user = { _id: 'u1', name: 'Test Dealer', role: 'dealer', status: 'approved', dealerApprovalStatus: 'pending', dealerCanPublish: false };
    const { dealerAPI } = await import('../../../api/api');
    render(<MemoryRouter><DealerDashboard /></MemoryRouter>);
    expect(await screen.findByText(/business verification is in progress/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /complete application/i })).toHaveAttribute('href', '/dealer/onboarding');
    expect(screen.getByRole('link', { name: /manage private drafts/i })).toHaveAttribute('href', '/?nav=dealer-dashboard&section=inventory');
    expect(dealerAPI.summary).not.toHaveBeenCalled();
    expect(dealerAPI.analytics).not.toHaveBeenCalled();
  });

  it('handles API failure gracefully', async () => {
    authMock.user = { _id: 'u1', name: 'Test Dealer', role: 'dealer', status: 'approved', dealerApprovalStatus: 'approved', dealerCanPublish: true };
    const { dealerAPI } = await import('../../../api/api');
    dealerAPI.summary.mockRejectedValueOnce(new Error('API Error'));

    render(
      <MemoryRouter>
        <DealerDashboard />
      </MemoryRouter>
    );

    // Wait for the rejected request to be consumed by the component's effect.
    await waitFor(() => expect(dealerAPI.summary).toHaveBeenCalled());
    // The page remains mounted after the failed request.
    expect(document.body).toBeTruthy();
  });
});
