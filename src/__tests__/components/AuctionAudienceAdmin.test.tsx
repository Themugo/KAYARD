import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import AdminAuctionAudiencePanel from '../../pages/admin/AdminAuctionAudiencePanel';
import WinnerHandoverPanel from '../../components/auction/WinnerHandoverPanel';
import { AuctionComments } from '../../components/auction/AuctionEngagement';
import { auctionEngagementAPI, walletAPI, auctionAdminAPI } from '../../api/api';

vi.mock('../../context/SocketContext', () => ({ useSocket: () => ({ on: () => () => {} }) }));
vi.mock('../../api/api', () => ({
  auctionEngagementAPI: { reported: vi.fn(), removeComment: vi.fn(), handover: vi.fn(), comments: vi.fn(), report: vi.fn() },
  auctionAdminAPI: { getPlatformPolicy: vi.fn(), updatePlatformPolicy: vi.fn() },
  walletAPI: { adminAccounts: vi.fn(), reviewAccount: vi.fn() },
}));
const e = auctionEngagementAPI as any; const w = walletAPI as any;
beforeEach(() => { vi.clearAllMocks(); (auctionAdminAPI.getPlatformPolicy as any).mockResolvedValue({policy:{allowCommitmentOnlyDealerAuctions:false},commitmentOnlyCertified:false}); });

describe('admin audience panel', () => {
  it('keeps manual auction activation gated by runtime certification and explicit administrator confirmation', async () => {
    w.adminAccounts.mockResolvedValue({accounts:[]}); e.reported.mockResolvedValue({comments:[]});
    const policy={allowCommitmentOnlyDealerAuctions:false,successFeePercent:0,nonWinnerCommitmentRefundRequired:true};
    (auctionAdminAPI.getPlatformPolicy as any).mockResolvedValueOnce({policy,commitmentOnlyCertified:true}).mockResolvedValueOnce({policy,commitmentOnlyCertified:true}).mockResolvedValueOnce({policy:{...policy,allowCommitmentOnlyDealerAuctions:true},commitmentOnlyCertified:true});
    (auctionAdminAPI.updatePlatformPolicy as any).mockResolvedValue({});
    render(<AdminAuctionAudiencePanel/>);
    const button=await screen.findByRole('button',{name:'Enable commitment-only auctions'});
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', {name: /I confirm release checks and dealer account verification procedures are complete/}));
    fireEvent.click(button);
    await waitFor(()=>expect(auctionAdminAPI.updatePlatformPolicy).toHaveBeenCalledWith({...policy,allowCommitmentOnlyDealerAuctions:true}));
    expect(await screen.findByText(/Enabled: approved dealers/)).toBeInTheDocument();
  });
  it('verifies a pending dealer account and hides a reported comment', async () => {
    w.adminAccounts.mockResolvedValue({ accounts: [{ id: 'a1', kind: 'till', shortcode: '174379', tillNumber: '522522', ownerName: 'Kenya Motors', ownerEmail: 'k@m.ke' }] });
    e.reported.mockResolvedValue({ comments: [{ id: 'c1', auctionId: 'x1', author: 'K-AAAA1111', body: 'pay me directly', reports: 2, reasons: ['scam'] }] });
    w.reviewAccount.mockResolvedValue({}); e.removeComment.mockResolvedValue({});
    render(<AdminAuctionAudiencePanel />);
    expect(await screen.findByText(/Kenya Motors/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Verify'));
    await waitFor(() => expect(w.reviewAccount).toHaveBeenCalledWith('a1', 'verified'));
    expect(await screen.findByText(/Direct collection still requires a published auction and enabled matching payment route/)).toBeInTheDocument();
    expect(screen.getByText(/2 reports/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('Hide'));
    await waitFor(() => expect(e.removeComment).toHaveBeenCalledWith('x1', 'c1'));
  });
  it('explains failures instead of showing an empty queue silently', async () => {
    w.adminAccounts.mockRejectedValue({ response: { data: { message: 'Staff only' } } }); e.reported.mockRejectedValue({});
    render(<AdminAuctionAudiencePanel />);
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });
});

describe('winner handover panel', () => {
  const steps = (pay: string, collect: string) => [{ key: 'won', label: 'You won', state: 'done' }, { key: 'pay', label: 'Pay the balance', state: pay, amount: 95000 }, { key: 'collect', label: 'Arrange collection', state: collect }, { key: 'transfer', label: 'Ownership transfer', state: 'pending' }];
  it('shows the amount due and no contact before payment', async () => {
    e.handover.mockResolvedValue({ handover: { steps: steps('current', 'pending'), contact: null, coordinatedByKayard: false } });
    render(<WinnerHandoverPanel auctionId="a1" />);
    expect(await screen.findByText(/KES 95,000/)).toBeInTheDocument();
    expect(screen.queryByText(/directly with/)).toBeNull();
  });
  it('after payment shows the dealer contact as a tap-to-call link and says KAYARD.KE is not part of it', async () => {
    e.handover.mockResolvedValue({ handover: { steps: steps('done', 'current'), contact: { name: 'Kenya Motors', phone: '0722000111' }, coordinatedByKayard: false } });
    render(<WinnerHandoverPanel auctionId="a1" />);
    expect(await screen.findByText(/KAYARD.KE is not part of that arrangement/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /0722000111/ })).toHaveAttribute('href', 'tel:0722000111');
  });
  it('private seller: no phone, a safety note instead', async () => {
    e.handover.mockResolvedValue({ handover: { steps: steps('done', 'current'), contact: null, coordinatedByKayard: true } });
    render(<WinnerHandoverPanel auctionId="a1" />);
    expect(await screen.findByText(/KAYARD.KE coordinates collection/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });
  it('reports a retryable handover failure without exposing data', async () => {
    e.handover.mockRejectedValue({});
    const { container } = render(<WinnerHandoverPanel auctionId="a1" />);
    await waitFor(() => expect(e.handover).toHaveBeenCalled());
    expect(await screen.findByRole('alert')).toHaveTextContent('Handover details are temporarily unavailable.');
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('report a comment', () => {
  it('other people\'s comments have Report; own ones do not; signed-out goes to sign in', async () => {
    e.comments.mockResolvedValue({ enabled: true, comments: [{ id: 'c1', author: 'K-BBBB2222', body: 'x', createdAt: '2026-11-04T08:00:00Z' }, { id: 'c2', author: 'K-AAAA1111', body: 'mine', createdAt: '2026-11-04T08:00:00Z' }] });
    e.report.mockResolvedValue({ reported: true, hidden: true });
    render(<AuctionComments auctionId="a1" isAuth myTag="K-AAAA1111" onNeedLogin={() => {}} />);
    await screen.findByText('mine');
    expect(screen.getAllByLabelText('Report comment')).toHaveLength(1);
    fireEvent.click(screen.getByLabelText('Report comment'));
    await waitFor(() => expect(e.report).toHaveBeenCalledWith('a1', 'c1', expect.any(String)));
    await waitFor(() => expect(screen.queryByText('x')).toBeNull());
  });
});
