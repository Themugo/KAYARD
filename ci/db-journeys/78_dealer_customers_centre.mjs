// Real HTTP/PostgREST/PostgreSQL certification; requires journeys 23 and 75.
// All fixture mutations are in the runner's disposable loopback database only.
import { Client, q, check, finish, PW, uid } from './lib.mjs';
const login = async tag => {
  const row=q(`select id||'|'||email from users where email like '${tag}-%@example.test' order by created_at desc limit 1`);
  if(!row)throw Error('Missing customer journey fixture '+tag);
  const [id,email]=row.split('|'), c=new Client();
  const r=await c.raw('/api/v1/auth/login',{method:'POST',body:{email,password:PW}});
  if(r.status!==200)throw Error('Fixture login '+tag+' '+r.status);
  c.id=id; c.email=email; c.csrf=null; return c;
};
const A=await login('la'), B=await login('lb'), buyer=await login('lbuyer'), sales=await login('lsales'), viewer=await login('lviewer');
const car=q(`select id from cars where dealer_id='${A.id}' and title='Launch A Mazda' limit 1`);
const newCar=title=>q(`insert into cars(title,brand,model,year,price,dealer_id,status) values('${title}','Toyota','Prado',2020,1500000,'${A.id}','available') returning id`);
const eCar=newCar('Customers escrow fixture'), directCar=newCar('Customers direct fixture'), pendingCar=newCar('Customers pending fixture');
const pay=(vehicle,amount)=>q(`insert into payments(user_id,car_id,amount,type,status) values('${buyer.id}','${vehicle}',${amount},'purchase','success') returning id`);
const ePay=pay(eCar,1000000), dPay=pay(directCar,1500000);
const escrow=q(`insert into escrows(buyer,seller,car,payment,amount,"sellerAmount",status,"releasedAt")
 values('${buyer.id}','${A.id}','${eCar}','${ePay}',1000000,950000,'released',now()) returning id`);
q(`insert into purchase_outcomes(car_id,buyer_user_id,seller_user_id,payment_id,escrow_id,settlement_mode,status,amount,collection_status,transfer_status,completed_at)
 values('${eCar}','${buyer.id}','${A.id}','${ePay}','${escrow}','escrow','completed',1000000,'collected','completed',now()),
 ('${directCar}','${buyer.id}','${A.id}','${dPay}',null,'direct','completed',1500000,'collected','completed',now())`);
q(`insert into escrows(buyer,seller,car,amount,status) values('${buyer.id}','${A.id}','${pendingCar}',500000,'pending')`);
q(`insert into reviews(reviewer_id,dealer_id,car_id,rating,comment,status) values('${buyer.id}','${A.id}','${car}',4,'Verified fixture review','approved') on conflict(reviewer_id,dealer_id) do update set status='approved',comment='Verified fixture review',rating=4`);
const path='/api/dealer-platform/customers', profile=id=>path+'/'+id+'/timeline';
let r=await A.raw(path), d=r.j?.data, main=d?.items?.find(x=>x.id===buyer.id);
check('owner directory returns distinct identity and two completed purchases, not linked escrow twice or pending',r.status===200&&d.stats.total===1&&d.stats.repeat===1&&d.stats.completedPurchases===2&&main?.purchases===2,r.status);
check('recorded gross buyer spend, not seller proceeds',main?.totalSpent===2500000&&d.stats.lifetimeValue===2500000&&d.coverage.releasedEscrows===1&&d.coverage.marketplacePurchases===1,main?.totalSpent);
check('known first purchase this Nairobi month',d?.stats?.newThisMonth===1,d?.stats?.newThisMonth);
r=await A.raw(profile(buyer.id));d=r.j?.data;
check('customer history reconciles purchase, enquiry, actual conversation and approved feedback',r.status===200&&d.counts.purchase===2&&d.counts.enquiry>=1&&d.counts.conversation>=1&&d.counts.feedback===1,d?.counts);
check('linked escrow and outcome references retained; raw receipt not exposed',d?.events?.some(x=>x.type==='purchase'&&x.id===escrow&&x.purchaseOutcomeId)&&!JSON.stringify(d).includes('mpesa_receipt'));
check('conversation is linked to existing authorised lead',d?.events?.some(x=>x.type==='conversation'&&x.leadId&&x.messageCount>=1));
r=await A.raw(profile(buyer.id)+'?kind=purchase&limit=1&page=2');
check('server paginates a filtered history',r.status===200&&r.j.data.pagination.total===2&&r.j.data.events.length===1&&r.j.data.events[0].type==='purchase');
check('other dealer customer probe returns 404', (await B.raw(profile(buyer.id))).status===404);
check('other dealer list has no buyer identity',!JSON.stringify((await B.raw(path)).j).includes(buyer.id));
check('personal account cannot enumerate customers', (await buyer.raw(path)).status===403);
check('unauthenticated directory rejected', [401,403].includes((await new Client().raw(path)).status));
check('authorised sales staff can list and open same customer', (await sales.raw(path)).status===200&&(await sales.raw(profile(buyer.id))).status===200);
check('viewer cannot access directory or history', (await viewer.raw(path)).status===403&&(await viewer.raw(profile(buyer.id))).status===403);
check('malformed ids, sort, array and page rejected', (await A.raw(profile('bad'))).status===400&&(await A.raw(path+'?sort=bad')).status===400&&(await A.raw(path+'?page=0')).status===400&&(await A.raw(path+'?limit=101')).status===400);
r=await A.raw(path+'?search=Customers%20direct%20fixture&filter=repeat&sort=spend');
check('server search on purchased vehicle and repeat filter',r.status===200&&r.j.data.items.length===1&&r.j.data.items[0].id===buyer.id);
const suffix=uid();
q(`insert into users(name,email,role,status) select 'Same Named Fixture','customer-cap-${suffix}-'||i||'@example.test','user','approved' from generate_series(1,301) i`);
q(`insert into escrows(buyer,seller,amount,status,"releasedAt") select id,'${A.id}',100,'released',now() from users where email like 'customer-cap-${suffix}-%@example.test'`);
r=await A.raw(path+'?search=Same%20Named%20Fixture&limit=100&page=4');
check('301 separate UUIDs not collapsed by name; fourth page and original global totals',r.status===200&&r.j.data.pagination.total===301&&r.j.data.items.length===1&&r.j.data.stats.total===302&&r.j.data.stats.completedPurchases===303,r.j?.data?.pagination);
const first=q(`select id from users where email like 'customer-cap-${suffix}-%@example.test' limit 1`);
q(`update escrows set "releasedAt"=null where buyer='${first}' and seller='${A.id}'`);
r=await A.raw(path);
check('unknown first date does not masquerade as zero or known new count',r.status===200&&r.j.data.stats.newThisMonth===null&&r.j.data.stats.unknownFirstPurchaseDates===1);
const refundEscrow=q(`insert into escrows(buyer,seller,amount,status,"releasedAt") values('${buyer.id}','${A.id}',12345,'released',now()) returning id`);
q(`insert into refunds(escrow_id,amount,status) values('${refundEscrow}',12345,'completed')`);
r=await A.raw(path+'?filter=repeat');
check('refunded escrow excluded',r.status===200&&r.j.data.items.find(x=>x.id===buyer.id)?.totalSpent===2500000);
const manual=await login('manual-owner');
const auction=q(`select id||'|'||winner_user_id||'|'||winning_amount from auction_outcomes where organizer_id='${manual.id}' and status='completed' limit 1`).split('|');
r=await manual.raw(path);
check('actual paid, collected and transferred manual auction qualifies once at winning price',r.status===200&&r.j.data.coverage.completedAuctions===1&&r.j.data.items.some(x=>x.id===auction[1]&&x.totalSpent===Number(auction[2])),r?.j?.data?.coverage);
check('ordinary clients cannot execute customer RPCs',q(`select (not has_function_privilege('anon','public.kayard_dealer_customers_page(uuid,text,text,text,integer,integer)','execute') and not has_function_privilege('authenticated','public.kayard_dealer_customer_timeline(uuid,uuid,text,integer,integer)','execute') and not has_function_privilege('authenticated','public.kayard_dealer_customer_purchases(uuid)','execute'))`)==='t');
finish('78_dealer_customers_centre');
