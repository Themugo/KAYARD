-- Stage E2: authoritative emergency financial controls (additive). Depends on 20261207100000_stage_e_ledger_foundation.sql.
-- Decision applied: DEC-S2 safe default = refunds/reversals during a pause need an approved, time-boxed emergency authorisation
-- (two different active superadmins). Unresolved policy is NOT widened. NOT APPLIED TO HOSTED.
-- Single source of truth: public.fin_control_state. The hosted admin_control_state flags payments_paused/payouts_paused are legacy and
-- must be re-pointed to this table by the admin control-plane migration (blocked until baseline capture, DEC-M1).

CREATE TABLE IF NOT EXISTS public.fin_control_state (
  key text PRIMARY KEY CHECK (key IN ('payments_paused','payouts_paused')),
  value boolean NOT NULL DEFAULT false,
  changed_by uuid, reason text, approved_by uuid, changed_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.fin_control_state(key,value) VALUES ('payments_paused',false),('payouts_paused',false) ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.fin_control_events (
  id bigserial PRIMARY KEY, key text NOT NULL, old_value boolean, new_value boolean NOT NULL,
  actor_id uuid NOT NULL, approver_id uuid, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.fin_emergency_authorizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), op_class text NOT NULL CHECK (op_class IN ('REFUND','REVERSAL','PAYOUT_OUT','PAYMENT_IN')),
  requested_by uuid NOT NULL, approved_by uuid NOT NULL, reason text NOT NULL,
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (requested_by <> approved_by), CHECK (expires_at <= created_at + interval '4 hours')
);
CREATE OR REPLACE FUNCTION public.kayad_fin_events_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN RAISE EXCEPTION 'financial control audit is immutable' USING ERRCODE='55000'; END $$;
DROP TRIGGER IF EXISTS trg_fin_control_events_immutable ON public.fin_control_events;
CREATE TRIGGER trg_fin_control_events_immutable BEFORE UPDATE OR DELETE ON public.fin_control_events FOR EACH ROW EXECUTE FUNCTION public.kayad_fin_events_immutable();
DROP TRIGGER IF EXISTS trg_fin_emergency_immutable ON public.fin_emergency_authorizations;
CREATE TRIGGER trg_fin_emergency_immutable BEFORE UPDATE OR DELETE ON public.fin_emergency_authorizations FOR EACH ROW EXECUTE FUNCTION public.kayad_fin_events_immutable();
ALTER TABLE public.fin_control_state ENABLE ROW LEVEL SECURITY; ALTER TABLE public.fin_control_events ENABLE ROW LEVEL SECURITY; ALTER TABLE public.fin_emergency_authorizations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fin_control_state, public.fin_control_events, public.fin_emergency_authorizations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.fin_control_state, public.fin_control_events, public.fin_emergency_authorizations TO service_role;

-- active superadmin check from users (role read server-side, never from the caller)
CREATE OR REPLACE FUNCTION public.kayad_fin_is_active_superadmin(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user AND u.role = 'superadmin'
                 AND COALESCE(u.is_banned,false) = false AND u.deactivated_at IS NULL AND u.status NOT IN ('suspended','banned','deactivated','deleted'))
$$;

-- Setter: activation by any active superadmin; deactivation needs a DIFFERENT active superadmin as approver.
CREATE OR REPLACE FUNCTION public.kayad_fin_set_control(p_key text, p_value boolean, p_actor uuid, p_reason text, p_approver uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_old boolean;
BEGIN
  IF p_actor IS NULL OR NOT public.kayad_fin_is_active_superadmin(p_actor) THEN
    RAISE EXCEPTION 'FIN_CONTROL_FORBIDDEN: actor is not an active superadmin' USING ERRCODE = '42501';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) < 5 THEN RAISE EXCEPTION 'FIN_REASON_REQUIRED' USING ERRCODE = '22023'; END IF;
  SELECT value INTO v_old FROM public.fin_control_state WHERE key = p_key FOR UPDATE;   -- conflicts with FOR SHARE taken by money paths
  IF NOT FOUND THEN RAISE EXCEPTION 'FIN_CONTROL_UNKNOWN_KEY: %', p_key USING ERRCODE = '22023'; END IF;
  IF p_value = false AND v_old = true THEN
    IF p_approver IS NULL OR p_approver = p_actor OR NOT public.kayad_fin_is_active_superadmin(p_approver) THEN
      RAISE EXCEPTION 'FIN_CONTROL_APPROVAL_REQUIRED: deactivation needs a different active superadmin' USING ERRCODE = '42501';
    END IF;
  END IF;
  UPDATE public.fin_control_state SET value = p_value, changed_by = p_actor, reason = p_reason, approved_by = p_approver, changed_at = now() WHERE key = p_key;
  INSERT INTO public.fin_control_events(key, old_value, new_value, actor_id, approver_id, reason) VALUES (p_key, v_old, p_value, p_actor, p_approver, p_reason);
  RETURN jsonb_build_object('key', p_key, 'old', v_old, 'new', p_value);
END $$;

CREATE OR REPLACE FUNCTION public.kayad_fin_emergency_authorize(p_op_class text, p_requested_by uuid, p_approved_by uuid, p_reason text, p_ttl_minutes int DEFAULT 60)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT (public.kayad_fin_is_active_superadmin(p_requested_by) AND public.kayad_fin_is_active_superadmin(p_approved_by)) OR p_requested_by = p_approved_by THEN
    RAISE EXCEPTION 'FIN_EMERGENCY_FORBIDDEN: two different active superadmins required' USING ERRCODE = '42501';
  END IF;
  IF p_ttl_minutes < 1 OR p_ttl_minutes > 240 THEN RAISE EXCEPTION 'FIN_EMERGENCY_TTL' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.fin_emergency_authorizations(op_class, requested_by, approved_by, reason, expires_at)
  VALUES (p_op_class, p_requested_by, p_approved_by, p_reason, now() + make_interval(mins => p_ttl_minutes)) RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id);
END $$;

-- Guard. op classes: PAYMENT_IN, PAYOUT_OUT, REFUND, REVERSAL, CALLBACK_RECORD, INTERNAL
CREATE OR REPLACE FUNCTION public.kayad_fin_assert_open(p_op_class text, p_emergency boolean DEFAULT false, p_actor uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_pay boolean; v_out boolean; v_blocked boolean := false; l_pay boolean; l_out boolean;
BEGIN
  IF p_op_class NOT IN ('PAYMENT_IN','PAYOUT_OUT','REFUND','REVERSAL','CALLBACK_RECORD','INTERNAL') THEN
    RAISE EXCEPTION 'FIN_UNKNOWN_OP_CLASS: %', p_op_class USING ERRCODE = '22023';
  END IF;
  IF p_op_class IN ('CALLBACK_RECORD','INTERNAL') THEN RETURN; END IF;
  SELECT value INTO v_pay FROM public.fin_control_state WHERE key = 'payments_paused' FOR SHARE;
  SELECT value INTO v_out FROM public.fin_control_state WHERE key = 'payouts_paused' FOR SHARE;
  -- Hosted legacy flags (admin_control_state, set by the existing kayad_admin_set_control_state) are honoured too: the union is conservative,
  -- so the existing admin setter becomes effective without being modified. No-op where that table does not exist.
  IF to_regclass('public.admin_control_state') IS NOT NULL THEN
    EXECUTE 'SELECT COALESCE(payments_paused,false), COALESCE(payouts_paused,false) FROM public.admin_control_state WHERE id = true FOR SHARE' INTO l_pay, l_out;
    v_pay := COALESCE(v_pay,false) OR COALESCE(l_pay,false);
    v_out := COALESCE(v_out,false) OR COALESCE(l_out,false);
  END IF;
  v_blocked := CASE p_op_class
     WHEN 'PAYMENT_IN' THEN v_pay
     WHEN 'PAYOUT_OUT' THEN v_out
     WHEN 'REFUND'     THEN (v_pay OR v_out)
     WHEN 'REVERSAL'   THEN (v_pay OR v_out) END;
  IF v_blocked THEN
    IF p_emergency AND p_op_class IN ('REFUND','REVERSAL','PAYOUT_OUT','PAYMENT_IN') AND p_actor IS NOT NULL
       AND public.kayad_fin_is_active_superadmin(p_actor)
       AND EXISTS (SELECT 1 FROM public.fin_emergency_authorizations a WHERE a.op_class = p_op_class AND a.expires_at > now()
                   AND (a.requested_by = p_actor OR a.approved_by = p_actor)) THEN
      RETURN;
    END IF;
    RAISE EXCEPTION 'FIN_PAUSED: % blocked by active financial pause', p_op_class USING ERRCODE = '55P03';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.kayad_fin_post(text,text,text,jsonb,text,uuid,text,text,text,text,text,jsonb,text[],boolean,text,uuid,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_fin_reverse(uuid,text,text,uuid,boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_fin_assert_open(text,boolean,uuid), public.kayad_fin_set_control(text,boolean,uuid,text,uuid),
  public.kayad_fin_emergency_authorize(text,uuid,uuid,text,int), public.kayad_fin_is_active_superadmin(uuid), public.kayad_fin_events_immutable() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_fin_post(text,text,text,jsonb,text,uuid,text,text,text,text,text,jsonb,text[],boolean,text,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_fin_reverse(uuid,text,text,uuid,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_fin_assert_open(text,boolean,uuid), public.kayad_fin_set_control(text,boolean,uuid,text,uuid),
  public.kayad_fin_emergency_authorize(text,uuid,uuid,text,int) TO service_role;
-- Rollback: DROP the three functions + tables below (safe only if fin_control_events empty); the guard is also called by kayad_fin_post, so drop that first.
