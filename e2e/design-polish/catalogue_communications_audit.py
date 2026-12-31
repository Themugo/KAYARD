"""Isolated before/after catalogue browser audit. All APIs and image sources are fixtures.
Never follows telephone/WhatsApp URLs, sends a message, or connects to production.
"""
import json, os, pathlib, statistics
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
from PIL import Image, ImageDraw
import catalogue_fixed_frame_audit as fixture

BASE = fixture.BASE
OUT = fixture.OUT
OUT.mkdir(parents=True, exist_ok=True)
AFTER = fixture.PHASE == 'after'
WIDTHS = [320,360,375,390,414,430,768,1024,1280,1440,1920]
if os.environ.get('WIDTHS'): WIDTHS = list(map(int, os.environ['WIDTHS'].split(',')))
os.environ['RELEASED'] = '1'
im=Image.new('RGB',(160,90),'#c9d3d8')
ImageDraw.Draw(im).rectangle((22,38,138,72),fill='#335')
im.save(OUT/'fixture-lowres.png')
for c in fixture.CARS:
    c['dealer_id'] = c['dealer']['id']
    c['isVerifiedDealer'] = True
fixture.CARS[1]['dealer'] = {'id':fixture.ID(91),'name':'Fixture personal seller','role':'user'}
fixture.CARS[1]['dealer_id'] = fixture.ID(91)
fixture.CARS[1]['isVerifiedDealer'] = False

MEASURE = """() => {
 const rect=e=>e?{x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}:null;
 const intersects=(a,b)=>!!(a&&b&&a.x<b.x+b.w-.5&&a.x+a.w>b.x+.5&&a.y<b.y+b.h-.5&&a.y+a.h>b.y+.5);
 const inside=(a,b)=>a&&b&&a.x>=b.x-1&&a.y>=b.y-1&&a.x+a.w<=b.x+b.w+1&&a.y+a.h<=b.y+b.h+1;
 const hero=rect(document.querySelector('[data-testid=hero-stage]'));
 const cards=[...document.querySelectorAll('[data-catalogue-vehicle]')].map(c=>{
   const media=c.querySelector('.kayard-vc-media'),img=media.querySelector('img[data-testid=vehicle-image]');
   const cr=rect(c), mr=rect(media),f=c.querySelector('button[aria-pressed]'),fr=rect(f);
   const fields=[...c.querySelectorAll('h3,.kayard-vc-price,.kayard-vc-specs > span,.kayard-vc-phone-seller')].filter(n=>n.getClientRects().length);
   const actions=[...c.querySelectorAll('.kayard-vc-actions button,[data-testid=phone-contact-seller],.kayard-vc-favorite')].filter(n=>n.getClientRects().length);
   const regions=actions.map(rect);
   return {id:c.dataset.catalogueVehicle,card:cr,media:mr,img:rect(img),fit:img&&getComputedStyle(img).objectFit,position:img&&getComputedStyle(img).objectPosition,
     transform:img&&getComputedStyle(img).transform,src:img&&img.getAttribute('src'),
     title:c.querySelector('h3')?.textContent.trim(),favorite:fr,favOutside:!intersects(fr,mr),
     actions:regions,actionsContained:regions.every(r=>inside(r,cr)&&r.h>=43&&r.w>=43)&&!regions.some((r,i)=>regions.slice(i+1).some(s=>intersects(r,s))),
     overflow:fields.some(el=>el.scrollWidth>el.clientWidth+2),actionTextOverlap:regions.some(r=>fields.some(f=>intersects(rect(f),r))),layout:c.dataset.layout};
 });
 return {hero,cards,overflow:document.documentElement.scrollWidth>innerWidth+2};
}"""
report={}; failures=[]
def check(condition,label):
    if not condition: failures.append(label)

def setup(ctx, theme, events):
    ctx.add_init_script("localStorage.setItem('kayard_theme_preference','%s')"%theme)
    fixture.route(ctx)
    def handle(r):
        path=urlparse(r.request.url).path.rstrip('/')
        for i,c in enumerate(fixture.CARS):
            if path.startswith('/api/') and path.endswith('/cars/'+c['id']+'/contact-options'):
                return r.fulfill(json={'success':True,'data':{'sellerId':c['dealer_id'],'phone':'254712345678' if i==0 else None,'whatsapp':'254712345678' if i==0 else None}})
            if path.startswith('/api/') and path.endswith('/cars/'+c['id']+'/interest'):
                events.append(r.request.post_data_json)
                return r.fulfill(json={'success':True})
            if path.startswith('/api/') and path.endswith('/cars/'+c['id']):
                return r.fulfill(json={'success':True,'data':c})
        return r.fallback()
    ctx.route('**/*',handle)

def snapshot(page,key):
    page.wait_for_selector('[data-catalogue-vehicle]',timeout=25000)
    page.evaluate("async()=>{for(const i of document.querySelectorAll('[data-catalogue-vehicle] img')){i.loading='eager';try{await i.decode()}catch{}} await document.fonts.ready;}")
    page.wait_for_timeout(250)
    measure=page.evaluate(MEASURE)
    report[key]=measure
    if AFTER:
        check(not measure['overflow'],key+' page horizontal overflow')
        for c in measure['cards']:
            label=key+' '+c['id']
            check(c['favOutside'],label+' heart covers photo')
            check(c['actionsContained'],label+' action containment/size')
            check(not c['overflow'],label+' text overflow')
            check(not c['actionTextOverlap'],label+' action/text overlap')
    if any(key.startswith(str(w)+'-') for w in (320,360,390,1440)):
        page.locator('#market-results').screenshot(path=str(OUT/(key+'-catalogue.png')),animations='disabled')
        page.locator('[data-catalogue-vehicle]').first.scroll_into_view_if_needed()
        page.screenshot(path=str(OUT/(key+'-viewport.png')),animations='disabled')

def interactions(page, events):
    first=page.locator('[data-catalogue-vehicle][data-catalogue-vehicle="'+fixture.CARS[0]['id']+'"]')
    contact=first.get_by_test_id('phone-contact-seller')
    contact.click()
    sheet=page.get_by_role('dialog',name='Contact seller')
    sheet.get_by_role('link',name='Call seller').wait_for()
    check(sheet.get_by_role('link',name='Call seller').get_attribute('href')=='tel:+254712345678','call route')
    wa=sheet.get_by_role('link',name='WhatsApp seller').get_attribute('href')
    check(wa.startswith('https://wa.me/254712345678?text=') and fixture.CARS[0]['id'] in wa,'WhatsApp route and listing reference')
    check(sheet.get_by_role('button',name='Chat on KAYARD').count()==1,'independent chat option')
    page.screenshot(path=str(OUT/'390-contact.png'),animations='disabled')
    sheet.get_by_role('button',name='Close').click()
    other=page.locator('[data-catalogue-vehicle="'+fixture.CARS[1]['id']+'"]')
    other.get_by_test_id('phone-contact-seller').click()
    sheet=page.get_by_role('dialog',name='Contact seller')
    sheet.get_by_text('This seller has not enabled public WhatsApp contact.').wait_for()
    check(sheet.get_by_role('link',name='Call seller').count()==0,'unpublished phone remains unavailable')
    check(sheet.get_by_role('link',name='WhatsApp seller').count()==0,'unpublished WhatsApp remains unavailable')
    sheet.get_by_role('button',name='Close').click()
    heart=first.locator('.kayard-vc-favorite')
    heart.click()
    page.get_by_text('Vehicle saved',exact=True).wait_for()
    check(heart.get_attribute('aria-pressed')=='true','guest saved UI')
    page.screenshot(path=str(OUT/'390-saved.png'),animations='disabled')
    page.get_by_role('button',name='Continue browsing').click()
    page.reload(wait_until='domcontentloaded')
    heart.wait_for()
    check(heart.get_attribute('aria-pressed')=='true','guest saved persists')
    heart.click()
    page.wait_for_timeout(300)
    check(heart.get_attribute('aria-pressed')=='false','guest unsaved')
    check(any(e.get('kind')=='guest_saved' for e in events) and any(e.get('kind')=='guest_removed' for e in events),'anonymous interest events')
    check(all(set(e)=={'eventId','kind'} for e in events),'anonymous events contain no buyer identity')
    # Only check sign-in route; do not create a real conversation or send a message.
    heart.click()
    page.get_by_role('button',name='Chat with seller').click()
    page.wait_for_timeout(500)
    check('contact%3Dchat' in page.url or 'contact=chat' in page.url,'guest enquiry preserves explicit vehicle context')

def signed_in_interactions(browser):
    """A synthetic authenticated buyer; every request is intercepted, never a real customer."""
    events=[]; requests=[]; saved=set(); start_requests=[]; transcript_requests=[]
    buyer_id=fixture.ID(200); thread_id=fixture.ID(201); other_id=fixture.ID(202)
    car=fixture.CARS[0]; seller_id=car['dealer_id']
    ctx=browser.new_context(viewport={'width':390,'height':860},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block')
    setup(ctx,'light',events)
    def auth(r):
        path=urlparse(r.request.url).path.rstrip('/')
        method=r.request.method
        if path.endswith('/auth/me'):
            return r.fulfill(json={'success':True,'user':{'id':buyer_id,'name':'Fixture Buyer','role':'user','status':'approved','email':'buyer@example.test','emailVerified':True,'phoneVerified':True}})
        if path.endswith('/favorites') and method=='GET':
            rows=[c for c in fixture.CARS if c['id'] in saved]
            return r.fulfill(json={'success':True,'favorites':rows,'total':len(rows),'pagination':{'page':1,'limit':100,'total':len(rows),'pages':1}})
        if path.endswith('/favorites/'+car['id']) and method in ('POST','DELETE'):
            requests.append(method)
            if method=='POST': saved.add(car['id'])
            else: saved.discard(car['id'])
            return r.fulfill(json={'success':True,'favorited':method=='POST'})
        if path.endswith('/chat') and method=='POST':
            start_requests.append(r.request.post_data_json)
            return r.fulfill(status=201,json={'success':True,'chat':{'id':thread_id}})
        if path.endswith('/chat') and method=='GET':
            def thread(id,seller,vehicle):
                return {'id':id,'participants':[{'id':buyer_id,'name':'Fixture Buyer'},{'id':seller,'name':vehicle+' seller','publicRole':'Dealer'}],'car':{'id':car['id'],'title':vehicle,'price':car['price'],'images':[]},'lastMessageAt':'2026-12-31T08:00:00Z','updatedAt':'2026-12-31T08:00:00Z','unreadCount':0}
            return r.fulfill(json={'success':True,'chats':[thread(other_id,fixture.ID(91),'Other'),thread(thread_id,seller_id,'Requested Golf')] if start_requests else []})
        if path.endswith('/chat/unread'): return r.fulfill(json={'success':True,'unread':0})
        if '/chat/' in path and path.endswith('/messages'):
            transcript_requests.append(path.split('/')[-2])
            return r.fulfill(json={'success':True,'messages':[]})
        if '/chat/' in path and path.endswith('/seen'): return r.fulfill(json={'success':True})
        return r.fallback()
    ctx.route('**/*',auth)
    page=ctx.new_page()
    with page.expect_response(lambda response: urlparse(response.url).path.rstrip('/').endswith('/favorites') and response.request.method=='GET',timeout=25000):
        page.goto(BASE,wait_until='domcontentloaded')
    heart=page.locator('[data-catalogue-vehicle="'+car['id']+'"] .kayard-vc-favorite')
    # Wait for authenticated favorites bootstrap before changing state.
    expect(heart).to_have_attribute('aria-pressed','false',timeout=25000)
    heart.click()
    page.get_by_text('Vehicle saved',exact=True).wait_for(timeout=15000)
    check(requests==['POST'],'signed-in favorite writes desired state')
    check(not start_requests,'ordinary authenticated favorite never creates an enquiry')
    page.get_by_role('button',name='Continue browsing').click()
    page.reload(wait_until='domcontentloaded')
    expect(heart).to_have_attribute('aria-pressed','true',timeout=15000)
    heart.click()
    expect(heart).to_have_attribute('aria-pressed','false',timeout=15000)
    check(requests==['POST','DELETE'],'signed-in unfavorite persists')
    heart.click()
    page.get_by_text('Vehicle saved',exact=True).wait_for(timeout=15000)
    page.get_by_role('button',name='Chat with seller').click()
    page.wait_for_url('**thread='+thread_id,timeout=15000)
    page.wait_for_timeout(1200)
    check(start_requests==[{'carId':car['id'],'recipientId':seller_id}],'explicit chat starts one owner-bound enquiry')
    check(thread_id in transcript_requests and other_id not in transcript_requests,'correct requested conversation loads, not first inbox row')
    page.screenshot(path=str(OUT/'390-signed-in-chat.png'),animations='disabled')
    page.reload(wait_until='domcontentloaded')
    page.wait_for_timeout(1600)
    check(start_requests==[{'carId':car['id'],'recipientId':seller_id}],'conversation refresh does not create another lead')
    check(other_id not in transcript_requests,'conversation refresh does not open unrelated thread')
    ctx.close()

def desktop_interactions(page):
    car=fixture.CARS[0]
    first=page.locator('[data-catalogue-vehicle="'+car['id']+'"]')
    first.locator('.kayard-vc-call').click()
    sheet=page.get_by_role('dialog',name='Call seller')
    sheet.get_by_role('link',name='Call seller').wait_for()
    check(sheet.get_by_role('link',name='WhatsApp seller').count()==0,'desktop call opens only call channel')
    sheet.get_by_role('button',name='Close').click()
    first.locator('.kayard-vc-whatsapp').click()
    sheet=page.get_by_role('dialog',name='WhatsApp seller')
    sheet.get_by_role('link',name='WhatsApp seller').wait_for()
    check(sheet.get_by_role('link',name='Call seller').count()==0,'desktop WhatsApp opens only WhatsApp channel')
    sheet.get_by_role('button',name='Close').click()
    first.locator('.kayard-vc-cta').click()
    page.get_by_text('Back to results',exact=True).wait_for()
    check(car['id'] in page.url,'desktop details uses correct listing URL')
    page.get_by_text('Back to results',exact=True).click()
    expect(page.get_by_text('Back to results',exact=True)).to_be_hidden()
    check(car['id'] not in page.url,'desktop back to results restores catalogue')

def main():
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=fixture.CHROME,args=['--no-sandbox'])
        for w in WIDTHS:
            for theme in ('light','dark'):
                events=[]
                ctx=browser.new_context(viewport={'width':w,'height':860},device_scale_factor=1,color_scheme=theme,reduced_motion='reduce',service_workers='block',is_mobile=w<768,has_touch=w<768)
                setup(ctx,theme,events)
                page=ctx.new_page()
                page.goto(BASE,wait_until='domcontentloaded')
                if w<768:
                    snapshot(page,f'{w}-{theme}-mobile')
                    if AFTER and w==390 and theme=='light': interactions(page,events)
                else:
                    snapshot(page,f'{w}-{theme}-grid')
                    if AFTER and w==1440 and theme=='light':
                        try: desktop_interactions(page)
                        except Exception as exc: failures.append('desktop browser interaction: '+str(exc))
                    page.get_by_role('button',name='List view').click()
                    page.wait_for_selector('[data-catalogue-vehicle][data-layout=list]')
                    snapshot(page,f'{w}-{theme}-list')
                ctx.close()
        if AFTER:
            try: signed_in_interactions(browser)
            except Exception as exc: failures.append('signed-in browser interaction: '+str(exc))
        browser.close()
    (OUT/'report.json').write_text(json.dumps({'measurements':report,'failures':failures},indent=2))
    if failures:
        print('\n'.join(failures))
        raise SystemExit(1)
if __name__=='__main__': main()
