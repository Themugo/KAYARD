-- Rollback for M3. Run BEFORE the M2 and M1 rollbacks. Legacy columns keep their current values (they were kept in sync).
DROP TRIGGER IF EXISTS trg_gov_guard_legacy_columns ON public.users;
DROP FUNCTION IF EXISTS public.gov_transition_registration(uuid,uuid,text,text,text,text,text,uuid);
DROP FUNCTION IF EXISTS public.gov_transition_access(uuid,uuid,text,text,jsonb,text,uuid,boolean,timestamptz,timestamptz);
DROP FUNCTION IF EXISTS public.gov__record(text,uuid,text,text,text,text,uuid,text,text,jsonb,uuid,boolean,jsonb);
DROP FUNCTION IF EXISTS public.gov_consistency_report();
DROP FUNCTION IF EXISTS public.gov__guard_legacy_columns();
DROP FUNCTION IF EXISTS public.gov__sync_legacy(uuid);
DROP FUNCTION IF EXISTS public.gov__latest_reg_state(uuid);
DROP FUNCTION IF EXISTS public.gov__derive_legacy_status(text,text,text);
