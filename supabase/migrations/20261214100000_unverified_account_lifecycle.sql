-- Unverified-account lifecycle (2026-12-14).
-- Goal: an account whose email was never verified (typo, bounced mail, abandoned signup) must not stay forever, must not inflate
-- user counts, and must free the email address so the person can register again ("a second chance").
-- Additive and replay-safe. RUNS NOTHING on existing rows. Purging is performed only by the service-role backend job / admin action.
-- Safety: only email_verified=false users with role user/dealer/individual_seller are eligible; any row that references the user
-- beyond profiles / user_auth / a pristine dealers row blocks the purge (so real activity is never deleted).
-- Rollback: supabase/rollbacks/20261214100000_unverified_account_lifecycle.down.sql
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_bounced_at timestamptz;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email_bounce_reason text;

CREATE OR REPLACE FUNCTION public.kayad_mark_email_bounced(p_email text, p_reason text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n integer;
BEGIN
  UPDATE public.users SET email_bounced_at = now(), email_bounce_reason = left(coalesce(p_reason,'bounced'), 200)
   WHERE lower(email) = lower(p_email) AND coalesce(email_verified,false) = false AND email_bounced_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Why (if at all) an unverified account cannot be purged. NULL = safe to purge.
CREATE OR REPLACE FUNCTION public.kayad_unverified_purge_blocker(p_user uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u record; r record; cnt bigint;
BEGIN
  SELECT id, role, email_verified INTO u FROM public.users WHERE id = p_user;
  IF NOT FOUND THEN RETURN 'NOT_FOUND'; END IF;
  IF coalesce(u.email_verified,false) THEN RETURN 'ALREADY_VERIFIED'; END IF;
  IF u.role NOT IN ('user','dealer') THEN RETURN 'ROLE_NOT_ELIGIBLE'; END IF;
  FOR r IN
    SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
      FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
     WHERE c.contype = 'f' AND c.confrelid = 'public.users'::regclass AND array_length(c.conkey,1) = 1
       AND c.conrelid::regclass::text NOT IN ('profiles','user_auth','dealers','public.profiles','public.user_auth','public.dealers')
  LOOP
    EXECUTE format('SELECT count(*) FROM %s WHERE %I = $1', r.tbl, r.col) INTO cnt USING p_user;
    IF cnt > 0 THEN RETURN 'HAS_DATA:' || r.tbl; END IF;
  END LOOP;
  -- a dealers row is fine only while pristine (never approved / onboarded / suspended)
  IF EXISTS (SELECT 1 FROM public.dealers d WHERE d."user" = p_user AND (coalesce(d.approved,false) OR coalesce(d.onboarding_complete,false) OR coalesce(d.is_suspended,false))) THEN
    RETURN 'DEALER_ACTIVITY';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.kayad_purge_unverified_account(p_user uuid, p_actor uuid DEFAULT NULL, p_reason text DEFAULT 'unverified_expired', p_min_age interval DEFAULT interval '0')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u record; blocker text; masked text; issued timestamptz;
BEGIN
  SELECT u2.id, u2.email, u2.role, u2.created_at, ua.email_verify_expire INTO u
    FROM public.users u2 LEFT JOIN public.user_auth ua ON ua.user_id = u2.id WHERE u2.id = p_user FOR UPDATE OF u2;
  IF NOT FOUND THEN RETURN jsonb_build_object('purged', false, 'reason', 'NOT_FOUND'); END IF;
  blocker := public.kayad_unverified_purge_blocker(p_user);
  IF blocker IS NOT NULL THEN RETURN jsonb_build_object('purged', false, 'reason', blocker); END IF;
  issued := coalesce(u.email_verify_expire - interval '24 hours', u.created_at);
  IF p_min_age > interval '0' AND issued > now() - p_min_age THEN
    RETURN jsonb_build_object('purged', false, 'reason', 'TOO_YOUNG');
  END IF;
  masked := regexp_replace(coalesce(u.email,''), '^(.).*(@.*)$', '\1***\2');
  DELETE FROM public.dealers WHERE "user" = p_user;
  DELETE FROM public.user_auth WHERE user_id = p_user;
  DELETE FROM public.users WHERE id = p_user;
  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, details, actor_role)
  VALUES (p_actor, 'UNVERIFIED_ACCOUNT_PURGED', 'user', p_user,
          jsonb_build_object('email_masked', masked, 'role', u.role, 'reason', p_reason), CASE WHEN p_actor IS NULL THEN 'system' ELSE 'admin' END);
  RETURN jsonb_build_object('purged', true, 'role', u.role);
END $$;

-- Batch: accounts unverified longer than p_ttl_hours (clock restarts on resend) or whose email bounced.
CREATE OR REPLACE FUNCTION public.kayad_unverified_candidates(p_ttl_hours integer DEFAULT 6, p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, email_masked text, role text, created_at timestamptz, issued_at timestamptz, email_bounced_at timestamptz, email_bounce_reason text, expired boolean, purge_blocker text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT x.id, regexp_replace(coalesce(x.email,''), '^(.).*(@.*)$', '\1***\2'), x.role, x.created_at, x.issued,
         x.email_bounced_at, x.email_bounce_reason,
         x.issued <= now() - make_interval(hours => greatest(p_ttl_hours,1)),
         public.kayad_unverified_purge_blocker(x.id)
    FROM (SELECT u.id, u.email, u.role::text AS role, u.created_at, u.email_bounced_at, u.email_bounce_reason,
                 coalesce(ua.email_verify_expire - interval '24 hours', u.created_at) AS issued
            FROM public.users u LEFT JOIN public.user_auth ua ON ua.user_id = u.id
           WHERE coalesce(u.email_verified,false) = false AND u.role IN ('user','dealer')) x
   ORDER BY x.issued LIMIT greatest(p_limit,1);
$$;

CREATE OR REPLACE FUNCTION public.kayad_purge_expired_unverified_accounts(p_ttl_hours integer DEFAULT 6, p_limit integer DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c record; res jsonb; purged int := 0; skipped int := 0; ttl integer := greatest(p_ttl_hours,1);
BEGIN
  FOR c IN SELECT * FROM public.kayad_unverified_candidates(ttl, p_limit) WHERE expired AND purge_blocker IS NULL LOOP
    res := public.kayad_purge_unverified_account(c.id, NULL, CASE WHEN c.email_bounced_at IS NOT NULL THEN 'unverified_bounced_expired' ELSE 'unverified_expired' END, make_interval(hours => ttl));
    IF (res->>'purged')::boolean THEN purged := purged + 1; ELSE skipped := skipped + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('purged', purged, 'skipped', skipped, 'ttl_hours', ttl);
END $$;

REVOKE ALL ON FUNCTION public.kayad_mark_email_bounced(text,text), public.kayad_unverified_purge_blocker(uuid),
  public.kayad_purge_unverified_account(uuid,uuid,text,interval), public.kayad_unverified_candidates(integer,integer),
  public.kayad_purge_expired_unverified_accounts(integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_mark_email_bounced(text,text), public.kayad_unverified_purge_blocker(uuid),
  public.kayad_purge_unverified_account(uuid,uuid,text,interval), public.kayad_unverified_candidates(integer,integer),
  public.kayad_purge_expired_unverified_accounts(integer,integer) TO service_role;
NOTIFY pgrst, 'reload schema';
