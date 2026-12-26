// Authoritative capacity + marketing workflow certification, against the
// disposable stack, not provider advertising or real production records.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { Client, makeUser, q, uid, B, check } from './lib.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const ROOT=path.resolve(new URL('../..',import.meta.url).pathname);
const OUT=path.join(process.env.KAYARD_CI_OUT||path.join(ROOT,'ci/db-journeys/out'),'browser81');
fs.mkdirSync(OUT,{recursive:true});
const dealer=await makeUser({tag:'capacity81',role:'dealer',extra:{businessName:`Capacity ${uid()} Motors`,phone:'254711000'+Math.floor(100+Math.random()*899),location:'Nairobi',city:'Nairobi'}});
q(`update users set status='approved' where id='${dealer.id}'`);
q(`update dealers set approved=true,verified_at=now(),onboarding_complete=true where "user"='${dealer.id}'`);
const seed=(a,b)=>q(`insert into cars(title,brand,model,year,price,status,dealer_id,sold,images,created_at)
select 'Capacity fixture '||n,'Toyota','Prado',2020,1500000,'available','${dealer.id}',false,'[]'::jsonb,now()-(1001-n)*interval '1 second' from generate_series(${a},${b}) n`);
const requirePass=(ok,label,detail)=>{check(label,ok,detail);if(!ok)throw Error(label)};
seed(1,300);
const marketing='/api/dealer-platform/marketing';
const first=await dealer.raw(marketing,{method:'POST',body:{name:'Certification configured campaign',campaignType:'promotion',budget:12500}});
const cid=first.j?.data?.id;requirePass(first.status===201&&!!cid,'real marketing campaign record created',first.status);
const edit=await dealer.raw(marketing+'/'+cid,{method:'PUT',body:{status:'active',budget:15000}});
requirePass(edit.status===200,'campaign configuration updated without publishing an ad',edit.status);
const got=await dealer.raw(marketing);
requirePass(got.status===200&&got.j?.data?.metricsSource==='campaign_configuration_only'&&got.j?.data?.stats?.active===1&&got.j?.data?.stats?.budget===15000&&!('impressions' in got.j.data.stats),'marketing metrics are configuration-only; no fabricated delivery statistics',got.j?.data?.stats);
requirePass((await dealer.raw(marketing+'/'+cid,{method:'PUT',body:{budget:-1}})).status===400,'invalid campaign budget refused');
requirePass((await new Client().raw(marketing)).status===401,'anonymous campaign enumeration refused');
const outsider=await makeUser({tag:'capacity81other'});
requirePass((await outsider.raw(marketing+'/'+cid,{method:'PUT',body:{status:'paused'}})).status===403,'personal account cannot mutate campaign');
const port=5188,base='http://127.0.0.1:'+port;
const vite=spawn('npx',['vite','--port',String(port),'--host','127.0.0.1','--strictPort'],{cwd:ROOT,env:{...process.env,VITE_DEV_API_TARGET:B,VITE_API_URL:''},stdio:'ignore'});
let browser;
try{
 let up=false;for(let i=0;i<60;i++){try{if((await fetch(base)).ok){up=true;break}}catch{}await new Promise(r=>setTimeout(r,1000));}if(!up)throw Error('Vite did not become ready');
 browser=await chromium.launch();const ctx=await browser.newContext();await ctx.addCookies(Object.entries(dealer.jar).map(([name,value])=>({name,value,domain:'127.0.0.1',path:'/'})));
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const snap=async(name,width)=>{requirePass(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' no overflow '+width);await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:path.join(OUT,name+'-'+width+'.png'),fullPage:true});};
 for(const size of [300,1000]){
   if(size===1000)seed(301,1000);
   const api=await dealer.raw('/api/dealer-platform/inventory?page='+Math.ceil(size/100)+'&limit=100');
   requirePass(api.status===200&&api.j?.data?.pagination?.total===size&&api.j?.data?.items?.length===100,'real server inventory pagination at '+size,api.j?.data?.pagination);
   await p.setViewportSize({width:size===300?390:1440,height:900});await p.goto(base+'/?nav=dealer-dashboard&section=inventory');
   await p.getByTestId('inventory-count').filter({hasText:`Showing 1–25 of ${size} matching`}).waitFor({timeout:90000});
   requirePass(await p.getByTestId('inventory-row').count()===25,'25 rows rendered out of '+size);
   await p.getByTestId('bulk-select-all').check();
   requirePass((await p.getByTestId('bulk-count').innerText()).includes('25 selected'),'page 1 selection at '+size);
   await p.getByRole('navigation',{name:'Inventory pagination'}).getByRole('button',{name:'Next',exact:true}).click();
   await p.getByTestId('bulk-count').filter({hasText:'0 selected'}).waitFor({timeout:10000});
   await p.getByTestId('bulk-select-all').check();
   const nums=(await p.getByTestId('inventory-row-number').allTextContents()).map(x=>Number(x.replace(/[^0-9]/g,'')));
   requirePass(nums.length===25&&nums.every(Number.isSafeInteger),'page 2 listing references read');
   const expected=q(`select id from cars where dealer_id='${dealer.id}' and listing_number in (${nums.join(',')}) order by id`).split('\n').sort();
   if(size===1000){
     const pending=p.waitForRequest(r=>r.method()==='POST'&&r.url().includes('/dealer-platform/inventory/bulk'));
     await p.getByTestId('bulk-pause').click();const request=await pending;
     requirePass(JSON.stringify(request.postDataJSON().ids.sort())===JSON.stringify(expected),'sent only the visible page-two listing IDs');
     await p.getByTestId('bulk-report').filter({hasText:'25 listings paused'}).waitFor({timeout:60000});
     const actual=q(`select id from cars where dealer_id='${dealer.id}' and status='hidden' order by id`).split('\n').sort();
     requirePass(JSON.stringify(actual)===JSON.stringify(expected),'only the exact 25 page-two listings were paused in PostgreSQL');
   }
   await snap('inventory-'+size,size===300?390:1440);
 }
 for(const width of [320,390,768,1440]){
   await p.setViewportSize({width,height:900});await p.goto(base+'/?nav=dealer-dashboard&section=marketing');
   await p.getByText('Certification configured campaign',{exact:true}).waitFor({timeout:30000});
   await p.getByText('Advertising impressions, clicks, conversions and return on advertising spend are not available.',{exact:true}).waitFor();
   if(width===320){
     await p.getByLabel('New campaign name').fill('Browser recorded promotion');await p.getByRole('button',{name:'Create Campaign'}).click();
     await p.getByText('Browser recorded promotion',{exact:true}).waitFor({timeout:15000});
     requirePass(q(`select count(*) from marketing_campaigns where dealer='${dealer.id}' and name='Browser recorded promotion'`)==='1','browser create persists one actual campaign record');
   }
   await p.getByLabel('Search campaigns').fill('Certification configured campaign');
   await p.getByText('Certification configured campaign',{exact:true}).waitFor();
   await snap('marketing',width);
 }
 requirePass(errors.length===0,'no uncaught browser errors',errors);
}finally{await browser?.close();vite.kill('SIGTERM');}
