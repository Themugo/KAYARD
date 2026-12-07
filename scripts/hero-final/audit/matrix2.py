import json
from playwright.sync_api import sync_playwright
FX=['syn-hatch-320x240','syn-sedan-640x480','syn-suv-1024x768','syn-pickup-1280x720','syn-van-1600x900','syn-minibus-1920x1080','syn-portrait-800x1000','syn-square-1000','syn-bus-2400x700','syn-lorry-3000x900','syn-tractor-2000x1000','red-right-trees','blue-wide-left']
W=[320,360,375,390,414,430,768,820,1024,1280,1366,1440,1600,1920]
fails=[];n=0
with sync_playwright() as p:
    b=p.chromium.launch()
    for w in W:
        pg=b.new_page(viewport={'width':w,'height':900 if w>=700 else 800})
        for fx in FX:
            for extra in ['', '&long=1&price=1']:
                pg.goto(f'http://127.0.0.1:3100/hero-harness.html?fx={fx}&i=0{extra}'); pg.wait_for_function("document.querySelector('.kk-hero__img') && document.querySelector('.kk-hero__img').complete && document.querySelector('.kk-hero__img').naturalWidth>0"); pg.wait_for_timeout(250)
                r=pg.evaluate("""()=>{const img=document.querySelector('.kk-hero__img');const pic=img.parentElement;const ib=img.getBoundingClientRect();const nat=img.naturalWidth/img.naturalHeight;
                const bx=ib.width/ib.height; const panel=document.querySelector('.kk-hero__panel').getBoundingClientRect(); const copy=document.querySelector('.kk-hero__copy').getBoundingClientRect(); const trust=document.querySelector('.kk-hero__trust'); const tb=trust.getBoundingClientRect();
                const inter=(a,b)=>!(a.right<=b.left+1||a.left>=b.right-1||a.bottom<=b.top+1||a.top>=b.bottom-1);
                const cs=getComputedStyle(img); const boxy=[img,pic,pic.parentElement,pic.parentElement.parentElement].map(e=>{const c=getComputedStyle(e);return (parseFloat(c.borderTopWidth)>0||parseFloat(c.borderLeftWidth)>0||parseFloat(c.borderRightWidth)>0||parseFloat(c.borderBottomWidth)>0||c.boxShadow!=='none'||c.outlineStyle!=='none'||(c.backgroundColor!=='rgba(0, 0, 0, 0)')||c.backgroundImage!=='none'||parseFloat(c.paddingTop)>0&&e===img&&false)}).some(Boolean); const sh=document.querySelector('.kk-hero__shortcuts').getBoundingClientRect();
                const vw=document.documentElement.clientWidth;
                return {boxy,nat,bx,fit:cs.objectFit,filter:cs.filter,transform:cs.transform,mask:cs.maskImage||cs.webkitMaskImage,overflowX:document.documentElement.scrollWidth>vw,
                  panelOverImg:inter(panel,ib),copyOverPanel:inter(copy,panel),copyOverImg:inter(copy,ib),trustVisible:getComputedStyle(trust).display!=='none',trustOverImg:getComputedStyle(trust).display!=='none'&&inter(tb,ib),trustOverPanel:getComputedStyle(trust).display!=='none'&&inter(tb,panel),
                  imgW:Math.round(ib.width),imgH:Math.round(ib.height),imgInView:ib.left>=-1&&ib.right<=vw+1,tilesOverImg:inter(sh,ib),
                  panelOverflow:panel.right>vw+1}}""")
                n+=1
                bad=[]
                if abs(r['nat']-r['bx'])/r['nat']>0.02 and r['bx']>0 : bad.append(f"box ratio {r['bx']:.3f} != natural {r['nat']:.3f}")
                if r['fit']!='contain': bad.append('object-fit '+r['fit'])
                if r['filter']!='none' or r['transform']!='none': bad.append('filter/transform')
                if r['mask'] not in ('none',None,''): bad.append('mask')
                if r['boxy']: bad.append('visible box styling (border/background/shadow/outline) around the photograph')
                if r['overflowX']: bad.append('horizontal overflow')
                for k in ['panelOverImg','copyOverPanel','copyOverImg','trustOverImg','trustOverPanel','tilesOverImg','panelOverflow']:
                    if r[k]: bad.append(k)
                if not r['imgInView']: bad.append('image outside viewport')
                if w<600 and r['trustVisible']: bad.append('trust visible on phone')
                if w>=600 and not r['trustVisible']: bad.append('trust hidden on tablet/desktop')
                if bad: fails.append((w,fx,extra,bad,r['imgW'],r['imgH']))
        pg.close()
    b.close()
print('cases',n,'fails',len(fails))
for f in fails[:40]: print(f)
