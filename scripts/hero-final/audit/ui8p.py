from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch()
    for w,h in [(820,1000),(1440,900),(390,844)]:
        c=b.new_context(viewport={'width':w,'height':h}); c.route('**/uploads/**',lambda r:r.fulfill(path='/home/claude/repo/public/_fx/mazda-jacaranda-complete.jpg',content_type='image/jpeg')); pg=c.new_page()
        pg.add_init_script("""window.__tl=[];const t0=performance.now();const iv=setInterval(()=>{const hh=document.querySelector('[data-testid=premium-hero]');const st=document.querySelector('.kk-hero__shortcuts');const cs=document.querySelector('.kayard-home-category-strip');const sig=[hh?Math.round(hh.getBoundingClientRect().height):null,cs?Math.round(cs.getBoundingClientRect().top):null];const l=window.__tl[window.__tl.length-1];if(!l||l[1]!==sig[0]||l[2]!==sig[1])window.__tl.push([Math.round(performance.now()-t0),sig[0],sig[1]]);},30);setTimeout(()=>clearInterval(iv),6000);""")
        pg.goto('http://127.0.0.1:3200/',wait_until='domcontentloaded'); pg.wait_for_timeout(6500)
        print(w,pg.evaluate('window.__tl'),flush=True); c.close()
    b.close()
