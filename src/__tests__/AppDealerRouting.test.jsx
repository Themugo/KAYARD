import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, waitFor, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api/api', async () => {
  const actual = await vi.importActual('../api/api');
  return { ...actual, adminAPI: { ...(actual.adminAPI || {}), getConfig: vi.fn().mockResolvedValue({ config: {} }) } };
});
vi.mock('socket.io-client', () => ({ io: () => ({ on() {}, off() {}, emit() {}, close() {}, disconnect() {}, connected: false }) }));
vi.mock('../context/BrandingContext', () => ({
  DEFAULT_LOGO_URL: '/branding/kayard-ke-logo.png',
  DEFAULT_LOGO_DARK_URL: '/branding/kayard-ke-logo-dark.png',
  BrandingProvider: ({ children }) => children,
  useBranding: () => ({ branding: {}, loading: false }),
  useBrandingSafe: () => ({}),
  onBrandLogoError: () => {},
  announceBrandingUpdated: () => {},
}));
const approvedDealer = { id: 'd1', name: 'Test Dealer', email: 'd@x.test', role: 'dealer', status: 'approved', accessState: 'active', dealerApprovalStatus: 'approved', dealerVerificationStatus: 'approved', dealerApprovalProjectionAvailable: true, dealerCanPublish: true };
let dealer = { ...approvedDealer };
// Observe the exact session payload at the lazy route boundary. Dashboard
// behavior is independently exercised with real components in DealerWorkspaceNavigation.
vi.mock('../pages/dealer/dashboard/DealerDashboard', () => ({
  default: ({ user }) => <output data-testid="dealer-route-session">{JSON.stringify(user)}</output>,
}));
vi.mock('../context/AuthContext', async (orig) => {
  const actual = await orig();
  return { ...actual, AuthProvider: ({ children }) => children, useAuth: () => ({ user: dealer, isAuth: true, isAdmin: false, isDealer: true, loading: false, sessionStatus: 'authenticated', logout: vi.fn(), login: vi.fn(), refreshUser: vi.fn() }) };
});
import App from '../App';

afterEach(() => { cleanup(); dealer = { ...approvedDealer }; window.history.replaceState({}, '', '/'); });

describe('a dealer account never lands on a buyer or private-seller workspace', () => {
  it.each(['dashboard', 'buyer-platform', 'seller-dashboard', 'payments', 'profile'])('/?nav=%s opens the dealer workspace', async (nav) => {
    window.history.replaceState({}, '', `/?nav=${nav}`);
    render(<MemoryRouter initialEntries={[`/?nav=${nav}`]}><App /></MemoryRouter>);
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('nav')).toBe('dealer-dashboard'), { timeout: 4000 });
    if (nav === 'profile') expect(new URLSearchParams(window.location.search).get('section')).toBe('settings');
  });
});

describe('dealer approval survives the real App route handoff', () => {
  const open = async () => {
    window.history.replaceState({}, '', '/?nav=dealer-dashboard');
    render(<MemoryRouter initialEntries={['/?nav=dealer-dashboard']}><App /></MemoryRouter>);
    const route = await screen.findByTestId('dealer-route-session', {}, { timeout: 10000 });
    return JSON.parse(route.textContent);
  };
  it.each([
    { dealerApprovalStatus: 'approved', dealerCanPublish: true },
    { dealerApprovalStatus: 'pending', dealerVerificationStatus: 'not_submitted', dealerCanPublish: false },
    { dealerApprovalStatus: 'suspended', dealerCanPublish: false },
    { dealerApprovalStatus: 'approved', accessState: 'restricted', dealerCanPublish: false },
    { dealerApprovalStatus: 'unavailable', dealerApprovalProjectionAvailable: false, dealerCanPublish: false },
    { dealerApprovalStatus: 'rejected', dealerVerificationStatus: 'rejected', dealerCanPublish: false },
  ])('passes the exact server session, including approval/access decisions (%j)', async (state) => {
    dealer = { ...approvedDealer, ...state };
    expect(await open()).toEqual(dealer);
  }, 15000);
});
