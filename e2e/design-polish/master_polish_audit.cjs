// Real application and Chromium, deterministic fixture data. No production network, writes or secrets.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5177';
const PHASE = process.env.PHASE || 'after';
const OUT = process.env.EVIDENCE_DIR || 'design-visual-evidence';
const ROOT = process.env.FIXTURE_ROOT || process.cwd();
const widths = [360,375,390,430,480,768,1024,1280,1366,1440,1600,1920];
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
].map(([brand,model,photo,price,featured],i)=>({id:id(i),title:brand+' '+model,brand,model,year:2020-i,price,mileage:50000+i*10000,fuel:'Petrol',transmission:'Automatic',body_type:i===2?'Sedan':'SUV',condition:'Used',location_city:'Nairobi',status:'available',is_promoted:featured,featured,images:[{url:source+photo}],dealer:{id:id(8),name:'Fixture seller',businessName:'Fixture Motors',role:'dealer'},auctionStatus:i===1?'draft':i===3?'live':'none',currentBid:i===3?4250000:undefined,isVerifiedDealer:i===0,description:'Test fixture listing — not live inventory'}));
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
      if(state.inventory==='error') return json(r,{success:false,message:'Temporary fixture outage'},503);
      if(state.inventory==='loading') await new Promise(resolve=>setTimeout(resolve,3000));
      if(state.inventory==='empty') rows=[];
      if(q.get('featured')==='true') rows=rows.filter(c=>c.featured);
      if(q.has('ids')) rows=rows.filter(c=>q.get('ids').split(',').includes(c.id));
      if(q.has('body')) rows=rows.filter(c=>c.body_type===q.get('body'));
      if(q.has('brandLike')) rows=rows.filter(c=>c.brand.toLowerCase().includes(q.get('brandLike').toLowerCase()));
      if(q.has('modelLike')) rows=rows.filter(c=>c.model.toLowerCase().includes(q.get('modelLike').toLowerCase()));
      if(q.has('keyword')) rows=rows.filter(c=>c.title.toLowerCase().includes(q.get('keyword').toLowerCase()));
      if(q.has('brand')) rows=rows.filter(c=>c.brand===q.get('brand'));
      if(q.has('minPrice')) rows=rows.filter(c=>c.price>=Number(q.get('minPrice')));
      if(q.has('maxPrice')) rows=rows.filter(c=>c.price<=Number(q.get('maxPrice')));
      if(q.get('sort')==='price_asc')rows.sort((a,b)=>a.price-b.price);
      if(q.get('sort')==='price_desc')rows.sort((a,b)=>b.price-a.price);
      const p=+q.get('page')||1,limit=+q.get('limit')||100;
      return json(r,{success:true,data:rows.slice((p-1)*limit,p*limit),pagination:pagination(rows,p,limit)});
    }
    if(u.pathname.match(/\/api(?:\/v1)?\/cars\/[^/]+$/)){
      const car=cars.find(c=>c.id===u.pathname.split('/').pop());
      if(car)return json(r,{success:true,data:car});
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
// This harness is deliberately local-only: real Chromium with deterministic
// fixture cars and mocked endpoints. No external API or production writes.
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 fs.mkdirSync(OUT,{recursive:true});
 const results=[];
 const pairs=['light','dark'].flatMap(theme=>widths.map(width=>({theme,width})));
 async function capture({theme,width}){
   const ctx=await browser.newContext({viewport:{width,height:width<768?844:1000},deviceScaleFactor:1,colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'});
   await ctx.addInitScript(t=>localStorage.setItem('kayard_theme_preference',t),theme);
   await fixtureRoute(ctx,{theme,auctions:'populated'});
   const page=await ctx.newPage(),errors=[],consoleErrors=[],networkErrors=[];
   page.on('pageerror',e=>errors.push(e.message));
   page.on('console',m=>{if(m.type()==='error')consoleErrors.push(m.text());});
   page.on('response',r=>{if(r.status()>=400)networkErrors.push({url:r.url(),status:r.status()});});
   const name=theme+'-'+width;
   const result={theme,width,phase:PHASE,errors,consoleErrors,networkErrors};
   try{
     await page.goto(BASE,{waitUntil:'domcontentloaded'});
     await page.locator('.kk-hero__img--photo').waitFor({timeout:30000});
     await page.locator('.kk-hero__img--photo').evaluate(el=>el.decode());
     await page.locator('[data-catalogue-vehicle]').first().waitFor({timeout:30000});
     await getTheme(page,theme);await loadPhotos(page);
     const m=await measure(page,'home');
     const c=await page.evaluate(()=>{
       const rect=e=>{if(!e)return null;const{x,y,width,height}=e.getBoundingClientRect();return{x,y,width,height}};
       const visible=e=>!!e && e.getClientRects().length>0 && getComputedStyle(e).visibility!=='hidden';
       const cards=[...document.querySelectorAll('[data-catalogue-vehicle]')].map(e=>{
         const media=e.querySelector('.kayard-vc-media'),img=media.querySelector('img');
         return {id:e.dataset.catalogueVehicle,rect:rect(e),media:rect(media),img:rect(img),natural:[img?.naturalWidth,img?.naturalHeight],fit:img&&getComputedStyle(img).objectFit,
           overlays:[...media.querySelectorAll('.absolute button,.absolute span')].filter(visible).map(x=>x.textContent.trim()||x.getAttribute('aria-label')),
           actions:[...e.querySelectorAll('.kayard-vc-actions button')].map(x=>({text:x.textContent.trim(),rect:rect(x),visible:visible(x),clipped:x.scrollWidth>x.clientWidth+1})),
           specs:e.querySelector('.kayard-vc-specs')?.innerText,badges:[...e.querySelectorAll('.kayard-mobile-card-status span')].filter(visible).map(x=>x.innerText),
           title:e.querySelector('h3')?.innerText,price:e.querySelector('.kayard-vc-price')?.innerText,priceColor:getComputedStyle(e.querySelector('.kayard-vc-price')).color,background:getComputedStyle(e).backgroundColor,overflow:e.scrollWidth>e.clientWidth+1};
       });
       const cat=document.querySelector('.kayard-home-category-strip'),dock=document.querySelector('.kayard-mobile-bottom-nav');
       return {cards,category:rect(cat),search:rect(document.querySelector('.kayard-inventory-search-row')),toolbar:rect(document.querySelector('.kayard-market-toolbar')),dock:rect(dock),sortColor:getComputedStyle(document.querySelector('[aria-label="Sort inventory"]')).color,sortBackground:getComputedStyle(document.querySelector('[aria-label="Sort inventory"]').parentElement).backgroundColor,pageOverflow:document.documentElement.scrollWidth>innerWidth+1};
     });
     result.measurements=m;result.catalogue=c;
     await page.locator('.kk-hero').screenshot({path:path.join(OUT,name+'-hero.png'),animations:'disabled'});
     // Mask only fixed navigation during the region capture. Sticky chrome is
     // inspected separately in the untouched browse screenshot; its scroll-
     // dependent position must not contaminate the protected catalogue pixels.
     const fixedChrome='.kayard-header,.kayard-header *, .kayard-mobile-bottom-nav,.kayard-mobile-bottom-nav * {visibility:hidden!important}';
     await page.locator('.kayard-inventory-column').screenshot({path:path.join(OUT,name+'-catalogue.png'),animations:'disabled',style:fixedChrome});
     await page.locator('[data-catalogue-vehicle]').first().scrollIntoViewIfNeeded();
     await page.screenshot({path:path.join(OUT,name+'-browse.png'),animations:'disabled'});
     assert.ok(!c.pageOverflow,'no horizontal page overflow');
     assert.equal(c.cards.length,cars.length,'all unique fixture listings');
     assert.deepEqual(errors,[]);
     if(PHASE==='after' && width<768){
       for(const card of c.cards){
         assert.equal(card.overlays.length,1,'only heart overlays the photograph');
         assert.ok(card.actions.every(x=>x.visible&&!x.clipped&&x.rect.height>=43),'both accessible buyer actions');
         assert.ok(!card.overflow);
       }
       if(theme==='dark'){
         const luminance=color=>{const rgb=color.match(/[0-9.]+/g).slice(0,3).map(n=>Number(n)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};
         const contrast=(a,b)=>{const [l,h]=[luminance(a),luminance(b)].sort((a,b)=>a-b);return (h+.05)/(l+.05);};
         assert.ok(c.cards.every(card=>contrast(card.priceColor,card.background)>=4.5),'dark price contrast');
         assert.ok(contrast(c.sortColor,c.sortBackground)>=4.5,'dark sort contrast');
       }
       assert.ok(c.cards.find(x=>x.id===id(3)).badges.some(x=>x.includes('Live auction')),'confirmed live status');
       assert.ok(!c.cards.find(x=>x.id===id(1)).badges.some(x=>/auction/i.test(x)),'draft not advertised as public');
     }
     if(PHASE==='after' && width>1024){
       assert.equal(m.fit,'cover','landscape occupies the photographic pane');
       assert.ok(m.natural[0]>0 && m.image.width>0);
       assert.ok(Math.abs(m.image.x+m.image.width-m.hero.x-m.hero.width)<=2,'photo reaches the right hand edge');
       const crop=1-Math.min(m.image.width/m.natural[0],m.image.height/m.natural[1])/Math.max(m.image.width/m.natural[0],m.image.height/m.natural[1]);
       assert.ok(crop<=0.17,'landscape crop budget');
     }
     result.status='PASS';
   }catch(e){result.status='FAIL';result.failure=String(e);await page.screenshot({path:path.join(OUT,name+'-failure.png')}).catch(()=>{});}
   results.push(result);console.log(JSON.stringify({name,status:result.status,failure:result.failure}));
   await ctx.close();
 }
 async function journeys(){
   const checks=[];
   const check=async(name,fn)=>{try{await fn();checks.push({name,status:'PASS'});}catch(e){checks.push({name,status:'FAIL',failure:String(e)});}};
   const ctx=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce',serviceWorkers:'block'});
   await fixtureRoute(ctx,{theme:'light',auctions:'populated'});
   const page=await ctx.newPage();
   await check('carousel manual next and previous; alternate source ratios',async()=>{
     await page.goto(BASE);await page.locator('.kk-hero__img--photo').waitFor();
     for(let i=1;i<=2;i++){
       await page.getByRole('button',{name:'Next featured vehicle'}).click();
       await page.locator('.kk-hero__img--photo').evaluate(im=>im.decode());
       await page.waitForFunction(()=>getComputedStyle(document.querySelector('.kk-hero__img--photo')).objectFit==='contain');
       assert.equal(await page.getByTestId('hero-vehicle').getAttribute('data-vehicle-id'),id(i));
       await page.locator('.kk-hero').screenshot({path:path.join(OUT,'desktop-shape-'+i+'.png')});
     }
     await page.getByRole('button',{name:'Previous featured vehicle'}).click();
     assert.equal(await page.getByTestId('hero-vehicle').getAttribute('data-vehicle-id'),id(1));
   });
   await check('featured hero link leads to catalogue',async()=>{
     await page.getByTestId('hero-listing-link').click();
     await page.locator('#featured-vehicles').waitFor();
     await page.waitForFunction(()=>document.activeElement?.id==='featured-vehicles' || !!document.activeElement?.closest('[data-catalogue-vehicle]'));
   });
   await ctx.close();
   const mob=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
   await fixtureRoute(mob,{theme:'light',auctions:'populated'});
   const mp=await mob.newPage();
   const count=async n=>mp.waitForFunction(n=>document.querySelectorAll('[data-catalogue-vehicle]').length===n,n);
   await check('phone category and result count',async()=>{
     await mp.goto(BASE);await count(4);
     await mp.getByRole('button',{name:'Sedan category'}).click();await count(1);
     assert.equal(await mp.locator('[data-catalogue-vehicle]').getAttribute('data-catalogue-vehicle'),id(2));
     await mp.getByRole('button',{name:/All vehicle categories/}).click();await count(4);
   });
   await check('phone search',async()=>{
     const search=mp.getByRole('searchbox',{name:'Search vehicles by make, model or keyword'});
     await search.fill('Mazda');await count(1);
     assert.equal(await mp.locator('[data-catalogue-vehicle]').getAttribute('data-catalogue-vehicle'),id(0));
     await search.fill('');await count(4);
   });
   await check('phone sorting',async()=>{
     const req=mp.waitForRequest(r=>new URL(r.url()).searchParams.get('sort')==='price_asc');
     await mp.getByLabel('Sort inventory').selectOption('price-asc');await req;
     await mp.waitForFunction(()=>document.querySelector('[data-catalogue-vehicle]')?.getAttribute('data-catalogue-vehicle')==='00000000-0000-4000-8000-000000000003');
   });
   await check('phone filter drawer',async()=>{
     await mp.getByRole('button',{name:/Open inventory filters/}).click();
     const dialog=mp.getByRole('dialog',{name:/Filter vehicles/});
     const make=dialog.getByLabel('Make filter');await make.fill('Mazda');await make.press('Enter');
     await dialog.getByRole('button',{name:/Show .* vehicles?/}).click();await count(1);
     await mp.getByRole('button',{name:/Open inventory filters/}).click();
     assert.equal(await dialog.getByLabel('Make filter').inputValue(),'Mazda');
     await dialog.getByRole('button',{name:/Reset all filters/i}).click();
     await dialog.getByRole('button',{name:/Show .* vehicles/}).click();await count(4);
   });
   await check('guest favourite toggle',async()=>{
     const heart=mp.locator('[data-catalogue-vehicle]').first().locator('.kayard-vc-media button[aria-pressed]');
     const old=await heart.getAttribute('aria-pressed');
     await heart.click();assert.notEqual(await heart.getAttribute('aria-pressed'),old);
     await heart.click();assert.equal(await heart.getAttribute('aria-pressed'),old);
   });
   await check('phone contact seller',async()=>{
     await mp.locator('[data-catalogue-vehicle]').first().getByRole('button',{name:/Contact seller about/}).click();
     await mp.getByRole('dialog',{name:/Contact seller/i}).waitFor();
     await mp.screenshot({path:path.join(OUT,'phone-contact.png')});
   });
   await check('phone details and bottom navigation',async()=>{
     await mp.goto(BASE);await count(4);
     const dock=mp.locator('.kayard-mobile-bottom-nav');
     for(const label of ['Home','Buy/Sell','Auctions','Services','Account']) await dock.getByText(label,{exact:true}).waitFor();
     await dock.getByRole('button',{name:'Buy/Sell'}).click();
     await mp.waitForFunction(()=>document.querySelector('.kayard-mobile-bottom-nav__item--buysell')?.getAttribute('aria-current')==='page');
     await mp.locator('[data-catalogue-vehicle]').first().getByRole('button',{name:/View vehicle details/}).click();
     await mp.waitForURL(u=>u.searchParams.has('vehicleId')||u.pathname.startsWith('/cars/'));
   });
   await mob.close();
   const rot=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'no-preference',serviceWorkers:'block'});
   await fixtureRoute(rot,{theme:'light',auctions:'populated'});const rp=await rot.newPage();
   await check('automatic carousel rotation, pause and resume',async()=>{
     await rp.goto(BASE);await rp.getByTestId('hero-vehicle').waitFor();
     const first=await rp.getByTestId('hero-vehicle').getAttribute('data-vehicle-id');
     await rp.waitForFunction(first=>document.querySelector('[data-testid="hero-vehicle"]')?.getAttribute('data-vehicle-id')!==first,first,{timeout:15000});
     await rp.getByRole('button',{name:'Pause automatic vehicle rotation'}).click();
     const paused=await rp.getByTestId('hero-vehicle').getAttribute('data-vehicle-id');
     await rp.waitForTimeout(6000);assert.equal(await rp.getByTestId('hero-vehicle').getAttribute('data-vehicle-id'),paused);
     await rp.getByRole('button',{name:'Resume automatic vehicle rotation'}).click();
   });
   await rot.close();
   for(const state of ['empty','error','loading']){
     const sc=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',serviceWorkers:'block'});
     await fixtureRoute(sc,{theme:'light',inventory:state});const sp=await sc.newPage();
     await check('inventory '+state,async()=>{
       await sp.goto(BASE);
       if(state==='empty')await sp.getByText('No vehicles are listed right now',{exact:true}).waitFor();
       if(state==='error')await sp.getByRole('button',{name:'Retry inventory'}).waitFor();
       if(state==='loading'){await sp.locator('.kayard-inventory-panel .animate-pulse').first().waitFor();}
       await sp.screenshot({path:path.join(OUT,'phone-'+state+'.png')});
       if(state==='loading')await sp.locator('[data-catalogue-vehicle]').first().waitFor();
     });await sc.close();
   }
   fs.writeFileSync(path.join(OUT,'journeys.json'),JSON.stringify(checks,null,2));
   results.push(...checks);
 }
 try{for(let i=0;i<pairs.length;i+=3)await Promise.all(pairs.slice(i,i+3).map(capture));if(PHASE==='after')await journeys();}
 finally{await browser.close();fs.writeFileSync(path.join(OUT,'measurements.json'),JSON.stringify(results,null,2));}
 if(results.some(r=>r.status==='FAIL'))process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=1});
