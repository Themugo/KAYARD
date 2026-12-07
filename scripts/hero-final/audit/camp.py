import requests, datetime as D, json
B='http://127.0.0.1:5055'; T=open('/tmp/admintoken').read().strip()
H={'Authorization':'Bearer '+T,'x-csrf-token':'csrftoken123456789','Cookie':'XSRF-TOKEN=csrftoken123456789'}
def r(m,u,j=None,auth=True):
    x=requests.request(m,B+u,json=j,headers=H if auth else {'x-csrf-token':'csrftoken123456789','Cookie':'XSRF-TOKEN=csrftoken123456789'}); 
    try: return x.status_code,x.json()
    except: return x.status_code,x.text[:100]
iso=lambda d:(D.datetime.now(D.timezone.utc)+D.timedelta(**d)).isoformat()
res=[]; 
def chk(n,ok,extra=''): res.append((n,ok)); print(('PASS' if ok else 'FAIL'),n,extra)
# pre-existing live state
s,cur0=r('GET','/api/featured-campaigns/current',auth=False); print('current before',s,json.dumps(cur0)[:200])
s,v=r('GET','/api/admin/featured-campaigns/vehicles?q=&limit=60')
cands=[x for x in v['vehicles'] if x['status']=='available' and x['image'] and not x['deleted']][:3]
chk('vehicle search returns publishable candidates',len(cands)==3,str([c['title'] for c in cands]))
A,Bv,C=cands
ids={}
s,j=r('POST','/api/admin/featured-campaigns',{'carId':A['id'],'startsAt':iso({'minutes':-5}),'endsAt':iso({'hours':2}),'displayOrder':2}); chk('create A (order 2) 201',s==201,str(s)); ids['A']=j['campaign']['id']
s,j=r('POST','/api/admin/featured-campaigns',{'carId':Bv['id'],'startsAt':iso({'minutes':-5}),'endsAt':iso({'hours':2}),'displayOrder':1}); chk('create B (order 1) 201',s==201,str(s)); ids['B']=j['campaign']['id']
s,j=r('POST','/api/admin/featured-campaigns',{'carId':C['id'],'startsAt':iso({'hours':1}),'endsAt':iso({'hours':3}),'displayOrder':3}); chk('create C scheduled 201',s==201,str(s)); ids['C']=j['campaign']['id']; chk('C state scheduled',j['campaign']['state']=='scheduled',j['campaign']['state'])
def cur():
    s,j=r('GET','/api/featured-campaigns/current',auth=False); return j
def order(j):
    k=[k for k in j if isinstance(j[k],list)]
    return j, k
j=cur(); print('current',json.dumps(j)[:400])
