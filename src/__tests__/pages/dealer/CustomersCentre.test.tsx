import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import CustomersCentre from '../../../pages/dealer/dashboard/CustomersCentre';
const api=vi.hoisted(()=>({getCustomers:vi.fn(),getCustomerTimeline:vi.fn(),getLeadMessages:vi.fn(),replyToLead:vi.fn()}));
vi.mock('../../../services/dealerPlatformApi',()=>api);
const buyer={id:'buyer1',name:'Example buyer',email:'buyer@example.test',phone:null,purchases:2,totalSpent:2500000,firstPurchaseAt:'2026-12-01T12:00:00Z',lastPurchaseAt:'2026-12-20T12:00:00Z'};
const body=(items=[buyer])=>({success:true,data:{items,stats:{total:124,repeat:18,newThisMonth:null,completedPurchases:146,unknownFirstPurchaseDates:1,lifetimeValue:null},coverage:{releasedEscrows:100,marketplacePurchases:40,completedAuctions:6},pagination:{page:1,limit:20,total:124,pages:7}}});
const history={success:true,data:{customerId:buyer.id,customer:buyer,counts:{purchase:2,enquiry:1,conversation:1,feedback:1},pagination:{page:1,limit:20,total:5,pages:1},events:[
  {id:'p1',type:'purchase',date:'2026-12-20T12:00:00Z',source:'released_escrow',title:'Toyota Prado',amount:1500000},
  {id:'r1',type:'feedback',date:'2026-12-20T12:00:00Z',rating:4,comment:'Helpful dealer'},
  {id:'c1',type:'conversation',date:'2026-12-20T12:00:00Z',leadId:'lead1',messageCount:2,title:'Buyer conversation'}
]}};
beforeEach(()=>{vi.resetAllMocks();api.getCustomers.mockResolvedValue(body());api.getCustomerTimeline.mockResolvedValue(history);api.getLeadMessages.mockResolvedValue({messages:[{id:'m1',text:'Available?',sender:'buyer1'}]});});
describe('Customers Centre',()=>{
  it('shows authoritative global metrics, search/filter/pagination and truthful unavailable value',async()=>{
    render(<CustomersCentre sessionKey="dealer-a"/>);
    await screen.findByText('Example buyer');
    const stats=screen.getByLabelText('Customer totals');
    expect(within(stats).getByText('124')).toBeTruthy();expect(within(stats).getByText('146')).toBeTruthy();expect(within(stats).getByText('Unavailable')).toBeTruthy();
    fireEvent.click(screen.getByRole('button',{name:'Next'}));
    await waitFor(()=>expect(api.getCustomers).toHaveBeenCalledWith(expect.objectContaining({page:2})));
    fireEvent.change(screen.getByLabelText('Search customers'),{target:{value:'Prado'}});
    fireEvent.click(screen.getByRole('button',{name:'Search'}));
    await waitFor(()=>expect(api.getCustomers).toHaveBeenCalledWith(expect.objectContaining({search:'Prado',page:1})));
    fireEvent.change(screen.getByLabelText('Customer type'),{target:{value:'repeat'}});
    await waitFor(()=>expect(api.getCustomers).toHaveBeenCalledWith(expect.objectContaining({filter:'repeat',page:1})));
  });
  it('loads consolidated profile and source references, filters history, uses authorised lead conversation',async()=>{
    render(<CustomersCentre sessionKey="dealer-a"/>);
    fireEvent.click(await screen.findByRole('button',{name:/Example buyer/}));
    const profile=screen.getByRole('region',{name:'Customer profile'});
    expect(await within(profile).findByText('Toyota Prado')).toBeTruthy();
    expect(within(profile).getByText('Helpful dealer')).toBeTruthy();
    expect(within(profile).getByText('Transaction reference: p1')).toBeTruthy();
    fireEvent.click(within(profile).getByRole('button',{name:'Open conversation'}));
    expect(await within(profile).findByText('Available?')).toBeTruthy();
    expect(api.getLeadMessages).toHaveBeenCalledWith('lead1');
    fireEvent.change(within(profile).getByLabelText('Activity type'),{target:{value:'purchase'}});
    await waitFor(()=>expect(api.getCustomerTimeline).toHaveBeenCalledWith(buyer.id,expect.objectContaining({kind:'purchase',page:1})));
  });
  it('rejects malformed response instead of rendering false zeros',async()=>{
    api.getCustomers.mockResolvedValue({success:true,data:{items:[]}});
    render(<CustomersCentre sessionKey="dealer-a"/>);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load customers');
    expect(within(screen.getByLabelText('Customer totals')).queryByText('0')).toBeNull();
  });
  it('ignores a delayed directory and profile after a session switch',async()=>{
    let resolve:any;api.getCustomers.mockReturnValueOnce(new Promise(r=>{resolve=r}));
    const view=render(<CustomersCentre sessionKey="dealer-a"/>);
    api.getCustomers.mockResolvedValue(body([{...buyer,id:'other',name:'Other buyer'}]));
    view.rerender(<CustomersCentre sessionKey="dealer-b"/>);
    await screen.findByText('Other buyer');
    await act(async()=>resolve(body()));
    expect(screen.queryByText('Example buyer')).toBeNull();
    let profileResolve:any;api.getCustomerTimeline.mockReturnValueOnce(new Promise(r=>{profileResolve=r}));
    fireEvent.click(screen.getByRole('button',{name:/Other buyer/}));
    view.rerender(<CustomersCentre sessionKey="dealer-c"/>);
    await act(async()=>profileResolve(history));
    expect(screen.queryByRole('region',{name:'Customer profile'})).toBeNull();
    expect(screen.queryByText('Helpful dealer')).toBeNull();
  });
});
