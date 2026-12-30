// Real application and Chromium, deterministic fixture data. No production network, writes or secrets.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5177';
const PHASE = process.env.PHASE || 'after';
const OUT = process.env.EVIDENCE_DIR || 'design-visual-evidence';
const ROOT = process.env.FIXTURE_ROOT || process.cwd();
const widths = [320,360,375,390,430,600,768,1024,1280,1366,1440,1536,1920];
const HOME_ONLY = process.env.HERO_BALANCE_HOME_ONLY === '1';
const source = 'https://res.cloudinary.com/kayard/image/upload/phase1-fixture/';
const photos = {
  'landscape.png':'public/hero/kayard-red-mazda-cx5-landscaped-reference.png',
  'portrait.png':process.env.FIXTURE_PORTRAIT || 'scripts/fixtures/hero/portrait-plain.svg',
  'panorama.png':process.env.FIXTURE_PANORAMA || 'scripts/fixtures/hero/sedan-21x9.svg',
  'toyota.webp':'public/hero/kayard-land-cruiser-mobile.webp',
};
const id = i => '00000000-0000-4000-8000-'+String(i+1).padStart(12,'0');
const cars = [
  ['Mazda','CX-5','landscape.png',2450000,true],
  ['Toyota','Land Cruiser','portrait.png',3950000,true],
  ['Volkswagen','Golf','panorama.png',1250000,true],
  ['Toyota','Prado','toyota.webp',4350000,false],
].map(([brand,model,photo,price,featured],i)=>({id:id(i),title:brand+' '+model,brand,model,year:2020-i,price,mileage:50000+i*10000,fuel:'Petrol',transmission:'Automatic',body_type:'SUV',condition:'Used',location_city:'Nairobi',status:'available',is_promoted:featured,featured,images:[{url:source+photo}],dealer:{id:id(8),name:'Fixture seller',businessName:'Fixture Motors',role:'dealer'},description:'Test fixture listing — not live inventory'}));
const now = Date.now(), past = new Date(now-3600000).toISOString(), start = new Date(now+7200000).toISOString(), end = new Date(now+14400000).toISOString();
const lot=(i,status)=>({id:id(i),carId:id(i),status,startingBid:cars[i].price,highestBid:cars[i].price+10000,startTime:status==='draft'?start:past,endTime:status==='ended'?past:end,bidIncrement:10000,bidCount:status==='draft'?0:2,allowBid:status==='active',allowBuy:false,car:{...cars[i],images:[source+['landscape.png','portrait.png','panorama.png'][i]],location:'Nairobi'}});
const data={live:[lot(0,'active')],draft:[lot(1,'draft')],ended:[lot(2,'ended')]};
const json=(r,b,status=200)=>r.fulfill({status,contentType:'application/json',body:JSON.stringify(b)});
const pagination=(rows,p=1,limit=100)=>({page:p,limit,total:rows.length,pages:Math.max(1,Math.ceil(rows.length/limit))});
async function fixtureRoute(context,state) {
  await context.route('**/*',async r=>{
    const u=new URL(r.request().url()), q=u.searchParams;
    if(u.hostname==='res.cloudinary.com'&&u.pathname.includes('/phase1-fixture/')){
      const filename=photos[u.pathname.split('/').pop()];
      if(!filename) return r.abort('blockedbyclient');
      return r.fulfill({path:path.resolve(ROOT,filename),contentType:filename.endsWith('.svg')?'image/svg+xml':filename.endsWith('.webp')?'image/webp':'image/png'});
    }
    if(u.pathname.match(/\/api(?:\/v1)?\/cars$/)){
      let rows=cars.slice();
      if(q.get('featured')==='true') rows=rows.filter(c=>c.featured);
      if(q.has('ids')) rows=rows.filter(c=>q.get('ids').split(',').includes(c.id));
      if(q.has('keyword')) rows=rows.filter(c=>c.title.toLowerCase().includes(q.get('keyword').toLowerCase()));
      if(q.has('brand')) rows=rows.filter(c=>c.brand===q.get('brand'));
      if(q.has('minPrice')) rows=rows.filter(c=>c.price>=Number(q.get('minPrice')));
      if(q.has('maxPrice')) rows=rows.filter(c=>c.price<=Number(q.get('maxPrice')));
      if(q.get('sort')==='price_asc')rows.sort((a,b)=>a.price-b.price);
      if(q.get('sort')==='price_desc')rows.sort((a,b)=>b.price-a.price);
      const p=+q.get('page')||1,limit=+q.get('limit')||100;
      return json(r,{success:true,data:rows.slice((p-1)*limit,p*limit),pagination:pagination(rows,p,limit)});
    }
    if(u.pathname.endsWith('/featured-campaigns/current')) return json(r,{success:true,carIds:[]});
    if(u.pathname.endsWith('/admin/public/config')) return json(r,{success:true,config:{heroFeaturedMode:'all',heroCarIds:[],heroPresentation:{rotationEnabled:true,rotationMode:'auto',rotationSeconds:5,arrowEnabled:true,dotsEnabled:true,showVehicleInfoCards:true}}});
    if(u.pathname.match(/\/api(?:\/v1)?\/auctions$/)){
      if(state.auctions==='loading') await new Promise(resolve=>setTimeout(resolve,3000));
      if(state.auctions==='error') return json(r,{success:false,message:'Temporary fixture outage'},503);
      const auctions=state.auctions==='empty'?[]:(data[q.get('status')]||[]);
      return json(r,{success:true,auctions,pagination:pagination(auctions)});
    }
    if(u.pathname.startsWith('/api/')){
      if(u.pathname.endsWith('/auth/me')) return json(r,{success:false},401);
      if(u.pathname.includes('/csrf'))return json(r,{success:true,csrfToken:'x'.repeat(40)});
      if(u.pathname.includes('preferences'))return json(r,{theme:state.theme});
      return json(r,{success:true,data:[],favorites:[],pagination:pagination([])});
    }
    if(u.origin===new URL(BASE).origin)return r.continue();
    return r.abort('blockedbyclient');
  });
}
const selectors={home:'[data-testid="premium-hero"]',auction:'.auction-new-hero',empty:'.auction-new-hero',services:'.as01-home'};
const urls={home:'/',auction:'/?nav=discovery&auctionTab=all',empty:'/?nav=discovery&auctionTab=all',services:'/?nav=inspections'};
async function getTheme(page,theme){
  const actual=await page.locator('html').getAttribute('data-theme');
  if(actual!==theme){
    const button=page.getByRole('button',{name:theme==='dark'?/^(Dark mode|Switch to dark mode)$/i:/^(Light mode|Switch to light mode)$/i}).filter({visible:true}).first();
    if(await button.count())await button.click();
  }
  await page.waitForFunction(t=>document.documentElement.dataset.theme===t && document.documentElement.dataset.darkReady==='true',theme,{timeout:5000});
}
async function loadPhotos(page){
  await page.evaluate(async()=>{
    await document.fonts.ready;
    const step=Math.max(300,Math.round(innerHeight*.8));
    for(let y=0;y<document.documentElement.scrollHeight;y+=step){window.scrollTo(0,y);await new Promise(r=>setTimeout(r,60));}
    await Promise.race([Promise.all([...document.images].filter(im=>im.currentSrc&&im.getBoundingClientRect().width>0).map(im=>im.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,2500))]);
    window.scrollTo(0,document.documentElement.scrollHeight);
    await new Promise(r=>setTimeout(r,80));
    window.scrollTo(0,0);
  });
}
async function measure(page,kind){
  return page.evaluate(kind=>{
    const rect=e=>{if(!e)return null;const {x,y,width,height}=e.getBoundingClientRect();return{x,y,width,height}};
    const r=s=>rect(document.querySelector(s)), img=document.querySelector(kind==='home'?'.kk-hero__img--photo':'.auction-new-hero-visual img');
    const cards=[...document.querySelectorAll('[data-catalogue-vehicle]')];
    const cardIds=cards.map(e=>e.dataset.catalogueVehicle);
    const featured=document.getElementById('featured-vehicles');
    const firstFeatured=featured?.nextElementSibling;
    const more=[...document.querySelectorAll('h2.kayard-catalogue-heading')].find(e=>e.textContent.trim()==='More vehicles');
    const moreGap=more&&more.nextElementSibling?more.nextElementSibling.getBoundingClientRect().top-more.getBoundingClientRect().bottom:null;
    const frame=document.querySelector('.kk-hero__frame');
    const captionTitle=document.querySelector('.kk-hero__panel-title');
    const captionSeller=document.querySelector('.kk-hero__panel-detail');
    const clipped=e=>e?e.scrollWidth>e.clientWidth+1:null;
    const stage=document.querySelector('.kk-hero__stage');
    const seam=frame?getComputedStyle(frame,'::after'):null;
    const rectImg=rect(img);
    const scale=img?.naturalWidth&&rectImg?Math.min(rectImg.width/img.naturalWidth,rectImg.height/img.naturalHeight):0;
    const renderedPhoto=scale&&getComputedStyle(img).objectFit==='contain'?{width:img.naturalWidth*scale,height:img.naturalHeight*scale,right:rectImg.x+rectImg.width}:null;
    const featuredGap=featured&&firstFeatured?firstFeatured.getBoundingClientRect().top-featured.getBoundingClientRect().bottom:null;
    const auctionPhotos=[...document.querySelectorAll('.auction-card-media img')].map(im=>({image:rect(im),frame:rect(im.closest('.auction-card-media')),natural:[im.naturalWidth,im.naturalHeight],fit:getComputedStyle(im).objectFit}));
    const footer=document.querySelector('.kayard-public-footer');
    return {theme:document.documentElement.dataset.theme,darkReady:document.documentElement.dataset.darkReady,scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,
      hero:r(kind==='home'?'.kk-hero':kind==='services'?'.as01-hero':'.auction-new-hero'),copy:r('.kk-hero__copy'),frame:r('.kk-hero__frame'),image:rect(img),natural:img?[img.naturalWidth,img.naturalHeight]:null,fit:img?getComputedStyle(img).objectFit:null,
      caption:r('.kk-hero__panel'),titleClipped:clipped(captionTitle),sellerClipped:clipped(captionSeller),controls:r('.kk-hero__controls'),diagonal:kind==='home'?getComputedStyle(document.querySelector('.kk-hero__frame'),'::before').clipPath:null,
      standalone:!!document.querySelector('[data-testid="homepage-featured-rail"]'),featuredHeading:!!featured,featuredGap,moreGap,cardIds,renderedPhoto,stageBackground:stage?getComputedStyle(stage).backgroundColor:null,seamLeft:seam?parseFloat(seam.left):null,seamWidth:seam?parseFloat(seam.width):null,frameBackground:frame?getComputedStyle(frame).backgroundColor:null,photoPosition:img?getComputedStyle(img).objectPosition:null,auctionPhotos,auctionCards:document.querySelectorAll('.auction-card').length,emptyStates:document.querySelectorAll('.auction-new-empty').length,breadcrumbs:document.querySelectorAll('.auction-breadcrumb').length,
      serviceCards:document.querySelectorAll('.as01-card').length,servicePhoto:r('.as01-hero-art'),footer:rect(footer),dock:r('.kayard-mobile-bottom-nav')};
  },kind);
}
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({headless:true});
  const results=[];
  try{
    for(const theme of ['light','dark'])for(const width of widths){
      const ctx=await browser.newContext({viewport:{width,height:width<600?844:1000},deviceScaleFactor:1,colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'});
      await ctx.addInitScript(t=>localStorage.setItem('kayard_theme_preference',t),theme);
      const state={theme,auctions:'populated'};
      await fixtureRoute(ctx,state);
      for(const kind of (HOME_ONLY?['home']:['home','auction','empty','services'])){
        state.auctions=kind==='empty'?'empty':'populated';
        const page=await ctx.newPage(),errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        const result={phase:PHASE,theme,width,kind,errors};
        const name=kind+'-'+theme+'-'+width;
        try{
          await page.goto(BASE+urls[kind],{waitUntil:'domcontentloaded'});
          await page.locator(selectors[kind]).waitFor({timeout:30000});
          if(kind==='home'){
            await page.locator('.kk-hero__img--photo').waitFor({timeout:20000,state:PHASE==='before'?'attached':'visible'});
            await page.locator('.kk-hero__img--photo').evaluate(im=>im.decode());
            if(PHASE==='after')await page.locator('#featured-vehicles').waitFor({timeout:20000});
          }else if(kind==='auction')await page.locator('.auction-card').first().waitFor({timeout:20000});
          else if(kind==='empty')await page.locator('.auction-new-empty').first().waitFor({timeout:20000});
          await getTheme(page,theme);
          await loadPhotos(page);
          result.measurements=await measure(page,kind);
          await page.screenshot({path:path.join(OUT,name+'.png'),fullPage:true,animations:'disabled'});
          if(kind==='home')await page.locator('.kk-hero').screenshot({path:path.join(OUT,name+'-hero.png'),animations:'disabled'});
          const m=result.measurements;
          assert.equal(m.theme,theme,'actual theme');
          assert.equal(m.darkReady,'true');
          assert.ok(m.scrollWidth<=width+1,'no page overflow');
          if(kind==='home')assert.ok(m.image?.height>0 && m.image?.width>0,'featured photo must be visible (known baseline tablet defect)');
          if(PHASE==='after'){
            if(kind==='home'){
              assert.ok(m.natural[0]>0);assert.ok(!m.standalone);assert.ok(m.featuredHeading);
              assert.equal(new Set(m.cardIds).size,m.cardIds.length,'no repeated catalogue card');
              assert.equal(m.cardIds.length,cars.length);
              assert.ok(m.featuredGap!==null && m.featuredGap>=0 && m.featuredGap<40,'featured heading must be directly followed by normal cards');
              assert.ok(m.moreGap!==null && m.moreGap>=0 && m.moreGap<40,'more vehicles heading must be directly followed by normal cards');
              if(width>=1024){
                assert.equal(m.fit,'contain');assert.ok(m.frame.width>=m.hero.width*.60);
                assert.ok(m.image.y+m.image.height<=m.caption.y+2,'caption does not cover photo');
                assert.notEqual(m.diagonal,'none');
                if(process.env.HERO_BALANCE==='1'){
                  const target=Math.min(490,Math.max(350,width*.26));
                  assert.ok(Math.abs(m.hero.height-target)<=2,'restore previous desktop height');
                  assert.ok(Math.abs(m.image.x+m.image.width-m.hero.x-m.hero.width)<=2,'picture flush with right outer edge');
                  assert.ok(Math.abs(m.renderedPhoto.width-m.image.width)<=2,'landscape native width fills the actual photo pane');
                  assert.ok(Math.abs(m.renderedPhoto.height-m.frame.height)<=2,'landscape native height fills the frame');
                  assert.equal(m.stageBackground,'rgba(0, 0, 0, 0)','no separate dark stage background');
                  assert.equal(m.frameBackground,'rgba(0, 0, 0, 0)','no separate dark frame background');
                  assert.ok(Math.abs(m.frame.x+m.seamLeft+48-m.image.x)<=2,'diagonal tracks actual photograph edge');
                  assert.ok(m.copy.x+m.copy.width<=m.image.x+2,'messaging does not overlap photo');
                  assert.ok(Math.abs(m.caption.x-m.image.x)<=2,'caption starts at actual photo edge');
                  assert.ok(m.seamWidth>=108,'angled edge has a visible diagonal slope');
                  if(HOME_ONLY){
                    assert.equal(m.titleClipped,false,'fixture vehicle model remains readable');
                    assert.equal(m.sellerClipped,false,'fixture seller/location remains readable');
                  }
                }
              }
              await page.getByTestId('hero-listing-link').click();
              await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-catalogue-vehicle'),null,{timeout:5000});
              assert.equal(await page.evaluate(()=>document.activeElement.dataset.catalogueVehicle),id(0));
              await page.getByTestId('hero-vehicle').click();
              await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-catalogue-vehicle'),null,{timeout:5000});
              assert.equal(await page.evaluate(()=>document.activeElement.dataset.catalogueVehicle),id(0));
            }else if(kind==='auction'){
              assert.equal(m.auctionCards,3); assert.ok(m.natural[0]>0);
              assert.equal(m.fit,'contain');assert.equal(m.breadcrumbs,1);
              assert.equal(m.auctionPhotos.length,3,'all real lazy auction photographs loaded after scrolling');
              for(const p of m.auctionPhotos){
                assert.ok(p.natural[0]>0 && p.natural[1]>0);
                assert.equal(p.fit,'contain');
                assert.ok(Math.abs(p.image.width-p.frame.width)<=2 && Math.abs(p.image.height-p.frame.height)<=2,'image and lazy wrapper fill exactly the media frame');
              }
            }else if(kind==='empty'){
              assert.equal(m.image,null);assert.equal(m.emptyStates,1);assert.ok(m.hero.height<340,'compact empty hero');
            }else{
              assert.equal(m.serviceCards,4);
              if(width<1024)assert.ok(m.servicePhoto.height===0,'no mobile hero image');
            }
            assert.deepEqual(errors,[],'no React/browser errors');
          }
          result.status='PASS';
        }catch(e){result.status='FAIL';result.failure=String(e);await page.screenshot({path:path.join(OUT,name+'-failure.png'),fullPage:true}).catch(()=>{});}
        results.push(result);console.log(JSON.stringify({name,status:result.status,failure:result.failure,theme:result.measurements?.theme}));
        await page.close();
      }
      await ctx.close();
    }
    // Functional journey and unusual source checks on the candidate only.
    if(PHASE==='after'){
      const ctx=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',serviceWorkers:'block'});
      const state={theme:'light',auctions:'populated'};await fixtureRoute(ctx,state);
      const page=await ctx.newPage(),checks=[];
      async function check(name,fn){try{await fn();checks.push({name,status:'PASS'})}catch(e){checks.push({name,status:'FAIL',failure:String(e)})}}
      await check('portrait and panorama remain contained',async()=>{
        await page.goto(BASE+'/');await page.locator('.kk-hero__img--photo').waitFor();
        for(let i=1;i<=2;i++){
          await page.getByRole('button',{name:'Next featured vehicle'}).click();
          await page.locator('.kk-hero__img--photo').evaluate(im=>im.decode());
          const m=await measure(page,'home');assert.equal(m.fit,'contain');assert.ok(m.natural[0]>0);
          assert.equal(await page.getByTestId('hero-vehicle').getAttribute('data-vehicle-id'),id(i));
          assert.ok(i===1?m.natural[0]/m.natural[1]<.85:m.natural[0]/m.natural[1]>2.7,'fixture is the requested portrait/panorama source');
          await page.locator('.kk-hero').screenshot({path:path.join(OUT,'hero-shape-'+i+'.png')});
        }
      });
      await check('filtered featured collection respects keyword',async()=>{
        await page.getByRole('searchbox',{name:'Search vehicles by make, model or keyword'}).fill('Mazda');
        await page.waitForFunction(()=>document.querySelectorAll('[data-catalogue-vehicle]').length===1 && document.querySelector('[data-catalogue-vehicle]')?.getAttribute('data-catalogue-vehicle')==='00000000-0000-4000-8000-000000000001');
      });
      await check('auction filtering and failed feed are distinct',async()=>{
        await page.goto(BASE+urls.auction);await page.locator('.auction-card').first().waitFor();
        await page.getByLabel(/Search auctions/).fill('unmatched-fixture');await page.getByText('No matching auctions.').waitFor();
        state.auctions='error';await page.getByRole('button',{name:'Refresh'}).click();await page.getByText(/could not be|could not retrieve|unavailable/i).first().waitFor();
        await page.screenshot({path:path.join(OUT,'auction-error.png'),fullPage:true});
      });
      await check('auction loading state distinct from empty and error',async()=>{
        state.auctions='loading';await page.goto(BASE+urls.auction);
        await page.getByText('Loading auctions…',{exact:true}).waitFor();
        assert.equal(await page.locator('#auction-results-panel').getAttribute('aria-busy'),'true');
        await page.screenshot({path:path.join(OUT,'auction-loading.png'),fullPage:true});
        await page.locator('.auction-card').first().waitFor();
        assert.equal(await page.locator('#auction-results-panel').getAttribute('aria-busy'),'false');
        state.auctions='populated';
      });
      for(const [label,intent] of [['Find a Provider','match'],['Browse Providers','inspection'],['Find a Garage','garage'],['Find Help Near Me','roadside']])await check('services route '+intent,async()=>{
        await page.goto(BASE+urls.services);await page.getByRole('button',{name:label,exact:true}).click();
        await page.waitForURL(u=>u.searchParams.get('nav')==='inspection-marketplace'&&u.searchParams.get('service')===intent);
      });
      results.push(...checks);await ctx.close();
      const rot=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'no-preference',serviceWorkers:'block'});await fixtureRoute(rot,{theme:'light',auctions:'populated'});
      const rp=await rot.newPage();await check('automatic carousel rotation',async()=>{
        await rp.goto(BASE+'/');await rp.locator('.kk-hero__img--photo').waitFor();
        const first=await rp.getByTestId('premium-hero').getAttribute('data-vehicle-id');
        await rp.waitForFunction(first=>document.querySelector('[data-testid="premium-hero"]')?.getAttribute('data-vehicle-id')!==first,first,{timeout:15000});
      });
      results.push(checks[checks.length-1]);await rot.close();
    }
  }finally{await browser.close();fs.writeFileSync(path.join(OUT,'measurements.json'),JSON.stringify({phase:PHASE,fixture:'Isolated API fixture; repository landscape photo and isolated portrait/panorama fixture variants, no real customer data',results},null,2))}
  if(PHASE==='after')assert.ok(results.every(r=>r.status==='PASS'),'candidate browser checks failed; inspect evidence');
})().catch(e=>{console.error(e);process.exitCode=1});
