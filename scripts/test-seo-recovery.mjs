import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startSEORecovery} from '../backend/services/seoRecovery.js';
test('recovery retries failed reconciliation and avoids overlapping ticks',async()=>{
 let calls=0,errors=0,release;
 const first=new Promise(resolve=>{release=resolve});
 const recovery=startSEORecovery({intervalMs:600000,onError:()=>errors++,reconcile:async()=>{calls++;if(calls===1){await first;throw Error('offline');}}});
 try {
  assert.equal(await recovery.tick(),false);
  release(); await new Promise(resolve=>setImmediate(resolve));
  assert.equal(errors,1);
  assert.equal(await recovery.tick(),true);
  assert.equal(calls,2);
 } finally { recovery.stop(); }
 assert.equal(await recovery.tick(),false);
});
