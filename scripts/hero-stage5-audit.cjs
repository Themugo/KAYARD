const {chromium}=require('playwright');
const fs=require('fs'); 
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const stage=process.argv[2]; const res=[];
for(const [w,h,slide] of [[1024,768,0],[1280,800,0],[1366,900,0],[1440,900,0],[1536,1024,0],[1920,1080,0],[360,800,0],[390,844,0],[430,932,0],[768,1024,0],[1023,768,0],[1536,1024,1],[1536,1024,2]]) {
const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1});
page.on('pageerror',e=>console.error('pageerror',e.message));
await page.goto('http://127.0.0.1:5177/hero-stage5-audit.html?i='+slide,{waitUntil:'networkidle'});
await page.locator('.kk-hero__img').waitFor({state:'attached'});
await page.evaluate(async()=>{await document.fonts.ready;await document.querySelector('.kk-hero__img').decode()});
await page.waitForTimeout(650);
const info=await page.evaluate(()=>{let data={};for(const name of ['.kk-hero','.kk-hero__inner','.kk-hero__copy','.kk-hero__ctas','.kk-hero__cta--primary span','.kk-hero__cta--secondary span','.kk-hero__trust','.kk-hero__stage','.kk-hero__frame','.kk-hero__image-canvas','.kk-hero__vehicle','.kk-hero__photo-shell','.kk-hero__photo-shell picture','.kk-hero__img','.kk-hero__panel','.kk-hero__panel-text','.kk-hero__panel-title','.kk-hero__panel-detail','.kk-hero__panel-price','.kk-hero__panel-cta','.kk-hero__controls','.kk-hero__photo-backdrop']){
const n=document.querySelector(name);if(!n)continue;const {x,y,width,height}=n.getBoundingClientRect();const s=getComputedStyle(n);data[name]= {x,y,width,height,display:s.display,position:s.position,fit:s.objectFit,shape:n.dataset.sourceShape,objectPosition:s.objectPosition,scrollWidth:n.scrollWidth,clientWidth:n.clientWidth, maxWidth:s.maxWidth};};const f=document.querySelector('.kk-hero__frame'); data.diagonal=getComputedStyle(f,'::before').clipPath;data.accent=getComputedStyle(f,'::after').clipPath;data.body={width:document.body.scrollWidth, viewport:innerWidth};return data;});
res.push({w,h,slide,...info}); console.log(stage,w,slide,info['.kk-hero__img']); fs.writeFileSync('evidence/'+stage+'-measurements.json',JSON.stringify(res,null,2));
await page.locator('.kayard-homepage').screenshot({path:'evidence/'+stage+'-'+w+'-'+slide+'.png',animations:'disabled'});
await page.close();}
fs.writeFileSync('evidence/'+stage+'-measurements.json',JSON.stringify(res,null,2));await browser.close();})().catch(e=>{console.error(e);process.exit(1)});
