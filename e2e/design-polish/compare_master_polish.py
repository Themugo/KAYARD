"""Compare exactly paired real-browser regions; never approve missing evidence."""
from pathlib import Path
from PIL import Image, ImageChops
import json

widths = [360,375,390,430,480,768,1024,1280,1366,1440,1600,1920]
def results(phase):
    return {(r['theme'],r['width']):r for r in json.loads(Path(f'{phase}/measurements.json').read_text()) if 'width' in r}
def pixels(theme, width, region):
    path = f'{theme}-{width}-{region}.png'
    with Image.open(f'before/{path}') as old, Image.open(f'after/{path}') as new:
        if old.size != new.size:
            return {'before':old.size, 'after':new.size, 'pass':False}
        diff = ImageChops.difference(old.convert('RGB'),new.convert('RGB'))
        changed = sum(pixel != (0,0,0) for pixel in diff.getdata()) / (old.width * old.height)
        return {'size':old.size,'changedPixelFraction':changed,'pass':changed <= .005}
before,after = results('before'),results('after')
report=[]
for theme in ['light','dark']:
    for w in widths:
        r={'theme':theme,'width':w,'checks':{}}
        try:
            old,new=before[theme,w],after[theme,w]
            m,n=old['measurements'],new['measurements']
            r['checks']['heroFootprint']={'pass':all(abs(m['hero'][k]-n['hero'][k]) <= 1 for k in ('width','height'))}
            if w<=1024:r['checks']['protectedHero']=pixels(theme,w,'hero')
            if w>=768:r['checks']['protectedCatalogue']=pixels(theme,w,'catalogue')
            if w>1024:
                r['checks']['photoWidth']={'before':m['image']['width'],'after':n['image']['width'],'pass':n['image']['width'] >= m['image']['width']-1}
            r['status']='PASS' if old['status']==new['status']=='PASS' and all(c['pass'] for c in r['checks'].values()) else 'FAIL'
        except Exception as exc:
            r.update(status='FAIL',error=str(exc))
        report.append(r)
Path('protected-comparison.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
assert len(report)==24 and all(r['status']=='PASS' for r in report),'Protected design regression or missing browser evidence'
