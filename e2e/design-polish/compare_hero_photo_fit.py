"""Compare geometry, protected styles and pixels outside the photo pane."""
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw
import json

def read(phase):
    return {r['name']: r for r in json.loads(Path(f'{phase}/measurements.json').read_text())}

before, after = read('before'), read('after')
report = []
for name in sorted(set(before) | set(after)):
    try:
        old, new = before[name], after[name]
        assert old['status'] == new['status'] == 'PASS', (old.get('failure'), new.get('failure'))
        a,b = old['measurements'],new['measurements']
        assert a['geometry'].keys() == b['geometry'].keys()
        for key, rect in a['geometry'].items():
            actual = b['geometry'][key]
            if rect is None:
                assert actual is None,key
            else:
                assert actual is not None and all(abs(rect[k]-actual[k]) <= 1 for k in rect), (key,rect,actual)
        for key in ['protectedStyles','overlay','source','alt','loading','decoding','priority','natural','visibleText']:
            assert a[key] == b[key],(key,a[key],b[key])
        # Do not mask the diagonal, copy or caption; only the photo rectangle
        # can change. One antialias pixel of tolerance at the pane edge.
        with Image.open(f'before/{name}.png') as oi, Image.open(f'after/{name}.png') as ni:
            assert oi.size == ni.size,(oi.size,ni.size)
            diff = ImageChops.difference(oi.convert('RGB'),ni.convert('RGB'))
            h,p = a['geometry']['hero'],a['geometry']['pane']
            ImageDraw.Draw(diff).rectangle((int(p['x']-h['x'])-1,int(p['y']-h['y'])-1,round(p['x']-h['x']+p['width'])+1,round(p['y']-h['y']+p['height'])+1),fill=(0,0,0))
            changed = sum(pixel != (0,0,0) for pixel in diff.getdata()) / (oi.width*oi.height)
            assert changed <= .005,('pixel difference outside photographic area',changed)
        report.append({'name':name,'status':'PASS','beforeFit':a['fit'],'afterFit':b['fit'],'cropFraction':b['crop'],'protectedPixelChange':changed})
    except Exception as exc:
        report.append({'name':name,'status':'FAIL','error':str(exc)})
Path('hero-fit-comparison.json').write_text(json.dumps(report,indent=2))
for r in report: print(json.dumps(r))
assert len(report)==120 and all(r['status']=='PASS' for r in report),'incomplete or changed protected hero geometry'
