import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
test('production proxies require canonical production hostname',()=>{
 const config=read('vercel.json');
 const external=config.rewrites.filter(r=>/^https?:/.test(r.destination));
 assert.ok(external.length>=3);
 for(const r of external) assert.deepEqual(r.has,[{type:'host',value:'www.kayard.co.ke'}]);
 assert.ok(config.headers.some(h=>h.missing?.some(m=>m.type==='host'&&m.value==='www.kayard.co.ke')&&h.headers.some(x=>x.key==='Content-Security-Policy'&&x.value.includes("connect-src 'self'"))));
});
test('retired staging configuration has no external proxy or embedded environment',()=>{
 const config=read('vercel-staging.json');
 assert.ok(config.rewrites.every(r=>!/^https?:/.test(r.destination)));
 assert.equal(config.env,undefined);
 assert.ok(config.headers.some(h=>h.headers.some(x=>x.key==='X-Robots-Tag'&&x.value.includes('noindex'))));
});
