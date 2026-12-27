import { chromium as pw } from 'playwright-core';
import chromium from '@sparticuz/chromium';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const browser = await pw.launch({ executablePath: await chromium.executablePath(),args: chromium.args,headless:true });
const user={id:'00000000-0000-4000-8000-000000000001',_id:'00000000-0000-4000-8000-000000000001',name:'James Dealer',businessName:'Demo Motors',email:'demo@example.invalid',role:'dealer',dealerApprovalStatus:'approved',dealerVerificationStatus:'approved',dealerCanPublish:true,status:'approved',accessState:'active',city:'Nairobi, Kenya'};
const assets=['kayard-land-cruiser-clean.png','kayard-mercedes-gle-clean.png','kayard-prado.png','kayard-red-mazda-cx5-landscaped-reference.png','kayard-land-cruiser.png'];
const cars=assets.map((image,i)=>({id:'00000000-0000-4000-8000-00000000000'+(i+2),make:['Toyota','Mercedes-Benz','Toyota','Mazda','Toyota'][i],model:['Land Cruiser','GLE','Prado','CX-5','Land Cruiser'][i],year:2022-i,price:6700000-i*900000,status:i===3?'draft':'published',views:500-i*70,images:[{url:'/hero/'+image,thumb:'/hero/'+image}],created_at:'2026-12-'+(25-i),fuel:'Diesel',transmission:'Automatic',city:'Nairobi'}));
const cc={approval:'approved',access:{owner:true},listings:{total:22,active:15,pendingApproval:1,draft:2,sold:3,hidden:0,reserved:1},leads:{totalLeads:35,newEnquiries:4,unansweredLeads:2,offersAwaitingDecision:1},pipeline:{new:4,contacted:3,negotiating:2,inspectionBooked:1,reserved:1},leadCounts:Object.fromEntries(cars.map(c=>[c.id,2])),period:{days:30,inventory:{added:4,addedPrevious:3},leads:{received:11,previousReceived:9},sales:{count:3,revenue:8500000,previousCount:2,previousRevenue:5000000,trend:[{start:'2026-11-27',end:'2026-12-03',sold:0,revenue:0},{start:'2026-12-04',end:'2026-12-10',sold:1,revenue:1800000},{start:'2026-12-11',end:'2026-12-17',sold:0,revenue:0},{start:'2026-12-18',end:'2026-12-26',sold:2,revenue:6700000}],recent:[{id:'sale1',title:'Toyota Prado',amount:1800000,releasedAt:'2026-12-09'}]},payouts:{amount:6700000,previousAmount:5000000,count:2}},financial:{releasedRevenue:{amount:8500000,count:3},escrowHeld:{amount:4500000,count:1},pendingPayout:{amount:1800000,count:1},completedPayout:{amount:6700000,count:2},refunds:{amount:0,count:0,openCount:0},platformFees:{amount:25000}},health:{published:15,inventoryQuality:{percent:93,of:15},listingPerformance:{percent:80,of:15},leadResponse:{percent:null,unavailableReason:'Lead response times are not recorded yet.'}},auctions:{active:1,upcoming:2,completed:3,validBids:12,live:[{id:'au1',title:'Toyota Land Cruiser',auctionEnd:'2026-12-30',validBids:12,highestValidBid:4500000}],upcomingList:[],outcomesRequiringAttention:0},team:{activeMembers:4,outstandingInvitations:1,expiredInvitations:0,changes:[],activity:[{id:'act1',message:'Vehicle listing updated',at:'2026-12-25'}]},attention:[],generatedAt:'2026-12-26T08:00:00Z'};
const legacy={overview:{totalViews:3251,revenue:{total:8500000},leads:{total:35,new:4,contacted:3,negotiating:2,inspectionBooked:1,reserved:1,sold:3,lost:2}},recentActivity:[{id:'activity1',type:'listing',message:'Vehicle listing updated',time:'Today'}],topPerformers:{vehicles:[]}};
let passes=0; let failures=0;
for(const [width,height,theme] of [[1536,1024,'light'],[1280,900,'light'],[1024,768,'light'],[768,1024,'light'],[390,844,'light'],[320,720,'light'],[1536,1024,'dark']]){
 const ctx=await browser.newContext({viewport:{width,height},colorScheme:theme});
 const page=await ctx.newPage(); const errors=[]; const consoleErrors=[]; const requests=[];
 page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(m.type()==='error') consoleErrors.push(m.text())});
 await page.addInitScript(({theme})=>{localStorage.setItem('kayard_session_hint','1');localStorage.setItem('kayard_theme_mode',theme);}, {theme});
 await page.route('**/api/**',async route=>{const url=new URL(route.request().url());const p=url.pathname;requests.push(p+url.search);let data=[];
 if(/auth\/(me|session|refresh)/.test(p)) data=user;
 else if(p.includes('command-centre')) {const days=Number(url.searchParams.get('days')||30); data=days===7?{...cc,period:{...cc.period,days:7,inventory:{added:1,addedPrevious:0},sales:{...cc.period.sales,count:2,trend:[cc.period.sales.trend.at(-1)]},payouts:{amount:6700000,previousAmount:0,count:2}}}:cc;}
 else if(p.includes('dealer-platform/dashboard')) data=legacy;
 else if(p.includes('my-listings')) data=cars;
 else if(p.includes('leads')) data={items:[],total:0,page:1,limit:10};
 else if(p.includes('csrf')) return route.fulfill({json:{success:true,csrfToken:'fixture-only'}});
 await route.fulfill({json:{success:true,data,user: p.includes('auth/') ? user : undefined}});
 });
 try{
 await page.goto('http://127.0.0.1:4173/?nav=dealer-dashboard',{waitUntil:'domcontentloaded'});
 await page.getByTestId('dealer-command-overview').waitFor({timeout:17000});
 await page.getByTestId('kpi-inventory-value').waitFor();
 await page.waitForTimeout(850);
 await page.screenshot({path:'../ui-evidence/dashboard-'+width+'-'+theme+'.png',fullPage:false});
 const sizes=await page.evaluate(()=>({body:document.documentElement.scrollWidth,width:innerWidth,sidebar:document.querySelector('[data-testid="dealer-sidebar"]')?.getBoundingClientRect().width,kpis:document.querySelector('[data-testid="kpi-row"]')?.getBoundingClientRect().y,health:document.querySelector('[data-testid="business-health"]')?.getBoundingClientRect().y,recent:document.querySelector('[data-testid="recent-activity"]')?.getBoundingClientRect().y,broken:[...document.images].filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.src),kpi:document.querySelector('[data-testid="kpi-inventory-value"]')?.textContent}));
 assert.equal(sizes.body,width,'page overflow');assert.equal(sizes.kpi,'22','fixture inventory value');assert.ok(sizes.health>sizes.kpis&&sizes.recent>sizes.health);assert.deepEqual(errors,[]);
 if(width===1536&&theme==='light'){
 await page.screenshot({path:'../ui-evidence/dashboard-full-desktop.png',fullPage:true});
 for(const id of ['leads','auctions','sales','inventory']){await page.locator('#dcc-tab-'+id).click();assert.equal(await page.locator('#dcc-tab-'+id).getAttribute('aria-selected'),'true');}
 await page.getByTestId('dealer-period').selectOption('7');await page.waitForTimeout(250);assert.ok(requests.some(x=>x.includes('command-centre')&&x.includes('days=7')));await page.getByTestId('dealer-period').selectOption('30');await page.waitForTimeout(250);
 await page.getByTestId('dealer-sidebar-toggle').click();await page.waitForTimeout(200); await page.screenshot({path:'../ui-evidence/desktop-collapsed.png'});await page.getByTestId('dealer-sidebar-toggle').click();
 await page.getByTestId('dealer-identity').locator('summary').click();await page.getByRole('menuitem',{name:'Team & Permissions'}).waitFor();await page.getByTestId('dealer-identity').locator('summary').click();
 await page.keyboard.press('Control+k');assert.equal(await page.locator('input[type=search]').evaluate(el=>el===document.activeElement),true);
 await page.getByTestId('qa-staff').click(); await page.locator('[data-dealer-section="team"]').waitFor();await page.getByTestId('dealer-section-back').click();
 await page.getByTestId('qa-leads').click(); await page.locator('[data-dealer-section="leads"]').waitFor();await page.getByTestId('dealer-section-back').click();
 await page.getByTestId('qa-add').click();await page.getByRole('form',{name:'Add vehicle'}).waitFor();await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByTestId('dealer-section-back').click();
 await page.getByTestId('qa-feature').click();await page.locator('[data-dealer-section="inventory"]').waitFor();await page.waitForTimeout(300);assert.equal(await page.getByTestId('vehicle-requests').getAttribute('open'),'');await page.getByTestId('dealer-section-back').click();
 const manage=page.getByRole('button',{name:'Manage Toyota Land Cruiser'}).first();await manage.click();await page.getByRole('form',{name:'Edit vehicle'}).waitFor();await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByTestId('dealer-section-back').click();
 assert.ok((await page.getByRole('link',{name:'View Toyota Land Cruiser'}).first().getAttribute('href')).startsWith('/cars/'));
 for(const [label,section] of [['Inventory','inventory'],['Auctions','auctions'],['Marketing','marketing'],['Leads','leads'],['Customers','customers'],['Reputation','reputation'],['Escrow','escrow'],['Payouts','banking'],['Finance','finance'],['Inspections','inspections'],['Team & Permissions','team'],['Reports & Analytics','analytics'],['Settings','settings']]){
   await page.getByTestId('dealer-sidebar').getByRole('button',{name:new RegExp('^'+label+'(?: |,|$)')}).click();await page.locator('[data-dealer-section="'+section+'"]').waitFor();console.log('NAV',label,section,'pass');
 }
 await page.getByTestId('dealer-sidebar').getByRole('button',{name:'Dashboard',exact:true}).click();await page.getByTestId('dealer-command-overview').waitFor();

 }
 if(width===390){await page.getByRole('button',{name:'Dealer menu',exact:true}).click();await page.getByTestId('dealer-sidebar').waitFor();await page.screenshot({path:'../ui-evidence/mobile-drawer.png'});await page.getByRole('button',{name:'Close dealer menu overlay'}).click({position:{x:380,y:50}}).catch(()=>page.keyboard.press('Escape'));}
 console.log('PASS',width,theme,JSON.stringify(sizes), 'page errors',errors,'console errors',consoleErrors);passes++;
 }catch(e){console.log('FAIL',width,theme,e.message,'requests',requests,'errors',errors);await page.screenshot({path:'../ui-evidence/fail-'+width+'-'+theme+'.png'}).catch(()=>{});failures++}
 await ctx.close();
}
await browser.close(); console.log('RESULT',passes,'pass',failures,'fail');if(failures)process.exitCode=1;
