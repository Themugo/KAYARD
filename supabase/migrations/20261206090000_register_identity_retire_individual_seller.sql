-- Registration audit 2026-12-06 (M1, M6): enforce the retired-role policy at the DATABASE boundary.
--
-- WHY: the application maps a legacy `individual_seller` request to a personal `user` account, but
-- public.kayad_register_identity_atomic still accepted `individual_seller` itself, so a future direct caller could recreate
-- the retired self-registration identity. It also trusted the caller to have trimmed the name, so a blank display name could be stored.
--
-- WHAT: forward-only re-definition with the SAME signature, grants and return contract as 20261122200000. Only two behaviours change:
--   1. p_role must be 'user' or 'dealer'. 'individual_seller' (and anything else) is rejected with SQLSTATE 22023.
--   2. p_name must contain at least 2 characters after trimming (SQLSTATE 22023).
-- Existing rows are NOT touched: legacy `individual_seller` accounts keep working; nothing is converted, deleted or approved here.
-- The users_role_check constraint is deliberately left as is, because it must keep admitting legacy rows and staff roles.
--
-- NOT APPLIED to any hosted database by the author. Apply only with the owner's separate approval.
-- Rollback: re-apply 20261122200000_restore_register_identity_atomic.sql (same signature; CREATE OR REPLACE).

BEGIN;

CREATE OR REPLACE FUNCTION public.kayad_register_identity_atomic(
  p_name TEXT,
  p_email TEXT,
  p_role TEXT,
  p_phone TEXT,
  p_business_name TEXT,
  p_location TEXT,
  p_referred_by UUID,
  p_password_hash TEXT,
  p_email_verify_token TEXT,
  p_email_verify_expire TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user public.users%ROWTYPE;
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('user','dealer') THEN
    RAISE EXCEPTION 'Invalid self-registration role' USING ERRCODE = '22023';
  END IF;

  IF char_length(btrim(COALESCE(p_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Invalid name' USING ERRCODE = '22023';
  END IF;

  -- users + the automatic profile/dealer triggers + user_auth commit or roll back together.
  INSERT INTO public.users (
    name, email, role, phone, status, email_verified,
    business_name, location, referred_by
  )
  VALUES (
    btrim(p_name), lower(btrim(p_email)), p_role, NULLIF(btrim(COALESCE(p_phone, '')), ''),
    CASE WHEN p_role = 'dealer' THEN 'pending' ELSE 'approved' END,
    false,
    CASE WHEN p_role = 'dealer' THEN NULLIF(btrim(COALESCE(p_business_name, '')), '') ELSE NULL END,
    CASE WHEN p_role = 'dealer' THEN NULLIF(btrim(COALESCE(p_location, '')), '') ELSE NULL END,
    p_referred_by
  )
  RETURNING * INTO v_user;

  INSERT INTO public.user_auth (
    user_id, password, token_version, email_verify_token, email_verify_expire
  )
  VALUES (
    v_user.id, p_password_hash, 0, p_email_verify_token, p_email_verify_expire
  );

  RETURN to_jsonb(v_user);
END;
$$;

REVOKE ALL ON FUNCTION public.kayad_register_identity_atomic(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,UUID,TEXT,TEXT,TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_register_identity_atomic(TEXT,TEXT,TEXT,TEXT,TEXT,TEXT,UUID,TEXT,TEXT,TIMESTAMPTZ)
  TO service_role;

-- Refuse to commit if the definition that ended up in the catalogue is not the full registration function.
DO $postcheck$
DECLARE def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'kayad_register_identity_atomic';
  IF def IS NULL OR def NOT ILIKE '%INSERT INTO public.users%' OR def NOT ILIKE '%INSERT INTO public.user_auth%'
     OR def NOT ILIKE '%RETURN to_jsonb(v_user)%' OR def NOT ILIKE '%p_role NOT IN (''user'',''dealer'')%' THEN
    RAISE EXCEPTION 'Postcheck failed: kayad_register_identity_atomic is not the expected registration function';
  END IF;
END;
$postcheck$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Read-only verification after applying (writes nothing):
--   select p.prosecdef, position('individual_seller' in pg_get_functiondef(p.oid)) = 0 as legacy_role_removed,
--          has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_can_call,
--          not has_function_privilege('anon', p.oid, 'EXECUTE') as anon_blocked
--     from pg_proc p where p.proname = 'kayad_register_identity_atomic';
