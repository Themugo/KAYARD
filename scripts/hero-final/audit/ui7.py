from playwright.sync_api import sync_playwright
import re
with sync_playwright() as p:
    b=p.chromium.launch()
    for w,h in [(1440,900),(1024,800),(820,1000),(390,844),(320,700)]:
        c=b.new_context(viewport={'width':w,'height':h}); c.route('**/uploads/**',lambda r:r.fulfill(path='/home/claude/repo/public/_fx/mazda-jacaranda-complete.jpg',content_type='image/jpeg')); pg=c.new_page()
        pg.add_init_script("window.__t=[];")
        pg.goto('http://127.0.0.1:3100/',wait_until='domcontentloaded'); pg.wait_for_selector('[data-testid=hero-caption]',timeout=30000)
        H="Math.round(document.querySelector('[data-testid=premium-hero]').getBoundingClientRect().height)"
        hs=[pg.evaluate(H)]
        for t in range(14): pg.wait_for_timeout(500); hs.append(pg.evaluate(H))
        pg.get_by_role('button',name=re.compile('pause',re.I)).first.click()
        per=[]
        for i in range(3):
            per.append(pg.evaluate(H)); pg.get_by_role('button',name=re.compile('next',re.I)).first.click(); pg.wait_for_timeout(700)
        print(w,'height timeline during load/rotation:',hs,'| per-slide:',per,flush=True)
        c.close()
    b.close()
