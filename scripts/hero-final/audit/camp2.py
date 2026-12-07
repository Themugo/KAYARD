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
s,j=r('POST','/api/admin/featured-campaigns',{'carId':C['id'],'startsAt':iso({'hours':1}),'endsAt':iso({'hours':3}),'displayOrder':3}); chk('create C scheduled 201',s==201,str(s)); ids['C']=j['campaign']['id']; chk('C state scheduled',j['campaign']['state']=='upcoming',j['campaign']['state'])
def cur():
    s,j=r('GET','/api/featured-campaigns/current',auth=False); return j
def order(j):
    k=[k for k in j if isinstance(j[k],list)]
    return j, k

EX='8032dd18-aa9b-4830-9498-4549001f01e7'
ids_c={'A':A['id'],'B':Bv['id'],'C':C['id']}
j=cur()['carIds']; chk('current = existing,B(order1),A(order2); C (upcoming) absent', j==[EX,Bv['id'],A['id']], str(j))
s,j=r('POST',f"/api/admin/featured-campaigns/{ids['A']}/pause"); chk('pause A',s==200 and j['campaign']['paused'],str(s))
chk('paused A removed from current',A['id'] not in cur()['carIds'])
s,j=r('POST',f"/api/admin/featured-campaigns/{ids['A']}/resume"); chk('resume A',s==200 and not j['campaign']['paused'],str(s))
chk('resumed A back in current',A['id'] in cur()['carIds'])
s,j=r('PUT',f"/api/admin/featured-campaigns/{ids['A']}",{'displayOrder':0}); chk('edit A order->0',s==200,str(s))
o=cur()['carIds']; chk('rotation order follows admin order (A first among new)',o.index(A['id'])<o.index(Bv['id']),str(o))
s,j=r('PUT',f"/api/admin/featured-campaigns/{ids['C']}",{'startsAt':iso({'minutes':-1}),'endsAt':iso({'hours':3})}); chk('reschedule C to start now',s==200,str(s))
chk('C now in current',C['id'] in cur()['carIds'])
s,j=r('PUT',f"/api/admin/featured-campaigns/{ids['C']}",{'startsAt':iso({'hours':3}),'endsAt':iso({'hours':1})}); chk('end-before-start rejected (4xx)',400<=s<500,f"{s} {j.get('code') if isinstance(j,dict) else ''}")
s,j=r('POST',f"/api/admin/featured-campaigns/{ids['B']}/end",{}); chk('end without confirm rejected 400',s==400,str(s))
s,j=r('POST',f"/api/admin/featured-campaigns/{ids['B']}/end",{'confirm':True}); chk('end B with confirm',s==200,str(s))
chk('ended B removed from current',Bv['id'] not in cur()['carIds'])
s,j=r('GET','/api/admin/featured-campaigns/history?limit=10'); chk('history records actions',s==200 and len(j.get('history',[]))>0,str(len(j.get('history',[]))))
s,j=r('GET','/api/admin/featured-campaigns',auth=False); chk('unauthenticated admin list rejected',s in (401,403),str(s))
s,j=r('POST','/api/admin/featured-campaigns',{'carId':A['id'],'startsAt':iso({'hours':0}),'endsAt':iso({'hours':1})},auth=False); chk('unauthenticated create rejected',s in (401,403),str(s))
# cleanup (local DB only): delete the 3 test campaigns
for k in 'ABC':
    s,j=r('DELETE',f"/api/admin/featured-campaigns/{ids[k]}",{'confirm':True}); print('cleanup',k,s)
chk('current restored to pre-test',cur()['carIds']==[EX],str(cur()['carIds']))
print(sum(1 for _,o in res if o),'/',len(res))
