import { jest, describe, it, expect, beforeEach } from '@jest/globals';
const state={outcome:null,payment:null};
const findOne=jest.fn(async()=>state.payment);
const pass=(_req,_res,next)=>next();
jest.unstable_mockModule('../../db/index.js',()=>({findOne,findById:jest.fn()}));
jest.unstable_mockModule('../../middleware/auth.js',()=>({protect:pass,adminOnly:pass}));
jest.unstable_mockModule('../../middleware/rbac.js',()=>({requirePermission:()=>pass,PERMISSIONS:{MANAGE_SETTINGS:'manage_settings'}}));
jest.unstable_mockModule('../../middleware/dealerVerification.js',()=>({requireDealerVerification:pass}));
jest.unstable_mockModule('../../middleware/validate.js',()=>({validateObjectId:pass}));
jest.unstable_mockModule('../../services/paymentService.js',()=>({initiatePayment:jest.fn()}));
jest.unstable_mockModule('../../services/auctionSettlement.service.js',()=>({getAuctionOutcome:async()=>state.outcome,createOptionalEscrowForOutcome:jest.fn(),defaultAuctionWinner:jest.fn()}));
jest.unstable_mockModule('../../services/auctionPlatformPolicy.service.js',()=>({getDealerAuctionCapabilities:jest.fn(),getAuctionPlatformPolicy:jest.fn(),setAuctionPlatformPolicy:jest.fn()}));
jest.unstable_mockModule('../../services/auctionHandover.service.js',()=>({getWinnerHandover:jest.fn()}));
jest.unstable_mockModule('../../services/auctionCertificate.service.js',()=>({buildWinnerCertificate:jest.fn()}));
jest.unstable_mockModule('../../utils/securityLogger.js',()=>({logActionFromReq:jest.fn()}));
const {default:router}=await import('../../routes/auctionSettlementRoutes.js');
const handler=router.stack.find(layer=>layer.route?.path==='/:id/outcome'&&layer.route.methods.get).route.stack.at(-1).handle;
async function read(userId){
 const res={status:jest.fn().mockReturnThis(),json:jest.fn().mockReturnThis(),set:jest.fn().mockReturnThis()};
 const next=jest.fn();
 await handler({params:{id:'car'},user:{id:userId,role:'user'}},res,next);
 expect(next).not.toHaveBeenCalled();return res;
}
beforeEach(()=>{state.outcome={id:'o1',carId:'car',winnerUserId:'winner',organizerId:'dealer',status:'payment_due',paymentStatus:'pending',settlementMode:'direct'};state.payment=null;findOne.mockClear();});
describe('winner payment intent projection',()=>{
 it('distinguishes an unpaid outcome from actual pending payment',async()=>{
  const res=await read('winner');
  expect(res.json).toHaveBeenCalledWith({success:true,outcome:state.outcome,winnerPaymentPending:false});
  expect(res.set).toHaveBeenCalledWith('Cache-Control','no-store');
  expect(findOne).toHaveBeenCalledWith('payments',{user:'winner',car:'car',status:'pending',type:'auction_win'});
  state.payment={id:'secret-payment',status:'pending',phone:'private'};
  const pending=await read('winner');
  expect(pending.json).toHaveBeenCalledWith({success:true,outcome:state.outcome,winnerPaymentPending:true});
 });
 it('does not query winner payment details for organizer or unauthorized viewers',async()=>{
  await read('dealer');const denied=await read('other');
  expect(denied.status).toHaveBeenCalledWith(403);expect(findOne).not.toHaveBeenCalled();
 });
 it('does not query payment intent when no outcome exists or escrow is selected',async()=>{
  state.outcome.settlementMode='escrow';await read('winner');
  state.outcome=null;const missing=await read('winner');
  expect(missing.status).toHaveBeenCalledWith(404);expect(findOne).not.toHaveBeenCalled();
 });
});
