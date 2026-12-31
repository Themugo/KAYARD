// Real application and Chromium, deterministic fixture data. No production network, writes or secrets.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5177';
const PHASE = process.env.PHASE || 'after';
const OUT = process.env.EVIDENCE_DIR || 'design-visual-evidence';
const ROOT = process.env.FIXTURE_ROOT || process.cwd();
const MOBILE_HOME_POLISH = process.env.MOBILE_HOME_POLISH === '1';
const MOBILE_FULL_PHOTO = process.env.MOBILE_FULL_PHOTO === '1';
const sizes = [[320,700],[360,800],[390,844],[430,932],[844,390],[768,1024],[1024,768],[1280,800],[1366,768],[1440,900],[1536,960],[1920,1080]];
if (MOBILE_HOME_POLISH) sizes.push([375,812],[414,896],[540,900],[541,900],[767,900]);
const cases = sizes.map(([width,height])=>({width,height,theme:'light'})).concat([{width:390,height:844,theme:'dark'},{width:1440,height:900,theme:'dark'}]);
const source = 'https://res.cloudinary.com/kayard/image/upload/phase1-fixture/';
const photos = {
  'landscape.png':'public/hero/kayard-red-mazda-cx5-landscaped-reference.png',
  'four-three.png':'scripts/fixtures/hero/hatchback-4x3.svg',
  'portrait.png':'scripts/fixtures/hero/portrait-plain.svg',
  'square.png':'scripts/fixtures/hero/square-plain.svg',
  'panorama.png':'scripts/fixtures/hero/sedan-21x9.svg',
};
const photoKeys=Object.keys(photos);
const id = i => '00000000-0000-4000-8000-'+String(i+1).padStart(12,'0');
const cars = photoKeys.map((photo,i)=>({id:id(i),title:'Fixture vehicle '+(i+1),brand:'Toyota',model:'Prado '+(i+1),year:2020,price:2450000+i*100000,mileage:50000,fuel:'Petrol',transmission:'Automatic',body_type:'SUV',condition:'Used',location_city:'Nairobi',status:'available',is_promoted:true,featured:true,images:[{url:source+photo}],dealer:{id:id(8),name:'Fixture seller',businessName:'Fixture Motors',role:'dealer'},description:'Test fixture listing — not live inventory'}));
// Match the long model/location rows in the user's mobile screenshot.
if(MOBILE_FULL_PHOTO){
  cars[0].model='Land Cruiser Prado 2.8 Diesel';
  cars[0].location_city='Northern Bypass Near Marurui';
  cars[4].model='Ranger Double Cab 2.2 TDCi';
  cars[4].location_city='Northern Bypass Near Marurui';
}
cars.push({...cars[2],id:id(5),model:'Ordinary portrait',title:'Ordinary portrait fixture',is_promoted:false,featured:false});
if(MOBILE_FULL_PHOTO){
  // Exact landscape ratio observed on the live catalogue, but a deterministic
  // local test image with conspicuous edge markers, not production inventory.
  photos['dealer-wide.png']='scripts/fixtures/hero/dealer-wide-1400x646.svg';
  cars.push({...cars[0],id:id(6),brand:'Volkswagen',model:'Golf TSI',title:'Dealer ratio fixture',is_promoted:false,featured:false,images:[{url:source+'dealer-wide.png'}]});
  // The rejection screenshots show sparse ordinary cards with a portrait and
  // a very wide rear-view photo. These must not reserve gaps for missing specs.
  photos['phone-tall.png']='scripts/fixtures/hero/phone-portrait-416x900.svg';
  cars.push({...cars[2],id:id(7),brand:'Hyundai',model:'i20 Classic',year:2012,price:320000,mileage:0,transmission:'',location_city:'Northern Bypass Near Marurui',isVerifiedDealer:true,is_promoted:false,featured:false,images:[{url:source+'phone-tall.png'}]});
  cars.push({...cars[6],id:id(8),brand:'Mazda',model:'Premacy',year:2009,price:320000,mileage:0,transmission:'',location_city:'Northern Bypass Near Marurui',isVerifiedDealer:true,is_promoted:false,featured:false});

}
const now = Date.now(), past = new Date(now-3600000).toISOString(), start = new Date(now+7200000).toISOString(), end = new Date(now+14400000).toISOString();
const lot=(i,status)=>({id:id(i),carId:id(i),status,startingBid:cars[i].price,highestBid:cars[i].price+10000,startTime:status==='draft'?start:past,endTime:status==='ended'?past:end,bidIncrement:10000,bidCount:status==='draft'?0:2,allowBid:status==='active',allowBuy:false,car:{...cars[i],images:[source+photoKeys[i]],location:'Nairobi'}});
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
      const auctions=state.auctions==='empty'?[]:q.get('status')==='live'?[lot(state.auctionPhoto??0,'active')]:(data[q.get('status')]||[]);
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


// Compare the actual application at the exact same viewport, theme, source and
// listing data. No production APIs, credentials or generated listing imagery.
async function measureHero(page) {
  return page.evaluate(()=>{
    const rect=e=>{if(!e)return null;const{x,y,width,height}=e.getBoundingClientRect();return{x,y,width,height}};
    const selectors={hero:'.kk-hero',stage:'.kk-hero__stage',frame:'.kk-hero__frame',
      copy:'.kk-hero__copy',headline:'.kk-hero__title',lead:'.kk-hero__lead',ctas:'.kk-hero__ctas',
      trust:'.kk-hero__trust',caption:'.kk-hero__panel',controls:'.kk-hero__controls'};
    const geometry=Object.fromEntries(Object.entries(selectors).map(([k,s])=>[k,rect(document.querySelector(s))]));
    const img=document.querySelector('.kk-hero__img--photo');const style=getComputedStyle(img);
    const photo=rect(img), ratio=img.naturalWidth/img.naturalHeight, paneRatio=photo.width/photo.height;
    const paintedScale=Math.min(photo.width/img.naturalWidth,photo.height/img.naturalHeight);
    const pane=img.closest('picture');
    return {geometry,photo,source:img.currentSrc,alt:img.alt,natural:[img.naturalWidth,img.naturalHeight],
      fit:style.objectFit,position:style.objectPosition,decision:img.dataset.heroPhotoFit,pictureClip:getComputedStyle(pane).clipPath,
      backdrop:getComputedStyle(document.querySelector('.kk-hero__photo-backdrop')).display,
      cropIfCover:1-Math.min(ratio/paneRatio,paneRatio/ratio),
      painted:[img.naturalWidth*paintedScale,img.naturalHeight*paintedScale],
      text:document.querySelector('.kk-hero').innerText,
      viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth};
  });
}
async function measureCards(page) {
  return page.evaluate(()=>{
    const rect=e=>{if(!e)return null;const{x,y,width,height}=e.getBoundingClientRect();return{x,y,width,height}};
    return [...document.querySelectorAll('[data-catalogue-vehicle][data-layout="list"]')].map(card=>{
      const media=card.querySelector('.kayard-vc-media'), img=media.querySelector('img');
      const style=getComputedStyle(img), image=rect(img), holder=rect(media), cardRect=rect(card);
      const main=card.querySelector('.kayard-vc-main');
      const contentRects=[...main.children].flatMap(el=>getComputedStyle(el).display==='contents'?[...el.children]:[el]).filter(el=>getComputedStyle(el).display!=='none').map(rect);
      const sorted=contentRects.sort((a,b)=>a.y-b.y);
      const contentGap=Math.max(0,...sorted.slice(1).map((r,i)=>r.y-(sorted[i].y+sorted[i].height)));
      const padding=[style.paddingTop,style.paddingRight,style.paddingBottom,style.paddingLeft].map(parseFloat);
      const priceRect=rect(main.querySelector('.kayard-vc-price')),titleRect=rect(main.querySelector('h3'));
      const identity=card.querySelector('.kayard-vc-identity');
      const compact=identity && getComputedStyle(identity).display!=='contents';
      return {id:card.dataset.catalogueVehicle,original:img.getAttribute('src'),source:img.currentSrc,natural:[img.naturalWidth,img.naturalHeight],
        image,holder,card:cardRect,fit:style.objectFit,ambient:!!media.querySelector('.vehicle-photo-ambient'),transform:style.transform,matte:getComputedStyle(media).backgroundColor,
        status:img.dataset.status,mode:media.dataset.naturalPhoto,alt:img.alt,info:rect(compact?identity:card.querySelector('.kayard-vc-main')),
        context:compact?rect(card.querySelector('.kayard-vc-context')):null,
        actions:rect(card.querySelector('.kayard-vc-actions,.kayard-vc-phone-contact')),fixed:media.dataset.fixedFrame,contentGap,padding,priceRect,titleRect,
        content:card.querySelector('.kayard-vc-main').textContent,
        overflow:[...card.querySelectorAll('h3,.kayard-vc-price,.kayard-vc-specs,.kayard-mobile-card-status')].some(el=>el.scrollWidth>el.clientWidth+2),
        actionRects:[...card.querySelectorAll('.kayard-vc-actions button,[data-testid=phone-contact-seller],[data-testid=phone-open-photo]')].map(rect),phoneContact:rect(card.querySelector('[data-testid=phone-contact-seller]')),phoneOpen:rect(card.querySelector('[data-testid=phone-open-photo]'))};
    });
  });
}
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const results=[];
  async function capture({width,height,theme}){
    const state={theme,auctions:'empty'};
    const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'});
    await ctx.addInitScript(t=>localStorage.setItem('kayard_theme_preference',t),theme);
    await fixtureRoute(ctx,state);
    const page=await ctx.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const prefix=theme+'-'+width+'x'+height;
    try{
      await page.goto(BASE);
      await page.locator('.kk-hero__img--photo').waitFor();
      await page.waitForFunction(t=>document.documentElement.dataset.theme===t && document.documentElement.dataset.darkReady==='true',theme,{timeout:10000});
      const pause=page.getByRole('button',{name:'Pause automatic vehicle rotation'});
      if(await pause.count()) await pause.click();
      for(let index=0;index<photoKeys.length;index++){
        const dot=page.getByRole('button',{name:'Show featured vehicle '+(index+1)+' of '+photoKeys.length});
        await dot.click();
        await page.waitForFunction(id=>document.querySelector('[data-testid="hero-vehicle"]')?.getAttribute('data-vehicle-id')===id,id(index));
        await page.locator('.kk-hero__img--photo').evaluate(img=>img.decode());
        await page.evaluate(()=>document.fonts.ready);
        await page.evaluate(()=>window.scrollTo(0,0));
        await page.waitForTimeout(180);
        const m=await measureHero(page), name=prefix+'-hero-'+photoKeys[index].replace('.png','');
        await page.locator('.kk-hero').screenshot({path:path.join(OUT,name+'.png'),animations:'disabled'});
        assert.equal(m.source.split('/').pop(),photoKeys[index],'same original listing photo');
        assert.ok(m.natural[0]>0 && m.natural[1]>0 && m.alt);
        if(PHASE==='after'){
          assert.ok(m.fit==='contain'||(m.fit==='cover'&&m.cropIfCover<.006),'whole source, no aggressive crop');
          assert.equal(m.backdrop,'none','no duplicate backdrop');
          assert.equal(m.pictureClip,'none','no photographic clipping polygon');
          assert.ok(m.painted.every(x=>x>0));
          // The normal landscape at desktop should use the entire height of
          // its photo pane, except when the existing width cap is reached.
          if(width>=1024 && m.natural[0]/m.natural[1]>=1.35 && m.natural[0]/m.natural[1]<=2.7 && m.photo.width<=m.photo.height*m.natural[0]/m.natural[1]+1 && m.photo.width>=m.photo.height*m.natural[0]/m.natural[1]-1)
            assert.ok(Math.abs(m.painted[1]-m.photo.height)<=1,'native landscape fills the pane');
        }
        results.push({name,kind:'hero',width,height,theme,index,measurements:m,status:'PASS'});
      }
      const grid=page.getByTestId('inventory-grid');
      await grid.waitFor();
      if((await grid.getAttribute('data-view-mode'))!=='list'){
        await page.getByRole('button',{name:'List view',exact:true}).click();
        await page.waitForFunction(()=>document.querySelector('[data-testid="inventory-grid"]')?.dataset.viewMode==='list');
      }
      const cards=page.locator('[data-catalogue-vehicle][data-layout="list"]');
      await cards.first().waitFor();
      const count=await cards.count();
      assert.equal(count,cars.length,'complete inventory fixture');
      for(let i=0;i<count;i++){
        const card=cards.nth(i);
        await card.scrollIntoViewIfNeeded();
        await card.locator('.kayard-vc-media img').evaluate(img=>img.decode());
      }
      await page.waitForTimeout(200);
      const measured=await measureCards(page);
      fs.writeFileSync(path.join(OUT,prefix+'-card-metrics.json'),JSON.stringify(measured,null,2));
      for(const m of measured){
        assert.ok(m.natural.every(n=>n>0)&&m.alt,'real original photo loaded');
        assert.equal(new URL(m.source).pathname.split('/').pop(),new URL(m.original).pathname.split('/').pop(),'rendition belongs to the original photo');
        assert.ok(!/\/c_(?:crop|fill|thumb|scale)(?:,|\/)/.test(new URL(m.source).pathname),'no cropped or stretched CDN rendition');
        if(PHASE==='after'){
          assert.equal(m.status,'loaded');
          assert.equal(m.fit,width<=767?'cover':'contain','phone preview covers; desktop preserves source');
          assert.ok(m.image.x>=m.card.x-1&&m.image.x+m.image.width<=m.card.x+m.card.width+1,'photo inside card');
          for(const a of m.actionRects)assert.ok(a.x>=m.card.x-1&&a.x+a.width<=m.card.x+m.card.width+1,'actions inside card');
          if(width<=767){
            // Phone catalogue: one square window; photograph fills it with no additional zoom.
            assert.equal(m.fixed,'true','phone cards use the fixed frame');
            assert.equal(m.mode,undefined,'no per-photo natural-ratio mode on phones');
            assert.ok(Math.abs(m.holder.width-measured[0].holder.width)<=1&&Math.abs(m.holder.height-measured[0].holder.height)<=1,'identical frame on every card');
            assert.ok(Math.abs(m.holder.width-m.holder.height)<=1,'square preview window');
            assert.ok(Math.abs(m.image.width-m.holder.width)<=1&&Math.abs(m.image.height-m.holder.height)<=1,'image box equals its square window');
            assert.ok(m.padding.every(n=>n===0),'no letterbox padding');
            assert.ok(Math.abs(m.holder.width-Math.max(width<360?92:96,Math.min(width<=425?116:136,(m.card.width-10)*.32)))<=3,'compact square width');
            assert.ok(!m.ambient&&m.transform==='none','no blurred matte or extra zoom');
            assert.ok(Math.abs(m.holder.y-m.info.y)<=2,'photo and details start together');
            assert.ok(m.contentGap<=6,'no stretched or empty gaps between populated metadata');
            assert.ok(m.priceRect.y+m.priceRect.height<=m.titleRect.y+1,'price first');
            assert.ok(m.actions.x>=m.info.x-1,'actions remain in detail column');
            assert.ok(m.actions.y+m.actions.height<=m.info.y+m.info.height+1,'contact is integrated with seller information');
            assert.ok(m.phoneContact && m.phoneOpen,'contact and photo opening remain accessible');
            assert.ok(m.phoneContact.x>=m.info.x && m.phoneContact.x+m.phoneContact.width<=m.info.x+m.info.width+1,'contact inside detail column');
            assert.ok(Math.abs(m.phoneOpen.height-m.holder.height)<=1 && Math.abs(m.phoneOpen.width-m.holder.width)<=1,'entire photo opens details');
            assert.ok(m.card.height<=Math.max(m.holder.height,m.info.height)+22,'no reserved card height or empty rows');
            assert.ok(m.holder.x+m.holder.width<=m.info.x+1,'photo and details remain side by side');
            assert.ok(!m.overflow,'model, price and metadata stay within their layout');
            assert.ok(m.actionRects.every(a=>a.height>=43),'accessible action height');
          }else{
            assert.equal(m.mode,'true');
            const ratio=m.natural[0]/m.natural[1];
            assert.ok(Math.abs(m.image.width/m.image.height/ratio-1)<.025,'no image-box letterboxing or stretching');
            assert.ok(Math.abs(m.holder.height-m.image.height)<=2,'no empty vertical photo holder');
            assert.ok(m.matte==='rgba(0, 0, 0, 0)'||m.matte==='transparent','no coloured matte');
          }
        }
      }
      for(let i=0;i<count;i++){
        await cards.nth(i).screenshot({path:path.join(OUT,prefix+'-list-'+i+'.png'),animations:'disabled'});
      }
      if(MOBILE_HOME_POLISH){
        await page.locator('.kk-home-discovery').scrollIntoViewIfNeeded();
        await page.evaluate(()=>{const e=document.querySelector('.kk-home-discovery');window.scrollBy(0,e.getBoundingClientRect().top-105)});
        await page.screenshot({path:path.join(OUT,prefix+'-discover.png'),animations:'disabled'});
        await page.locator('.kayard-catalogue-heading').first().scrollIntoViewIfNeeded();
        await page.evaluate(()=>{const e=document.querySelector('.kayard-catalogue-heading');window.scrollBy(0,e.getBoundingClientRect().top-105)});
        await page.screenshot({path:path.join(OUT,prefix+'-catalogue.png'),animations:'disabled'});
        if(PHASE==='after' && width<=767){
          const layout=await page.evaluate(()=>{
            const root=document.querySelector('[data-mobile-home-polish="true"]');
            const search=root.querySelector('.kayard-inventory-search-row'),categories=root.querySelector('.kayard-home-category-strip');
            const row=categories.firstElementChild;
            return {overflow:document.documentElement.scrollWidth>innerWidth+1,clippedCategories:row.scrollWidth>row.clientWidth+1,searchFirst:!!(search.compareDocumentPosition(categories)&Node.DOCUMENT_POSITION_FOLLOWING)};
          });
          assert.deepEqual(layout,{overflow:false,clippedCategories:false,searchFirst:true});
          const more=page.getByRole('button',{name:'More vehicle categories'});
          await more.click();await page.getByRole('button',{name:'Hybrid category'}).waitFor();
          await more.click();assert.equal(await more.getAttribute('aria-expanded'),'false');
        }
      }
      assert.deepEqual(errors,[]);
      results.push({name:prefix+'-catalogue',kind:'catalogue',width,height,theme,measurements:measured,status:'PASS'});
      console.log(prefix+' PASS');
    }catch(e){results.push({name:prefix,status:'FAIL',failure:String(e)});console.error(prefix+' FAIL '+e);await page.screenshot({path:path.join(OUT,prefix+'-failure.png')}).catch(()=>{});}
    finally{await ctx.close();}
  }
  for(let i=0;i<cases.length;i+=3)await Promise.all(cases.slice(i,i+3).map(capture));
  fs.writeFileSync(path.join(OUT,'measurements.json'),JSON.stringify(results,null,2));
  await browser.close();
  assert.equal(results.length,cases.length*(photoKeys.length+1),'complete responsive matrix');
  assert.ok(results.every(r=>r.status==='PASS'),'all image fitting checks pass');
})().catch(err=>{console.error(err);process.exit(1);});
