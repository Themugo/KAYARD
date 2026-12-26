// Disposable-only, real API and SQL verification of legacy Lead middleware/error contract.
import {Client,makeUser,q,check,finish,uid} from './lib.mjs';
const mk=async tag=>{const d=await makeUser({tag,role:'dealer',extra:{businessName:`Lead ${tag} ${uid()}`,phone:'254711000'+Math.floor(100+Math.random()*899),location:'Nairobi',city:'Nairobi'}});q(`update users set status='approved' where id='${d.id}'`);q(`update dealers set approved=true,verified_at=now(),onboarding_complete=true where "user"='${d.id}'`);return d;};
const owner=await mk('legacyowner'), foreign=await mk('legacyforeign'), buyer=await makeUser({tag:'legacybuyer'});
const lead=q(`insert into leads(dealer,buyer,source,stage) values ('${owner.id}','${buyer.id}','manual','new') returning id`).split('\n')[0];
const missing=crypto.randomUUID();
for(const tail of ['archive','hot']){
 const url='/api/leads/'+lead+'/'+tail;
 const anon=await new Client().raw(url,{method:'PUT',body:{}});
 check('anonymous '+tail+' denied',[401,403].includes(anon.status),anon.status);
 for(const actor of [owner,foreign,buyer]){
  const m=await actor.raw('/api/leads/'+missing+'/'+tail,{method:'PUT',body:{}});
  check('known missing UUID '+tail+' responds 404',m.status===404,m.status);
  const bad=await actor.raw('/api/leads/not-a-uuid/'+tail,{method:'PUT',body:{}});
  check('malformed UUID '+tail+' responds 400',bad.status===400,bad.status);
 }
 for(const actor of [foreign,buyer]){
  const r=await actor.raw(url,{method:'PUT',body:{}});
  check('outside tenant or buyer cannot '+tail,r.status===403,r.status);
 }
}
check('refused calls change neither lead flags nor revision',q(`select archived::text||'|'||is_hot::text||'|'||lead_revision from leads where id='${lead}'`)==='false|false|0');
const get=await owner.raw('/api/leads/'+lead);
check('owner real UUID lead detail is accessible',get.status===200&&get.j?.lead?.id===lead,get.status);
const otherGet=await foreign.raw('/api/leads/'+lead);
check('foreign account cannot read detail',otherGet.status===403,otherGet.status);
const hot=await owner.raw('/api/leads/'+lead+'/hot',{method:'PUT',body:{}});
check('owner can mark own lead hot via legacy endpoint',hot.status===200,hot.status);
const arch=await owner.raw('/api/leads/'+lead+'/archive',{method:'PUT',body:{}});
check('owner can archive own lead via legacy endpoint',arch.status===200,arch.status);
check('flags persisted, stage unchanged and revisions bumped',q(`select archived and is_hot and stage='new' and lead_revision>0 from leads where id='${lead}'`)==='t');
const timeline=await owner.raw('/api/leads/'+lead+'/timeline');
check('owner timeline is accessible with real UUID',timeline.status===200,timeline.status);
check('both changes retained in authoritative activity history',q(`select count(*) from lead_activities where lead='${lead}' and actor='${owner.id}' and type in ('lead_archived','lead_marked_hot')`)==='2');
finish('82_legacy_lead_status');
