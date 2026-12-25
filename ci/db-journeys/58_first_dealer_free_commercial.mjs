// Fresh local dealer through the real registration and verification routes, no dealer-status SQL overrides.
// Email and Cloudinary delivery use the existing loopback test doubles, never live providers.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { B, Client, makeUser, q, uid, PW, listingForm, check, finish } from './lib.mjs';
const OUT = process.env.KAYARD_CI_OUT;
const mailLog = OUT + '/brevo-stub.log';
const hdr = () => ({ 'idempotency-key': crypto.randomUUID() });
const email = `first-free-${uid()}@example.test`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dealer = new Client();
const owner = await makeUser({ tag: 'freeowner', dbRole: 'superadmin' });
q(`update users set email='previous-'||id||'@example.test' where email='ci-owner@example.test' and id<>'${owner.id}'`);
q(`update users set email='ci-owner@example.test' where id='${owner.id}'`);
owner.csrf=null;
await owner.raw('/api/v1/auth/login',{method:'POST',body:{email:'ci-owner@example.test',password:PW}}); owner.csrf=null;
const policy = await owner.raw('/api/admin/settings/dealer-listing-policy');
check('canonical admin setting is FREE', policy.status === 200 && policy.j?.subscriptionRequired === false, policy.status);
const ready=await owner.raw('/api/admin/listing-readiness');
check('readiness uses exact safe non-mutating typed RPC arguments',ready.status===200 && ready.j?.ready===true,ready.j?.checks?.filter(c=>c.ok!==true)||ready.status);
const reg = await dealer.raw('/api/v1/auth/register', {
  method: 'POST', headers: hdr(), body: { name: 'First Free Dealer', email, password: PW, role: 'dealer', businessName: `Free Motors ${uid()}`, phone: '0712345678', location: 'Nairobi', city: 'Nairobi' }
});
check('registers without plan, fee or checkout payload', reg.status === 201, reg.status);
const id = q(`select id from users where email='${email}'`);
if (!id) finish('first dealer free commercial');
check('new dealership pending and not verified', q(`select status||'/'||email_verified::text from users where id='${id}'`) === 'pending/false');
let token;
for (let i = 0; i < 60 && !token; i++) {
  if (fs.existsSync(mailLog)) {
    const rows = fs.readFileSync(mailLog,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l));
    const message = rows.find(m => (m.to || []).some(a => a.email === email) && /verify/i.test(m.subject || ''));
    token = /verify-email\?token=([a-f0-9]{64})/.exec(message?.html || message?.text || '')?.[1];
  }
  if (!token) await sleep(250);
}
check('verification link captured from provider stub', Boolean(token));
if (!token) finish('first dealer free commercial');
const verify = await dealer.raw('/api/v1/auth/verify-email/' + token);
check('real verification endpoint activates verified email', verify.status === 200 && q(`select email_verified from users where id='${id}'`) === 't', verify.status);
const login = await dealer.raw('/api/v1/auth/login', {method:'POST',body:{email,password:PW}});
dealer.csrf=null; dealer.id=id; dealer.email=email;
check('verified dealer can sign in', login.status===200,login.status);
const app = await dealer.raw('/api/verification/submit',{method:'POST',headers:hdr(),body:{documents:{}}});
check('application submitted successfully with current optional paperwork setting', app.status >=200 && app.status<300,app.status);
const draft = await dealer.raw('/api/cars',{method:'POST',headers:hdr(),form:listingForm('Free pending private draft')});
const draftId=draft.j?.data?.id || draft.j?.car?.id;
check('pending dealer can save a private draft', draft.status === 201 && !!draftId && q(`select status from cars where id='${draftId}'`) === 'draft',draft.status);
if(draftId){
 const denied=await dealer.raw(`/api/dealer/cars/${draftId}/publish`,{method:'PATCH'});
 check('pending dealer cannot publish draft', denied.status>=400 && (await fetch(B+'/api/cars/'+draftId)).status===404,denied.status);
}
const ap=await owner.raw('/api/admin/users/'+id+'/approve-dealer',{method:'POST',body:{reason:'Disposable first dealer acceptance'}});
check('authorized owner approves through API, not SQL', ap.status>=200 && ap.status<300 && q(`select status from users where id='${id}'`)==='approved',ap.status);
await dealer.raw('/api/v1/auth/login',{method:'POST',body:{email,password:PW}}); dealer.csrf=null;
const ent=await dealer.raw('/api/subscriptions/usage-limits');
check('free usage endpoint reports unlimited listing without subscription', ent.status===200 && ent.j?.limits?.canCreateListing===true && ent.j?.entitlement?.unlimitedListings===true,ent.status);
const checkout=await dealer.raw('/api/subscriptions/upgrade',{method:'POST',headers:{'x-idempotency-key':crypto.randomUUID()},body:{planId:'not-a-real-plan',phone:'254711000000'}});
check('direct checkout is blocked in FREE before payment provider', checkout.status===409 && checkout.j?.code==='DEALER_CHECKOUT_DISABLED',checkout.status);
const ids=[];
for(let i=0;i<2;i++){
 const r=await dealer.raw('/api/cars',{method:'POST',headers:hdr(),form:listingForm('Free direct-sale vehicle '+i)});
 const cid=r.j?.data?.id || r.j?.car?.id;
 check('free dealer publishes vehicle '+(i+1)+' with photo',r.status===201 && !!cid && q(`select status from cars where id='${cid}'`)==='available',r.status);
 if(cid) ids.push(cid);
}
check('two distinct listings exist without a commercial subscription',ids.length===2 && ids[0]!==ids[1] && q(`select count(*) from dealer_subscriptions where dealer='${id}'`)==='0');
if(ids[0]){
 const cid=ids[0]; const edit=await dealer.raw('/api/cars/'+cid,{method:'PUT',body:{price:2600000}});
 check('free dealer edits listing', edit.status===200,edit.status);
 const pause=await dealer.raw('/api/dealer/cars/'+cid+'/pause',{method:'PATCH'});
 check('pause removes public listing',pause.status===200 && (await fetch(B+'/api/cars/'+cid)).status===404,pause.status);
 const rep=await dealer.raw('/api/dealer/cars/'+cid+'/publish',{method:'PATCH'});
 check('republish restores public listing without a plan',rep.status===200 && (await fetch(B+'/api/cars/'+cid)).status===200,rep.status);
 const buyer=await makeUser({tag:'firstfreebuyer'});
 const start=await buyer.raw('/api/chat',{method:'POST',body:{recipientId:id,carId:cid,message:'Is it available?'}});
 const chatId=start.j?.chat?.id || start.j?.data?.id || start.j?.id || start.j?.chatId;
 if(chatId){
 const sent=await buyer.raw('/api/chat/'+chatId+'/message',{method:'POST',headers:hdr(),body:{content:'Can I book a viewing?'}});
 check('buyer enquiry persists and creates a lead', sent.status>=200 && sent.status<300 && !!q(`select id from leads where source_reference='${chatId}' limit 1`), sent.status);
 const reply=await dealer.raw('/api/chat/'+chatId+'/message',{method:'POST',headers:hdr(),body:{content:'Yes, please contact us to arrange a viewing.'}});
 check('dealer can reply to buyer',reply.status>=200 && reply.status<300,reply.status);
 } else check('buyer can open enquiry',false,start.status);
}
const inv=await dealer.raw('/api/dealer-platform/inventory?limit=50');
check('approved dealer workspace inventory available',inv.status===200,inv.status);
check('public hero reads restored store', (await fetch(B+'/api/hero')).status===200);
check('commercial mode remains free', (await owner.raw('/api/admin/settings/dealer-listing-policy')).j?.subscriptionRequired===false);
finish('first dealer free commercial');
