const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const migration=process.argv[2];
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create table users(id uuid primary key,name text,avatar text,role text,dealer_rating numeric(2,1) default 0,review_count integer default 0);
create table cars(id uuid primary key,title text);
create table reviews(id uuid primary key default gen_random_uuid(),reviewer_id uuid not null,dealer_id uuid not null,car_id uuid,rating integer check(rating between 1 and 5),comment text,status text default 'pending',moderated_by uuid,moderated_at timestamptz,created_at timestamptz default now());
create table purchases(buyer_id uuid,vehicle_id uuid,dealer_id uuid);
create function kayard_dealer_customer_purchases(p_dealer uuid) returns table(buyer_id uuid,vehicle_id uuid) language sql stable as $$select buyer_id,vehicle_id from purchases where dealer_id=p_dealer$$;
grant all on users,cars,reviews,purchases to service_role;
grant select,insert,update,delete on reviews to authenticated;
insert into users(id,name,role) values('00000000-0000-4000-8000-000000000001','A','dealer'),('00000000-0000-4000-8000-000000000002','B','dealer');
-- Seed data before migration to exercise existing-schema upgrade and cache repair.
insert into reviews(reviewer_id,dealer_id,rating,comment,status)
select gen_random_uuid(),'00000000-0000-4000-8000-000000000001',case when i<=3000 then 5 else 1 end,'Fixture '||i,'approved' from generate_series(1,4000) i;
insert into reviews(reviewer_id,dealer_id,rating,comment,status) values
(gen_random_uuid(),'00000000-0000-4000-8000-000000000001',1,'hidden pending','pending'),
(gen_random_uuid(),'00000000-0000-4000-8000-000000000001',1,'hidden rejected','rejected'),
(gen_random_uuid(),'00000000-0000-4000-8000-000000000002',1,'other tenant','approved');
insert into purchases select reviewer_id,null,dealer_id from reviews where comment='Fixture 1';
`);
await db.exec(fs.readFileSync(migration,'utf8'));
const dealer='00000000-0000-4000-8000-000000000001',other='00000000-0000-4000-8000-000000000002';
const page=async (id=dealer,rating=null,page=1,workspace=true)=> (await db.query('select kayard_dealer_reputation_page($1,null,$2,null,$3,20,$4) as data',[id,rating,page,workspace])).rows[0].data;
let d=await page();
assert.deepEqual(d.overall,{rating:4,totalReviews:4000,verifiedReviews:1});assert.equal(d.distribution[0].count,3000);assert.equal(d.distribution[4].count,1000);
assert.equal(d.pagination.total,4000);assert.equal(d.recentReviews.length,20);assert.deepEqual(d.moderation,{pending:1,rejected:1});
assert.equal((await page(dealer,1,50)).pagination.total,1000);assert.equal((await page(other)).overall.totalReviews,1);
assert.equal((await page(dealer,null,1,false)).moderation,null);
assert.equal((await db.query('select review_count from users where id=$1',[dealer])).rows[0].review_count,4000);
assert.equal((await db.query("select has_table_privilege('authenticated','reviews','update') as allowed")).rows[0].allowed,false);
assert.equal((await db.query("select has_function_privilege('authenticated','kayard_dealer_review_action(uuid,uuid,uuid,text,text)','execute') as allowed")).rows[0].allowed,false);
const id=d.recentReviews[0].id;
assert.equal((await db.query('select kayard_dealer_review_action($1,$1,$2,$3,$4) as data',[other,id,'respond','Cross-tenant'])).rows[0].data,null);
await db.query('select kayard_dealer_review_action($1,$1,$2,$3,$4)',[dealer,id,'respond','Thanks']);
await db.query('select kayard_dealer_review_action($1,$1,$2,$3,$4)',[dealer,id,'report','Review report']);
await db.query('select kayard_dealer_review_action($1,$1,$2,$3,$4)',[dealer,id,'report','Review report']);
assert.equal((await db.query('select count(*)::int as n from dealer_review_reports')).rows[0].n,1);
await db.query("update reviews set status='rejected',moderated_by=$1,moderated_at=now() where id=$2",[dealer,id]);
d=await page();assert.equal(d.overall.totalReviews,3999);assert.equal((await db.query('select review_count from users where id=$1',[dealer])).rows[0].review_count,3999);
assert.equal((await db.query("select status from dealer_review_reports")).rows[0].status,'resolved');
assert.equal((await db.query("select count(*)::int as n from dealer_review_audit where review_id=$1",[id])).rows[0].n,3);
console.log('PASS: 4,000 approved reviews; exact aggregate, 5-star distribution, verified purchase, pagination, tenant isolation, public moderation privacy, privilege checks, cache repair, response/report dedupe, moderation audit.');
await db.close();
