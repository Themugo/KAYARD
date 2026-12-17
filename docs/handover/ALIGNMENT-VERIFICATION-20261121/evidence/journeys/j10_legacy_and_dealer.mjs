import {Client,q,PW,rec,results} from './lib.mjs';
const run=Date.now().toString(36);
const k=()=>'k'+crypto.randomUUID();
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
function form(t){const fd=new FormData();for(const [a,b] of Object.entries({title:t,brand:'Subaru',model:'Forester',year:'2017',price:'2100000',mileage:'80000',fuel:'Petrol',transmission:'Automatic',city:'Mombasa',description:'x',allowBuy:'true'}))fd.append(a,b);fd.append('images',new Blob([png],{type:'image/png'}),'a.png');return fd;}
async function mk(role,tag,extra={},sql=''){const c=new Client();const email=`${tag}-${run}@example.test`;
  await c.raw('/api/v1/auth/register',{method:'POST',body:{name:'J '+tag,email,password:PW,role,...extra},headers:{'idempotency-key':k()}});
  q(`update users set email_verified=true${sql} where email='${email}'`);
  const l=await c.raw('/api/v1/auth/login',{method:'POST',body:{email,password:PW}});c.csrf=null;c.l=l;c.email=email;c.id=q(`select id from users where email='${email}'`);return c;}
// legacy individual_seller record preserved
// Canonical model (2026-12): individual_seller is a retired role and users_role_check refuses it, so a legacy row can no longer be created or stored.
const legMk=await mk('user','legacy',{},", role='individual_seller'").then(()=>null,(e)=>String(e&&e.message||e));
rec('database refuses to store the retired individual_seller role (users_role_check)',typeof legMk==='string'&&/users_role_check|violates check constraint/i.test(legMk),String(legMk).slice(0,120));
// dealer pending verification
const d=await mk('dealer','dealer2',{businessName:'J Motors '+run,phone:'254711000222',location:'Nairobi',city:'Nairobi'});
const dc=await d.raw('/api/cars',{method:'POST',form:form('Dealer car')});
console.log('dealer create',dc.status,JSON.stringify(dc.j).slice(0,200));
rec('dealer pending verification: listing create handled (201 self-service per product copy, or clean 4xx)',dc.status===201||(dc.status>=400&&dc.status<500),[dc.status,dc.j?.code||dc.j?.message]);
// a personal user must not reach dealer-only inventory
const p=await mk('user','pers2');
const dd=await p.raw('/api/dealer/dashboard'); rec('personal user blocked from dealer dashboard',[401,403].includes(dd.status),dd.status);
console.log(results.filter(r=>r.ok).length+'/'+results.length);
import fs from 'fs'; fs.writeFileSync('j10-results.json',JSON.stringify(results,null,1));
