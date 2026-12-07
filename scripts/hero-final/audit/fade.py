from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
import numpy as np, io, sys
out=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    for w in [390,820,1440,1920]:
        pg=b.new_page(viewport={'width':w,'height':900})
        pg.goto('http://127.0.0.1:3100/hero-harness.html?set=real&price=1'); pg.wait_for_function("document.querySelector('.kk-hero__img')?.complete"); pg.wait_for_timeout(400)
        pic=pg.evaluate("(()=>{const r=document.querySelector('.kk-hero__img').closest('picture,.kk-hero__pic,div').getBoundingClientRect();const i=document.querySelector('.kk-hero__img').getBoundingClientRect();return [r.x,r.y,r.width,r.height,i.x,i.y,i.width,i.height, getComputedStyle(document.querySelector('.kk-hero__img')).objectFit]})()")
        hero=pg.locator('[data-testid=premium-hero]')
        a=Image.open(io.BytesIO(hero.screenshot())).convert('RGB')
        hb=pg.evaluate("(()=>{const r=document.querySelector('[data-testid=premium-hero]').getBoundingClientRect();return [r.x,r.y]})()")
        pg.add_style_tag(content=".kk-hero__img, .kk-hero__img *, picture, .kk-hero__frame *{-webkit-mask-image:none!important;mask-image:none!important}")
        pg.wait_for_timeout(200)
        c=Image.open(io.BytesIO(hero.screenshot())).convert('RGB')
        d=np.asarray(ImageChops.difference(a,c)).max(axis=2)
        x,y,ww,hh=[int(v) for v in pic[4:8]]; x-=int(hb[0]); y-=int(hb[1])
        reg=np.asarray(c)[y:y+hh,x:x+ww].astype(int)
        red=(reg[:,:,0]>150)&(reg[:,:,1]<70)&(reg[:,:,2]<80)
        ys,xs=np.nonzero(red)
        dd=d[y:y+hh,x:x+ww]
        affected=dd>24
        # of red (vehicle) pixels how many are visibly affected by mask
        vh=(affected&red).sum()/max(1,red.sum())
        # mean change over red pixels
        print(w,'img box',pic[4:8],'fit',pic[8],'| vehicle bbox x %.0f-%.0f%% y %.0f-%.0f%%'%(xs.min()/ww*100,xs.max()/ww*100,ys.min()/hh*100,ys.max()/hh*100),'| red px visibly altered by fade: %.2f%%'%(vh*100),'| mean delta on red %.1f'%(dd[red].mean()))
        # hard-edge check on masked version: step across each edge of img box in a
        A=np.asarray(a).astype(int)
        def step(sl_in,sl_out): return abs(A[sl_in].mean(axis=(0,1))-A[sl_out].mean(axis=(0,1))).max()
        X0,X1,Y0,Y1=x,x+ww,y,y+hh
        print('   edge step (RGB levels) L %.1f R %.1f T %.1f B %.1f'%(
          step((slice(Y0+hh//4,Y1-hh//4),slice(X0,X0+2)),(slice(Y0+hh//4,Y1-hh//4),slice(max(0,X0-3),max(1,X0-1)))),
          step((slice(Y0+hh//4,Y1-hh//4),slice(X1-2,X1)),(slice(Y0+hh//4,Y1-hh//4),slice(X1+1,min(A.shape[1],X1+3)))),
          step((slice(Y0,Y0+2),slice(X0+ww//4,X1-ww//4)),(slice(max(0,Y0-3),max(1,Y0-1)),slice(X0+ww//4,X1-ww//4))),
          step((slice(Y1-2,Y1),slice(X0+ww//4,X1-ww//4)),(slice(Y1+1,min(A.shape[0],Y1+3)),slice(X0+ww//4,X1-ww//4)))))
        pg.close()
    b.close()
