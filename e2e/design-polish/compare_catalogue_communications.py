"""Compare exact screenshot fixture measurements without permitting photo or hero regressions."""
import json,sys,statistics
before,after=[json.load(open(p)) for p in sys.argv[1:3]]
errors=[]; reductions={}
def eq(a,b,what):
    if bool(a)!=bool(b) or (a and any(abs(a[k]-b[k])>1 for k in ('w','h'))): errors.append(what)
for key,old in before['measurements'].items():
    new=after['measurements'].get(key)
    if not new: errors.append(key+' missing'); continue
    eq(old['hero'],new['hero'],key+' hero geometry')
    old_cards={c['id']:c for c in old['cards']};new_cards={c['id']:c for c in new['cards']}
    if old_cards.keys()!=new_cards.keys(): errors.append(key+' card count changed'); continue
    for id,a in old_cards.items():
        b=new_cards[id]
        for name in ('media','img'): eq(a[name],b[name],key+' '+id+' '+name+' geometry')
        for name in ('fit','position','transform','src'):
            if a[name]!=b[name]: errors.append(key+' '+id+' '+name+' changed')
        if key.endswith('mobile'):
            if abs(a['card']['w']-b['card']['w'])>1 or b['card']['h']>a['card']['h']+1:
                errors.append(key+' '+id+' mobile density '+str(round(a['card']['h'],1))+' -> '+str(round(b['card']['h'],1)))
    ha=statistics.mean(c['card']['h'] for c in old_cards.values());hb=statistics.mean(c['card']['h'] for c in new_cards.values())
    reductions[key]=round(100*(ha-hb)/ha,2)
    if key.endswith(('grid','list')) and hb>ha+1: errors.append(key+' desktop average card height increased')
print(json.dumps({'height_reduction_percent':reductions,'failures':errors},indent=2))
if errors: sys.exit(1)
