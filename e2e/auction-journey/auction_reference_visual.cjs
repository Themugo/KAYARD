// Real Chromium / real application shell, deterministic test-only HTTP fixtures.
// Routes all remote requests to abort (no production data or writes).
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5177';
const OUT = 'auction-visual-evidence';
const widths = [320,360,375,390,430,600,768,1024,1280,1440,1920];
const start = new Date(Date.now()+4*3600000).toISOString();
const end = new Date(Date.now()+6*3600000).toISOString();
const past = new Date(Date.now()-3600000).toISOString();
const photos = ['/hero/kayard-red-mazda-cx5-landscaped-reference.png','/hero/kayard-land-cruiser-mobile.webp','/hero/kayard-mercedes-gle-mobile.webp'];
const car = (i, status) => ({ id:'fixture-'+i, carId:'fixture-'+i,status, startingBid:2000000,highestBid:2300000,startTime:status==='draft'?start:past,endTime:status==='ended'?past:end,bidIncrement:10000,bidCount:status==='draft'?0:2,allowBid:status==='active',allowBuy:false,car:{title:['Mazda CX-5','Toyota Land Cruiser','Mercedes-Benz GLE'][i],year:2020,images:[photos[i]],fuel:'Petrol',transmission:'Automatic',location:'Nairobi',is_verified_dealer:true}});
const data = {live:[car(0,'active')],draft:[car(1,'draft')],ended:[car(2,'ended')]};
const json = (r,b,s=200) => r.fulfill({status:s,contentType:'application/json',body:JSON.stringify(b)});
(async () => {
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({headless:true});
  const results=[];
  try {
    for(const theme of ['light','dark']) for(const width of widths) {
      const ctx=await browser.newContext({viewport:{width,height:width<600?844:1000},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'});
      await ctx.addInitScript(theme=>localStorage.setItem("kayard_theme_preference",theme),theme);
      const page=await ctx.newPage();
      let emptyLive=false;
      const errors=[];
      page.on('pageerror', e=>errors.push(e.message));
      await page.route('**/*', async r => {
        const u=new URL(r.request().url());
        if(u.pathname==='/api/auctions') {
          const status=u.searchParams.get('status');
          const auctions=emptyLive && status==='live'?[]:data[status]||[];
          return json(r,{success:true,auctions,pagination:{page:1,limit:100,total:auctions.length,pages:1}});
        }
        if(u.pathname.startsWith('/api/')) {
          if(u.pathname.endsWith('/auth/me')) return json(r,{success:false},401);
          if(u.pathname.includes('/csrf')) return json(r,{success:true,csrfToken:'x'.repeat(40)});
          if(u.pathname.includes('preferences')) return json(r,{theme});
          return json(r,{success:true,data:[],favorites:[],pagination:{page:1,limit:24,total:0,pages:1}});
        }
        if(u.origin===new URL(BASE).origin) return r.continue();
        return r.abort('blockedbyclient');
      });
      const result={theme,width,errors};
      try {
        await page.goto(BASE+'/?nav=discovery&auctionTab=all',{waitUntil:'domcontentloaded'});
        await page.locator('.auction-card').first().waitFor({timeout:30000});
        if (width >= 768) await page.locator('.auction-new-hero-visual img').evaluate(im=>im.decode());
        await page.locator('.auction-card-media img').evaluateAll(images=>Promise.all(images.map(im=>im.decode())));
        await page.evaluate(()=>document.fonts.ready);
        result.measurements=await page.evaluate(()=>{
          const hero=document.querySelector('.auction-new-hero'), img=hero.querySelector('img'), copy=hero.querySelector('.auction-new-hero-copy'), cta=hero.querySelector('.auction-hero-cta');
          const rect=e=>{const {x,y,width,height}=e.getBoundingClientRect();return{x,y,width,height}};
          return {scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,theme:document.documentElement.dataset.theme,hero:rect(hero),image:rect(img),copy:rect(copy),cta:rect(cta),fit:getComputedStyle(img).objectFit,clip:getComputedStyle(hero.querySelector('.auction-new-hero-visual'),'::before').clipPath,cards:document.querySelectorAll('.auction-card').length,naturalWidth:img.naturalWidth, records:[...document.querySelectorAll('.auction-record-card')].map(rect), photoFrames:[...document.querySelectorAll('.auction-card-media')].map(e=>({...rect(e),fit:getComputedStyle(e.querySelector('img')).objectFit})), toolbar:[...document.querySelector('.auction-discovery-toolbar').children].map(rect), oldControls:!!document.querySelector('.auction-new-tabs,.auction-new-journey,.auction-discovery-aside')};
        });
        const m=result.measurements;
        assert.equal(m.cards,3,'three fixture cards displayed');
        assert.ok(m.scrollWidth<=width+1,'no document overflow');
        assert.equal(m.records.length,4,'four record cards');
        assert.equal(m.oldControls,false,'no legacy journey or scroller');
        assert.equal(new Set(m.records.map(r=>Math.round(r.y))).size,width<=1000?2:1,'responsive status grid');
        assert.equal(new Set(m.toolbar.map(r=>Math.round(r.y))).size,width<=1000?3:1,'responsive toolbar');
        for(const item of m.photoFrames) { assert.ok(Math.abs(item.width-item.height)<=1,'square photo'); assert.equal(item.fit,'contain','uncropped photo'); }
        if(width>=768) {assert.ok(['cover','contain'].includes(m.fit)); assert.ok(m.naturalWidth>0,'photo loaded');} else {assert.equal(m.image.width,0,'compact text-only mobile hero');}
        assert.ok(m.cta.x>=m.hero.x-1 && m.cta.x+m.cta.width<=m.hero.x+m.hero.width+1 && m.cta.y+m.cta.height<=m.hero.y+m.hero.height+1,'CTA inside hero');
        if(width>=1024) {assert.ok(m.image.width>=m.hero.width*.4,'desktop balanced photo surface'); assert.notEqual(m.clip,'none','structural diagonal');}
        assert.equal(m.theme,theme,'correct theme rendered');
        const group=page.getByRole('group',{name:'Auction status'});
        await group.getByRole('button',{name:'Upcoming 1'}).click();
        await page.getByRole('heading',{name:'Upcoming auctions'}).waitFor();
        assert.equal(await page.locator('.auction-record-listing').count(),1);
        await group.getByRole('button',{name:'Completed 1'}).click();
        await page.getByRole('heading',{name:'Completed auctions'}).waitFor();
        await group.getByRole('button',{name:/Saved/}).click();
        await page.getByRole('button',{name:'Sign in to continue'}).waitFor();
        await page.getByRole('button',{name:'All auctions'}).click();
        await page.getByRole('textbox',{name:/Search auctions/}).fill('Mazda');
        assert.equal(await page.locator('.auction-record-listing').count(),1);
        await page.getByRole('textbox',{name:/Search auctions/}).fill('');
        await page.getByRole('button',{name:'Filters'}).click();
        await page.getByLabel('Minimum bid (KES)').waitFor();
        await page.getByRole('button',{name:'Filters'}).click();
        await page.screenshot({path:OUT+'/'+theme+'-'+width+'-populated.png',fullPage:true,animations:'disabled'});
        emptyLive=true;
        await group.getByRole('button',{name:'Live now 1'}).click();
        await page.getByRole('button',{name:'Refresh'}).click();
        await page.getByText('No live auctions right now.',{exact:true}).first().waitFor();
        await page.getByRole('button',{name:'View upcoming auctions'}).waitFor();
        await page.screenshot({path:OUT+'/'+theme+'-'+width+'-empty.png',fullPage:true,animations:'disabled'});
        await page.getByRole('button',{name:'View upcoming auctions'}).click();
        await page.getByRole('heading',{name:'Upcoming auctions'}).waitFor();
        assert.equal(await page.locator('.auction-record-listing').count(),1);
        await page.screenshot({path:OUT+'/'+theme+'-'+width+'-upcoming.png',fullPage:true,animations:'disabled'});
        assert.deepEqual(errors,[]);
        result.status='PASS';
      } catch(e) {result.status='FAIL';result.failure=String(e);}
      await page.screenshot({path:OUT+'/'+theme+'-'+width+'.png',fullPage:true,animations:'disabled'}).catch(e=>{result.screenshotError=String(e)});
      results.push(result);
      console.log(JSON.stringify(result));
      await ctx.close();
    }
  } finally {await browser.close();fs.writeFileSync(OUT+'/measurements.json',JSON.stringify({fixture:'Synthetic auction records for isolated browser test, repository images, no production data',results},null,2));}
  assert.ok(results.every(r=>r.status==='PASS'),'one or more viewport audits failed');
})().catch(e=>{console.error(e);process.exitCode=1});
