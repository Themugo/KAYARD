import { jest, describe, test, expect, beforeEach } from '@jest/globals';
const rpc=jest.fn();
jest.unstable_mockModule('../utils/supabase.js',()=>({getSupabase:()=>({rpc})}));
const {parseCustomerPage,parseCustomerTimeline,loadCustomerPage,loadCustomerTimeline}=await import('../services/dealerCustomersCentre.service.js');
const dealer='10000000-0000-4000-8000-000000000001', buyer='10000000-0000-4000-8000-000000000002';
const customer={id:buyer,purchases:2,totalSpent:2500000};
const page={items:[customer],stats:{total:1,repeat:1,newThisMonth:null,completedPurchases:2,unknownFirstPurchaseDates:1,lifetimeValue:2500000},coverage:{releasedEscrows:1,marketplacePurchases:1,completedAuctions:0},pagination:{page:1,limit:20,total:1,pages:1}};
beforeEach(()=>rpc.mockReset());
describe('Customers Centre read contracts',()=>{
  test('validates inputs and ignores supplied tenant',()=>{
    expect(parseCustomerPage({dealer:buyer,search:' Prado ',filter:'repeat',sort:'spend',page:'4',limit:'100'})).toEqual({p_search:'Prado',p_filter:'repeat',p_sort:'spend',p_page:4,p_limit:100});
    for(const q of [{search:['x']},{page:'0'},{page:'1.5'},{limit:'101'},{sort:'fake'},{filter:'fake'},{page:'1e2'}])expect(()=>parseCustomerPage(q)).toThrow();
    expect(()=>parseCustomerTimeline('bad')).toThrow();
    expect(()=>parseCustomerTimeline(buyer,{kind:'x'})).toThrow();
  });
  test('directory only invokes scoped projection and preserves unknown counts',async()=>{
    rpc.mockResolvedValueOnce({data:page,error:null});
    expect(await loadCustomerPage(dealer,{dealer:buyer})).toEqual(page);
    expect(rpc).toHaveBeenCalledWith('kayard_dealer_customers_page',expect.objectContaining({p_dealer:dealer,p_limit:20}));
  });
  test('malformed response does not turn into zero customers; RPC errors propagate',async()=>{
    rpc.mockResolvedValueOnce({data:{items:[]},error:null});
    await expect(loadCustomerPage(dealer,{})).rejects.toThrow('Invalid customer directory');
    rpc.mockResolvedValueOnce({data:null,error:new Error('unavailable')});
    await expect(loadCustomerPage(dealer,{})).rejects.toThrow('unavailable');
  });
  test('history scope and record identity, unknown customer is 404',async()=>{
    rpc.mockResolvedValueOnce({data:null,error:null});
    await expect(loadCustomerTimeline(dealer,buyer,{})).rejects.toMatchObject({statusCode:404});
    expect(rpc).toHaveBeenCalledWith('kayard_dealer_customer_timeline',expect.objectContaining({p_dealer:dealer,p_buyer:buyer}));
    rpc.mockResolvedValueOnce({data:{customerId:dealer,customer},error:null});
    await expect(loadCustomerTimeline(dealer,buyer,{})).rejects.toThrow('Invalid customer history');
  });
});
