// Phase 13E — the seller workspace entry is driven by the real capability of the SAME personal account. Component tests, mocked APIs.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PrivateSellerPlatform from '../../features/PrivateSellerPlatform/pages/PrivateSellerPlatform';

const getMySellerCapability = vi.fn();
vi.mock('../../services/privateSellerCapabilityApi', () => ({ getMySellerCapability: (...a: unknown[]) => getMySellerCapability(...a), applyForPrivateSelling: vi.fn() }));

const cap = (status: string) => ({ status, source: 'capability', application: status === 'none' ? null : { status, reviewReason: null, submittedAt: 'x', reviewedAt: null }, canApply: status === 'none' || status === 'rejected', canList: status === 'approved' });
const mount = (role: string) => render(<MemoryRouter><PrivateSellerPlatform user={{ id: 'u1', name: 'J', role } as never} onNavigate={() => {}} onOpenAuth={() => {}} /></MemoryRouter>);

beforeEach(() => { getMySellerCapability.mockReset(); vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline'))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Seller Studio entry for personal accounts', () => {
  it('a legacy buyer role is not offered a separate seller application or workspace', async () => {
    mount('buyer');
    expect(await screen.findByText(/seller tools are not enabled for this role/i)).toBeTruthy();
    expect(getMySellerCapability).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /apply to sell/i })).toBeNull();
    expect(screen.queryByText('My Listings')).toBeNull();
  });
  it.each(['pending', 'rejected', 'suspended', 'revoked'])('a %s applicant is not admitted to the workspace', async (st) => {
    getMySellerCapability.mockResolvedValue(cap(st));
    mount('user');
    await screen.findByTestId('seller-capability-panel');
    expect(screen.queryByText('My Listings')).toBeNull();
  });
  it('free policy default admits personal accounts without seller application or package', async () => {
    getMySellerCapability.mockResolvedValue({ ...cap('approved'), source: 'policy_default', canApply: false, canList: true });
    mount('user');
    expect((await screen.findAllByText('My Listings')).length).toBeGreaterThan(0);
    expect(screen.getByText(/free personal listing workspace · no seller approval or package required/i)).toBeTruthy();
  });
  it('an approved personal account is admitted to the workspace', async () => {
    getMySellerCapability.mockResolvedValue(cap('approved'));
    mount('user');
    expect((await screen.findAllByText('My Listings')).length).toBeGreaterThan(0);
  });
  it('while the seller status is loading the workspace is not shown (fail closed, no flash of seller tools)', async () => {
    getMySellerCapability.mockReturnValue(new Promise(() => {}));
    mount('user');
    await screen.findByTestId('seller-capability-panel');
    expect(screen.queryByText('My Listings')).toBeNull();
  });
  it('a suspended personal seller is moved out of the workspace', async () => {
    getMySellerCapability.mockResolvedValue(cap('suspended'));
    mount('user');
    await screen.findByTestId('seller-capability-panel');
    expect(screen.queryByText('My Listings')).toBeNull();
  });
  it('a pending personal seller is blocked when approval is explicitly required', async () => {
    getMySellerCapability.mockResolvedValue({ ...cap('pending'), approvalRequired: true });
    mount('user');
    await screen.findByTestId('seller-capability-panel');
    expect(screen.queryByText('My Listings')).toBeNull();
  });
  it('staff roles never see the personal application', async () => {
    mount('admin');
    expect(getMySellerCapability).not.toHaveBeenCalled();
    expect(screen.queryByTestId('seller-capability-panel')).toBeNull();
  });
});
