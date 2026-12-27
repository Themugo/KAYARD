import { jest,describe,test,expect,beforeEach } from '@jest/globals';
const rpc=jest.fn();
jest.unstable_mockModule('../utils/supabase.js',()=>({getSupabase:()=>({rpc})}));
const {parseReputationQuery,loadReputation,actOnReview}=await import('../services/dealerReputationCentre.service.js');
const dealer='00000000-0000-4000-8000-000000000001',actor='00000000-0000-4000-8000-000000000002',review='00000000-0000-4000-8000-000000000003';
beforeEach(()=>rpc.mockReset());
describe('Reputation Centre service',()=>{
 test('validates filters, tenant injection ignored, pagination bounded',()=>{
  expect(parseReputationQuery({rating:'5',verified:'true',limit:'100',page:'2',dealer:actor})).toEqual({p_search:null,p_rating:5,p_verified:true,p_page:2,p_limit:100});
  for(const q of [{rating:'6'},{limit:'101'},{search:[]},{page:'1.5'},{verified:'yes'}])expect(()=>parseReputationQuery(q)).toThrow();
 });
 test('checks coherent totals and never consumes pending records',async()=>{
  const data={overall:{rating:4,totalReviews:4000,verifiedReviews:100},distribution:[{stars:5,count:3000},{stars:4,count:0},{stars:3,count:0},{stars:2,count:0},{stars:1,count:1000}],trends:[],recentReviews:[{id:review,status:'approved',rating:5}],pagination:{page:1,limit:20,total:4000,pages:200}};
  rpc.mockResolvedValueOnce({data,error:null});
  expect(await loadReputation(dealer,{dealer:actor},true)).toEqual(data);
  expect(rpc).toHaveBeenCalledWith('kayard_dealer_reputation_page',expect.objectContaining({p_dealer:dealer,p_workspace:true}));
  rpc.mockResolvedValueOnce({data:{...data,recentReviews:[{id:review,status:'pending',rating:5}]},error:null});
  await expect(loadReputation(dealer)).rejects.toThrow('Invalid reputation projection');
 });
 test('action uses authenticated scope, rejects empty text and unknown cross-tenant reviews',async()=>{
  await expect(actOnReview(dealer,actor,review,'respond',' ')).rejects.toMatchObject({statusCode:400});
  rpc.mockResolvedValueOnce({data:null,error:null});
  await expect(actOnReview(dealer,actor,review,'respond','hello')).rejects.toMatchObject({statusCode:404});
  expect(rpc).toHaveBeenCalledWith('kayard_dealer_review_action',{p_dealer:dealer,p_actor:actor,p_review:review,p_action:'respond',p_text:'hello'});
 });
});
