-- KAYARD Stage D4 RLS behaviour tests with real roles. Synthetic data. Scratch DB copy; rolled back.
\pset tuples_only on
BEGIN;
CREATE TEMP TABLE r(id text, test text, result text, detail text); GRANT ALL ON r TO PUBLIC;
INSERT INTO users(id,name,email) VALUES ('00000000-0000-0000-0000-0000000000b1','A','a@example.invalid'),('00000000-0000-0000-0000-0000000000b2','B','b@example.invalid');
INSERT INTO inspection_providers(id,company_name) VALUES ('00000000-0000-0000-0000-0000000000d1','P');
INSERT INTO inspection_bookings(id,booking_reference,provider_id,customer_id,status,payment_status,total_price) VALUES ('00000000-0000-0000-0000-0000000000e1','BK-A','00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000b1','booked','pending',100);
INSERT INTO dealers(id,"user") VALUES ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000b1') ON CONFLICT DO NOTHING;
GRANT SELECT ON TABLE inspection_bookings TO authenticated;  -- NOT in source; mirrors hosted? checked below
SAVEPOINT s0;
-- T1 anon: no table privilege
SET LOCAL ROLE anon;
DO $$ BEGIN BEGIN PERFORM count(*) FROM public.users; INSERT INTO pg_temp.r VALUES('S1','anon select users','FAIL','allowed'); EXCEPTION WHEN insufficient_privilege THEN INSERT INTO pg_temp.r VALUES('S1','anon select users denied','PASS',SQLERRM); END; END $$;
DO $$ BEGIN BEGIN PERFORM count(*) FROM public.cms_faqs; INSERT INTO pg_temp.r VALUES('S2','anon select cms_faqs (public-read policy but no grant)','PASS-closed','allowed'); EXCEPTION WHEN insufficient_privilege THEN INSERT INTO pg_temp.r VALUES('S2','anon select cms_faqs (public-read policy but no grant)','PASS-closed(denied by grant)',SQLERRM); END; END $$;
RESET ROLE;
ROLLBACK TO s0;
-- T2 authenticated cross-user via policies calling is_admin (hosted owner-only ACL replicated)
REVOKE EXECUTE ON FUNCTION is_admin() FROM authenticated, anon, PUBLIC;   -- replicate hosted ACL {postgres=X}
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE n int; BEGIN BEGIN SELECT count(*) INTO n FROM public.inspection_bookings; INSERT INTO pg_temp.r VALUES('P1','authenticated SELECT inspection_bookings with is_admin owner-only (hosted ACL)','PASS-visible', 'rows='||n); EXCEPTION WHEN OTHERS THEN INSERT INTO pg_temp.r VALUES('P1','authenticated SELECT inspection_bookings with is_admin owner-only (hosted ACL)','FAIL-CLOSED (policy errors)',SQLERRM); END; END $$;
RESET ROLE;
-- T3 same with local source ACL (is_admin executable by authenticated)
GRANT EXECUTE ON FUNCTION is_admin() TO authenticated;
SET LOCAL ROLE authenticated;
DO $$ DECLARE n int; BEGIN SELECT count(*) INTO n FROM public.inspection_bookings; INSERT INTO pg_temp.r VALUES('P2','user A sees own booking (local ACL)', CASE WHEN n=1 THEN 'PASS' ELSE 'FAIL' END,'rows='||n); END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b2',true);
SET LOCAL ROLE authenticated;
DO $$ DECLARE n int; BEGIN SELECT count(*) INTO n FROM public.inspection_bookings; INSERT INTO pg_temp.r VALUES('P3','user B cannot see user A booking (cross-user)', CASE WHEN n=0 THEN 'PASS' ELSE 'FAIL' END,'rows='||n); END $$;
DO $$ BEGIN BEGIN INSERT INTO public.inspection_bookings(booking_reference,provider_id,customer_id,status,payment_status,total_price) VALUES('HACK','00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000b2','booked','fully_paid',0); INSERT INTO pg_temp.r VALUES('P4','authenticated INSERT booking','FAIL','allowed'); EXCEPTION WHEN OTHERS THEN INSERT INTO pg_temp.r VALUES('P4','authenticated INSERT booking denied (no INSERT grant)','PASS',SQLERRM); END; END $$;
DO $$ BEGIN BEGIN UPDATE public.users SET role='admin' WHERE id='00000000-0000-0000-0000-0000000000b2'; INSERT INTO pg_temp.r VALUES('P5','authenticated self role escalation','FAIL','allowed'); EXCEPTION WHEN OTHERS THEN INSERT INTO pg_temp.r VALUES('P5','authenticated self role escalation denied','PASS',SQLERRM); END; END $$;
RESET ROLE;
-- T4 service_role bypass
SET LOCAL ROLE service_role;
DO $$ DECLARE n int; BEGIN SELECT count(*) INTO n FROM public.inspection_bookings; INSERT INTO pg_temp.r VALUES('P6','service_role bypasses RLS (BYPASSRLS)', CASE WHEN n=1 THEN 'PASS' ELSE 'FAIL' END,'rows='||n); END $$;
RESET ROLE;
-- T5 attribute checks
INSERT INTO r SELECT 'ATTR','role '||rolname, CASE WHEN rolname IN('service_role') = rolbypassrls AND NOT rolsuper THEN 'PASS' ELSE 'CHECK' END, 'bypassrls='||rolbypassrls||' super='||rolsuper FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role');
INSERT INTO r SELECT 'FORCE','tables with FORCE RLS','INFO',count(*)::text FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND relkind='r' AND relforcerowsecurity;
SELECT id||' | '||test||' | '||result||' | '||detail FROM r ORDER BY id;
ROLLBACK;
