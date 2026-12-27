import {jest,describe,test,expect,beforeEach,beforeAll,afterAll} from '@jest/globals';
import express from 'express';
import http from 'node:http';

const auth={user:null}; let doc,assets,revisions;
const id='123e4567-e89b-42d3-a456-426614174000';
const actor={id,role:'superadmin'};
const now='2026-12-27T12:00:00.000Z';
const blank={enabled:true,heading:'Our partners',showDesktop:true,showMobile:true,partners:[]};
const query=(table)=>{
 let filters={},patch=null,selection=null;
 // Deliberately isolated DB simulator: actual PostgreSQL/RLS must be certified separately.
 const q={
  select(cols){selection=cols;return q;},eq(k,v){filters[k]=v;return q;},limit(){return q;},
  update(v){patch=v;return q;},
  in(k,values){filters[k]=values;return q;},
  upsert:async(v)=>{assets.set(v.file,v);return {data:null,error:null};},
  insert:async(v)=>{revisions.push(v);return {error:null};},
  maybeSingle:async()=>({data:assets.get(filters.file)||null,error:null}),
  then(resolve,reject){try{
    if(table==='public_content_documents'){
      const eligible=Object.entries(filters).every(([k,v])=>doc[k]===v);
      if(eligible&&patch)doc={...doc,...patch};
      return Promise.resolve({data:eligible?[structuredClone(doc)]:[],error:null}).then(resolve,reject);
    }
    if(table==='public_partner_logo_assets')return Promise.resolve({data:[...assets.values()].filter(a=>filters.file.includes(a.file)).map(a=>({file:a.file})),error:null}).then(resolve,reject);
    throw Error('Unexpected table '+table+' '+selection);
  }catch(e){return Promise.reject(e).then(resolve,reject);}}
 };return q;
};
jest.unstable_mockModule('../../utils/supabase.js',()=>({getSupabase:()=>({from:query})}));
jest.unstable_mockModule('../../utils/cache.js',()=>({cacheGet:async()=>null,cacheSet:async()=>{},cacheDel:async()=>{}}));
jest.unstable_mockModule('../../utils/auditAfterCommit.js',()=>({auditAfterCommit:async()=>{}}));
jest.unstable_mockModule('../../middleware/auth.js',()=>({
 protect:(req,res,next)=>auth.user?((req.user=auth.user),next()):res.status(401).end(),
 adminOnly:(req,res,next)=>['superadmin','admin','support'].includes(req.user.role)?next():res.status(403).end()
}));
jest.unstable_mockModule('../../middleware/rbac.js',()=>({PERMISSIONS:{MANAGE_SETTINGS:'manage_platform'},requirePermission:()=> (req,res,next)=>req.user.role==='superadmin'?next():res.status(403).end()}));
const {default:router}=await import('../../routes/publicContentRoutes.js');
const {storePartnerLogo}=await import('../../services/partnerLogo.service.js');
let server,base;
beforeAll(async()=>{const app=express();app.use(express.json());app.use('/api/public-content',router);await new Promise(r=>{server=http.createServer(app).listen(0,r);});base='http://127.0.0.1:'+server.address().port+'/api/public-content';});
afterAll(()=>new Promise(r=>server.close(r)));
beforeEach(()=>{auth.user=null;doc={kind:'partners',draft:null,draft_revision:0,published:null,published_revision:null};assets=new Map();revisions=[];});
const request=(path,method='GET',body)=>fetch(base+path,{method,headers:{'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
const fixture=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==','base64');
const entry=(url,over={})=>({id,name:'Test fixture',logoUrl:url,websiteUrl:'https://example.com',order:0,published:true,createdAt:now,updatedAt:now,...over});
describe('Partner publishing route and storage behaviour (isolated database and authentication fixtures)',()=>{
 test('anonymous, personal, dealer and staff without platform permission cannot manage drafts or upload',async()=>{
  expect((await request('/admin/partners')).status).toBe(401);
  for(const role of ['user','dealer','support','admin']){
   auth.user={id,role};expect((await request('/admin/partners')).status).toBe(403);
   expect((await request('/admin/partners/draft','PUT',{content:blank,expectedRevision:0})).status).toBe(403);
   expect((await request('/admin/partners/logo','POST')).status).toBe(403);
  }
 });
 test('upload stays private; draft save and publish expose only included entries; unpublish revokes access',async()=>{
  auth.user=actor;
  const form=new FormData();form.append('logo',new Blob([fixture],{type:'image/png'}),'fixture.png');
  const upload=await fetch(base+'/admin/partners/logo',{method:'POST',body:form});expect(upload.status).toBe(200);
  const url=(await upload.json()).data.url;const file=url.split('/').pop();
  expect((await request('/partners/logo/'+file)).status).toBe(404);
  expect((await request('/admin/partners/logo/'+file)).status).toBe(200);
  const content={...blank,partners:[entry(url),entry(url,{id:'123e4567-e89b-42d3-a456-426614174001',name:'Draft only',published:false}),entry(url,{id:'123e4567-e89b-42d3-a456-426614174002',name:'Inactive fixture',active:false})]};
  expect((await request('/admin/partners/draft','PUT',{content,expectedRevision:0})).status).toBe(200);
  expect((await request('/partners')).status).toBe(404);
  expect((await request('/admin/partners/publish','POST',{expectedRevision:0})).status).toBe(409);
  expect((await request('/admin/partners/publish','POST',{expectedRevision:1})).status).toBe(200);
  auth.user=null;const visible=await request('/partners');expect(visible.headers.get('cache-control')).toBe('no-store');
  const body=await visible.json();expect(body.data.partners).toHaveLength(1);expect(body.data.partners[0].name).toBe('Test fixture');expect(body.data.partners[0].createdAt).toBeUndefined();
  const logo=await request('/partners/logo/'+file);expect(logo.status).toBe(200);expect(logo.headers.get('x-content-type-options')).toBe('nosniff');
  expect((await request('/admin/partners/logo/'+file)).status).toBe(401);
  auth.user=actor;expect((await request('/admin/partners/unpublish','POST')).status).toBe(200);
  auth.user=null;expect((await request('/partners/logo/'+file)).status).toBe(404);expect(revisions.map(r=>r.action)).toEqual(['draft','publish','unpublish']);
 });
 test('rejects missing asset, invalid or oversize bytes, stale save and unsafe URL',async()=>{
  auth.user=actor;
  const url='/api/public-content/partners/logo/'+'a'.repeat(64)+'.png';
  expect((await request('/admin/partners/draft','PUT',{content:{...blank,partners:[entry(url)]},expectedRevision:0})).status).toBe(422);
  await expect(storePartnerLogo({buffer:Buffer.from('not png'),mimetype:'image/png'})).rejects.toMatchObject({status:400});
  await expect(storePartnerLogo({buffer:Buffer.concat([fixture,Buffer.alloc(1024*1024)]),mimetype:'image/png'})).rejects.toMatchObject({status:413});
  const a=await storePartnerLogo({buffer:fixture,mimetype:'image/png'});
  expect((await request('/admin/partners/draft','PUT',{content:{...blank,partners:[entry(a.url,{websiteUrl:'javascript:alert(1)'})]},expectedRevision:0})).status).toBe(422);
  expect((await request('/admin/partners/draft','PUT',{content:blank,expectedRevision:0})).status).toBe(200);
  expect((await request('/admin/partners/draft','PUT',{content:blank,expectedRevision:0})).status).toBe(409);
 });
});

const card={title:'Fixture card',description:'Fixture description',image:'/auto-services/garage.webp'};
const group={heading:'Fixture heading',intro:'Fixture intro'};
const autoContent={headline:'Fixture headline',subheadline:'Fixture subtitle',intro:'Fixture intro',heroImage:'/auto-services/hero-inspection.webp',heroPosition:'right',inspection:group,garage:group,cards:{match:card,browse:card,garage:card,roadside:card},showPartners:true,showJourney:true,journey:{first:'Select service',second:'Choose location',third:'Choose provider',fourth:'Book or contact',fifth:'Confirmation'}};
describe('Auto Services content publishing (isolated DB/auth fixtures)',()=>{
 beforeEach(()=>{doc={kind:'auto_services',draft:null,draft_revision:0,published:null,published_revision:null};});
 test('only authorized editors can write, draft never leaks, revision conflict is enforced and publication can be withdrawn',async()=>{
   expect((await request('/admin/auto_services')).status).toBe(401);
   for(const role of ['user','dealer','support','admin']){
     auth.user={id,role};
     expect((await request('/admin/auto_services/draft','PUT',{content:autoContent,expectedRevision:0})).status).toBe(403);
   }
   auth.user=actor;
   expect((await request('/admin/auto_services/draft','PUT',{content:{...autoContent,heroImage:'https://example.com/unapproved.jpg'},expectedRevision:0})).status).toBe(422);
   expect((await request('/admin/auto_services/draft','PUT',{content:autoContent,expectedRevision:0})).status).toBe(200);
   expect((await request('/auto_services')).status).toBe(404);
   expect((await request('/admin/auto_services/publish','POST',{expectedRevision:0})).status).toBe(409);
   expect((await request('/admin/auto_services/publish','POST',{expectedRevision:1})).status).toBe(200);
   auth.user=null;
   const published=await request('/auto_services');
   expect(published.status).toBe(200);
   expect((await published.json()).data).toEqual(autoContent);
   auth.user=actor;
   expect((await request('/admin/auto_services/unpublish','POST')).status).toBe(200);
   auth.user=null;
   expect((await request('/auto_services')).status).toBe(404);
 });
});
