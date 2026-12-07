from playwright.sync_api import sync_playwright
import requests, time, json
T=open('/tmp/admintoken').read().strip()
def log(*a): print(*a, flush=True)
cur=lambda: requests.get('http://127.0.0.1:5055/api/featured-campaigns/current').json()['carIds']
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1440,'height':1100})
    ctx.add_cookies([{'name':'token','value':T,'domain':'127.0.0.1','path':'/'}])
    pg=ctx.new_page()
    pg.goto('http://127.0.0.1:3100/admin/featured-vehicles',wait_until='domcontentloaded'); pg.get_by_label('Search vehicles').wait_for(timeout=20000)
    pg.locator('table tbody tr',has_text='Subaru').get_by_role('button',name='Edit').click(); pg.wait_for_timeout(500)
    pg.get_by_label('Display order').fill('3'); pg.get_by_role('button',name='Save changes').click(); pg.wait_for_timeout(1800)
    log('edit saved; public order:',cur())
    ctx.close()
    # real homepage, anonymous visitor, desktop; observe rotation
    for w,h in [(1440,900),(390,844)]:
        c=b.new_context(viewport={'width':w,'height':h}); pg=c.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e)[:120])); pg.on('console',lambda m: errs.append(m.text[:120]) if m.type=='error' and 'font' not in m.text.lower() else None)
        pg.goto('http://127.0.0.1:3100/',wait_until='domcontentloaded'); pg.wait_for_selector('[data-testid=hero-caption]',timeout=30000)
        def state(): 
            return pg.evaluate("""()=>({t:document.querySelector('[data-testid=hero-caption] .kk-hero__panel-title')?.textContent, count:document.querySelector('.kk-hero__count')?.textContent, href:document.querySelector('[data-testid=hero-caption] a,[data-testid=hero-caption] button.kk-hero__view')?.getAttribute('href')})""")
        seen=[]; t0=time.time()
        while time.time()-t0<24:
            s=state(); 
            if not seen or seen[-1][1]!=s['t']: seen.append((round(time.time()-t0,1),s['t'],s['count']))
            time.sleep(0.5)
        log(w,'auto-rotation timeline (s, title, count):',seen)
        pg.screenshot(path=f'/tmp/shots/rot-{w}.png')
        # manual: pause button, next, prev, dot
        tit=lambda: pg.evaluate("document.querySelector('[data-testid=hero-caption] .kk-hero__panel-title')?.textContent")
        a=tit(); pg.get_by_role('button',name=__import__('re').compile('next',__import__('re').I)).first.click(); pg.wait_for_timeout(900); b1=tit()
        pg.get_by_role('button',name=__import__('re').compile('prev',__import__('re').I)).first.click(); pg.wait_for_timeout(900); c1=tit()
        log(w,'next/prev:',a,'->',b1,'->',c1,'| differs',a!=b1,'returns',a==c1)
        pg.get_by_role('button',name=__import__('re').compile('pause',__import__('re').I)).first.click(); x=tit(); pg.wait_for_timeout(9000); y=tit(); log(w,'paused holds:',x==y)
        # routing: View Vehicle
        pg.get_by_role('link',name=__import__('re').compile('View Vehicle',__import__('re').I)).first.click() if pg.get_by_role('link',name=__import__('re').compile('View Vehicle',__import__('re').I)).count() else pg.get_by_role('button',name=__import__('re').compile('View Vehicle',__import__('re').I)).first.click()
        pg.wait_for_timeout(2500); log(w,'after View Vehicle url:',pg.url, '| title present:', (tit() or '')[:30] if False else '')
        log(w,'errors:',errs[:3]); c.close()
    b.close()
