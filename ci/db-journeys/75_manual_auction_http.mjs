// Real HTTP + PostgREST + PostgreSQL manual dealer auction proof journey. Loopback only.
import {makeUser,Client,q,check,finish,uid,PW} from './lib.mjs';
const suffix=uid().toUpperCase().replace(/[^A-Z0-9]/g,'');
const id=()=>crypto.randomUUID();
const dealer=async tag=>makeUser({tag,role:'dealer',extra:{businessName:tag+' Motors '+uid(),phone:'254711'+Math.floor(100000+Math.random()*899999),city:'Nairobi',location:'Nairobi'}});
const admin=await makeUser({tag:'manual-admin',dbRole:'superadmin'});
q(`update users set email='prior-'||id||'@example.test' where email='ci-owner@example.test' and id<>'${admin.id}'`);
q(`update users set email='ci-owner@example.test' where id='${admin.id}'`);
admin.csrf=null; await admin.raw('/api/v1/auth/login',{method:'POST',body:{email:'ci-owner@example.test',password:PW}});admin.csrf=null;
const d=await dealer('manual-owner'), other=await dealer('manual-other'), buyer=await makeUser({tag:'manual-buyer'}), second=await makeUser({tag:'manual-second'});
for(const v of [d,other]){
 await v.raw('/api/verification/submit',{method:'POST',body:{documents:{}},headers:{'idempotency-key':id()}});
 const approved=await admin.raw(`/api/admin/users/${v.id}/approve-dealer`,{method:'POST',body:{reason:'manual auction test'}});
 check('dealer approved',q(`select status from users where id='${v.id}'`)==='approved',approved);
}
for(const v of [buyer,second])q(`update users set phone='254700000001',phone_verified=true where id='${v.id}'`);
const policy=await admin.raw('/api/auctions/platform/policy');
let policyConfig=policy.j?.policy||{};
const enable=await admin.raw('/api/auctions/platform/policy',{method:'PUT',body:{...policyConfig,allowCommitmentOnlyDealerAuctions:true,successFeePercent:0}});
check('owner enables commitment-only in test',enable.status===200,enable);
const save=await d.raw('/api/wallet/dealer-account',{method:'PUT',body:{kind:'paybill',shortcode:'123456',accountLabel:'Test dealer account',collectionMode:'manual'}});
check('manual account without credentials pending',save.status===200&&save.j?.account?.status==='pending'&&save.j.account.collectionMode==='manual',save);
if(!save.j?.account?.id) throw Error('account not saved');
const review=await admin.raw(`/api/wallet/dealer-account/${save.j.account.id}/review`,{method:'POST',body:{decision:'verified'}});
check('admin verifies account',review.status===200&&review.j?.account?.status==='verified',review);
// Synthetic test vehicle is ready for auction, equivalent to a complete listing/inspection.
const c=q(`insert into cars(title,brand,model,year,price,dealer_id,status,auction_status,slug,description,location_city,vin,registration_number,logbook_verified,inspection_status,images) values('Test auction','Toyota','Test',2020,1000000,'${d.id}','available','draft','manual-http-${uid()}','synthetic auction listing','Nairobi','VIN${suffix.slice(0,14)}','K${suffix.slice(0,6)}',true,'passed','["one","two","three","four","five","six"]') returning id`);
const ref=q(`select payment_reference from cars where id='${c}'`);
const start=new Date(Date.now()+25000),end=new Date(start.getTime()+900000);
const config={startingBid:100000,bidIncrement:1000,reserveMode:'none',reservePrice:null,antiSnipe:false,startsAt:start.toISOString(),endsAt:end.toISOString(),registrationDeadline:start.toISOString(),biddingMode:'commitment_only',commitment:{required:true,type:'fixed',amount:5000,refundable:true,recipient:'organizer',collectionMode:'manual'},settlement:{mode:'direct',paymentMethod:'mpesa',escrow:{enabled:false}},bidderRequirements:{phoneVerified:true,emailVerified:true},paymentDeadlineHours:24,winnerFulfilment:{collectionLocation:'Nairobi'},termsVersion:'auction-terms-v1',termsAccepted:true};
const draft=await d.raw(`/api/dealer/cars/${c}/auction/setup`,{method:'PUT',body:{config}});
check('dealer saves selected listed car auction with 15 minutes',draft.status===200&&!draft.j?.validationErrors?.length,draft);
const pub=await d.raw(`/api/dealer/cars/${c}/auction/publish`,{method:'POST',body:{}});
check('dealer publishes verified manual destination',pub.status===200,pub);
if(pub.status!==200)throw Error('publish failure');
const anon=new Client();
const room=await anon.raw(`/api/auctions/${c}/room`);
check('public visitor sees countdown without payment details',room.status===200&&room.j?.room?.registrationOpen===true&&room.j?.room?.commitment?.collectedBy==='dealer'&&room.j?.room?.commitment?.collectionMode==='manual'&&!JSON.stringify(room.j).includes('123456'),room);
for(const [v,code] of [[buyer,'A'+suffix],[second,'B'+suffix]]){
 const r=await v.raw(`/api/auctions/${c}/registration`,{method:'POST',body:{termsVersion:config.termsVersion,acceptTerms:true}});
 check('bidder registration is pending commitment',r.status===201&&r.j.registration.status==='pending_commitment',r);
 const instr=await v.raw(`/api/auctions/${c}/manual-deposit`);
 check('verified paybill uses global car reference',instr.status===200&&instr.j?.destination?.paymentReference===ref&&instr.j.amount===5000,instr);
 const proof=await v.raw(`/api/auctions/${c}/manual-deposit`,{method:'POST',body:{receipt:code,phone:'254700000001',amount:5000}});
 check('receipt submitted, awaiting verification',proof.status===200&&proof.j?.status==='pending',proof);
 const hold=proof.j?.holdId;
 if(!hold) throw Error('no hold');
 const desk=await d.raw('/api/dealer/auction-payment-reviews');
 check('review appears only to dealer',desk.status===200&&desk.j?.reviews?.some(x=>x.id===hold),desk);
 const crossed=await other.raw(`/api/dealer/auction-payment-reviews/security/${hold}`,{method:'POST',body:{decision:'confirm',receipt:code,amount:5000,statementChecked:true}});
 check('other dealer cannot verify',crossed.status>=400,crossed);
 const verify=await d.raw(`/api/dealer/auction-payment-reviews/security/${hold}`,{method:'POST',body:{decision:'confirm',receipt:code,amount:5000,statementChecked:true}});
 check('own dealer confirms, bidder held',verify.status===200&&verify.j?.status==='held',verify);
 const registration=await v.raw(`/api/auctions/${c}/registration`);
 check('bidder pass active with anonymous alias',registration.j?.registration?.status==='active'&&/^K-/.test(registration.j.registration.bidder_number),registration);
}
const wait=Math.max(0,start.getTime()-Date.now()+6000);
await new Promise(resolve=>setTimeout(resolve,wait));
const live=await anon.raw(`/api/auctions/${c}/room`);
check('scheduler opens live room automatically without extending 15-minute schedule',live.j?.room?.biddingOpen===true&&Date.parse(live.j.room.endsAt)===end.getTime(),live);
const sharedBidHeaders={'x-idempotency-key':id()};
const unauthorised=await anon.raw(`/api/bids/${c}/bid`,{method:'POST',body:{amount:101000},headers:sharedBidHeaders});
check('anonymous spectator cannot bid',unauthorised.status>=400,unauthorised);
const first=await buyer.raw(`/api/bids/${c}/bid`,{method:'POST',body:{amount:101000},headers:sharedBidHeaders});
check('confirmed bidder submits live bid with no STK',first.status===200&&first.j?.marketConfirmed===true,first);
const next=await second.raw(`/api/bids/${c}/bid`,{method:'POST',body:{amount:102000},headers:sharedBidHeaders});
check('competitor outbids first bidder',next.status===200&&next.j?.marketConfirmed===true,next);
const publicDetail=await anon.raw(`/api/auctions/${c}`);
check('live spectators see pseudonymous bids only',publicDetail.status===200&&publicDetail.j?.bids?.length===2&&publicDetail.j.bids.every(b=>/^K-/.test(b.bidderTag)&&!b.user&&!b.userId&&!b.phone),publicDetail);
const early=await d.raw(`/api/dealer/cars/${c}/auction/end`,{method:'POST',body:{}});
check('dealer cannot close a scheduled manual auction early',early.status>=400,early);
// Advance only the disposable fixture clock boundary, rather than wait 15 minutes.
q(`update cars set auction_end=clock_timestamp()-interval '1 second' where id='${c}'`);
let outcome;
for(let i=0;i<15;i++){await new Promise(r=>setTimeout(r,1000));outcome=await second.raw(`/api/auctions/${c}/outcome`);if(outcome.status===200&&outcome.j?.outcome?.security_reconciliation_status==='reconciled')break;}
check('scheduler closes and reconciles winner balance',outcome.status===200&&Number(outcome.j?.outcome?.payment_due_amount)===97000,outcome);
const outcomeId=outcome.j?.outcome?.id;
const earlyCollect=await d.raw(`/api/auctions/${outcomeId}/collection`,{method:'POST',body:{status:'collected',reference:'TEST-COLLECTION'}});
check('collection blocked until balance confirmed',earlyCollect.status>=400,earlyCollect);
const certificate=await second.raw(`/api/auctions/${c}/certificate`);
check('winner receives certificate with credited deposit and balance',certificate.status===200&&certificate.j?.certificate?.financials?.balanceDue===97000,certificate);
const loserCert=await buyer.raw(`/api/auctions/${c}/certificate`);
check('loser cannot access winner certificate',loserCert.status>=400,loserCert);
const balance=await second.raw(`/api/auctions/${c}/balance-payment-methods`);
check('winner alone sees exact direct payment and same Paybill car reference',balance.status===200&&balance.j?.methods?.[0]?.details?.accountReference===ref&&balance.j?.amount===97000,balance);
const submitBalance=await second.raw(`/api/auctions/${c}/manual-balance`,{method:'POST',body:{receipt:'C'+suffix,phone:'254700000001',amount:97000}});
check('winner submits balance receipt',submitBalance.status===200&&submitBalance.j?.status==='pending',submitBalance);
const desk=await d.raw('/api/dealer/auction-payment-reviews');
const claim=desk.j?.reviews?.find(x=>x.kind==='balance'&&x.auctionId===c);
check('dealer sees balance review',!!claim,desk);
if(claim){const reviewBalance=await d.raw(`/api/dealer/auction-payment-reviews/balance/${claim.id}`,{method:'POST',body:{decision:'confirm',receipt:'C'+suffix,amount:97000,statementChecked:true}});check('dealer confirms balance, no platform STK',reviewBalance.status===200&&q(`select payment_status from auction_outcomes where car_id='${c}'`)==='paid',reviewBalance);}
const refund=await buyer.raw(`/api/auctions/${c}/refund-request`,{method:'POST',body:{}});
check('non-winner requests dealer refund',refund.status===200&&refund.j?.refund?.amount===5000,refund);
if(refund.j?.refund?.holdId){const sent=await d.raw(`/api/dealer/auction-refunds/${refund.j.refund.holdId}/mark-refunded`,{method:'POST',body:{method:'mpesa',reference:'R'+suffix}});check('dealer records refund sent',sent.status===200&&sent.j?.refund?.status==='refunded',sent);}
const collected=await d.raw(`/api/auctions/${outcomeId}/collection`,{method:'POST',body:{status:'collected',reference:'TEST-COLLECTION'}});
check('dealer records collection after verified balance',collected.status===200&&q(`select collection_status from auction_outcomes where id='${outcomeId}'`)==='collected',collected);
const transferred=await d.raw(`/api/auctions/${outcomeId}/transfer`,{method:'POST',body:{status:'completed',reference:'TEST-TRANSFER'}});
check('dealer records completed ownership handover',transferred.status===200&&q(`select status from auction_outcomes where id='${outcomeId}'`)==='completed',transferred);
finish('manual-collection-http');
