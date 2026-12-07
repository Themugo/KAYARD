from playwright.sync_api import sync_playwright
import datetime as D
T=open('/tmp/admintoken').read().strip()
def log(*a): print(*a, flush=True)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1440,'height':1100})
    ctx.add_cookies([{'name':'token','value':T,'domain':'127.0.0.1','path':'/'}])
    pg=ctx.new_page(); pg.on('pageerror',lambda e:log('PAGEERR',str(e)[:150]))
    pg.goto('http://127.0.0.1:3100/admin/featured-vehicles',wait_until='domcontentloaded'); pg.get_by_label('Search vehicles').wait_for(timeout=20000)
    # create 2nd via UI with order 2
    pg.get_by_label('Search vehicles').fill('Zqxmxden4c2DraftA'); pg.get_by_role('button',name='Search').click(); pg.wait_for_timeout(1500)
    pg.get_by_role('button',name='Select').first.click()
    t=D.date.today(); pg.get_by_label('Start date').fill(str(t)); pg.get_by_label('End date').fill(str(t+D.timedelta(days=2))); pg.get_by_label('Display order').fill('2')
    pg.get_by_role('button',name='Save campaign').click(); pg.wait_for_timeout(1800)
    rows=lambda: [r.replace('\n',' | ')[:150] for r in pg.locator('table tbody tr').all_inner_texts()]
    for r in rows(): log('ROW',r)
    # pause the Subaru row via UI
    row=pg.locator('table tbody tr',has_text='Subaru'); row.get_by_role('button',name='Pause').click(); pg.wait_for_timeout(1500)
    log('after pause:',[r for r in rows() if 'Subaru' in r])
    import requests; cur=lambda: requests.get('http://127.0.0.1:5055/api/featured-campaigns/current').json()['carIds']
    log('public current after pause:',len(cur()))
    pg.locator('table tbody tr',has_text='Subaru').get_by_role('button',name='Resume').click(); pg.wait_for_timeout(1500)
    log('after resume:',[r for r in rows() if 'Subaru' in r]); log('public current after resume:',len(cur()))
    # edit order of Subaru -> 3 through UI
    pg.locator('table tbody tr',has_text='Subaru').get_by_role('button',name='Edit').click(); pg.wait_for_timeout(500)
    pg.get_by_label('Display order').fill('3'); pg.get_by_role('button',name='Save campaign').click(); pg.wait_for_timeout(1800)
    log('after edit:',[r for r in rows() if 'Subaru' in r]); log('public order:',cur())
    pg.screenshot(path='/tmp/shots/adm-4.png')
    b.close()
