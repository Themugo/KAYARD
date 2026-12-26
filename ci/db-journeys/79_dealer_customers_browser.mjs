// Actual authenticated browser journey against the disposable stack from 78.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { Client, q, PW, B } from './lib.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const ROOT=path.resolve(new URL('../..',import.meta.url).pathname),OUT=path.join(process.env.KAYARD_CI_OUT||path.join(ROOT,'ci/db-journeys/out'),'browser'),port=5187,base='http://127.0.0.1:'+port;
fs.mkdirSync(OUT,{recursive:true});
const dealerEmail=q("select email from users where email like 'la-%@example.test' and role='dealer' order by created_at desc limit 1");
const buyerEmail=q("select email from users where email like 'lbuyer-%@example.test' order by created_at desc limit 1");
if(!dealerEmail||!buyerEmail)throw Error('Missing dealer customer journey fixture');
const client=new Client(),r=await client.raw('/api/v1/auth/login',{method:'POST',body:{email:dealerEmail,password:PW}});
if(r.status!==200)throw Error('Dealer login failed: '+r.status);
const vite=spawn('npx',['vite','--port',String(port),'--host','127.0.0.1','--strictPort'],{cwd:ROOT,env:{...process.env,VITE_DEV_API_TARGET:B,VITE_API_URL:''},stdio:'ignore'});
let browser;
try {
  let up=false;for(let i=0;i<60;i++){try{if((await fetch(base)).ok){up=true;break}}catch{}await new Promise(resolve=>setTimeout(resolve,1000));}
  if(!up)throw Error('Vite did not become ready');
  browser=await chromium.launch();const ctx=await browser.newContext();
  await ctx.addCookies(Object.entries(client.jar).map(([name,value])=>({name,value,domain:'127.0.0.1',path:'/'})));
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const shot=async(name,width,fullPage=true)=>{
    if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))throw Error('Page overflow '+name+' '+width);
    await page.screenshot({path:path.join(OUT,'customers-'+name+'-'+width+'.png'),fullPage});console.log('PASS '+name+' '+width);
  };
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});await page.goto(base+'/?nav=dealer-dashboard&section=customers');
    await page.getByTestId('customers-centre').waitFor({timeout:30000});
    const directory=page.getByRole('region',{name:'Customer directory'});
    await directory.getByText('302 matching customers',{exact:true}).waitFor({timeout:15000});
    await directory.getByLabel('Search customers').fill(buyerEmail);await directory.getByRole('button',{name:'Search',exact:true}).click();
    await directory.getByText('1 matching customer',{exact:true}).waitFor({timeout:15000});
    const row=directory.getByRole('button').filter({hasText:buyerEmail});
    await row.waitFor();await shot('directory',width);await row.click();
    const profile=page.getByRole('region',{name:'Customer profile'});await profile.getByText('Customers direct fixture',{exact:true}).waitFor({timeout:15000});
    const close=await profile.getByRole('button',{name:'Close customer profile'}).boundingBox();
    if(!close||!(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('button')?.getAttribute('aria-label')==='Close customer profile',{x:close.x+close.width/2,y:close.y+close.height/2})))throw Error('Profile focus obscured '+width);
    await shot('profile-focus',width,false);
    await profile.getByText('Verified fixture review',{exact:true}).waitFor();
    await profile.getByRole('button',{name:'Open conversation',exact:true}).click();
    await profile.getByText('Is the Mazda still available?',{exact:true}).first().waitFor({timeout:15000});
    await page.evaluate(()=>window.scrollTo(0,0));await shot('profile-history',width);
    await profile.getByLabel('Activity type').selectOption('purchase');
    await profile.getByText('Customers direct fixture',{exact:true}).waitFor();
    if(await profile.getByText('Verified fixture review',{exact:true}).count())throw Error('History filter failed '+width);
    await page.evaluate(()=>window.scrollTo(0,0));await shot('purchase-history',width);
    await profile.getByRole('button',{name:'Close customer profile'}).click();
  }
  if(errors.length)throw Error('Browser page errors: '+errors.join('; '));
  console.log('PASS 16 authentic customer directory/profile screenshots including focused detail, no overflow or page errors');
}finally{await browser?.close();vite.kill('SIGTERM');}
