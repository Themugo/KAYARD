// Real authenticated browser regression using the enquiry created by journey 23.
// Runs only on the disposable loopback stack guarded by lib.mjs and run.sh.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { Client, q, PW, B } from './lib.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const ROOT=path.resolve(new URL('../..',import.meta.url).pathname),OUT=path.join(process.env.KAYARD_CI_OUT||path.join(ROOT,'ci/db-journeys/out'),'browser'),port=5186,base=`http://127.0.0.1:${port}`;
fs.mkdirSync(OUT,{recursive:true});
const dealerEmail=q("select email from users where email like 'la-%@example.test' and role='dealer' limit 1");
if(!dealerEmail)throw Error('No real enquiry fixture dealer');
const dealer=new Client(),login=await dealer.raw('/api/v1/auth/login',{method:'POST',body:{email:dealerEmail,password:PW}});
if(login.status!==200)throw Error('Fixture login failed '+login.status);
const vite=spawn('npx',['vite','--port',String(port),'--host','127.0.0.1','--strictPort'],{cwd:ROOT,env:{...process.env,VITE_DEV_API_TARGET:B,VITE_API_URL:''},stdio:'ignore'});let browser;
try{
 let up=false;for(let i=0;i<60;i++){try{if((await fetch(base)).ok){up=true;break}}catch{} await new Promise(r=>setTimeout(r,1000))}if(!up)throw Error('Vite never ready');
 browser=await chromium.launch();const ctx=await browser.newContext();await ctx.addCookies(Object.entries(dealer.jar).map(([name,value])=>({name,value,domain:'127.0.0.1',path:'/'})));const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 const shot=async(name,width)=>{if(!await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))throw Error('overflow '+name+' '+width);await p.screenshot({path:path.join(OUT,`${name}-${width}.png`),fullPage:true}); console.log('PASS '+name+' '+width)};
 for(const width of [320,390,768,1440]){
  await p.setViewportSize({width,height:900});await p.goto(base+'/?nav=dealer-dashboard&section=leads');await p.getByTestId('leads-centre').waitFor({timeout:30000});const row=p.getByRole('button',{name:/Launch A Mazda/}).first();await row.waitFor({timeout:20000});if(width===320){const dates=await p.locator('input[type=date]').evaluateAll(xs=>xs.map(x=>x.getBoundingClientRect().width));if(dates.some(x=>x<200))throw Error('date controls too narrow '+dates)}await shot('populated-list',width);await row.click();const detail=p.getByRole('region',{name:'Lead details'});await detail.waitFor();await p.waitForTimeout(250);const closeBox=await detail.getByRole('button',{name:'Close lead details'}).boundingBox();if(!closeBox||!await p.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('button')?.getAttribute('aria-label')==='Close lead details',{x:closeBox.x+closeBox.width/2,y:closeBox.y+closeBox.height/2}))throw Error('Lead heading/close obscured '+width);await p.screenshot({path:path.join(OUT,`detail-focus-viewport-${width}.png`)});await detail.getByText('Launch A Mazda',{exact:true}).waitFor();await detail.getByRole('button',{name:'Reply to enquiry'}).click();await p.getByText('Is the Mazda still available?',{exact:true}).first().waitFor({timeout:15000});if(width<=390){const box=await detail.locator('textarea').boundingBox();if(!box||box.width<210)throw Error('reply composer too narrow '+width+' '+box?.width)}await p.evaluate(()=>window.scrollTo(0,0));await shot('populated-detail-conversation',width);await detail.getByRole('button',{name:'Close lead details'}).click();await p.getByRole('tab',{name:'Sales pipeline'}).click();await p.getByRole('button',{name:/Launch A Mazda/}).first().waitFor();await shot('populated-pipeline',width);
 }
 if(errors.length)throw Error('Browser errors: '+errors.join('; '));console.log('PASS 12 real browser populated Leads screenshots, no overflow or uncaught errors');
}finally{await browser?.close();vite.kill('SIGTERM');}
