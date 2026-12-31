"""Public UX regression, fixture API only; no outside requests or state changes."""
import json, os, sys
from pathlib import Path
from urllib.parse import urlparse
from PIL import Image
from playwright.sync_api import sync_playwright
import catalogue_fixed_frame_audit as fixture

BASE, OUT, PHASE = fixture.BASE, fixture.OUT, fixture.PHASE
AFTER = PHASE == 'after'
OUT.mkdir(parents=True, exist_ok=True)
Image.new('RGB', (160,90),'#9ca8af').save(OUT/'fixture-lowres.png')
os.environ['RELEASED'] = '1'
dealer_id = fixture.ID(90)
profile = dict(id=dealer_id,businessName='Fixture Motors Limited',bio='Independent vehicle showroom.',
               location='Northern Bypass Near Marurui, Nairobi',logoUrl=None,bannerUrl=None,
               verified=True,memberSince=None,stats=dict(activeListings=len(fixture.CARS),averageRating=None,totalReviews=0))
for car in fixture.CARS:
    car['dealer'].update(businessName=profile['businessName'],dealerApprovedAt='2025-01-01')
    car['isVerifiedDealer'] = True
fixture.CARS[0]['images'] = [{'url':fixture.SRC + n} for n in list(fixture.PHOTOS)+['lowres.png']]

def configure(context,theme):
    context.add_init_script("localStorage.setItem('kayard_theme_preference','%s')" % theme)
    fixture.route(context)
    def handler(r):
        path = urlparse(r.request.url).path.rstrip('/')
        if path.startswith('/api/') and '/dealer-platform/profile/' in path and path.endswith(dealer_id):
            return r.fulfill(json={'success':True,'data':profile})
        if path.startswith('/api/') and '/cars/' in path and path.endswith(fixture.CARS[0]['id']):
            return r.fulfill(json={'success':True,'data':fixture.CARS[0]})
        return r.fallback()
    context.route('**/*',handler)

# Record fixed media and card dimensions separately from the text content.
MEASURE = """() => {const sz=e=>e?{w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}:null;
 const hero=document.querySelector('[data-testid=hero-stage]');
 const cards=[...document.querySelectorAll('[data-catalogue-vehicle]')].map(c=>{
 const media=c.querySelector('.kayard-vc-media'),img=media?.querySelector('img[data-testid=vehicle-image]'),title=c.querySelector('h3'),price=c.querySelector('.kayard-vc-price'),contact=c.querySelector('[data-testid=phone-contact-seller]');
 return {id:c.dataset.catalogueVehicle,card:sz(c),media:sz(media),img:sz(img),fit:img&&getComputedStyle(img).objectFit,position:img&&getComputedStyle(img).objectPosition,
 fav:sz(media?.querySelector('button[aria-pressed]')),contact:sz(contact),title:title?.textContent.trim(),titleY:title?.getBoundingClientRect().top,priceY:price?.getBoundingClientRect().top,
 sellerName:!!c.querySelector('.kayard-mobile-card-seller'),status:c.querySelector('.kayard-mobile-card-status')?.textContent,
 overflow:!!(title&&title.scrollWidth>title.clientWidth+2)};});
 return {hero:sz(hero),cards,overflow:document.documentElement.scrollWidth>innerWidth+2};}"""
report=[];fail=[]
def check(value, label):
    if AFTER and not value: fail.append(label)
def shot(page,name,w,theme):
    if w in (390,1440):
        page.screenshot(path=str(OUT/f'{name}-{w}-{theme}.png'),animations='disabled')
def open_page(page,path,selector):
    page.goto(BASE+path,wait_until='domcontentloaded')
    try:
        page.wait_for_selector(selector,timeout=25000)
    except Exception:
        print('Route diagnostic:',page.url, page.locator('body').inner_text()[:1000],flush=True)
        page.screenshot(path=str(OUT/'route-error.png'),animations='disabled')
        raise
    page.wait_for_timeout(350)
def no_overflow(page):
    return page.evaluate("document.documentElement.scrollWidth<=innerWidth+2 && [...document.querySelectorAll('[role=dialog],.kayard-public-showroom')].every(e=>e.scrollWidth<=e.clientWidth+2)")
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=fixture.CHROME,args=['--no-sandbox'])
    for theme in ('light','dark'):
        for w in (320,360,375,390,414,430,768,1024,1280,1440,1920):
            tag=f'{w}-{theme}'; print(tag,flush=True)
            ctx=browser.new_context(viewport={'width':w,'height':850},device_scale_factor=1,color_scheme=theme,reduced_motion='reduce',service_workers='block',has_touch=w<768,is_mobile=w<768)
            configure(ctx,theme)
            page=ctx.new_page(); errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            open_page(page,'/?view=list','[data-catalogue-vehicle]')
            page.evaluate("async()=>{for(const i of document.querySelectorAll('[data-catalogue-vehicle] img')){i.loading='eager';try{await i.decode()}catch(e){}}}")
            result=page.evaluate(MEASURE)
            check(not result['overflow'],tag+' catalogue page overflow')
            if w<768:
                for c in result['cards']:
                    check(c['titleY'] <= c['priceY'] and not c['sellerName'] and not c['overflow'],tag+' '+c['id']+' text order')
            page.locator('[data-catalogue-vehicle]').first.scroll_into_view_if_needed()
            shot(page,'catalogue',w,theme)
            # Direct canonical vehicle page and shared gallery.
            open_page(page,'/cars/'+fixture.CARS[0]['id'],'[data-testid=vehicle-gallery-main]')
            shot(page,'detail',w,theme)
            result['detailOverflow']=not no_overflow(page)
            if AFTER:
                check(not result['detailOverflow'],tag+' detail overflow')
                main=page.get_by_test_id('vehicle-gallery-main')
                check(main.locator('button').count()==0,tag+' controls inside photo')
                strip=page.get_by_test_id('vehicle-thumbnail-strip')
                check(strip.locator('button').count()==4,tag+' first four thumbnails')
                check(strip.evaluate("e=>[...e.children].every(c=>c.getBoundingClientRect().right<=e.getBoundingClientRect().right+1)&&e.scrollWidth<=e.clientWidth+1"),tag+' bounded thumbs')
                for i in range(4): page.get_by_role('button',name='Next photo',exact=True).click()
                check(page.get_by_role('button',name='Show photo 5 of 9').get_attribute('aria-pressed')=='true',tag+' fifth photo')
                page.get_by_role('button',name='View photos fullscreen').click()
                fullscreen=page.get_by_role('dialog',name='Fullscreen vehicle photos')
                check(fullscreen.is_visible() and fullscreen.locator('img').first.evaluate("e=>getComputedStyle(e).objectFit==='contain'"),tag+' fullscreen')
                page.keyboard.press('Escape')
            open_page(page,'/showroom/'+dealer_id,'h1')
            page.wait_for_selector('#showroom-inventory a[href^="/cars/"]',timeout=20000) if AFTER else page.wait_for_timeout(500)
            shot(page,'showroom',w,theme)
            result['showroomOverflow']=not no_overflow(page)
            check(not result['showroomOverflow'],tag+' showroom overflow')
            if AFTER:
                check(page.get_by_role('link',name='Get directions').is_visible(),tag+' published directions')
            result.update(tag=tag,errors=errors)
            check(not errors,tag+' JS exception '+str(errors))
            report.append(result);ctx.close()
    browser.close()
(OUT/'report.json').write_text(json.dumps(report,indent=2))
if fail:
    print('\n'.join(fail));sys.exit(1)
