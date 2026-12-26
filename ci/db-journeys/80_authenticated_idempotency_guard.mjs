// Real HTTP regression for the anonymous escrow dispute 409 in PR #331.
// No production connectivity; independent disposable fixtures.
import { Client, makeUser, q, check, finish } from './lib.mjs';
const id=crypto.randomUUID(), denied=s=>[401,403].includes(s);
const paths=[`/api/escrow/${id}/dispute`,`/api/v1/escrow/${id}/dispute`,`/api/bids/${id}/bid`,`/api/v1/bids/${id}/bid`];
const count=()=>q("select count(*) from idempotency_audit_logs where operation_type='escrow_dispute'");
await new Promise(r=>setTimeout(r,200));
const before=count();
const probes=await Promise.all(paths.flatMap(url=>Array.from({length:4},(_,i)=>new Client().raw(url,{method:'POST',body:{reason:'Certification fixture',amount:100000},headers:i%2?{'x-idempotency-key':'same-anonymous-key'}:{}}))));
check('16 concurrent anonymous dispute/bid requests on legacy and v1 APIs refused with and without keys',probes.every(r=>denied(r.status)),probes.map(r=>r.status));
await new Promise(r=>setTimeout(r,200));
check('anonymous disputes do not create replay audit rows',count()===before);
const buyer=await makeUser({tag:'replayguard'});
for(const base of ['/api/escrow','/api/v1/escrow']){
  for(const reason of [null,[],42,' ']){
    const r=await buyer.raw(`${base}/${id}/dispute`,{method:'POST',body:{reason}});
    check(`authenticated malformed dispute reason at ${base} is 400`,r.status===400,r.status);
  }
  const r=await buyer.raw(`${base}/${id}/dispute`,{method:'POST',body:{reason:'Valid fixture dispute'}});
  check(`authenticated valid dispute against nonexistent escrow at ${base} is 404`,r.status===404,r.status);
}
finish('80_authenticated_idempotency_guard');
