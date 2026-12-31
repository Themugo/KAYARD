"""Reject any changes to locked catalogue image / action geometry and desktop cards."""
import json,sys
before,after=(json.load(open(p)) for p in sys.argv[1:3])
old={r['tag']:r for r in before}
fail=[]
def same(a,b):
    if isinstance(a,dict) and isinstance(b,dict): return all(abs(a[k]-b[k])<=1 for k in a)
    return a==b
for row in after:
    tag=row['tag']; w=int(tag.split('-')[0]); base=old[tag]
    if not same(row['hero'],base['hero']): fail.append(f'{tag}: hero geometry changed')
    prev={c['id']:c for c in base['cards']}
    for c in row['cards']:
        b=prev[c['id']]
        for key in ('media','img','fit','position','fav','contact'):
            if not same(c[key],b[key]): fail.append(f'{tag}: {c["id"]} {key}')
        if abs(c['card']['w']-b['card']['w'])>1 or (w>=768 and not same(c['card'],b['card'])):
            fail.append(f'{tag}: {c["id"]} card dimensions')
        if w<768 and c['card']['h']>b['card']['h']+1: fail.append(f'{tag}: {c["id"]} mobile card grew')
        if w<768 and abs(c['card']['h']-b['card']['h'])>1: print(f'{tag}: {c["id"]} text-dependent height {b["card"]["h"]:.1f} -> {c["card"]["h"]:.1f}')
print('Geometry failures:',len(fail));print('\n'.join(fail))
sys.exit(bool(fail))
