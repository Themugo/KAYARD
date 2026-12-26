// Real API + PostgreSQL tests for inherited validation and database integrity.
import { makeUser, q, qAsync, check, finish, uid } from './lib.mjs';
const mk = async (tag) => {
  const d = await makeUser({role:'dealer',tag,extra:{businessName:'QX'+uid(),phone:'254711000'+Math.floor(100+Math.random()*899),location:'Nairobi',city:'Nairobi'}});
  q(`update users set status='approved' where id='${d.id}'`);
  q(`update dealers set approved=true,verified_at=now(),onboarding_complete=true where "user"='${d.id}'`);
  return d;
};
const dealer = await mk('staffcode83'), racer = await mk('racecode83');
const buyer = await makeUser({tag:'buyer83'}), admin = await makeUser({tag:'admin83',dbRole:'superadmin'});
const path='/api/dealer-platform/team/staff-code', accounts='/api/admin/escrow/accounts', missing=crypto.randomUUID();
for (const body of [{},{staffCode:42},{staffCode:'A B'},{staffCode:null}]) {
  const r=await dealer.raw(path,{method:'PUT',body});
  check('staff code invalid '+JSON.stringify(body),r.status===400&&r.j?.code==='STAFF_CODE_INVALID',r);
}
const code='Q'+uid().slice(0,7).toUpperCase();
const ok=await dealer.raw(path,{method:'PUT',body:{staffCode:' '+code.toLowerCase()+' '}});
check('valid staff code normalized and persisted',ok.status===200&&q(`select staff_code from dealer_staff_settings where dealer='${dealer.id}'`)===code,ok);
const denied=await buyer.raw(path,{method:'PUT',body:{staffCode:'NOPE'}});
check('buyer cannot set dealership code',[401,403].includes(denied.status),denied.status);
const dupe=await racer.raw(path,{method:'PUT',body:{staffCode:code}});
check('other dealer cannot claim an existing prefix',dupe.status===409&&dupe.j?.code==='STAFF_CODE_TAKEN',dupe);
const tid=q(`insert into dealer_teams(dealer,member,role,permissions,status,invite_email,invited_by,employment_status) values ('${racer.id}','${buyer.id}','basic_staff','{}','active','${buyer.email}','${racer.id}','active') returning id`);
const sql=`begin; select kayard_allocate_staff_number('${tid}'); select pg_sleep(4); /* staff_code_concurrent_83 */ commit;`;
const alloc=qAsync(sql);
let locked=false;
for(let i=0;i<40;i++){
  if(q("select exists(select 1 from pg_stat_activity where pid<>pg_backend_pid() and query like '%staff_code_concurrent_83%' and wait_event='PgSleep')")==='t'){locked=true;break;}
  await new Promise(r=>setTimeout(r,100));
}
check('first allocation held open before code change',locked);
const change=qAsync(`select kayard_set_staff_code('${racer.id}','NEWCODE')`);
const [a,c]=await Promise.all([alloc,change]);
check('racing change after allocation fails locked',a.ok&&!c.ok&&c.err.includes('STAFF_CODE_LOCKED'),[a,c]);
check('issued number prefix and sequence remain aligned',q(`select t.staff_number=s.staff_code||'-STAFF-001' and s.next_seq=2 from dealer_teams t join dealer_staff_settings s on s.dealer=t.dealer where t.id='${tid}'`)==='t');
check('client cannot execute privileged staff-code RPC',q("select not has_function_privilege('authenticated','public.kayard_set_staff_code(uuid,text)','execute') and not has_function_privilege('anon','public.kayard_set_staff_code(uuid,text)','execute')")==='t');
const before=q('select count(*) from escrow_accounts');
for(const [method,url,body,status] of [
 ['POST',accounts,{},400],['POST',accounts,{accountName:'FI',bankName:'FB',accountNumber:123},400],
 ['POST',accounts,{accountName:'FI',bankName:'FB',accountNumber:'123',currency:'USD'},400],
 ['PATCH',accounts+'/'+missing,{},400],['PATCH',accounts+'/'+missing,{notes:'not found'},404],['DELETE',accounts+'/'+missing,undefined,404]
]){
 const r=await admin.raw(url,{method,body});check(method+' invalid/missing escrow account '+status,r.status===status,r);
}
check('invalid writes do not create escrow accounts',q('select count(*) from escrow_accounts')===before);
const account=await admin.raw(accounts,{method:'POST',body:{accountName:'CI Test Custody',bankName:'CI Test Bank',accountNumber:'0000123',isActive:false}});
const id=account.j?.data?.id;
check('admin creates disposable escrow record',account.status===201&&!!id,account);
if(id){
 const patch=await admin.raw(accounts+'/'+id,{method:'PATCH',body:{notes:'updated fixture'}});
 check('partial PATCH preserves flags and leading-zero account number',patch.status===200&&q(`select not is_active and not is_primary and account_number='0000123' and notes='updated fixture' from escrow_accounts where id='${id}'`)==='t',patch);
 const unauthorized=await buyer.raw(accounts+'/'+id,{method:'DELETE'});
 check('buyer cannot delete custody account',[401,403].includes(unauthorized.status),unauthorized.status);
 const escrow=q(`insert into escrows(buyer,seller,amount,status,custodian_account) values ('${buyer.id}','${dealer.id}',100000,'pending','${id}') returning id`);
 const used=await admin.raw(accounts+'/'+id,{method:'DELETE'});
 check('API refuses deleting referenced custody',used.status===409,used);
 const direct=await qAsync(`delete from escrow_accounts where id='${id}'`);
 check('database protects custody reference independently of API',!direct.ok&&direct.err.includes('escrows_custodian_account_fkey'),direct);
 check('escrow custody link and funds state remain unchanged',q(`select custodian_account='${id}' and status='pending' and amount=100000 from escrows where id='${escrow}'`)==='t');
 q(`delete from escrows where id='${escrow}'`);
 const deleted=await admin.raw(accounts+'/'+id,{method:'DELETE'});
 check('unused disposable account can be deleted',deleted.status===200&&q(`select count(*) from escrow_accounts where id='${id}'`)==='0',deleted);
}
const close=await admin.raw('/api/auction-admin/'+missing+'/end',{method:'POST',body:{}});
check('force-end missing vehicle returns 404 without settlement',close.status===404,close);
const noClose=await buyer.raw('/api/auction-admin/'+missing+'/end',{method:'POST',body:{}});
check('buyer cannot close an auction',[401,403].includes(noClose.status),noClose);
finish('83_staff_custody_validation');
