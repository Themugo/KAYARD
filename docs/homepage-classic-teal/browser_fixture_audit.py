from playwright.sync_api import sync_playwright
from pathlib import Path
from urllib.parse import urlparse,parse_qs
import json, os
out=Path('docs/homepage-classic-teal/browser-evidence');out.mkdir(exist_ok=True)
fix=Path('scripts/fixtures/hero')
fixtures=['wide-landscape-busy','portrait-plain','square-plain','landscape-busy-pickup','small-subject','large-subject','hatchback-4x3','sedan-21x9']
makes=[('Toyota','Land Cruiser V8','SUV'),('Subaru','Forester','SUV'),('Mazda','Demio','Hatchback'),('Toyota','Hilux Double Cab','Pickup'),('Nissan','Note','Hatchback'),('Mercedes-Benz','GLE 350','SUV'),('Honda','Fit','Hatchback'),('BMW','520d','Sedan')]
cars=[dict(id=f'h{i}',_id=f'h{i}',brand=m,make=m,model=n,year=2018+i,title=f'{2018+i} {m} {n}',description='Isolated local test fixture',price=3200000+i*250000,mileage=40000+i*3000,fuel='Petrol',transmission='Automatic',bodyType=b,location='Nairobi',status='available',approved=True,featured=i<4,images=[dict(url=f'https://fixtures.kayard.test/fixtures/hero/{fixtures[i]}.svg')],dealer=dict(_id='d1',role='dealer',name='Fixture Dealer')) for i,(m,n,b) in enumerate(makes)]
results=[]
def setup(page):
 def route(r):
  u=urlparse(r.request.url);p=u.path;q=parse_qs(u.query)
  if '/fixtures/hero/' in p:
   f=fix/Path(p).name
   return r.fulfill(status=200,content_type='image/svg+xml',body=f.read_bytes()) if f.exists() else r.fulfill(status=404)
  if '/api/' not in p:
   if u.hostname not in ['127.0.0.1','localhost']: return r.abort()
   return r.continue_()
  def js(data,status=200): return r.fulfill(status=status,content_type='application/json',body=json.dumps(data))
  if p.endswith('/auth/csrf'):return js(dict(success=True,csrfToken='x'*48))
  if p.endswith('/auth/me'):return js(dict(success=False),401)
  if 'featured-campaigns' in p:return js(dict(success=True,carIds=[]))
  if p.endswith('/public-content/partners'):return js(dict(success=True,data=dict(enabled=True,heading='Our partners',showDesktop=True,showMobile=True,partners=[])))
  if '/api/cars' in p:
   bs=q.get('body',q.get('bodyType',['All']))[0];kw=q.get('search',q.get('q',q.get('keyword',[''])))[0].lower()
   c=[x for x in cars if (bs=='All' or x['bodyType']==bs) and (not kw or kw in x['title'].lower()) and (q.get('featured',['false'])[0]!='true' or x['featured'])]
   return js(dict(success=True,data=c,items=c,cars=c,pagination=dict(page=1,limit=24,total=len(c),pages=1)))
  return js(dict(success=True,data=[],items=[],cars=[],pagination=dict(page=1,limit=24,total=0,pages=1)))
 page.route('**/*',route)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=os.environ.get('HOME_BROWSER_EXECUTABLE') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
 for w,h in [(320,720),(390,844),(430,932),(768,1024),(1024,768),(1440,900),(1750,1000)]:
  for theme in (['light','dark'] if w in [390,768,1440] else ['light']):
   ctx=browser.new_context(viewport=dict(width=w,height=h),device_scale_factor=1,is_mobile=w<768,has_touch=w<768,color_scheme=theme)
   ctx.add_init_script(script=f"localStorage.setItem('kayard_theme_preference','{theme}');localStorage.setItem('kayard_theme_mode','{theme}');localStorage.setItem('kayard_theme','{theme}');")
   page=ctx.new_page();setup(page);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.goto('http://127.0.0.1:4173/',wait_until='domcontentloaded');page.wait_for_selector('[data-testid="inventory-grid"]',timeout=20000);page.wait_for_timeout(600)
   data=page.evaluate('''()=>{const q=s=>document.querySelector(s);const rect=e=>e?.getBoundingClientRect();const imgs=[...document.querySelectorAll('.kk-hero__img')];let cards=[...document.querySelectorAll('[data-testid="inventory-grid"] > *')];return {theme:document.documentElement.dataset.theme,overflow:document.documentElement.scrollWidth>innerWidth+1,hero:Math.round(rect(q('.kk-hero'))?.height||0),heroImage:imgs[0]?.naturalWidth||0,columns:new Set(cards.map(c=>Math.round(rect(c).left))).size,cardOverflow:cards.filter(c=>c.scrollWidth>c.clientWidth+2).length,partner:!!q('.kayard-partners-strip'),categoryCount:document.querySelectorAll('.kayard-home-category-strip').length,bodyDuplicate:!!q('#sidebar-body'),logoWidth:q('#brand-logo img')?.naturalWidth||0,ctas:[...document.querySelectorAll('.kk-hero__cta')].map(b=>Math.round(rect(b).height))}}''')
   data.update(width=w,height=h,errors=errors);results.append(data);print(data,flush=True)
   if w in (390,768,1440): page.screenshot(path=str(out/f'homepage-{w}-{theme}.png'),full_page=True)
   if w==1440 and theme=='light':
    nextbtn=page.get_by_role('button',name='Next featured vehicle')
    if nextbtn.count():
     old=page.locator('.kk-hero__img').get_attribute('src');nextbtn.click();page.wait_for_timeout(300);print('carousel changed:',old!=page.locator('.kk-hero__img').get_attribute('src'),flush=True)
    page.get_by_role('button',name='SUV category').click();page.wait_for_timeout(700);print('SUV active:',page.get_by_role('button',name='SUV category').get_attribute('aria-pressed'),flush=True)
   if w==390 and theme=='light':
    page.get_by_role('button',name='Open inventory filters').click();page.wait_for_timeout(200);print('mobile filter visible:',page.get_by_label('Location filter').is_visible(),flush=True);page.screenshot(path=str(out/'homepage-mobile-filter.png'))
   ctx.close()
 browser.close()
(out/'browser-results.json').write_text(json.dumps(results,indent=2))
assert all(not v['overflow'] and not v['cardOverflow'] and v['categoryCount']==1 and not v['bodyDuplicate'] and v['partner'] and v['heroImage'] and not v['errors'] and min(v['ctas'])>=44 for v in results), 'One or more viewport assertions failed; review browser-results.json.'
