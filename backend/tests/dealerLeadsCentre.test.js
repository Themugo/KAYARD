import { jest, describe, test, expect, beforeEach } from "@jest/globals";
const rpc=jest.fn();
jest.unstable_mockModule("../utils/supabase.js",()=>({getSupabase:()=>({rpc})}));
const { parseLeadPage,parseLeadEdit,loadLeadPage,editDealerLead }=await import("../services/dealerLeadsCentre.service.js");
const dealer="10000000-0000-4000-8000-000000000001";
const lead="10000000-0000-4000-8000-000000000002";
const member="10000000-0000-4000-8000-000000000003";
beforeEach(()=>rpc.mockReset());
describe("dealer leads centre request contract",()=>{
  test("validates paging, dates, filters and sort without accepting tenant selection",()=>{
    expect(parseLeadPage({dealer:member,page:"7",limit:"100",search:" Prado ",stage:"test_drive",sort:"activity",from:"2026-12-01"})).toEqual({
      p_stage:"test_drive",p_source:null,p_search:"Prado",p_from:"2026-12-01",p_to:null,p_follow_up:null,p_sort:"activity",p_page:7,p_limit:100
    });
    for(const q of [{page:"1.5"},{limit:"101"},{stage:"fake"},{from:"2026-02-31"},{from:"2026-12-15",to:"2026-12-01"},{search:["x"]}]) expect(()=>parseLeadPage(q)).toThrow();
  });
  test.each(["reserved","sold","escrow_started"])("refuses manual %s",stage=>{
    expect(()=>parseLeadEdit({stage,expectedRevision:0})).toThrow(/transaction workflow/);
  });
  test("requires revision and closure reason, rejects arbitrary fields",()=>{
    for(const b of [{stage:"new"},{expectedRevision:0,stage:"lost"},{expectedRevision:0,dealer:member},{expectedRevision:0,follow_up_at:"not-a-date"}]) expect(()=>parseLeadEdit(b)).toThrow();
    expect(parseLeadEdit({expectedRevision:0,stage:"lost",closure_reason:"Declined"}).patch.stage).toBe("lost");
  });
  test("scopes query and write to authenticated dealer and actor",async()=>{
    rpc.mockResolvedValueOnce({data:{items:[],stats:{},pagination:{}},error:null});
    await loadLeadPage(dealer,{dealer:member,page:"7"});
    expect(rpc).toHaveBeenCalledWith("kayard_dealer_leads_page",expect.objectContaining({p_dealer:dealer,p_page:7}));
    rpc.mockResolvedValueOnce({data:{id:lead,lead_revision:1},error:null});
    await editDealerLead(dealer,lead,member,{expectedRevision:0,stage:"contacted"});
    expect(rpc).toHaveBeenLastCalledWith("kayard_dealer_lead_edit",{p_dealer:dealer,p_actor:member,p_lead:lead,p_expected_revision:0,p_patch:{stage:"contacted"}});
  });
  test("returns conflict; malformed DB data is not a successful write",async()=>{
    rpc.mockResolvedValueOnce({error:{message:"LEAD_CONFLICT"}});
    await expect(editDealerLead(dealer,lead,member,{expectedRevision:0,stage:"contacted"})).rejects.toMatchObject({statusCode:409});
    rpc.mockResolvedValueOnce({data:{id:member},error:null});
    await expect(editDealerLead(dealer,lead,member,{expectedRevision:0,stage:"contacted"})).rejects.toThrow("Invalid lead update");
  });
});
