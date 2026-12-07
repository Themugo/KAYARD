-- E1 / M1 — Admin Account Governance: lifecycle core (additive, re-runnable).
-- Three independent lifecycles: registration (registration_applications), access (users.access_state), deletion (users.deletion_state).
-- users.status / is_banned / deactivated_at remain as a SYNCHRONISED legacy compatibility projection (see M3).
-- Rollback: supabase/rollbacks/20261209100000_gov_lifecycle_core.down.sql

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS access_state text NOT NULL DEFAULT 'active';
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS deletion_state text NOT NULL DEFAULT 'none';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_access_state_check') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_access_state_check CHECK (access_state IN ('active','suspended','banned','deactivated'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_deletion_state_check') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_deletion_state_check CHECK (deletion_state IN ('none','deletion_requested','pending_approval','anonymised','permanently_deleted'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.registration_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  business_id uuid,
  kind text NOT NULL CHECK (kind IN ('personal','dealer','inspector','garage','other')),
  attempt_no integer NOT NULL DEFAULT 1 CHECK (attempt_no >= 1),
  prior_attempt_id uuid REFERENCES public.registration_applications(id),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','pending_review','correction_required','approved','rejected','reset_for_reapplication')),
  submitted_at timestamptz,
  decided_by uuid,
  decided_at timestamptz,
  decision_reason text,
  reset_by uuid,
  reset_reason text,
  correlation_id uuid,
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, attempt_no)
);
-- Duplicate-registration protection: at most ONE open attempt per identity and kind.
CREATE UNIQUE INDEX IF NOT EXISTS registration_applications_one_open_attempt
  ON public.registration_applications (user_id, kind) WHERE state IN ('draft','pending_review','correction_required');
CREATE INDEX IF NOT EXISTS registration_applications_state_idx ON public.registration_applications (state, kind);

CREATE TABLE IF NOT EXISTS public.account_restrictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('suspension','ban')),
  scope jsonb NOT NULL DEFAULT '{"login":true,"publish":true,"sell":true,"bid":true,"financial":true}'::jsonb,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  review_at timestamptz,
  reason text NOT NULL,
  evidence_ref text,
  created_by uuid,
  lifted_at timestamptz,
  lifted_by uuid,
  lift_reason text,
  correlation_id uuid
);
CREATE UNIQUE INDEX IF NOT EXISTS account_restrictions_one_active ON public.account_restrictions (user_id, kind) WHERE lifted_at IS NULL;

-- Append-only evidence. No FK to users on purpose: evidence must survive anonymisation / deletion of the account row.
CREATE TABLE IF NOT EXISTS public.account_status_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lifecycle text NOT NULL CHECK (lifecycle IN ('registration','access','deletion')),
  user_id uuid NOT NULL,
  kind text,
  from_state text,
  to_state text,
  action text NOT NULL,
  actor_id uuid,
  reason text,
  evidence_ref text,
  scope jsonb,
  correlation_id uuid NOT NULL,
  outcome text NOT NULL DEFAULT 'success',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS account_status_events_user_idx ON public.account_status_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS account_status_events_corr_idx ON public.account_status_events (correlation_id);
DROP TRIGGER IF EXISTS trg_account_status_events_append_only ON public.account_status_events;
CREATE TRIGGER trg_account_status_events_append_only BEFORE UPDATE OR DELETE ON public.account_status_events
  FOR EACH ROW EXECUTE FUNCTION public.kayad_append_only_guard();

-- Delivery state is NOT stored on the immutable event; it is tracked here and updated by the notification dispatcher (E2+).
CREATE TABLE IF NOT EXISTS public.account_event_notifications (
  event_id uuid PRIMARY KEY REFERENCES public.account_status_events(id),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','queued','delivered','failed','unverified','not_required')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.governance_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- 'off' until every legacy writer is migrated (E2); then 'enforce' makes users.status/is_banned/deactivated_at writable only by the transition functions.
INSERT INTO public.governance_settings(key, value) VALUES ('legacy_lock_mode','off') ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.registration_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_restrictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_event_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.governance_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registration_applications, public.account_restrictions, public.account_status_events, public.account_event_notifications, public.governance_settings FROM PUBLIC, anon, authenticated;
