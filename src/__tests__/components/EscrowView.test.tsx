import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { EscrowView } from '../../features/EscrowView';
import { ParticipantEscrowDesk } from '../../features/escrow/ParticipantEscrowDesk';
import EscrowOperationsDesk from '../../features/escrow/EscrowOperationsDesk';
import * as api from '../../services/escrowApi';

vi.mock('../../components/EvidenceUpload', () => ({ default: ({ disputeId }: any) => <div data-testid="evidence-upload">{disputeId}</div> }));
vi.mock('../../services/escrowApi', async () => {
  const actual = await vi.importActual<any>('../../services/escrowApi');
  return {
    ...actual,
    getEscrowProgram: vi.fn(), getMyEscrowOverview: vi.fn(), getFundingInstructions: vi.fn(),
    confirmVehicle: vi.fn(), confirmDelivery: vi.fn(), requestRelease: vi.fn(), disputeEscrow: vi.fn(),
    getOperationsDashboard: vi.fn(), getOperationsPending: vi.fn(), getOperationsCase: vi.fn(),
    releaseEscrow: vi.fn(), refundEscrow: vi.fn(), verifyFunding: vi.fn(), closeEscrow: vi.fn(),
  };
});
const m = api as any;
const now = new Date().toISOString();
const mk = (over: any = {}) => ({
  id: 'e1', buyer: { id: 'b', name: 'Bea Buyer' }, seller: { id: 's', name: 'Sam Seller' }, car: { id: 'c', title: 'Toyota Prado' },
  amount: 2500000, status: 'funded', viewerRole: 'buyer', availableActions: ['confirm_vehicle', 'open_dispute'], createdAt: now, updatedAt: now, fundedAt: now, ...over,
});
const summary = (over: any = {}) => ({ scope: 'participant', currency: 'KES', totalDeals: 1, heldAmount: 2500000, heldCount: 1, pendingFundingCount: 0, activeCount: 1, settledCount: 0, needsActionCount: 1, ...over });
const buyer = { id: 'b', name: 'Bea', email: '', role: 'user' as const, avatar: '', phone: '' };
const staffUser = { ...buyer, id: 'a', role: 'admin' as const };
const program = { enabled: true, fundingMethods: ['bank_transfer'], releaseDays: 3, minimumAmount: 0, maximumAmount: null, currency: 'KES' };

beforeEach(() => { window.history.replaceState(null, '', '/'); vi.clearAllMocks(); m.getEscrowProgram.mockResolvedValue(program); });

describe('Public EscrowView — visitor and signed-in user', () => {
  it('shows public programme information only and never requests deal or operations data', async () => {
    render(<EscrowView />);
    expect(await screen.findByRole('heading', { name: 'A more considered way to complete a vehicle transaction.' })).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'How a protected transaction works' })).toBeTruthy();
    const stages = ['Eligible Vehicle and Seller', 'Escrow Funding', 'Buyer Inspection and Acceptance', 'Seller Confirms Delivery', 'Authorized Release', 'Payout and Closure'];
    for (const stage of stages) expect(screen.getByRole('heading', { name: stage })).toBeTruthy();
    for (const panel of ['Eligibility', 'Transaction Safeguards', 'Important Limitations']) expect(screen.getByRole('heading', { name: panel })).toBeTruthy();
    expect(screen.getByText(/deals begin through an approved purchase/i)).toBeTruthy();
    expect(screen.getByText(/not an automatic refund guarantee/i)).toBeTruthy();
    expect(screen.getByText(/does not represent KAYARD.KE as a bank/i)).toBeTruthy();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.queryByText(/my escrow deals/i)).toBeNull();
    expect(screen.queryByText(/operations/i)).toBeNull();
    expect(m.getMyEscrowOverview).not.toHaveBeenCalled();
    expect(m.getOperationsDashboard).not.toHaveBeenCalled();
  });

  it('sends a signed-in buyer to the buyer portal instead of exposing deals publicly', async () => {
    const onNavigate = vi.fn();
    render(<EscrowView user={buyer} onNavigate={onNavigate} />);
    fireEvent.click(await screen.findByRole('button', { name: 'My Escrow Deals' }));
    expect(onNavigate).toHaveBeenCalledWith('dashboard:deals');
    expect(m.getMyEscrowOverview).not.toHaveBeenCalled();
  });

  it('never exposes staff operations on the public page, even for an admin session', async () => {
    const onNavigate = vi.fn();
    render(<EscrowView user={staffUser} onNavigate={onNavigate} />);
    expect(await screen.findByRole('heading', { name: 'A more considered way to complete a vehicle transaction.' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /operations/i })).toBeNull();
    expect(screen.queryByText(/platform-wide/i)).toBeNull();
    expect(screen.queryByRole('button', { name: 'My Escrow Deals' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open staff workspace' }));
    expect(onNavigate).toHaveBeenCalledWith('escrow-operations');
    expect(m.getOperationsDashboard).not.toHaveBeenCalled();
  });

  it('shows the paused notice only when the backend explicitly reports disabled', async () => {
    m.getEscrowProgram.mockResolvedValue({ ...program, enabled: false });
    render(<EscrowView />);
    expect(await screen.findByRole('heading', { name: 'Escrow is currently paused.' })).toBeTruthy();
    expect(screen.getByText(/new purchases are not escrow-protected/i)).toBeTruthy();
    expect(screen.getByText(/existing escrow transactions continue to be handled/i)).toBeTruthy();
    expect(screen.queryByText('Escrow is switched on.')).toBeNull();
    expect(screen.queryByRole('button', { name: /create|fund escrow|release funds|refund/i })).toBeNull();
  });

  it('shows genuine enabled programme terms without an unconditional protection claim', async () => {
    m.getEscrowProgram.mockResolvedValue({ ...program, minimumAmount: 150000, maximumAmount: 5000000 });
    render(<EscrowView />);
    expect(await screen.findByRole('heading', { name: 'Escrow is switched on.' })).toBeTruthy();
    expect(screen.getByText('bank transfer')).toBeTruthy();
    expect(screen.getByText('KES 150,000')).toBeTruthy();
    expect(screen.getByText('KES 5,000,000')).toBeTruthy();
    expect(screen.queryByText('Escrow is currently paused.')).toBeNull();
    expect(screen.getByText(/it still applies only to approved vehicles/i)).toBeTruthy();
  });

  it('does not infer availability while checking or after a failed response, and allows retry', async () => {
    let reject!: (reason: Error) => void;
    m.getEscrowProgram.mockReturnValueOnce(new Promise((_resolve, r) => { reject = r; })).mockResolvedValue({ ...program, enabled: false });
    render(<EscrowView />);
    expect(screen.getByRole('heading', { name: 'Checking escrow availability' })).toBeTruthy();
    expect(screen.queryByText('Escrow is currently paused.')).toBeNull();
    expect(screen.queryByText('Escrow is switched on.')).toBeNull();
    reject(new Error('x'));
    await waitFor(() => expect(screen.getByText(/couldn.t check/i)).toBeTruthy());
    expect(screen.queryByText('Escrow is currently paused.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Escrow is currently paused.' })).toBeTruthy();
    expect(m.getEscrowProgram).toHaveBeenCalledTimes(2);
  });

  it.each([null, {}, { ...program, enabled: 'false' }, { ...program, fundingMethods: null }])('fails closed on malformed programme response %#', async (value) => {
    m.getEscrowProgram.mockResolvedValue(value);
    render(<EscrowView />);
    expect(await screen.findByRole('heading', { name: 'Programme status unavailable' })).toBeTruthy();
    expect(screen.queryByText('Escrow is currently paused.')).toBeNull();
    expect(screen.queryByText('Escrow is switched on.')).toBeNull();
  });

  it('lets a visitor sign in and navigate to the existing public destinations without opening private records', async () => {
    const onNavigate = vi.fn(), onOpenAuth = vi.fn();
    render(<EscrowView onNavigate={onNavigate} onOpenAuth={onOpenAuth} />);
    await screen.findByRole('heading', { name: 'Escrow is switched on.' });
    expect(screen.queryByRole('heading', { name: 'Access Your Escrow Deals' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'My Escrow Deals' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to follow your deals' }));
    expect(onOpenAuth).toHaveBeenCalledTimes(1);
    for (const [label, route] of [['Browse vehicles', 'marketplace'], ['See auctions', 'auctions'], ['Contact Support', 'support']]) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(onNavigate).toHaveBeenCalledWith(route);
    }
    expect(m.getMyEscrowOverview).not.toHaveBeenCalled();
  });

  it('keeps the personal workspace link available for existing deals while paused', async () => {
    const onNavigate = vi.fn();
    m.getEscrowProgram.mockResolvedValue({ ...program, enabled: false });
    render(<EscrowView user={buyer} onNavigate={onNavigate} />);
    await screen.findByRole('heading', { name: 'Escrow is currently paused.' });
    expect(screen.getByRole('heading', { name: 'Access Your Escrow Deals' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'My Escrow Deals' }));
    expect(onNavigate).toHaveBeenCalledWith('dashboard:deals');
    expect(m.getMyEscrowOverview).not.toHaveBeenCalled();
  });

  it('routes a dealer to the existing dealer workspace, not personal deals', async () => {
    const onNavigate = vi.fn();
    render(<EscrowView user={{ ...buyer, role: 'dealer' }} onNavigate={onNavigate} />);
    expect(screen.queryByRole('button', { name: 'My Escrow Deals' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open dealer workspace' }));
    expect(onNavigate).toHaveBeenCalledWith('dealer-dashboard');
    expect(m.getMyEscrowOverview).not.toHaveBeenCalled();
  });

  it.each(['mechanic', 'moderator', 'unknown'])('never exposes a personal or staff CTA for unsupported role %s', async (role) => {
    const onNavigate = vi.fn();
    render(<EscrowView user={{ ...buyer, role } as any} onNavigate={onNavigate} />);
    await screen.findByRole('heading', { name: 'Escrow is switched on.' });
    expect(screen.queryByRole('button', { name: 'My Escrow Deals' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open staff workspace' })).toBeNull();
    expect(onNavigate).not.toHaveBeenCalled();
    expect(m.getMyEscrowOverview).not.toHaveBeenCalled();
  });
});

describe('ParticipantEscrowDesk — buyer', () => {
  it('shows a skeleton, not "KES 0", while loading', async () => {
    m.getMyEscrowOverview.mockReturnValue(new Promise(() => {}));
    render(<ParticipantEscrowDesk />);
    expect(await screen.findByTestId('escrow-summary-skeleton')).toBeTruthy();
    expect(screen.queryByText(/KES 0/)).toBeNull();
  });
  it('shows an error with retry, not zeros, when loading fails', async () => {
    m.getMyEscrowOverview.mockRejectedValue(new api.EscrowApiError('boom', 'server', 500));
    render(<ParticipantEscrowDesk />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByTestId('escrow-summary')).toBeNull();
    expect(screen.queryByText(/KES 0/)).toBeNull();
  });
  it('shows an empty state with no summary numbers when there are no deals', async () => {
    m.getMyEscrowOverview.mockResolvedValue({ escrows: [], summary: summary({ totalDeals: 0, heldAmount: 0, heldCount: 0 }) });
    render(<ParticipantEscrowDesk />);
    expect(await screen.findByTestId('escrow-empty')).toBeTruthy();
    expect(screen.queryByTestId('escrow-summary')).toBeNull();
    expect(screen.getByText(/team members/i)).toBeTruthy();
  });
  it('offers only the server-listed actions and refetches after one', async () => {
    m.getMyEscrowOverview.mockResolvedValueOnce({ escrows: [mk()], summary: summary() })
      .mockResolvedValue({ escrows: [mk({ status: 'vehicle_confirmed', availableActions: ['request_release', 'open_dispute'] })], summary: summary() });
    m.confirmVehicle.mockResolvedValue(undefined);
    render(<ParticipantEscrowDesk />);
    fireEvent.click(await screen.findByRole('button', { name: /Toyota Prado/ }));
    expect(screen.queryByRole('button', { name: /confirm delivery/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /inspected and accept/i }));
    const dlg = await screen.findByRole('dialog');
    fireEvent.click(within(dlg).getAllByRole('button').find((b) => /accept/i.test(b.textContent || '') && b.textContent !== 'Cancel')!);
    await waitFor(() => expect(m.confirmVehicle).toHaveBeenCalledWith('e1'));
    await waitFor(() => expect(m.getMyEscrowOverview).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('button', { name: /release/i })).toBeTruthy();
  });
  it('requires 10+ characters for a dispute', async () => {
    m.getMyEscrowOverview.mockResolvedValue({ escrows: [mk()], summary: summary() });
    m.disputeEscrow.mockResolvedValue(undefined);
    render(<ParticipantEscrowDesk />);
    fireEvent.click(await screen.findByRole('button', { name: /Toyota Prado/ }));
    fireEvent.click(screen.getByRole('button', { name: /dispute/i }));
    const dlg = await screen.findByRole('dialog');
    const confirm = within(dlg).getByRole('button', { name: 'Open dispute' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dlg).getByLabelText(/problem/i), { target: { value: 'Engine knocks badly' } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(m.disputeEscrow).toHaveBeenCalledWith('e1', 'Engine knocks badly'));
  });
  it('fetches funding instructions only on demand, for a pending buyer deal', async () => {
    m.getMyEscrowOverview.mockResolvedValue({ escrows: [mk({ status: 'pending', fundedAt: null, availableActions: ['view_funding_instructions'] })], summary: summary({ heldAmount: 0, heldCount: 0 }) });
    m.getFundingInstructions.mockResolvedValue({ fundingMethod: 'bank_transfer', rules: { releaseDays: 3, minimumAmount: 0 }, account: { accountName: 'KAYARD Escrow', bankName: 'Bank', accountNumber: '123' }, amount: 2500000, reference: 'ESC-E1' });
    render(<ParticipantEscrowDesk />);
    fireEvent.click(await screen.findByRole('button', { name: /Toyota Prado/ }));
    expect(m.getFundingInstructions).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /payment instructions/i }));
    expect(await screen.findByText('ESC-E1')).toBeTruthy();
  });
  it('never uses vault/locked/guarantee language', async () => {
    m.getMyEscrowOverview.mockResolvedValue({ escrows: [mk()], summary: summary() });
    const { container } = render(<ParticipantEscrowDesk />);
    fireEvent.click(await screen.findByRole('button', { name: /Toyota Prado/ }));
    expect(container.textContent).not.toMatch(/vault|locked|guarantee|insured|CBK|100%/i);
  });
});

describe('ParticipantEscrowDesk — dispute evidence', () => {
  it('wires evidence upload to the escrow id (the dispute is stored on the escrow row) only while disputed', async () => {
    m.getMyEscrowOverview.mockResolvedValue({ escrows: [mk({ status: 'disputed', availableActions: [], disputedAt: now, disputeReason: 'Engine fault', disputeWorkflowStatus: 'open', disputeEvidence: [{ fileName: 'photo.jpg', verified: true }] })], summary: summary() });
    render(<ParticipantEscrowDesk />);
    fireEvent.click(await screen.findByRole('button', { name: /Toyota Prado/ }));
    expect((await screen.findByTestId('evidence-upload')).textContent).toBe('e1');
    expect(screen.getByText(/photo.jpg/)).toBeTruthy();
  });
  it('offers no evidence upload when the deal is not disputed', async () => {
    m.getMyEscrowOverview.mockResolvedValue({ escrows: [mk()], summary: summary() });
    render(<ParticipantEscrowDesk />);
    fireEvent.click(await screen.findByRole('button', { name: /Toyota Prado/ }));
    expect(screen.queryByTestId('evidence-upload')).toBeNull();
  });
});

describe('ParticipantEscrowDesk — seller', () => {
  it('shows commission and net to the seller only', async () => {
    m.getMyEscrowOverview.mockResolvedValue({ escrows: [mk({ viewerRole: 'seller', availableActions: [], commission: 125000, sellerAmount: 2375000 })], summary: summary() });
    render(<ParticipantEscrowDesk />);
    fireEvent.click(await screen.findByRole('button', { name: /Toyota Prado/ }));
    expect(screen.getByText(/KAYARD.KE commission/)).toBeTruthy();
    expect(screen.getByText(/KES 2,375,000/)).toBeTruthy();
  });
  it('hides commission from the buyer even if a payload carried it', async () => {
    m.getMyEscrowOverview.mockResolvedValue({ escrows: [mk({ commission: 125000, sellerAmount: 2375000 })], summary: summary() });
    render(<ParticipantEscrowDesk />);
    fireEvent.click(await screen.findByRole('button', { name: /Toyota Prado/ }));
    expect(screen.queryByText(/commission/i)).toBeNull();
  });
});

describe('EscrowOperationsDesk — staff', () => {
  const dash = (can: any) => ({
    queues: { funded: { count: 1, items: [{ id: 'e1', status: 'funded', amount: 100, commission: 5, sellerAmount: 95, buyer: { id: 'b', name: 'B' }, seller: { id: 's', name: 'S' }, car: { id: 'c', title: 'Car A' } }] },
      vehicleConfirmed: { count: 0, items: [] }, delivered: { count: 0, items: [] }, released: { count: 0, items: [] }, disputed: { count: 0, items: [] },
      refunds: { count: 0, items: [] }, reconciliation: { count: 0, items: [] }, anomalies: { count: 0, items: [] } },
    totals: { scope: 'platform', currency: 'KES', heldAmount: 100, heldCount: 1 }, operator: { can, role: 'admin' }, generatedAt: now,
  });
  const caseOf = (staffActions: string[]) => ({ escrow: { id: 'e1', status: 'funded', amount: 100, commission: 5, sellerAmount: 95, buyer: { id: 'b', name: 'B' }, seller: { id: 's', name: 'S' }, car: { id: 'c', title: 'Car A' }, staffActions }, timeline: [], anomalies: [], reconciliation: [] });

  it('is offered to staff, labels totals as platform-wide, and shows only server-allowed actions', async () => {
    m.getOperationsDashboard.mockResolvedValue(dash({ view: true, operate: true, reconcile: false, release: false, refund: false, settle: false, completeRefund: false, close: false }));
    m.getOperationsPending.mockResolvedValue([]);
    m.getOperationsCase.mockResolvedValue(caseOf(['release']));
    render(<EscrowOperationsDesk />);
    expect(await screen.findByTestId('ops-totals')).toBeTruthy();
    expect(screen.getByText(/Platform-wide/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /reconciliation/i })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /Car A/ }));
    expect(await screen.findByRole('button', { name: 'Release' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /refund/i })).toBeNull();
  });
  it('requires a reason of 10+ characters to refund', async () => {
    m.getOperationsDashboard.mockResolvedValue(dash({ view: true, operate: true, reconcile: true, release: true, refund: true, settle: true, completeRefund: true, close: true }));
    m.getOperationsPending.mockResolvedValue([]);
    m.getOperationsCase.mockResolvedValue(caseOf(['refund']));
    m.refundEscrow.mockResolvedValue({});
    render(<EscrowOperationsDesk />);
    fireEvent.click(await screen.findByRole('button', { name: /Car A/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Approve refund' }));
    const dlg = await screen.findByRole('dialog');
    const ok = within(dlg).getByRole('button', { name: 'Approve refund' }) as HTMLButtonElement;
    expect(ok.disabled).toBe(true);
    fireEvent.change(within(dlg).getByLabelText(/Reason/), { target: { value: 'buyer disputed condition' } });
    fireEvent.click(ok);
    await waitFor(() => expect(m.refundEscrow).toHaveBeenCalledWith('e1', 'buyer disputed condition'));
  });
});
