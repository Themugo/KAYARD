import React from 'react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
const api=vi.hoisted(()=>({getLeads:vi.fn(),getLeadActivities:vi.fn(),updateLead:vi.fn()}));
vi.mock('../../../services/dealerPlatformApi',()=>api);
import LeadsCentre,{parseLeadPage} from '../../../pages/dealer/dashboard/LeadsCentre';
const lead={id:'lead1',stage:'new',lead_revision:4,buyer:{name:'Example buyer',email:'buyer@example.test'},vehicle:{title:'Prado',id:'vehicle1'},source:'manual'};
const body=(items:any[]=[lead],page=1,total=items.length)=>({success:true,data:{items,sources:['manual'],assignees:[{id:'membership1',name:'Team member'}],stats:{total,open:total,completed:0,new:total,contacted:0,negotiating:0,test_drive:0,inspectionBooked:0,reserved:0,escrow_started:0,sold:0,lost:0},pagination:{page,limit:25,total,pages:Math.ceil(total/25)}}});
const renderCentre=(key='dealer-a')=>render(<LeadsCentre key={key} sessionKey={key} view="list" onView={()=>{}}/>);
beforeEach(()=>{vi.clearAllMocks();api.getLeads.mockResolvedValue(body());api.getLeadActivities.mockResolvedValue({success:true,data:{items:[]}})});
afterEach(cleanup);
describe('Phase 3A Leads Centre',()=>{
  it('rejects missing stats, missing revisions, duplicate identifiers and invalid page counts',()=>{
    expect(()=>parseLeadPage({success:true,data:{items:[]}})).toThrow();
    expect(()=>parseLeadPage(body([{...lead,lead_revision:undefined}]))).toThrow();
    expect(()=>parseLeadPage(body([lead,lead]))).toThrow();
    expect(()=>parseLeadPage({...body(),data:{...body().data,pagination:{...body().data.pagination,pages:2}}})).toThrow();
    expect(parseLeadPage(body([],1,0)).stats.completed).toBe(0);
  });
  it('sends the actual filters and uses the server page count',async()=>{
    api.getLeads.mockResolvedValue(body([lead],1,51));
    renderCentre();await screen.findByText('Example buyer');
    api.getLeads.mockResolvedValueOnce(body([lead],2,51));
    fireEvent.click(screen.getByRole('button',{name:/Next/}));
    await waitFor(()=>expect(api.getLeads).toHaveBeenLastCalledWith(expect.objectContaining({page:2,limit:25})));
    await screen.findByText(/Page 2 of 3/);
    api.getLeads.mockResolvedValue(body([lead],1,1));
    fireEvent.change(screen.getByRole('textbox',{name:'Search leads'}),{target:{value:'Prado'}});
    fireEvent.click(screen.getByRole('button',{name:'Search'}));
    await waitFor(()=>expect(api.getLeads).toHaveBeenLastCalledWith(expect.objectContaining({search:'Prado',page:1})));
  });
  it('locks concurrent stage writes and never offers transaction stages',async()=>{
    renderCentre();fireEvent.click(await screen.findByRole('button',{name:/Example buyer/}));
    const stage=screen.getByLabelText('Update stage');
    expect(stage).not.toHaveTextContent(/Reserved|Sold|Escrow started/);
    fireEvent.change(stage,{target:{value:'lost'}});
    expect(screen.getByRole('button',{name:'Save stage'})).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Closure reason'),{target:{value:'Buyer declined'}});
    let resolve:any;api.updateLead.mockReturnValue(new Promise(r=>{resolve=r}));
    fireEvent.click(screen.getByRole('button',{name:'Save stage'}));fireEvent.click(screen.getByRole('button',{name:'Save stage'}));
    expect(api.updateLead).toHaveBeenCalledTimes(1);
    expect(api.updateLead).toHaveBeenCalledWith('lead1',{stage:'lost',closure_reason:'Buyer declined',expectedRevision:4});
    await act(async()=>resolve({success:true,data:{...lead,lead_revision:5,stage:'lost'}}));
  });
  it('never renders a previous dealership delayed response after a keyed session change',async()=>{
    let resolve:any;api.getLeads.mockReturnValueOnce(new Promise(r=>{resolve=r}));
    const r=renderCentre();api.getLeads.mockResolvedValue(body([{...lead,id:'other',buyer:{name:'Other buyer'}}]));
    r.rerender(<LeadsCentre key="dealer-b" sessionKey="dealer-b" view="list" onView={()=>{}}/>);
    await screen.findByText('Other buyer');await act(async()=>resolve(body()));
    expect(screen.queryByText('Example buyer')).toBeNull();
  });
});
