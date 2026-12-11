-- Run only against a disposable PostgreSQL/Supabase test database.
-- Verifies unapproved dealer drafts can be inserted but cannot be made public.
BEGIN;
DO $$
DECLARE v_user uuid := gen_random_uuid(); v_car uuid; v_blocked boolean := false;
BEGIN
  INSERT INTO public.users(id,name,email,role,status,access_state)
  VALUES (v_user,'KAYARD migration smoke test', 'migration-smoke-'||replace(v_user::text,'-','')||'@invalid.example', 'dealer','pending','active');
  INSERT INTO public.dealers("user",business_name,approved,is_suspended,payment_details,onboarding_complete)
  VALUES (v_user,'KAYARD migration smoke test',false,false,'{}'::jsonb,false);
  INSERT INTO public.cars(dealer_id,title,brand,model,year,price,status,images)
  VALUES (v_user,'Private draft smoke test','TEST','DRAFT',2020,1,'draft','[]'::jsonb) RETURNING id INTO v_car;
  BEGIN
    UPDATE public.cars SET status='available' WHERE id=v_car;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING%' THEN v_blocked := true; ELSE RAISE; END IF;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'Unapproved dealer draft was unexpectedly published'; END IF;
END $$;
ROLLBACK;
