from playwright.sync_api import sync_playwright
import re, json
AX=open('/home/claude/repo/node_modules/axe-core/axe.min.js').read()
def log(*a): print(*a, flush=True)
with sync_playwright() as p:
    b=p.chromium.launch()
    for w,h in [(1440,900),(820,1000),(390,844)]:
        c=b.new_context(viewport={'width':w,'height':h}); c.route('**/uploads/**',lambda r:r.fulfill(path='/home/claude/repo/public/_fx/mazda-jacaranda-complete.jpg',content_type='image/jpeg')); pg=c.new_page()
        pg.add_init_script("""window.__cls=0;window.__lcp=0;window.__sh=[];new PerformanceObserver(l=>{for(const e of l.getEntries()){if(!e.hadRecentInput){window.__cls+=e.value;window.__sh.push([Math.round(e.startTime),+e.value.toFixed(4),(e.sources||[]).map(s=>(s.node&&(s.node.className||s.node.nodeName)||'?').toString().slice(0,50))])}}}).observe({type:'layout-shift',buffered:true});new PerformanceObserver(l=>{for(const e of l.getEntries()){window.__lcp=e.startTime}}).observe({type:'largest-contentful-paint',buffered:true});""")
        pg.goto('http://127.0.0.1:3200/',wait_until='domcontentloaded'); pg.wait_for_selector('[data-testid=hero-caption]',timeout=30000); pg.wait_for_selector('.kk-hero__vehicle img, [data-testid=hero-caption] ~ * img, img.kk-hero__img',timeout=20000); pg.wait_for_timeout(5000); pg.screenshot(path=f'/tmp/shots/realhome-{w}.png')
        log(w,'shifts',pg.evaluate('window.__sh')); log(w,'CLS',round(pg.evaluate('window.__cls'),4),'LCP ms',round(pg.evaluate('window.__lcp')))
        im=pg.evaluate("""()=>{const i=(document.querySelector('.kk-hero__vehicle img')||document.querySelector('img.kk-hero__img'));if(!i) return 'no <img> on current slide (placeholder)';const e=performance.getEntriesByName(i.currentSrc)[0];return {src:i.currentSrc.slice(-60),nat:[i.naturalWidth,i.naturalHeight],shown:[Math.round(i.getBoundingClientRect().width),Math.round(i.getBoundingClientRect().height)],loading:i.loading,fetchpriority:i.getAttribute('fetchpriority'),decoding:i.decoding,width:i.getAttribute('width'),height:i.getAttribute('height'),alt:i.alt,bytes:e?e.transferSize||e.encodedBodySize:null}}""")
        log(w,'hero img',im)
        pg.add_script_tag(content=AX)
        r=pg.evaluate("axe.run('[data-testid=premium-hero]',{runOnly:['wcag2a','wcag2aa','wcag21aa','best-practice']}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,html:v.nodes[0].html.slice(0,120)})))")
        log(w,'axe hero violations',json.dumps(r))
        # target sizes & keyboard
        sm=pg.evaluate("""()=>[...document.querySelectorAll('[data-testid=premium-hero] button, [data-testid=premium-hero] a')].map(e=>{const r=e.getBoundingClientRect();return [e.getAttribute('aria-label')||e.textContent.trim().slice(0,18),Math.round(r.width),Math.round(r.height)]}).filter(x=>x[1]<24||x[2]<24)""")
        log(w,'controls <24px:',sm)
        # reduced motion honoured?
        # tab order
        pg.keyboard.press('Tab'); 
        foc=[]
        for _ in range(14):
            pg.keyboard.press('Tab'); foc.append(pg.evaluate("(document.activeElement.getAttribute('aria-label')||document.activeElement.textContent||'').trim().slice(0,22)"))
        log(w,'tab sequence',foc)
        # shortcuts
        for name in ['Find a Car','Sell a Car','Auctions','Verified']:
            pg2=c.new_page(); pg2.goto('http://127.0.0.1:3200/',wait_until='domcontentloaded'); pg2.wait_for_selector('[data-testid=hero-caption]',timeout=30000)
            u0=pg2.url; before=pg2.evaluate("document.body.innerText.length")
            pg2.get_by_role('button',name=re.compile(name,re.I)).first.click() if pg2.get_by_role('button',name=re.compile(name,re.I)).count() else pg2.get_by_role('link',name=re.compile(name,re.I)).first.click()
            pg2.wait_for_timeout(2500)
            log(w,'tile',name,'->',pg2.url.replace('http://127.0.0.1:3200',''),'| body changed',pg2.evaluate("document.body.innerText.length")!=before or pg2.url!=u0)
            pg2.close()
        c.close()
    b.close()
