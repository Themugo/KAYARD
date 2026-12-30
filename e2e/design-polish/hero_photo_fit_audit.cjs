// Real application and Chromium, deterministic fixture data. No production network, writes or secrets.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:5177';
const PHASE = process.env.PHASE || 'after';
const OUT = process.env.EVIDENCE_DIR || 'design-visual-evidence';
const ROOT = process.env.FIXTURE_ROOT || process.cwd();
const sizes = [[360,800],[390,844],[844,390],[768,1024],[1024,768],[1280,800],[1366,768],[1440,900],[1536,960],[1920,1080]];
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

// Real app, same source and content for each before/after pair. Do not mask
// the image during capture; the comparator excludes only its existing pane.
async function measure(page,kind) {
  return page.evaluate(kind=>{
    const rect=e=>{if(!e)return null;const{x,y,width,height}=e.getBoundingClientRect();return{x,y,width,height}};
    const home=kind==='home';
    const selectors=home?{
      hero:'.kk-hero',stage:'.kk-hero__stage',frame:'.kk-hero__frame',pane:'.kk-hero__photo-shell picture',
      vehicle:'.kk-hero__vehicle',copy:'.kk-hero__copy',headline:'.kk-hero__title',lead:'.kk-hero__lead',ctas:'.kk-hero__ctas',
      trust:'.kk-hero__trust',caption:'.kk-hero__panel',controls:'.kk-hero__controls',
    }:{
      hero:'.auction-new-hero',stage:'.auction-new-hero-visual',pane:'.auction-new-hero-visual img',
      copy:'.auction-new-hero-copy',headline:'.auction-new-hero-copy h2',lead:'.auction-hero-description',
      ctas:'.auction-hero-cta',trust:'.auction-new-trust',caption:'.auction-hero-lot'
    };
    const elements=Object.fromEntries(Object.entries(selectors).map(([key,selector])=>[key,document.querySelector(selector)]));
    const geometry=Object.fromEntries(Object.entries(elements).map(([key,el])=>[key,rect(el)]));
    const style=el=>{const s=getComputedStyle(el);return [s.borderRadius,s.fontSize,s.fontFamily,s.fontWeight,s.lineHeight,s.color,s.backgroundColor,s.padding,s.position]};
    const protectedStyles=Object.fromEntries(Object.entries(elements).filter(([k,e])=>e && k!=='pane').map(([k,e])=>[k,style(e)]));
    const img=home?document.querySelector('.kk-hero__img--photo'):elements.pane;
    const pane=elements.pane, s=getComputedStyle(img);
    const crop=1-Math.min((img.naturalWidth/img.naturalHeight)/(pane.clientWidth/pane.clientHeight),(pane.clientWidth/pane.clientHeight)/(img.naturalWidth/img.naturalHeight));
    const frame=elements.frame;
    const overlay=frame?['::before','::after'].map(p=>{const t=getComputedStyle(frame,p);return [t.clipPath,t.backgroundImage,t.left,t.width,t.height,t.opacity]}):[];
    return {geometry,protectedStyles,overlay,theme:document.documentElement.dataset.theme,fit:s.objectFit,
      position:s.objectPosition,decision:img.dataset.heroPhotoFit,source:img.currentSrc,alt:img.alt,loading:img.getAttribute('loading'),decoding:img.getAttribute('decoding'),priority:img.getAttribute('fetchpriority'),
      natural:[img.naturalWidth,img.naturalHeight],paneSize:[pane.clientWidth,pane.clientHeight],image:rect(img),
      crop,photoBackdrop:home?getComputedStyle(document.querySelector('.kk-hero__photo-backdrop')).display:null,
      visibleText:elements.hero.innerText,overflow:document.documentElement.scrollWidth>innerWidth+1};
  },kind);
}
async function waitPhoto(page,selector){
  const photo=page.locator(selector);
  await photo.waitFor({timeout:30000});
  await photo.evaluate(img=>img.decode());
  await page.evaluate(()=>document.fonts.ready);
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.waitForTimeout(180);
}
(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  const results=[];
  async function capture({width,height,theme}){
    const state={theme,auctions:'populated',auctionPhoto:0};
    const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'});
    await ctx.addInitScript(t=>localStorage.setItem('kayard_theme_preference',t),theme);
    await fixtureRoute(ctx,state);
    const page=await ctx.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const prefix=theme+'-'+width+'x'+height;
    async function record(kind,index){
      const name=prefix+'-'+kind+'-'+photoKeys[index].replace('.png','');
      try{
        const selector=kind==='home'?'.kk-hero__img--photo':'.auction-new-hero-visual img';
        await waitPhoto(page,selector);
        const m=await measure(page,kind);
        await page.locator(kind==='home'?'.kk-hero':'.auction-new-hero').screenshot({path:path.join(OUT,name+'.png'),animations:'disabled'});
        const r={name,kind,width,height,theme,index,measurements:m,status:'PASS'};
        assert.equal(m.theme,theme,'expected theme');
        assert.equal(m.source.split('/').pop(),photoKeys[index],'same original listing photo');
        assert.ok(m.natural[0]>0 && m.natural[1]>0 && m.paneSize.every(x=>x>0));
        assert.ok(m.alt.length>0);
        assert.deepEqual(errors,[]);
        if(PHASE==='after'){
          const expected=m.crop<=.22+1e-8?'cover':'contain';
          assert.equal(m.decision,expected,'geometric crop guard');
          assert.equal(m.fit,expected,'CSS follows measured decision');
          if(expected==='cover'){
            for(const k of ['x','y','width','height'])assert.ok(Math.abs(m.image[k]-m.geometry.pane[k])<=1,'cover fills pane: '+k);
            if(kind==='home')assert.equal(m.photoBackdrop,'none','no duplicate backdrop on cover');
          }
        }
        results.push(r);console.log(name+' PASS '+m.fit+' crop='+m.crop.toFixed(3));
      }catch(e){results.push({name,kind,width,height,theme,index,status:'FAIL',failure:String(e)});console.error(name+' FAIL '+e);await page.screenshot({path:path.join(OUT,name+'-failure.png')}).catch(()=>{});}
    }
    try{
      await page.goto(BASE);
      await page.locator('.kk-hero__img--photo').waitFor();
      await page.waitForFunction(t=>document.documentElement.dataset.theme===t && document.documentElement.dataset.darkReady==='true',theme,{timeout:10000});
      for(let index=0;index<photoKeys.length;index++){
        const dot=page.getByRole('button',{name:'Show featured vehicle '+(index+1)+' of '+photoKeys.length});
        await dot.click();
        await page.waitForFunction(id=>document.querySelector('[data-testid="hero-vehicle"]')?.getAttribute('data-vehicle-id')===id,id(index));
        await record('home',index);
      }
      for(let index=0;index<photoKeys.length;index++){
        state.auctionPhoto=index;
        await page.goto(BASE+'/?nav=discovery&auctionTab=all');
        await page.waitForFunction(t=>document.documentElement.dataset.theme===t && document.documentElement.dataset.darkReady==='true',theme,{timeout:10000});
        await record('auction',index);
      }
    }catch(e){results.push({name:prefix,status:'FAIL',failure:String(e)});console.error(prefix+' FAIL '+e);}
    await ctx.close();
  }
  for(let i=0;i<cases.length;i+=3)await Promise.all(cases.slice(i,i+3).map(capture));
  fs.writeFileSync(path.join(OUT,'measurements.json'),JSON.stringify(results,null,2));
  await browser.close();
  assert.equal(results.length,cases.length*photoKeys.length*2,'complete responsive matrix');
  assert.ok(results.every(r=>r.status==='PASS'),'all image fitting checks pass');
})().catch(err=>{console.error(err);process.exit(1);});
