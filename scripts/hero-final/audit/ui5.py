from playwright.sync_api import sync_playwright
import re
with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':1440,'height':900}); pg=c.new_page()
    pg.goto('http://127.0.0.1:3100/',wait_until='domcontentloaded'); pg.wait_for_selector('[data-testid=hero-caption]',timeout=30000)
    pg.get_by_role('button',name=re.compile('pause',re.I)).first.click()
    for i in range(3):
        pass
        info=pg.evaluate("""()=>{const cap=document.querySelector('[data-testid=hero-caption]');const els=[...document.querySelectorAll('[data-testid=premium-hero] a, [data-testid=premium-hero] button')].filter(e=>/view/i.test(e.textContent));return {title:cap.querySelector('.kk-hero__panel-title')?.textContent, view:els.map(e=>({tag:e.tagName,txt:e.textContent.trim(),href:e.getAttribute('href'),vis:e.offsetParent!==null, inCaption:cap.contains(e)}))}}""")
        print(info)
        link=pg.get_by_test_id('hero-listing-link')
        link.click(); pg.wait_for_timeout(1500); print('  routed ->',pg.url)
        pg.goto('http://127.0.0.1:3100/',wait_until='domcontentloaded'); pg.wait_for_selector('[data-testid=hero-caption]',timeout=30000)
        pg.get_by_role('button',name=re.compile('pause',re.I)).first.click()
        for _ in range(i+1): pg.get_by_role('button',name=re.compile('next',re.I)).first.click(); pg.wait_for_timeout(700)
    b.close()
