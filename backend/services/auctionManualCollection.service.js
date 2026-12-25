import { getSupabase } from '../utils/supabase.js';
import { findById, findOne } from '../db/index.js';
import { evaluateEligibility } from './auctionRegistration.service.js';
import { normalizeAuctionSetup } from './auctionSetup.contract.js';
import { registrationWindowOpen } from './auctionWindow.js';
import { getAuctionFinancialPolicy } from './auctionFinancialIntegrity.service.js';
import { bidderNumber } from '../utils/bidderIdentity.js';
import { emitCommunication, COMMUNICATION_EVENTS } from './communicationEvents.service.js';

const fail = (message, status=409) => Object.assign(new Error(message), {status});
async function rpc(name, args) {
  const {data,error}=await getSupabase().rpc(name,args);
  if (error) {
    // Do not expose database internals to customers.
    if (error.code === 'P0001' || error.code === '23505') throw fail(error.code === '23505' ? 'Payment receipt is already recorded' : error.message);
    throw fail('Manual collection is temporarily unavailable. Please retry or contact support.',503);
  }
  return data;
}
async function context(auctionId,userId) {
  const [car,setup,user,registration]=await Promise.all([
    findById('cars',auctionId),findOne('auction_setups',{car_id:auctionId,publication_status:'published'}),
    findById('users',userId),findOne('auction_registrations',{auction_id:auctionId,bidder_id:userId}),
  ]);
  if (!car || !setup || setup.config?.commitment?.collectionMode !== 'manual') throw fail('Manual collection is not configured for this auction',404);
  return {car,setup,user,registration};
}
const proof = body => ({
  p_receipt: String(body?.receipt ?? '').trim().toUpperCase(),
  p_amount: Number(body?.amount),
  p_phone: String(body?.phone ?? '').replace(/\s/g,''),
});
export async function manualSecurityInstructions({auctionId,userId,holdType='commitment'}) {
  if (!['commitment','high_value_deposit'].includes(holdType)) throw fail('Invalid deposit type',422);
  const {car,setup,user,registration:r}=await context(auctionId,userId);
  if (!r) throw fail('Complete registration first',403);
  const hold=await findOne('auction_security_holds',{auction_id:auctionId,bidder_id:userId,hold_type:holdType,status:{$in:['pending','held','refund_pending','applied','refunded']}});
  if (!hold && (!evaluateEligibility(user,normalizeAuctionSetup(setup.config)).eligible || r.eligibility_status!=='eligible')) throw fail('Complete registration and eligibility first',403);
  const open=holdType==='commitment' ? r.status==='pending_commitment' && registrationWindowOpen(car,setup)
    : r.status==='active' && r.commitment_status==='satisfied' && car.status==='available' && !car.deletedAt && !car.deleted_at && ['draft','live'].includes(car.auctionStatus || car.auction_status) && Date.parse(car.auctionEnd || car.auction_end)>Date.now();
  const destination=open && !hold ? await rpc('kayard_manual_collection_current',{p_car_id:auctionId}) : null;
  const amount=holdType==='commitment' ? Number(r.commitment_amount) : (await getAuctionFinancialPolicy()).highValueDepositKes;
  return {destination,amount,status:hold?.status || 'not_submitted',receipt:hold?.metadata?.manualProof?.receipt || null,canSubmit:Boolean(destination&&open&&!hold),canSubmitProof:!hold&&(holdType==='commitment'?['pending_commitment','expired'].includes(r.status)&&r.commitment_required&&r.commitment_status!=='satisfied':r.status==='active'&&r.commitment_status==='satisfied')};
}
export async function submitManualSecurity({auctionId,userId,holdType='commitment',body}) {
  const {setup,user,registration}=await context(auctionId,userId);
  if (!registration || !evaluateEligibility(user,normalizeAuctionSetup(setup.config)).eligible) throw fail('Complete current eligibility requirements',403);
  const result=await rpc('kayard_submit_manual_auction_security',{p_car_id:auctionId,p_user_id:userId,p_hold_type:holdType,...proof(body)});
  return result;
}
export async function listManualReviews(dealerId) {
  const sb=getSupabase();
  const [holds,outcomes]=await Promise.all([
    sb.from('auction_security_holds').select('id,auction_id,bidder_id,hold_type,amount,status,metadata,cars!inner(brand,model,year,dealer_id)').eq('cars.dealer_id',dealerId).eq('custody','dealer').not('metadata->manualProof','is',null).eq('status','pending').order('created_at',{ascending:true}).limit(200),
    sb.from('auction_outcomes').select('id,car_id,winner_user_id,status,payment_due_amount,manual_balance_proof,cars!inner(brand,model,year)').eq('organizer_id',dealerId).eq('manual_balance_proof->>status','pending').limit(200),
  ]);
  if(holds.error||outcomes.error) throw fail('Could not load dealer payment reviews',503);
  const label=c=>[c?.year,c?.brand,c?.model].filter(Boolean).join(' ');
  return [...(holds.data||[]).map(h=>({id:h.id,kind:'security',type:h.hold_type,auctionId:h.auction_id,vehicle:label(h.cars),bidder:bidderNumber(h.bidder_id,h.auction_id),amount:Number(h.amount),proof:h.metadata.manualProof,status:h.status})),
    ...(outcomes.data||[]).map(o=>({id:o.id,kind:'balance',type:'balance',auctionId:o.car_id,vehicle:label(o.cars),bidder:bidderNumber(o.winner_user_id,o.car_id),amount:Number(o.payment_due_amount),proof:o.manual_balance_proof,status:o.status}))];
}
export async function reviewManualPayment({id,dealerId,kind,body}) {
  if (!['security','balance'].includes(kind) || !['confirm','reject'].includes(body?.decision)) throw fail('Invalid review request',422);
  if (body.decision==='confirm' && body.statementChecked!==true) throw fail('Confirm only after checking your receiving statement',422);
  const args={p_dealer_id:dealerId,p_decision:body.decision,p_receipt:String(body.receipt||'').trim().toUpperCase(),p_amount:Number(body.amount)||0,p_reason:String(body.reason||'').slice(0,500)};
  if (kind==='balance') {
    const o=await findById('auction_outcomes',id);
    if (!o || String(o.organizerId||o.organizer_id)!==String(dealerId)) throw fail('Payment not found',404);
    const result=await rpc('kayard_review_manual_auction_balance',{p_outcome_id:id,...args});
    return result;
  }
  const hold=await findById('auction_security_holds',id);
  if (!hold) throw fail('Payment not found',404);
  const auctionId=hold.auction_id||hold.auctionId;
  const car=await findById('cars',auctionId);
  if (String(car?.dealer||car?.dealer_id)!==String(dealerId)) throw fail('Payment not found',404);
  const bidder=hold.bidder_id||hold.bidderId;
  const {setup,user}=await context(auctionId,bidder);
  const result=await rpc('kayard_review_manual_auction_security',{p_hold_id:id,...args,p_eligible:evaluateEligibility(user,normalizeAuctionSetup(setup.config)).eligible});
  if (!result.idempotent) {
    await emitCommunication({userId:bidder,eventType:COMMUNICATION_EVENTS.AUCTION_COMMITMENT_CONFIRMED,
      title:result.status==='held'?'Dealer confirmed your deposit':result.status==='refund_pending'?'Deposit received — refund due':'Deposit receipt not confirmed',
      message:result.status==='held'?'Your dealer verified the deposit. Check your bidder pass and auction room.':result.status==='refund_pending'?'The deposit arrived or was confirmed too late for admission. Request your refund from the dealer.':'The dealer could not verify the submitted receipt. Check your payment details and contact the dealer if needed.',
      channels:['in_app','email'],metadata:{carId:auctionId,eventId:'manual-security-review-'+id}}).catch(()=>{});
  }
  return result;
}
export async function submitManualBalance({auctionId,userId,body}) {
  return rpc('kayard_submit_manual_auction_balance',{p_car_id:auctionId,p_user_id:userId,...proof(body)});
}
