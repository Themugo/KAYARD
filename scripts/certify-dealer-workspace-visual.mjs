// Visual/interaction certification of the built dealer workspace against deterministic HTTP fixtures.
// This is NOT live API, database, payments or production certification.
// Run: npm run build && node scripts/certify-dealer-workspace-visual.mjs
// Playwright is available from e2e/node_modules (npm ci --prefix e2e). Optional CHROMIUM_PATH overrides its browser.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || '../e2e/node_modules/playwright');
const launch = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--single-process'] } : {};
const root = path.resolve('dist');
const origin = 'https://dealer-audit.test';
const out = process.env.AUDIT_SCREENSHOTS || '/tmp/kayard-dealer-visual-audit';
fs.mkdirSync(out, { recursive: true });
assert.ok(fs.existsSync(path.join(root, 'index.html')), 'Build dist before the visual audit.');
const actor = { id: '11111111-1111-4111-8111-111111111111', name: 'Demo Dealer Owner', businessName: 'Example Motors Ltd', role: 'dealer', status: 'approved', dealerApprovalStatus: 'approved', dealerVerificationStatus: 'approved', email: 'dealer@example.test', emailVerified: true, accessState: 'active', city: 'Nairobi', dealerCanPublish: true };
const vehicles = [
  ['Toyota','Prado',2008,500000,'kayard-prado.png'],['Mercedes-Benz','GLE',2016,500000,'kayard-mercedes-gle-clean.png'],['Mazda','CX-5',2012,320000,'kayard-red-mazda-cx5-landscaped-reference.png'],['Toyota','Land Cruiser',2009,320000,'kayard-land-cruiser-clean.png'],['Toyota','Prado TX',2012,1250000,'kayard-prado.png']
].map(([brand,model,year,price,photo],i)=>({ id:`22222222-2222-4222-8222-22222222222${i}`, brand, model, year, price, title:`${brand} ${model}`, status:'available', listingNumber:i+1, city:'Nairobi', fuel:'Petrol', views:4-i, leads:0, images:[{url:'/hero/'+photo}], createdAt:`2026-12-2${5-i}T08:00:00Z` }));
const stats = { total:0,open:0,completed:0,new:0,contacted:0,negotiating:0,test_drive:0,inspectionBooked:0,reserved:0,escrow_started:0,sold:0,lost:0 };
const cc = days=>({ approval:'approved', access:{owner:true,inventory:true,leads:true,revenue:true,team:true,auctions:true,finance:true}, listings:{total:5,active:5,pendingApproval:0,draft:0,sold:0,hidden:0,reserved:0}, leads:{totalLeads:0,activeLeads:0,newEnquiries:0,unansweredLeads:0,offersAwaitingDecision:0}, pipeline:stats, leadCounts:{}, financial:{releasedRevenue:{amount:0,count:0},escrowHeld:{amount:0,count:0,gross:0},pendingPayout:{amount:0,count:0,notRequested:{count:0},inProgress:{count:0},failed:{count:0}},completedPayout:{amount:0,count:0},refunds:{amount:0,count:0,openCount:0},platformFees:{amount:0},pendingSettlement:{amount:0,offerSettlements:{count:0},auctionOutcomes:{count:0}}}, auctions:{active:0,upcoming:0,completed:0,validBids:0,live:[],upcomingList:[],outcomesRequiringAttention:0}, team:{activeMembers:1,outstandingInvitations:0,expiredInvitations:0,invitations:[],changes:[],activity:[]}, health:{published:5,inventoryQuality:{percent:100,of:5},listingPerformance:{percent:80,of:5},leadResponse:{percent:null,unavailableReason:'Lead response times are not recorded yet.'}},period:{days,inventory:{added:5,addedPrevious:0},leads:{received:0,previousReceived:0},sales:{count:0,revenue:0,previousCount:0,previousRevenue:0,trend:[],recent:[]},payouts:{amount:0,previousAmount:0,count:0}},attention:[],unavailable:[]});
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.ico':'image/x-icon'};
let checks=0; const failures=[];
const data = (x)=>({success:true,data:x});
async function run(width,height,theme,pending=false) {
  const browser=await chromium.launch(launch);
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',isMobile:width<700,hasTouch:width<700});
  await context.addInitScript(t=>{try{localStorage.setItem('kayard_theme_preference',t);localStorage.setItem('kayard_session_hint','1')}catch{}},theme);
  const page=await context.newPage(); const errors=[]; const calls=[]; let campaigns=[{id:'campaign-1',name:'Example promotion',campaignType:'promotion',status:'draft',budget:0}];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*', async route=>{
    const url=new URL(route.request().url()); if(url.origin!==origin)return route.abort();
    const p=url.pathname, method=route.request().method(), reply=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    if(p.startsWith('/api/')){
      calls.push([method,p]);
      if(p.endsWith('/auth/me'))return reply({success:true,user:pending?{...actor,status:'pending',dealerApprovalStatus:'pending',dealerVerificationStatus:'submitted',dealerCanPublish:false}:actor});
      if(p.endsWith('/auth/csrf'))return reply({success:true,csrfToken:'x'.repeat(48)});
      if(p.endsWith('/dealer-platform/command-centre'))return reply(data(pending?{approval:'pending',onboarding:{status:'pending_review'},listings:{total:1,active:0,pendingApproval:0,draft:1,sold:0,hidden:0,reserved:0},attention:[]}:cc(Number(url.searchParams.get('days')||30))));
      if(p.endsWith('/dealer-platform/dashboard'))return pending?reply({success:false},403):reply(data({overview:{totalListings:5,totalViews:10,leads:stats,revenue:{total:0}}}));
      if(p.endsWith('/cars/my-listings'))return reply(data(pending?[{...vehicles[0],status:'draft'}]:vehicles));
      if(p.endsWith('/dealer-platform/leads'))return reply(data({items:[],stats,sources:[],assignees:[],pagination:{page:1,limit:20,total:0,pages:0}}));
      if(p.endsWith('/dealer-platform/customers'))return reply(data({items:[],pagination:{page:1,limit:20,total:0,pages:0},stats:{total:0,repeat:0,newThisMonth:0,completedPurchases:0,unknownFirstPurchaseDates:0,lifetimeValue:0},coverage:{releasedEscrows:0,marketplacePurchases:0,completedAuctions:0}}));
      if(p.endsWith('/dealer-platform/reputation'))return reply(data({overall:{rating:null,totalReviews:0,verifiedReviews:0},distribution:[5,4,3,2,1].map(stars=>({stars,count:0})),trends:[],recentReviews:[],pagination:{page:1,limit:20,total:0,pages:0},moderation:{pending:0,rejected:0}}));
      if(p.endsWith('/dealer-platform/marketing'))return reply(data({items:campaigns}));
      if(p.endsWith('/dealer-platform/marketing/campaign-1')&&method==='PUT'){campaigns=campaigns.map(c=>({...c,...route.request().postDataJSON()}));return reply(data(campaigns[0]));}
      if(/dealer-platform\/(auctions|inspections|finance|vehicle-requests|team)$/.test(p))return reply(data({items:[],stats:{}}));
      if(p.endsWith('/dealer-platform/team/roles'))return reply(data({roles:[],permissions:[]}));
      if(p.endsWith('/dealer-platform/team/employment-events'))return reply(data({events:[]}));
      if(p.endsWith('/dealer-platform/analytics'))return reply(data({overview:{totalRevenue:0,totalSales:0,totalViews:10},performance:{avgDealSize:0},topVehicles:[]}));
      if(p.includes('/dealer-platform/profile/'))return reply(data({businessName:actor.businessName,location:'Nairobi',bio:'Example dealership',phone:'',publiclyVisible:!pending}));
      if(p.endsWith('/communications/preferences'))return reply(data({emailTransactional:true,smsTransactional:true,whatsappTransactional:false,emailMarketing:false,smsMarketing:false,whatsappMarketing:false,timezone:'Africa/Nairobi'}));
      if(p.endsWith('/subscriptions/my-subscription'))return reply({success:true,entitlement:{status:'none',subscriptionRequired:false,checkoutEnabled:false,unlimitedListings:true}});
      if(p.endsWith('/dealer/settlement'))return reply({success:true,settlement:{paymentDetails:{},configured:false}});
      if(p.endsWith('/wallet/dealer-account'))return reply({success:true,account:null});
      if(p.endsWith('/escrow/my'))return reply(data([]));
      if(p.includes('/notifications'))return reply({success:true,notifications:[],unreadCount:0});
      // No external calls or real mutations; unmodelled endpoints fail visibly.
      return reply({success:false,message:'Not modelled in visual fixture'},404);
    }
    const candidate=path.resolve(root,'.'+p);
    if(candidate.startsWith(root+path.sep)&&fs.existsSync(candidate)&&fs.statSync(candidate).isFile())return route.fulfill({path:candidate,contentType:mime[path.extname(candidate)]||'application/octet-stream'});
    if(!path.extname(p))return route.fulfill({path:path.join(root,'index.html'),contentType:'text/html'});
    return route.fulfill({status:404,body:'not found'});
  });
  const check=async(label, action)=>{
    try {await action(); const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert.equal(overflow,false,'horizontal page overflow');assert.deepEqual(errors,[],'browser runtime errors');checks++;console.log('PASS',width,theme,label);}
    catch(e){failures.push({width,theme,label,message:e.message});console.log('FAIL',width,theme,label,e.message);}
  };
  await page.goto(origin+'/?nav=dealer-dashboard'+(pending?'&section=escrow':''));
  await page.getByTestId('dealer-command-overview').waitFor({timeout:15000});
  await page.getByTestId('kpi-inventory-value').waitFor({timeout:15000});
  await check(pending?'pending restricted overview':'overview',async()=>{
    assert.equal(await page.getByTestId('dealer-command-overview').count(),1);
    assert.equal(await page.locator('.dcc-legacy-fallback').count(),0);
    assert.equal(await page.getByTestId('kpi-inventory-value').innerText(),pending?'1':'5');
    if(pending){assert.equal(await page.getByTestId('qa-feature').count(),0);assert.ok(!calls.some(c=>c[1].endsWith('/escrow/my')));}
    else {
      assert.equal(await page.getByTestId('fin-revenue').count(),1);
      await page.getByRole('tab',{name:'Recent Inventory'}).waitFor();
      if(theme==='dark') {
        const chip=await page.getByTestId('dealer-verified-chip').evaluate(el=>{const s=getComputedStyle(el);return [s.color,s.backgroundColor]});
        assert.deepEqual(chip,['rgb(6, 63, 66)','rgb(189, 238, 229)'],'verified label must remain readable on the dark banner');
      }
    }
  });
  await page.evaluate(async()=>{const images=[...document.images];images.forEach(i=>i.loading='eager');await Promise.race([Promise.allSettled(images.map(i=>i.decode())),new Promise(r=>setTimeout(r,3500))]);});
  await page.screenshot({path:path.join(out,`overview-${width}-${theme}${pending?'-pending':''}.png`),fullPage:true});
  if(pending){await browser.close();return;}
  const menu=page.getByRole('navigation',{name:'Dealer workspace'});
  async function open(label,id){
    if(width<1024)await page.getByRole('button',{name:'Dealer menu',exact:true}).click();
    await menu.getByRole('button',{name:label,exact:true}).click();
    await page.locator(`[data-dealer-section="${id}"]`).waitFor();
  }
  for(const [label,id,ready] of [
    ['Inventory','inventory','Toyota Prado'],['Auctions','auctions','No auctions found for this dealership.'],['Marketing','marketing','Example promotion'],
    ['Leads','leads','No leads match these filters.'],['Customers','customers','Customer directory'],['Reputation','reputation','Average rating'],
    ['Escrow','escrow','You have no escrow deals yet.'],['Payouts','banking','Bank name'],['Finance','finance','No finance applications found for this dealership.'],
    ['Inspections','inspections','No inspection orders found for this dealership.'],['Team & Permissions','team','How team access works'],
    ['Reports & Analytics','analytics','Total Views'],['Settings','settings','Dealership profile']
  ]) await check(label, async()=>{
    // Get the nav item by accessible name prefix, because inventory/lead badges add text.
    if(width<1024)await page.getByRole('button',{name:'Dealer menu',exact:true}).click();
    await menu.getByRole('button',{name:new RegExp('^'+label.replace(/[.*+?^$${}()|[\]\\]/g,'\\$&')+'(?:$| )')}).click();
    await page.locator(`[data-dealer-section="${id}"]`).waitFor();
    await page.locator(`[data-dealer-section="${id}"]`).getByText(ready,{exact:false}).first().waitFor({timeout:6000});
    if(id==='marketing'){
      await page.getByRole('button',{name:'Edit campaign Example promotion'}).click();
      await page.getByLabel('Campaign name',{exact:true}).fill('Edited promotion');
      await page.getByRole('button',{name:'Save changes',exact:true}).click();
      await page.getByText('Edited promotion',{exact:true}).waitFor();
    }
    if(id==='settings'){
      await page.getByRole('tab',{name:'Notifications',exact:true}).click();
      await page.getByRole('form',{name:'Notification settings'}).waitFor();
      await page.getByRole('tab',{name:'Plan & limits',exact:true}).click();
      await page.getByText('Listing is free',{exact:true}).waitFor();
      assert.equal(await page.getByText('Choose or upgrade your package',{exact:true}).count(),0);
    }
    if(width===390 || width===1536)await page.screenshot({path:path.join(out,`${id}-${width}-${theme}.png`),fullPage:true});
  });
  await browser.close();
}
await run(1536,1024,'light');await run(390,844,'light');await run(1536,1024,'dark');await run(320,768,'light',true);
console.log(JSON.stringify({checks,failures},null,2));
process.exitCode=failures.length?1:0;
