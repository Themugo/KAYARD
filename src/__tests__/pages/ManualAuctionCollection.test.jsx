import React from 'react';
import { describe,it,expect,vi,beforeEach } from 'vitest';
import { render,screen,fireEvent,waitFor } from '@testing-library/react';
import ManualAuctionDeposit from '../../components/auction/ManualAuctionDeposit';
import { request } from '../../api/httpRequest';
vi.mock('../../api/httpRequest',()=>({request:vi.fn()}));
vi.mock('../../api/api',()=>({formatKES:n=>`KES ${n}`}));
beforeEach(()=>vi.clearAllMocks());
describe('manual auction collection',()=>{
  it('shows verified Paybill and unique vehicle reference, sends claim not confirmation',async()=>{
    request.mockResolvedValueOnce({canSubmit:true,amount:5000,status:'not_submitted',destination:{kind:'paybill',shortcode:'123456',accountLabel:'Test Dealer',paymentReference:'KY0000000001'}})
      .mockResolvedValueOnce({success:true,status:'pending'}).mockResolvedValueOnce({status:'pending',amount:5000,receipt:'ABC123456'});
    render(<ManualAuctionDeposit auctionId="a1"/>);
    expect(await screen.findByText('KY0000000001')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/transaction receipt/i),{target:{value:'ABC123456'}});
    fireEvent.change(screen.getByLabelText(/phone used/i),{target:{value:'254700000001'}});
    fireEvent.click(screen.getByRole('button',{name:'Submit receipt'}));
    await waitFor(()=>expect(screen.getByText(/awaiting dealer statement verification/i)).toBeTruthy());
    expect(request).toHaveBeenCalledWith('/api/auctions/a1/manual-deposit',{method:'POST',body:{receipt:'ABC123456',phone:'254700000001',amount:5000,type:'commitment'}});
    expect(screen.queryByRole('button',{name:'Submit receipt'})).toBeNull();
  });
  it('does not expose a receiving account or offer another payment while the claim is pending',async()=>{
    request.mockResolvedValue({amount:5000,status:'pending',receipt:'ABC123456'});
    render(<ManualAuctionDeposit auctionId="a1"/>);
    expect(await screen.findByText(/do not pay again/i)).toBeTruthy();
    expect(screen.queryByText(/paybill:/i)).toBeNull();
  });
  it('late evidence allows reconciliation but warns no late bidding',async()=>{
    request.mockResolvedValue({amount:5000,status:'not_submitted',canSubmitProof:true,canSubmit:false});
    render(<ManualAuctionDeposit auctionId="a1"/>);
    expect(await screen.findByText(/will not unlock late bidding/i)).toBeTruthy();
    expect(screen.queryByText(/paybill:/i)).toBeNull();
  });
});
