import React from 'react';
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {describe,it,expect,vi,afterEach} from 'vitest';
import ReputationCentre from '../../../pages/dealer/dashboard/ReputationCentre';
import {getReputation,respondToReview,reportReview} from '../../../services/dealerPlatformApi';
vi.mock('../../../services/dealerPlatformApi',()=>({getReputation:vi.fn(),respondToReview:vi.fn(),reportReview:vi.fn()}));
const payload={success:true,data:{overall:{rating:4,totalReviews:4000,verifiedReviews:100},distribution:[{stars:5,count:3000},{stars:4,count:0},{stars:3,count:0},{stars:2,count:0},{stars:1,count:1000}],trends:[],recentReviews:[{id:'review1',name:'Buyer',rating:5,text:'Good service',vehicle:'Prado',date:null,verifiedPurchase:true,response:null,reportPending:false}],pagination:{page:1,limit:20,total:4000,pages:200},moderation:{pending:2,rejected:1}}};
afterEach(()=>{cleanup();vi.clearAllMocks()});
describe('Reputation Centre',()=>{
 it('renders authoritative totals, filters and dealer response',async()=>{
  vi.mocked(getReputation).mockResolvedValue(payload);vi.mocked(respondToReview).mockResolvedValue({success:true});
  render(<ReputationCentre/>);
  await screen.findByText('Good service');expect(screen.getByText('4000')).toBeTruthy();expect(screen.getByText('Verified purchase',{selector:'p'})).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Rating'),{target:{value:'5'}});
  await waitFor(()=>expect(getReputation).toHaveBeenCalledWith(expect.objectContaining({rating:'5'})));
  await screen.findByText('Good service');fireEvent.click(screen.getByRole('button',{name:'Respond'}));
  fireEvent.change(screen.getByLabelText('Public dealer response'),{target:{value:'Thank you'}});
  fireEvent.click(screen.getByRole('button',{name:'Save'}));await waitFor(()=>expect(respondToReview).toHaveBeenCalledWith('review1','Thank you'));
 });
 it('shows a genuine error instead of replacing missing data with zero',async()=>{
  vi.mocked(getReputation).mockRejectedValue(new Error('offline'));render(<ReputationCentre/>);expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText('No approved reviews match these filters.')).toBeNull();
 });
});
