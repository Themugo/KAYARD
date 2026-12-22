-- KAYARD capture of hosted-only database objects (tables and functions that the backend uses but no earlier migration created).
-- Captured read-only from the hosted project on 2026-12-22. Idempotent: every statement is IF NOT EXISTS / CREATE OR REPLACE, so on hosted it is a no-op.
-- Sorts BEFORE 20261220120000_kayard_identifier_rename so the rename migration renames these functions along with the rest. Names below are therefore still kayad_*.
-- No data is read or written. Client grants are NOT captured (hosted grants none; the later privilege-revoke migrations govern this).
BEGIN;


-- ===== tables =====
CREATE TABLE IF NOT EXISTS public.admin_action_requests (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  capability text NOT NULL,
  actor_id uuid NOT NULL,
  target_type text,
  target_id uuid,
  reason text,
  payload jsonb DEFAULT '{}'::jsonb NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  approved_by uuid,
  approved_at timestamp with time zone,
  executed_at timestamp with time zone,
  rejected_by uuid,
  rejected_at timestamp with time zone,
  result jsonb,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.admin_control_registry (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  capability text NOT NULL,
  domain text NOT NULL,
  description text NOT NULL,
  minimum_role text DEFAULT 'admin'::text NOT NULL,
  enabled boolean DEFAULT true NOT NULL,
  requires_reason boolean DEFAULT false NOT NULL,
  requires_approval boolean DEFAULT false NOT NULL,
  approval_role text,
  risk_level text DEFAULT 'medium'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.admin_control_state (
  id boolean DEFAULT true NOT NULL,
  maintenance_mode boolean DEFAULT false NOT NULL,
  read_only_mode boolean DEFAULT false NOT NULL,
  marketplace_paused boolean DEFAULT false NOT NULL,
  auctions_paused boolean DEFAULT false NOT NULL,
  payments_paused boolean DEFAULT false NOT NULL,
  payouts_paused boolean DEFAULT false NOT NULL,
  listings_paused boolean DEFAULT false NOT NULL,
  registrations_paused boolean DEFAULT false NOT NULL,
  communications_paused boolean DEFAULT false NOT NULL,
  inspections_paused boolean DEFAULT false NOT NULL,
  changes_locked boolean DEFAULT false NOT NULL,
  emergency_message text,
  changed_by uuid,
  changed_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.auction_integrity_flags (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  target_user uuid,
  auction uuid,
  related_auctions uuid[] DEFAULT '{}'::uuid[] NOT NULL,
  category text,
  severity text,
  status text,
  action_taken text,
  action_notes text,
  review_notes text,
  reviewed_by uuid,
  reviewed_at timestamp with time zone,
  action_taken_by uuid,
  action_taken_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.auction_risk_profiles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid,
  role text,
  risk_score numeric(12,4),
  risk_tier text,
  factors jsonb DEFAULT '{}'::jsonb NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.bid_logs (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  bid uuid,
  car uuid,
  user_id uuid,
  auction uuid,
  bidder_pseudonym text,
  amount numeric(18,2),
  previous_amount numeric(18,2),
  increment numeric(18,2),
  status text,
  is_auto_bid boolean DEFAULT false NOT NULL,
  is_proxy_bid boolean DEFAULT false NOT NULL,
  source text,
  ip_address text,
  user_agent text,
  location text,
  display_order bigint,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.conversion_funnels (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  car_id uuid,
  user_id uuid,
  dealer_id uuid,
  current_stage text DEFAULT 'viewed'::text NOT NULL,
  view_count integer DEFAULT 0 NOT NULL,
  favorited boolean DEFAULT false NOT NULL,
  favorited_at timestamp with time zone,
  chatted boolean DEFAULT false NOT NULL,
  chat_initiated_at timestamp with time zone,
  message_count integer DEFAULT 0 NOT NULL,
  offer_made boolean DEFAULT false NOT NULL,
  offer_made_at timestamp with time zone,
  offer_amount numeric(18,2),
  escrow_initiated boolean DEFAULT false NOT NULL,
  escrow_initiated_at timestamp with time zone,
  sold boolean DEFAULT false NOT NULL,
  sold_at timestamp with time zone,
  sale_amount numeric(18,2),
  last_viewed_at timestamp with time zone,
  time_to_favorite numeric(12,4),
  time_to_chat numeric(12,4),
  time_to_offer numeric(12,4),
  time_to_escrow numeric(12,4),
  time_to_sale numeric(12,4),
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.dealer_analytics (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  dealer_id uuid,
  metric text,
  value numeric(18,4),
  period_start timestamp with time zone,
  period_end timestamp with time zone,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.dealer_health_scores (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  dealer_id uuid,
  score numeric(12,4),
  category text,
  factors jsonb DEFAULT '{}'::jsonb NOT NULL,
  calculated_at timestamp with time zone DEFAULT now() NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.escrow_anomalies (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  escrow_id uuid,
  target_user uuid,
  type text,
  severity text,
  status text,
  description text,
  detected_at timestamp with time zone DEFAULT now() NOT NULL,
  resolved_at timestamp with time zone,
  resolved_by uuid,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.escrow_provider_integrations (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  provider_code text NOT NULL,
  provider_name text NOT NULL,
  provider_type text NOT NULL,
  country_code text,
  status text DEFAULT 'planned'::text NOT NULL,
  capabilities jsonb DEFAULT '[]'::jsonb NOT NULL,
  configuration jsonb DEFAULT '{}'::jsonb NOT NULL,
  credential_ref uuid,
  is_default boolean DEFAULT false NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.escrow_risk_scores (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid,
  role text,
  risk_score numeric(12,4),
  risk_tier text,
  factors jsonb DEFAULT '{}'::jsonb NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.inspection_commercial_config (
  id boolean DEFAULT true NOT NULL,
  report_download_fee numeric DEFAULT 500 NOT NULL,
  report_provider_share_pct numeric DEFAULT 70 NOT NULL,
  report_admin_share_pct numeric DEFAULT 30 NOT NULL,
  roadside_search_enabled boolean DEFAULT true NOT NULL,
  marketplace_enabled boolean DEFAULT true NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.inspection_provider_availability (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  provider_id uuid NOT NULL,
  weekday smallint NOT NULL,
  start_time time without time zone NOT NULL,
  end_time time without time zone NOT NULL,
  timezone text DEFAULT 'Africa/Nairobi'::text NOT NULL,
  is_active boolean DEFAULT true NOT NULL
);
CREATE TABLE IF NOT EXISTS public.inspection_report_downloads (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  report_id uuid NOT NULL,
  car_id uuid NOT NULL,
  provider_id uuid NOT NULL,
  buyer_id uuid,
  payment_reference text NOT NULL,
  gross_amount numeric NOT NULL,
  provider_amount numeric NOT NULL,
  platform_amount numeric NOT NULL,
  currency text DEFAULT 'KES'::text NOT NULL,
  status text DEFAULT 'paid'::text NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.job_failures (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  job_id text,
  job_name text,
  queue_name text,
  error text,
  error_message text,
  error_stack text,
  error_type text,
  attempts_made integer,
  max_attempts integer,
  retry_count integer,
  failed_at timestamp with time zone,
  processing_time integer,
  job_data jsonb,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  failed_reason text,
  "timestamp" timestamp with time zone,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.marketplace_health (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  "timestamp" timestamp with time zone DEFAULT now() NOT NULL,
  active_dealers integer DEFAULT 0 NOT NULL,
  active_buyers integer DEFAULT 0 NOT NULL,
  new_dealers integer DEFAULT 0 NOT NULL,
  new_buyers integer DEFAULT 0 NOT NULL,
  vehicles_listed integer DEFAULT 0 NOT NULL,
  vehicles_sold integer DEFAULT 0 NOT NULL,
  new_listings integer DEFAULT 0 NOT NULL,
  escrow_conversion_rate numeric(12,4),
  auction_conversion_rate numeric(12,4),
  lead_conversion_rate numeric(12,4),
  overall_conversion_rate numeric(12,4),
  fraud_incidents integer DEFAULT 0 NOT NULL,
  fraud_rate numeric(12,4),
  disputes integer DEFAULT 0 NOT NULL,
  dispute_rate numeric(12,4),
  revenue numeric(18,2) DEFAULT 0 NOT NULL,
  payment_success_rate numeric(12,4),
  payment_failures integer DEFAULT 0 NOT NULL,
  health_score numeric(12,4),
  health_score_breakdown jsonb DEFAULT '{}'::jsonb NOT NULL,
  alerts jsonb DEFAULT '[]'::jsonb NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.notification_audit (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  notification_id uuid,
  user_id uuid,
  channel text,
  event_type text,
  recipient text,
  status text,
  attempts integer DEFAULT 0 NOT NULL,
  error_message text,
  delivered_at timestamp with time zone,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.sms_bidders (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid,
  phone text NOT NULL,
  active boolean DEFAULT true NOT NULL,
  subscriptions jsonb DEFAULT '[]'::jsonb NOT NULL,
  last_bid_at timestamp with time zone,
  total_sms_bids integer DEFAULT 0 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS public.transactions (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid,
  car_id uuid,
  payment_id uuid,
  escrow_id uuid,
  type text,
  status text,
  amount numeric(18,2),
  currency text,
  metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

-- ===== primary/unique/check constraints =====
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_action_requests_pkey' AND conrelid='public.admin_action_requests'::regclass) THEN ALTER TABLE public.admin_action_requests ADD CONSTRAINT admin_action_requests_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_action_requests_status_check' AND conrelid='public.admin_action_requests'::regclass) THEN ALTER TABLE public.admin_action_requests ADD CONSTRAINT admin_action_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'executed'::text, 'cancelled'::text, 'failed'::text]))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_control_registry_approval_consistency' AND conrelid='public.admin_control_registry'::regclass) THEN ALTER TABLE public.admin_control_registry ADD CONSTRAINT admin_control_registry_approval_consistency CHECK (((requires_approval = false) OR (approval_role IS NOT NULL))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_control_registry_approval_role_check' AND conrelid='public.admin_control_registry'::regclass) THEN ALTER TABLE public.admin_control_registry ADD CONSTRAINT admin_control_registry_approval_role_check CHECK (((approval_role IS NULL) OR (approval_role = ANY (ARRAY['admin'::text, 'superadmin'::text])))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_control_registry_capability_key' AND conrelid='public.admin_control_registry'::regclass) THEN ALTER TABLE public.admin_control_registry ADD CONSTRAINT admin_control_registry_capability_key UNIQUE (capability); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_control_registry_pkey' AND conrelid='public.admin_control_registry'::regclass) THEN ALTER TABLE public.admin_control_registry ADD CONSTRAINT admin_control_registry_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_control_registry_risk_check' AND conrelid='public.admin_control_registry'::regclass) THEN ALTER TABLE public.admin_control_registry ADD CONSTRAINT admin_control_registry_risk_check CHECK ((risk_level = ANY (ARRAY['low'::text, 'medium'::text, 'high'::text, 'critical'::text]))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_control_registry_role_check' AND conrelid='public.admin_control_registry'::regclass) THEN ALTER TABLE public.admin_control_registry ADD CONSTRAINT admin_control_registry_role_check CHECK ((minimum_role = ANY (ARRAY['admin'::text, 'superadmin'::text]))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_control_state_id_check' AND conrelid='public.admin_control_state'::regclass) THEN ALTER TABLE public.admin_control_state ADD CONSTRAINT admin_control_state_id_check CHECK ((id = true)); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_control_state_pkey' AND conrelid='public.admin_control_state'::regclass) THEN ALTER TABLE public.admin_control_state ADD CONSTRAINT admin_control_state_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='auction_integrity_flags_pkey' AND conrelid='public.auction_integrity_flags'::regclass) THEN ALTER TABLE public.auction_integrity_flags ADD CONSTRAINT auction_integrity_flags_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='auction_risk_profiles_pkey' AND conrelid='public.auction_risk_profiles'::regclass) THEN ALTER TABLE public.auction_risk_profiles ADD CONSTRAINT auction_risk_profiles_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='bid_logs_pkey' AND conrelid='public.bid_logs'::regclass) THEN ALTER TABLE public.bid_logs ADD CONSTRAINT bid_logs_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='conversion_funnels_pkey' AND conrelid='public.conversion_funnels'::regclass) THEN ALTER TABLE public.conversion_funnels ADD CONSTRAINT conversion_funnels_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='dealer_analytics_pkey' AND conrelid='public.dealer_analytics'::regclass) THEN ALTER TABLE public.dealer_analytics ADD CONSTRAINT dealer_analytics_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='dealer_health_scores_pkey' AND conrelid='public.dealer_health_scores'::regclass) THEN ALTER TABLE public.dealer_health_scores ADD CONSTRAINT dealer_health_scores_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='escrow_anomalies_pkey' AND conrelid='public.escrow_anomalies'::regclass) THEN ALTER TABLE public.escrow_anomalies ADD CONSTRAINT escrow_anomalies_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='escrow_provider_integrations_pkey' AND conrelid='public.escrow_provider_integrations'::regclass) THEN ALTER TABLE public.escrow_provider_integrations ADD CONSTRAINT escrow_provider_integrations_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='escrow_provider_integrations_provider_code_key' AND conrelid='public.escrow_provider_integrations'::regclass) THEN ALTER TABLE public.escrow_provider_integrations ADD CONSTRAINT escrow_provider_integrations_provider_code_key UNIQUE (provider_code); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='escrow_provider_integrations_provider_type_check' AND conrelid='public.escrow_provider_integrations'::regclass) THEN ALTER TABLE public.escrow_provider_integrations ADD CONSTRAINT escrow_provider_integrations_provider_type_check CHECK ((provider_type = ANY (ARRAY['bank'::text, 'custodian'::text, 'payment'::text, 'wallet'::text, 'other'::text]))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='escrow_provider_integrations_status_check' AND conrelid='public.escrow_provider_integrations'::regclass) THEN ALTER TABLE public.escrow_provider_integrations ADD CONSTRAINT escrow_provider_integrations_status_check CHECK ((status = ANY (ARRAY['planned'::text, 'sandbox'::text, 'active'::text, 'suspended'::text, 'retired'::text]))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='escrow_risk_scores_pkey' AND conrelid='public.escrow_risk_scores'::regclass) THEN ALTER TABLE public.escrow_risk_scores ADD CONSTRAINT escrow_risk_scores_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_commercial_config_id_check' AND conrelid='public.inspection_commercial_config'::regclass) THEN ALTER TABLE public.inspection_commercial_config ADD CONSTRAINT inspection_commercial_config_id_check CHECK (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_commercial_config_pkey' AND conrelid='public.inspection_commercial_config'::regclass) THEN ALTER TABLE public.inspection_commercial_config ADD CONSTRAINT inspection_commercial_config_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_commercial_config_report_admin_share_pct_check' AND conrelid='public.inspection_commercial_config'::regclass) THEN ALTER TABLE public.inspection_commercial_config ADD CONSTRAINT inspection_commercial_config_report_admin_share_pct_check CHECK (((report_admin_share_pct >= (0)::numeric) AND (report_admin_share_pct <= (100)::numeric))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_commercial_config_report_download_fee_check' AND conrelid='public.inspection_commercial_config'::regclass) THEN ALTER TABLE public.inspection_commercial_config ADD CONSTRAINT inspection_commercial_config_report_download_fee_check CHECK ((report_download_fee >= (0)::numeric)); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_commercial_config_report_provider_share_pct_check' AND conrelid='public.inspection_commercial_config'::regclass) THEN ALTER TABLE public.inspection_commercial_config ADD CONSTRAINT inspection_commercial_config_report_provider_share_pct_check CHECK (((report_provider_share_pct >= (0)::numeric) AND (report_provider_share_pct <= (100)::numeric))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_provider_availabil_provider_id_weekday_start_tim_key' AND conrelid='public.inspection_provider_availability'::regclass) THEN ALTER TABLE public.inspection_provider_availability ADD CONSTRAINT inspection_provider_availabil_provider_id_weekday_start_tim_key UNIQUE (provider_id, weekday, start_time, end_time); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_provider_availability_pkey' AND conrelid='public.inspection_provider_availability'::regclass) THEN ALTER TABLE public.inspection_provider_availability ADD CONSTRAINT inspection_provider_availability_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_provider_availability_weekday_check' AND conrelid='public.inspection_provider_availability'::regclass) THEN ALTER TABLE public.inspection_provider_availability ADD CONSTRAINT inspection_provider_availability_weekday_check CHECK (((weekday >= 0) AND (weekday <= 6))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_gross_amount_check' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_gross_amount_check CHECK ((gross_amount >= (0)::numeric)); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_payment_reference_key' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_payment_reference_key UNIQUE (payment_reference); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_pkey' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_platform_amount_check' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_platform_amount_check CHECK ((platform_amount >= (0)::numeric)); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_provider_amount_check' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_provider_amount_check CHECK ((provider_amount >= (0)::numeric)); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_report_id_buyer_id_payment_refe_key' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_report_id_buyer_id_payment_refe_key UNIQUE (report_id, buyer_id, payment_reference); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_status_check' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_status_check CHECK ((status = ANY (ARRAY['paid'::text, 'refunded'::text, 'void'::text]))); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='job_failures_pkey' AND conrelid='public.job_failures'::regclass) THEN ALTER TABLE public.job_failures ADD CONSTRAINT job_failures_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='marketplace_health_pkey' AND conrelid='public.marketplace_health'::regclass) THEN ALTER TABLE public.marketplace_health ADD CONSTRAINT marketplace_health_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='notification_audit_pkey' AND conrelid='public.notification_audit'::regclass) THEN ALTER TABLE public.notification_audit ADD CONSTRAINT notification_audit_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='sms_bidders_pkey' AND conrelid='public.sms_bidders'::regclass) THEN ALTER TABLE public.sms_bidders ADD CONSTRAINT sms_bidders_pkey PRIMARY KEY (id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='transactions_pkey' AND conrelid='public.transactions'::regclass) THEN ALTER TABLE public.transactions ADD CONSTRAINT transactions_pkey PRIMARY KEY (id); END IF; END $c$;

-- ===== foreign keys =====
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_action_requests_actor_id_fkey' AND conrelid='public.admin_action_requests'::regclass) THEN ALTER TABLE public.admin_action_requests ADD CONSTRAINT admin_action_requests_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES users(id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_action_requests_approved_by_fkey' AND conrelid='public.admin_action_requests'::regclass) THEN ALTER TABLE public.admin_action_requests ADD CONSTRAINT admin_action_requests_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES users(id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_action_requests_capability_fkey' AND conrelid='public.admin_action_requests'::regclass) THEN ALTER TABLE public.admin_action_requests ADD CONSTRAINT admin_action_requests_capability_fkey FOREIGN KEY (capability) REFERENCES admin_control_registry(capability); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_action_requests_rejected_by_fkey' AND conrelid='public.admin_action_requests'::regclass) THEN ALTER TABLE public.admin_action_requests ADD CONSTRAINT admin_action_requests_rejected_by_fkey FOREIGN KEY (rejected_by) REFERENCES users(id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='admin_control_state_changed_by_fkey' AND conrelid='public.admin_control_state'::regclass) THEN ALTER TABLE public.admin_control_state ADD CONSTRAINT admin_control_state_changed_by_fkey FOREIGN KEY (changed_by) REFERENCES users(id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='escrow_provider_integrations_credential_ref_fkey' AND conrelid='public.escrow_provider_integrations'::regclass) THEN ALTER TABLE public.escrow_provider_integrations ADD CONSTRAINT escrow_provider_integrations_credential_ref_fkey FOREIGN KEY (credential_ref) REFERENCES provider_credentials(id); END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_provider_availability_provider_id_fkey' AND conrelid='public.inspection_provider_availability'::regclass) THEN ALTER TABLE public.inspection_provider_availability ADD CONSTRAINT inspection_provider_availability_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES inspection_providers(id) ON DELETE CASCADE; END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_buyer_id_fkey' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_buyer_id_fkey FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE SET NULL; END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_car_id_fkey' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_car_id_fkey FOREIGN KEY (car_id) REFERENCES cars(id) ON DELETE RESTRICT; END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_provider_id_fkey' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES inspection_providers(id) ON DELETE RESTRICT; END IF; END $c$;
DO $c$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='inspection_report_downloads_report_id_fkey' AND conrelid='public.inspection_report_downloads'::regclass) THEN ALTER TABLE public.inspection_report_downloads ADD CONSTRAINT inspection_report_downloads_report_id_fkey FOREIGN KEY (report_id) REFERENCES inspection_reports(id) ON DELETE RESTRICT; END IF; END $c$;

-- ===== indexes =====
CREATE INDEX IF NOT EXISTS idx_admin_action_requests_actor_status ON public.admin_action_requests USING btree (actor_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_action_requests_capability_status ON public.admin_action_requests USING btree (capability, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auction_integrity_flags_auction ON public.auction_integrity_flags USING btree (auction);
CREATE INDEX IF NOT EXISTS idx_auction_risk_profiles_user ON public.auction_risk_profiles USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_bid_logs_car_user_status ON public.bid_logs USING btree (car, user_id, status);
CREATE INDEX IF NOT EXISTS idx_conversion_funnels_car_user ON public.conversion_funnels USING btree (car_id, user_id);
CREATE INDEX IF NOT EXISTS idx_dealer_analytics_dealer ON public.dealer_analytics USING btree (dealer_id);
CREATE INDEX IF NOT EXISTS idx_dealer_health_scores_dealer ON public.dealer_health_scores USING btree (dealer_id);
CREATE INDEX IF NOT EXISTS idx_escrow_anomalies_escrow ON public.escrow_anomalies USING btree (escrow_id);
CREATE INDEX IF NOT EXISTS idx_escrow_risk_scores_user ON public.escrow_risk_scores USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_inspection_provider_availability_provider ON public.inspection_provider_availability USING btree (provider_id, weekday);
CREATE INDEX IF NOT EXISTS idx_inspection_report_downloads_car ON public.inspection_report_downloads USING btree (car_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_job_failures_queue ON public.job_failures USING btree (queue_name);
CREATE INDEX IF NOT EXISTS idx_notification_audit_user ON public.notification_audit USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_sms_bidders_user ON public.sms_bidders USING btree (user_id);

-- ===== row level security =====
ALTER TABLE public.admin_action_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_control_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_control_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_integrity_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auction_risk_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bid_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversion_funnels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealer_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealer_health_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escrow_anomalies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escrow_provider_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escrow_risk_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_commercial_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_provider_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_report_downloads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_health ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_bidders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

-- ===== policies =====

-- ===== triggers =====

-- ===== functions =====

-- function kayad_add_service_job_dispute_evidence_atomic
CREATE OR REPLACE FUNCTION public.kayad_add_service_job_dispute_evidence_atomic(p_dispute_id uuid, p_actor_id uuid, p_type text, p_evidence jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare d public.service_job_disputes%rowtype; j public.service_jobs%rowtype; e uuid;
begin
 select * into d from public.service_job_disputes where id=p_dispute_id for update; if not found or d.status not in ('open','investigating','pending_review') then raise exception 'Dispute is not accepting evidence'; end if;
 select * into j from public.service_jobs where id=d.job_id;
 if p_actor_id<>j.requester_id and not exists(select 1 from public.inspection_providers where id=j.provider_id and user_id=p_actor_id) then raise exception 'Actor is not a participant'; end if;
 insert into public.service_job_dispute_evidence(dispute_id,submitted_by,evidence_type,evidence) values(d.id,p_actor_id,p_type,p_evidence) returning id into e;
 update public.service_job_disputes set status='investigating',updated_at=now() where id=d.id and status='open';
 return e;
end; $function$
;

-- function kayad_admin_approve_action
CREATE OR REPLACE FUNCTION public.kayad_admin_approve_action(p_approver_id uuid, p_request_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE a public.users%ROWTYPE; r public.admin_action_requests%ROWTYPE; c public.admin_control_registry%ROWTYPE;
BEGIN
 SELECT * INTO a FROM public.users WHERE id=p_approver_id;
 IF NOT FOUND OR a.status<>'approved' OR COALESCE(a.is_banned,false) OR a.role NOT IN ('admin','superadmin') THEN RAISE EXCEPTION 'Approver is not active'; END IF;
 SELECT * INTO r FROM public.admin_action_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' THEN RAISE EXCEPTION 'Action request is not pending'; END IF;
 SELECT * INTO c FROM public.admin_control_registry WHERE capability=r.capability AND enabled;
 IF c.approval_role='superadmin' AND a.role<>'superadmin' THEN RAISE EXCEPTION 'Superadmin approval required'; END IF;
 IF r.actor_id=a.id THEN RAISE EXCEPTION 'Separation of duties: actor cannot approve own action'; END IF;
 UPDATE public.admin_action_requests SET status='approved',approved_by=a.id,approved_at=now(),updated_at=now(),
 result=jsonb_build_object('approvalReason',coalesce(p_reason,'')) WHERE id=r.id RETURNING * INTO r;
 RETURN jsonb_build_object('requestId',r.id,'status',r.status,'approvedBy',a.id);
END; $function$
;

-- function kayad_admin_authorize_capability
CREATE OR REPLACE FUNCTION public.kayad_admin_authorize_capability(p_actor_id uuid, p_capability text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE u public.users%ROWTYPE; c public.admin_control_registry%ROWTYPE;
BEGIN
 SELECT * INTO u FROM public.users WHERE id=p_actor_id;
 IF NOT FOUND OR u.status<>'approved' OR COALESCE(u.is_banned,false) THEN RAISE EXCEPTION 'Administrative actor is not active'; END IF;
 SELECT * INTO c FROM public.admin_control_registry WHERE capability=p_capability AND enabled;
 IF NOT FOUND THEN RAISE EXCEPTION 'Administrative capability is disabled or unknown'; END IF;
 IF c.minimum_role='superadmin' AND u.role<>'superadmin' THEN RAISE EXCEPTION 'Superadmin privileges required'; END IF;
 IF c.minimum_role='admin' AND u.role NOT IN ('admin','superadmin') THEN RAISE EXCEPTION 'Administrator privileges required'; END IF;
 IF c.requires_reason AND nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN RAISE EXCEPTION 'A reason is required for this administrative action'; END IF;
 IF c.requires_approval THEN RETURN jsonb_build_object('authorized',false,'approvalRequired',true,'capability',c.capability,'riskLevel',c.risk_level); END IF;
 RETURN jsonb_build_object('authorized',true,'approvalRequired',false,'capability',c.capability,'riskLevel',c.risk_level);
END; $function$
;

-- function kayad_admin_execute_auction_action
CREATE OR REPLACE FUNCTION public.kayad_admin_execute_auction_action(p_actor_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  a public.users%rowtype;
  r public.admin_action_requests%rowtype;
  c public.admin_control_registry%rowtype;
  car public.cars%rowtype;
  v_action text;
  v_previous text;
  v_next text;
  v_details jsonb;
begin
  select * into a from public.users where id=p_actor_id for update;
  if not found or a.status<>'approved' or coalesce(a.is_banned,false)
     or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;

  select * into r from public.admin_action_requests where id=p_request_id for update;
  if not found then raise exception 'Action request not found'; end if;
  if r.status not in ('approved','pending') then raise exception 'Action request is not executable: %',r.status; end if;
  if r.actor_id<>p_actor_id then raise exception 'Only the requesting actor may execute this action'; end if;

  select * into c from public.admin_control_registry where capability=r.capability and enabled;
  if not found or r.capability<>'auctions.manage' then raise exception 'Invalid auction administrative capability'; end if;
  if c.requires_approval and r.status<>'approved' then raise exception 'Action requires approval before execution'; end if;
  if c.minimum_role='superadmin' and a.role<>'superadmin' then raise exception 'Superadmin privileges required'; end if;
  if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
  if r.target_id is null then raise exception 'Auction listing target is required'; end if;

  select * into car from public.cars where id=r.target_id for update;
  if not found then raise exception 'Auction listing not found'; end if;

  v_action=lower(trim(coalesce(r.payload->>'action','')));
  if v_action not in ('start','pause','resume','end','cancel') then raise exception 'Unsupported auction action'; end if;
  v_previous=coalesce(car.auction_status,'none');

  if v_action='start' then
    if v_previous not in ('none','draft','scheduled') then raise exception 'Auction cannot start from status %',v_previous; end if;
    if car.deleted_at is not null or coalesce(car.sold,false) then raise exception 'Deleted or sold listing cannot start an auction'; end if;
    if not coalesce(car.approved,false) then raise exception 'Listing must be approved before auction start'; end if;
    if car.auction_end is null or car.auction_end<=now() then raise exception 'A future auction end time is required'; end if;
    v_next='live';
    update public.cars set auction_status='live',allow_bid=true,auction_start_time=coalesce(auction_start_time,now()),updated_at=now() where id=car.id;
  elsif v_action='pause' then
    if v_previous<>'live' then raise exception 'Only a live auction can be paused'; end if;
    v_next='paused';
    update public.cars set auction_status='paused',allow_bid=false,updated_at=now() where id=car.id;
  elsif v_action='resume' then
    if v_previous<>'paused' then raise exception 'Only a paused auction can be resumed'; end if;
    if car.auction_end is null or car.auction_end<=now() then raise exception 'Expired auction cannot be resumed'; end if;
    v_next='live';
    update public.cars set auction_status='live',allow_bid=true,updated_at=now() where id=car.id;
  elsif v_action='end' then
    if v_previous not in ('live','paused') then raise exception 'Auction cannot be ended from status %',v_previous; end if;
    v_next='ended';
    update public.cars set auction_status='ended',allow_bid=false,updated_at=now() where id=car.id;
  else
    if v_previous not in ('live','paused','scheduled','draft','none') then raise exception 'Auction cannot be cancelled from status %',v_previous; end if;
    v_next='cancelled';
    update public.cars set auction_status='cancelled',allow_bid=false,updated_at=now() where id=car.id;
  end if;

  v_details=jsonb_build_object(
    'requestId',r.id,'capability',r.capability,'targetType',coalesce(r.target_type,'listing'),
    'targetId',car.id,'action',v_action,'previousStatus',v_previous,'nextStatus',v_next,
    'reason',coalesce(r.reason,''),'outcome','executed'
  );

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
  values(a.id,'admin_auctions_manage_'||v_action,'auction',car.id,v_details,a.role,a.name,now());

  update public.admin_action_requests
  set status='executed',executed_at=now(),updated_at=now(),
      result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed','previousStatus',v_previous,'nextStatus',v_next)
  where id=r.id;

  return jsonb_build_object('requestId',r.id,'status','executed','action',v_action,'auctionId',car.id,'previousStatus',v_previous,'nextStatus',v_next);
end;
$function$
;

-- function kayad_admin_execute_escrow_action
CREATE OR REPLACE FUNCTION public.kayad_admin_execute_escrow_action(p_actor_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a public.users%rowtype; r public.admin_action_requests%rowtype; c public.admin_control_registry%rowtype;
u public.users%rowtype; action text; out jsonb;
begin
 select * into a from public.users where id=p_actor_id for update;
 if not found or a.status<>'approved' or coalesce(a.is_banned,false) or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;
 select * into r from public.admin_action_requests where id=p_request_id for update;
 if not found or r.status<>'approved' then raise exception 'Escrow action must be independently approved'; end if;
 if r.actor_id<>p_actor_id then raise exception 'Only the requesting actor may execute this action'; end if;
 select * into c from public.admin_control_registry acr where acr.capability='escrow.manage' and acr.enabled;
 if not found then raise exception 'Escrow administrative capability is disabled'; end if;
 if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
 action:=lower(trim(coalesce(r.payload->>'action','')));
 if action in ('grant_private_seller','revoke_private_seller') then
   if r.target_id is null then raise exception 'Private seller target is required'; end if;
   select * into u from public.users where id=r.target_id for update;
   if not found or u.role<>'user' then raise exception 'Target is not a private seller'; end if;
   if action='grant_private_seller' then
     if u.status<>'approved' or coalesce(u.is_banned,false) or not coalesce(u.email_verified,false) or not coalesce(u.phone_verified,false) then
       raise exception 'Private seller must be fully verified and active before escrow approval'; end if;
     update public.users set escrow_approved=true,updated_at=now() where id=u.id;
   else update public.users set escrow_approved=false,updated_at=now() where id=u.id; end if;
 elsif action in ('force_dealer','unforce_dealer') then
   if r.target_id is null then raise exception 'Dealer target is required'; end if;
   select * into u from public.users where id=r.target_id for update;
   if not found or u.role<>'dealer' then raise exception 'Target is not a dealer'; end if;
   update public.users set escrow_forced=(action='force_dealer'),updated_at=now() where id=u.id;
 elsif action in ('release','refund') then
   if r.target_id is null then raise exception 'Escrow target is required'; end if;
   out:=public.kayad_transition_escrow_atomic(r.target_id,case when action='release' then 'released' else 'refunded' end,p_actor_id,'admin','admin-escrow-'||r.id::text,r.reason);
 else raise exception 'Unsupported escrow administrative action'; end if;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
 values(a.id,'admin_escrow_manage_'||action,case when action like '%seller' or action like '%dealer' then 'user' else 'escrow' end,
 r.target_id,jsonb_build_object('requestId',r.id,'action',action,'reason',r.reason,'outcome','executed','result',coalesce(out,'{}'::jsonb)),a.role,a.name,now());
 update public.admin_action_requests set status='executed',executed_at=now(),updated_at=now(),result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed') where id=r.id;
 return jsonb_build_object('requestId',r.id,'status','executed','action',action,'targetId',r.target_id,'result',coalesce(out,'{}'::jsonb));
end; $function$
;

-- function kayad_admin_execute_identity_action
CREATE OR REPLACE FUNCTION public.kayad_admin_execute_identity_action(p_actor_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  a public.users%rowtype;
  r public.admin_action_requests%rowtype;
  t public.users%rowtype;
  c public.admin_control_registry%rowtype;
  v_action text;
  v_role text;
  v_details jsonb;
  v_superadmins bigint;
begin
  select * into a from public.users where id=p_actor_id for update;
  if not found or a.status <> 'approved' or coalesce(a.is_banned,false)
     or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;

  select * into r from public.admin_action_requests where id=p_request_id for update;
  if not found then raise exception 'Action request not found'; end if;
  if r.status not in ('approved','pending') then raise exception 'Action request is not executable: %', r.status; end if;
  if r.actor_id <> p_actor_id then raise exception 'Only the requesting actor may execute this action'; end if;

  select * into c from public.admin_control_registry where capability=r.capability and enabled;
  if not found then raise exception 'Administrative capability is disabled or unknown'; end if;
  if c.requires_approval and r.status <> 'approved' then raise exception 'Action requires approval before execution'; end if;
  if c.minimum_role='superadmin' and a.role <> 'superadmin' then raise exception 'Superadmin privileges required'; end if;
  if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
  if r.target_id is null then raise exception 'Identity target is required'; end if;

  select * into t from public.users where id=r.target_id for update;
  if not found then raise exception 'Target user not found'; end if;

  if r.capability='users.manage' then
    v_action := lower(trim(coalesce(r.payload->>'action','')));
    if v_action not in ('approve','suspend','unsuspend','ban','unban') then raise exception 'Unsupported users.manage action'; end if;
    if t.id=a.id and v_action in ('ban','suspend') then raise exception 'Administrator cannot disable own account'; end if;

    if v_action='approve' then
      update public.users set status='approved', is_banned=false, updated_at=now() where id=t.id;
    elsif v_action='suspend' then
      update public.users set status='suspended', updated_at=now() where id=t.id;
    elsif v_action='unsuspend' then
      update public.users set status='approved', updated_at=now() where id=t.id;
    elsif v_action='ban' then
      update public.users set is_banned=true, updated_at=now() where id=t.id;
    elsif v_action='unban' then
      update public.users set is_banned=false, updated_at=now() where id=t.id;
    end if;

  elsif r.capability='roles.manage' then
    if a.role <> 'superadmin' then raise exception 'Superadmin privileges required'; end if;
    v_role := lower(trim(coalesce(r.payload->>'role','')));
    if v_role not in ('user','dealer','ghost_checker','moderator','ad_manager','marketing','escrow_officer','technical_support','hr','accounts','admin','superadmin') then
      raise exception 'Unsupported target role';
    end if;
    if t.id=a.id then raise exception 'Administrator cannot change own role'; end if;

    if t.role='superadmin' and v_role <> 'superadmin' then
      select count(*) into v_superadmins from public.users
      where role='superadmin' and status='approved' and not coalesce(is_banned,false);
      if v_superadmins <= 1 then raise exception 'Cannot demote the last active superadmin'; end if;
    end if;

    update public.users
    set role=v_role, super_admin=(v_role='superadmin'), updated_at=now()
    where id=t.id;
  else
    raise exception 'Identity executor received unsupported capability: %', r.capability;
  end if;

  v_details := jsonb_build_object(
    'requestId',r.id,'capability',r.capability,'targetType',coalesce(r.target_type,'user'),
    'targetId',t.id,'reason',coalesce(r.reason,''),'payload',coalesce(r.payload,'{}'::jsonb),
    'outcome','executed'
  );

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
  values(a.id,'admin_'||replace(r.capability,'.','_')||'_executed',
         coalesce(r.target_type,'user'),t.id,v_details,a.role,a.name,now());

  update public.admin_action_requests
  set status='executed',executed_at=now(),updated_at=now(),
      result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed')
  where id=r.id;

  return jsonb_build_object('requestId',r.id,'status','executed','capability',r.capability,'targetId',t.id);
end;
$function$
;

-- function kayad_admin_execute_listing_action
CREATE OR REPLACE FUNCTION public.kayad_admin_execute_listing_action(p_actor_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  a public.users%rowtype;
  r public.admin_action_requests%rowtype;
  c public.admin_control_registry%rowtype;
  car public.cars%rowtype;
  v_action text;
  v_details jsonb;
begin
  select * into a from public.users where id=p_actor_id for update;
  if not found or a.status<>'approved' or coalesce(a.is_banned,false)
     or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;

  select * into r from public.admin_action_requests where id=p_request_id for update;
  if not found then raise exception 'Action request not found'; end if;
  if r.status not in ('approved','pending') then raise exception 'Action request is not executable: %',r.status; end if;
  if r.actor_id<>p_actor_id then raise exception 'Only the requesting actor may execute this action'; end if;

  select * into c from public.admin_control_registry where capability=r.capability and enabled;
  if not found or r.capability<>'listings.manage' then raise exception 'Invalid listing administrative capability'; end if;
  if c.requires_approval and r.status<>'approved' then raise exception 'Action requires approval before execution'; end if;
  if c.minimum_role='superadmin' and a.role<>'superadmin' then raise exception 'Superadmin privileges required'; end if;
  if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
  if r.target_id is null then raise exception 'Listing target is required'; end if;

  select * into car from public.cars where id=r.target_id for update;
  if not found then raise exception 'Listing not found'; end if;

  v_action=lower(trim(coalesce(r.payload->>'action','')));
  if v_action not in ('approve','reject','suspend','restore') then raise exception 'Unsupported listing action'; end if;

  if v_action in ('reject','suspend')
     and coalesce(car.has_auction,false)
     and lower(coalesce(car.auction_status,'')) in ('active','live','running','open') then
    raise exception 'Cannot disable a listing while its auction is active';
  end if;

  if v_action='approve' then
    update public.cars set approved=true, updated_at=now() where id=car.id;
  elsif v_action='reject' then
    update public.cars set approved=false, status='hidden', updated_at=now() where id=car.id;
  elsif v_action='suspend' then
    update public.cars set approved=false, status='hidden', updated_at=now() where id=car.id;
  elsif v_action='restore' then
    if car.deleted_at is not null or coalesce(car.sold,false) or lower(coalesce(car.status,''))='sold' then
      raise exception 'Sold or deleted listings cannot be restored';
    end if;
    update public.cars set approved=true, status='available', updated_at=now() where id=car.id;
  end if;

  v_details=jsonb_build_object(
    'requestId',r.id,'capability',r.capability,'targetType',coalesce(r.target_type,'listing'),
    'targetId',car.id,'action',v_action,'reason',coalesce(r.reason,''),'outcome','executed'
  );

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
  values(a.id,'admin_listings_manage_'||v_action,'listing',car.id,v_details,a.role,a.name,now());

  update public.admin_action_requests
  set status='executed',executed_at=now(),updated_at=now(),
      result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed')
  where id=r.id;

  return jsonb_build_object('requestId',r.id,'status','executed','action',v_action,'listingId',car.id);
end;
$function$
;

-- function kayad_admin_execute_payment_action
CREATE OR REPLACE FUNCTION public.kayad_admin_execute_payment_action(p_actor_id uuid, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  a public.users%rowtype;
  r public.admin_action_requests%rowtype;
  c public.admin_control_registry%rowtype;
  pay public.payments%rowtype;
  v_action text;
  v_details jsonb;
begin
  select * into a from public.users where id=p_actor_id for update;
  if not found or a.status<>'approved' or coalesce(a.is_banned,false)
     or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;

  select * into r from public.admin_action_requests where id=p_request_id for update;
  if not found then raise exception 'Action request not found'; end if;
  if r.status<>'approved' then raise exception 'Payment action must be independently approved before execution'; end if;
  if r.actor_id<>p_actor_id then raise exception 'Only the requesting actor may execute this action'; end if;

  select * into c from public.admin_control_registry where capability='payments.manage' and enabled;
  if not found then raise exception 'Payment administrative capability is disabled'; end if;
  if c.minimum_role='superadmin' and a.role<>'superadmin' then raise exception 'Superadmin privileges required'; end if;
  if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
  if r.target_id is null then raise exception 'Payment target is required'; end if;

  select * into pay from public.payments where id=r.target_id for update;
  if not found then raise exception 'Payment not found'; end if;

  v_action=lower(trim(coalesce(r.payload->>'action','')));
  if v_action<>'cancel_pending' then raise exception 'Unsupported payment administrative action'; end if;

  if pay.status<>'pending' then raise exception 'Only pending payments can be administratively cancelled; current status is %',pay.status; end if;
  if pay.processed then raise exception 'Processed payment cannot be cancelled administratively'; end if;

  update public.payments
     set status='cancelled',
         result_desc=coalesce(result_desc,'') || case when coalesce(result_desc,'')='' then '' else ' | ' end || 'Administrative cancellation: ' || r.reason,
         updated_at=now()
   where id=pay.id;

  insert into public.payment_events(payment_id,event_type,payload,created_at)
  values(pay.id,'admin_cancelled',jsonb_build_object(
    'requestId',r.id,'actorId',a.id,'reason',r.reason,'previousStatus',pay.status,'nextStatus','cancelled'
  ),now());

  v_details=jsonb_build_object(
    'requestId',r.id,'capability',r.capability,'targetType',coalesce(r.target_type,'payment'),
    'targetId',pay.id,'action',v_action,'previousStatus',pay.status,'nextStatus','cancelled',
    'reason',r.reason,'outcome','executed'
  );

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
  values(a.id,'admin_payments_manage_cancel_pending','payment',pay.id,v_details,a.role,a.name,now());

  update public.admin_action_requests
  set status='executed',executed_at=now(),updated_at=now(),
      result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed')
  where id=r.id;

  return jsonb_build_object('requestId',r.id,'status','executed','action',v_action,'paymentId',pay.id);
end;
$function$
;

-- function kayad_admin_get_control_plane
CREATE OR REPLACE FUNCTION public.kayad_admin_get_control_plane(p_actor_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE u public.users%ROWTYPE; result jsonb;
BEGIN
 SELECT * INTO u FROM public.users WHERE id=p_actor_id;
 IF NOT FOUND OR u.status<>'approved' OR COALESCE(u.is_banned,false)
    OR u.role NOT IN ('admin','superadmin')
 THEN RAISE EXCEPTION 'Administrator access required'; END IF;

 SELECT jsonb_build_object(
   'role',u.role,
   'capabilities',COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.domain,c.capability) FROM public.admin_control_registry c),'[]'::jsonb),
   'controlState',(SELECT to_jsonb(s) FROM public.admin_control_state s WHERE s.id=true),
   'pendingActions',COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.created_at DESC) FROM public.admin_action_requests a WHERE a.status IN ('pending','approved')),'[]'::jsonb),
   'audit',COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC) FROM public.audit_logs l WHERE l.action LIKE 'admin_%' ORDER BY l.created_at DESC LIMIT 50),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END; $function$
;

-- function kayad_admin_request_action
CREATE OR REPLACE FUNCTION public.kayad_admin_request_action(p_actor_id uuid, p_capability text, p_target_type text DEFAULT NULL::text, p_target_id uuid DEFAULT NULL::uuid, p_reason text DEFAULT NULL::text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE u public.users%ROWTYPE; c public.admin_control_registry%ROWTYPE; req public.admin_action_requests%ROWTYPE;
BEGIN
 SELECT * INTO u FROM public.users WHERE id=p_actor_id;
 IF NOT FOUND OR u.status<>'approved' OR COALESCE(u.is_banned,false) OR u.role NOT IN ('admin','superadmin') THEN RAISE EXCEPTION 'Administrative actor is not active'; END IF;
 SELECT * INTO c FROM public.admin_control_registry WHERE capability=p_capability AND enabled;
 IF NOT FOUND THEN RAISE EXCEPTION 'Administrative capability is disabled or unknown'; END IF;
 IF c.minimum_role='superadmin' AND u.role<>'superadmin' THEN RAISE EXCEPTION 'Superadmin privileges required'; END IF;
 IF c.requires_reason AND nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN RAISE EXCEPTION 'A reason is required'; END IF;
 INSERT INTO public.admin_action_requests(capability,actor_id,target_type,target_id,reason,payload,status)
 VALUES(p_capability,p_actor_id,p_target_type,p_target_id,p_reason,coalesce(p_payload,'{}'::jsonb),CASE WHEN c.requires_approval THEN 'pending' ELSE 'approved' END)
 RETURNING * INTO req;
 RETURN jsonb_build_object('requestId',req.id,'status',req.status,'approvalRequired',c.requires_approval,'approvalRole',c.approval_role,'riskLevel',c.risk_level);
END; $function$
;

-- function kayad_admin_resolve_inspection_dispute_atomic
CREATE OR REPLACE FUNCTION public.kayad_admin_resolve_inspection_dispute_atomic(p_actor_id uuid, p_request_id uuid, p_decision text, p_refund_amount numeric, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a public.users%rowtype; r public.admin_action_requests%rowtype; d public.inspection_disputes%rowtype; b public.inspection_bookings%rowtype; out jsonb; total_jobs integer; disputed_jobs integer;
begin
 if p_decision not in ('uphold_customer','uphold_provider','partial_refund','full_refund','no_refund') then raise exception 'Invalid dispute decision'; end if;
 if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Reason required'; end if;
 select * into a from public.users where id=p_actor_id for update;
 if not found or a.status<>'approved' or coalesce(a.is_banned,false) or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;
 select * into r from public.admin_action_requests where id=p_request_id for update;
 if not found or r.status<>'approved' or r.actor_id<>p_actor_id or r.capability<>'disputes.manage' then raise exception 'Invalid approved dispute action'; end if;
 select * into d from public.inspection_disputes where id=r.target_id for update;
 if not found then raise exception 'Inspection dispute not found'; end if;
 select * into b from public.inspection_bookings where id=d.booking_id for update;
 if p_decision in ('partial_refund','full_refund') then
   if p_refund_amount is null or p_refund_amount<=0 or p_refund_amount>b.total_price then raise exception 'Invalid refund amount'; end if;
   if p_decision='full_refund' and p_refund_amount<>b.total_price then raise exception 'Full refund amount must equal booking total'; end if;
   out:=public.kayad_process_inspection_refund_atomic(b.id,p_refund_amount,p_reason,p_actor_id);
 else out:='{}'::jsonb; end if;
 update public.inspection_disputes set status='resolved',resolution=p_decision||': '||p_reason,resolved_by=p_actor_id,resolved_at=now(),updated_at=now() where id=d.id;
 select count(*) into total_jobs from public.inspection_bookings where provider_id=d.against_provider_id and status='completed';
 select count(*) into disputed_jobs from public.inspection_disputes where against_provider_id=d.against_provider_id and status='resolved' and resolution ilike 'uphold_customer:%';
 insert into public.inspection_provider_scorecards(provider_id,completed_inspections,completed_reviews,dispute_rate,last_calculated_at,created_at,updated_at)
 values(d.against_provider_id,total_jobs,0,case when total_jobs=0 then 0 else round(disputed_jobs::numeric*100/total_jobs,2) end,now(),now(),now())
 on conflict(provider_id) do update set completed_inspections=greatest(public.inspection_provider_scorecards.completed_inspections,total_jobs),
 dispute_rate=case when total_jobs=0 then 0 else round(disputed_jobs::numeric*100/total_jobs,2) end,last_calculated_at=now(),updated_at=now();
 if p_decision='uphold_customer' then
   insert into public.inspection_risk_flags(provider_id,booking_id,flag_type,severity,reason,evidence)
   values(d.against_provider_id,d.booking_id,'customer_dispute_upheld','high',p_reason,jsonb_build_object('disputeId',d.id,'decision',p_decision))
   on conflict do nothing;
 end if;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
 values(a.id,'admin_inspection_dispute_resolved','inspection_dispute',d.id,jsonb_build_object('requestId',r.id,'decision',p_decision,'refundAmount',coalesce(p_refund_amount,0),'reason',p_reason,'result',out,'providerDisputeRate',case when total_jobs=0 then 0 else round(disputed_jobs::numeric*100/total_jobs,2) end),a.role,a.name,now());
 update public.admin_action_requests set status='executed',executed_at=now(),updated_at=now(),result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed') where id=r.id;
 return jsonb_build_object('status','executed','disputeId',d.id,'decision',p_decision,'refund',out);
end; $function$
;

-- function kayad_admin_resolve_service_job_dispute_atomic
CREATE OR REPLACE FUNCTION public.kayad_admin_resolve_service_job_dispute_atomic(p_actor_id uuid, p_request_id uuid, p_decision text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a public.users%rowtype; r public.admin_action_requests%rowtype; d public.service_job_disputes%rowtype; j public.service_jobs%rowtype;
begin
 if p_decision not in ('uphold_customer','uphold_provider','dismiss') then raise exception 'Invalid service dispute decision'; end if;
 if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Reason required'; end if;
 select * into a from public.users where id=p_actor_id for update;
 if not found or a.status<>'approved' or coalesce(a.is_banned,false) or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;
 select * into r from public.admin_action_requests where id=p_request_id for update;
 if not found or r.status<>'approved' or r.actor_id<>p_actor_id or r.capability<>'disputes.manage' then raise exception 'Invalid approved dispute action'; end if;
 select * into d from public.service_job_disputes where id=r.target_id for update; if not found then raise exception 'Service dispute not found'; end if;
 select * into j from public.service_jobs where id=d.job_id for update;
 update public.service_job_disputes set status=case when p_decision='dismiss' then 'dismissed' else 'resolved' end,
 resolution=p_decision||': '||p_reason,resolved_by=p_actor_id,resolved_at=now(),updated_at=now() where id=d.id;
 update public.service_jobs set status=case when p_decision='dismiss' then 'completed' when p_decision='uphold_customer' then 'refunded' else 'completed' end,updated_at=now() where id=j.id;
 insert into public.service_job_events(job_id,event_type,actor_id,payload) values(j.id,'dispute_resolved',p_actor_id,jsonb_build_object('disputeId',d.id,'decision',p_decision,'reason',p_reason));
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
 values(a.id,'admin_service_job_dispute_resolved','service_job_dispute',d.id,jsonb_build_object('requestId',r.id,'decision',p_decision,'reason',p_reason),a.role,a.name,now());
 update public.admin_action_requests set status='executed',executed_at=now(),updated_at=now(),result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed') where id=r.id;
 return jsonb_build_object('status','executed','disputeId',d.id,'decision',p_decision);
end; $function$
;

-- function kayad_admin_set_control_state
CREATE OR REPLACE FUNCTION public.kayad_admin_set_control_state(p_actor_id uuid, p_reason text, p_maintenance_mode boolean DEFAULT NULL::boolean, p_read_only_mode boolean DEFAULT NULL::boolean, p_marketplace_paused boolean DEFAULT NULL::boolean, p_auctions_paused boolean DEFAULT NULL::boolean, p_payments_paused boolean DEFAULT NULL::boolean, p_payouts_paused boolean DEFAULT NULL::boolean, p_listings_paused boolean DEFAULT NULL::boolean, p_registrations_paused boolean DEFAULT NULL::boolean, p_communications_paused boolean DEFAULT NULL::boolean, p_inspections_paused boolean DEFAULT NULL::boolean, p_changes_locked boolean DEFAULT NULL::boolean, p_emergency_message text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE u public.users%ROWTYPE; s public.admin_control_state%ROWTYPE;
BEGIN
 SELECT * INTO u FROM public.users WHERE id=p_actor_id;
 IF NOT FOUND OR u.status<>'approved' OR COALESCE(u.is_banned,false) OR u.role<>'superadmin' THEN RAISE EXCEPTION 'Superadmin privileges required'; END IF;
 IF nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN RAISE EXCEPTION 'A reason is required for control-state changes'; END IF;
 UPDATE public.admin_control_state SET
 maintenance_mode=coalesce(p_maintenance_mode,maintenance_mode),
 read_only_mode=coalesce(p_read_only_mode,read_only_mode),
 marketplace_paused=coalesce(p_marketplace_paused,marketplace_paused),
 auctions_paused=coalesce(p_auctions_paused,auctions_paused),
 payments_paused=coalesce(p_payments_paused,payments_paused),
 payouts_paused=coalesce(p_payouts_paused,payouts_paused),
 listings_paused=coalesce(p_listings_paused,listings_paused),
 registrations_paused=coalesce(p_registrations_paused,registrations_paused),
 communications_paused=coalesce(p_communications_paused,communications_paused),
 inspections_paused=coalesce(p_inspections_paused,inspections_paused),
 changes_locked=coalesce(p_changes_locked,changes_locked),
 emergency_message=coalesce(p_emergency_message,emergency_message),
 changed_by=u.id,changed_at=now()
 WHERE id=true RETURNING * INTO s;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role)
 VALUES(u.id,'admin.control_state.changed','admin_control_state',NULL,
 jsonb_build_object('reason',p_reason,'maintenanceMode',s.maintenance_mode,'readOnlyMode',s.read_only_mode,
 'marketplacePaused',s.marketplace_paused,'auctionsPaused',s.auctions_paused,'paymentsPaused',s.payments_paused,
 'payoutsPaused',s.payouts_paused,'listingsPaused',s.listings_paused,'registrationsPaused',s.registrations_paused,
 'communicationsPaused',s.communications_paused,'inspectionsPaused',s.inspections_paused,'changesLocked',s.changes_locked),
 u.role);
 RETURN to_jsonb(s);
END; $function$
;

-- function kayad_admin_set_provider_status
CREATE OR REPLACE FUNCTION public.kayad_admin_set_provider_status(p_actor_id uuid, p_provider_id uuid, p_request_id uuid, p_status text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a public.users%rowtype; r public.admin_action_requests%rowtype; p public.inspection_providers%rowtype; c public.admin_control_registry%rowtype;
begin
 if p_status not in ('ACTIVE','SUSPENDED','VERIFIED') then raise exception 'Invalid provider status'; end if;
 if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Reason required'; end if;
 select * into a from public.users where id=p_actor_id for update;
 if not found or a.status<>'approved' or coalesce(a.is_banned,false) or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;
 select * into r from public.admin_action_requests where id=p_request_id for update;
 if not found or r.status<>'approved' or r.actor_id<>p_actor_id or r.capability<>'inspections.manage' then raise exception 'Invalid approved inspection action'; end if;
 select * into c from public.admin_control_registry where capability='inspections.manage' and enabled;
 if not found then raise exception 'Inspection capability disabled'; end if;
 select * into p from public.inspection_providers where id=p_provider_id for update;
 if not found then raise exception 'Provider not found'; end if;
 update public.inspection_providers set status=lower(p_status), verification_status=case when p_status='VERIFIED' then 'verified' else verification_status end,
 lifecycle_stage=case when p_status='SUSPENDED' then 'SUSPENDED' when p_status in ('ACTIVE','VERIFIED') then p_status else lifecycle_stage end,
 updated_at=now(),lifecycle_updated_at=now() where id=p.id;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
 values(a.id,'admin_provider_status_'||lower(p_status),'inspection_provider',p.id,
 jsonb_build_object('requestId',r.id,'previousStatus',p.status,'nextStatus',lower(p_status),'reason',p_reason,'outcome','executed'),a.role,a.name,now());
 update public.admin_action_requests set status='executed',executed_at=now(),updated_at=now(),result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed') where id=r.id;
 return jsonb_build_object('status','executed','providerId',p.id,'nextStatus',lower(p_status));
end; $function$
;

-- function kayad_audit_logs_append_only
CREATE OR REPLACE FUNCTION public.kayad_audit_logs_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF TG_OP <> 'INSERT' THEN
   RAISE EXCEPTION 'audit_logs is append-only';
 END IF;
 RETURN NEW;
END; $function$
;

-- function kayad_create_private_listing_atomic
CREATE OR REPLACE FUNCTION public.kayad_create_private_listing_atomic(p_seller_id uuid, p_listing jsonb, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_user public.users%ROWTYPE; v_config public.platform_config%ROWTYPE; v_pkg JSONB; v_used INTEGER; v_limit INTEGER; v_car public.cars%ROWTYPE;
BEGIN
IF p_seller_id IS NULL OR NULLIF(trim(p_idempotency_key),'') IS NULL THEN RAISE EXCEPTION 'Seller listing identity is incomplete'; END IF;
PERFORM pg_advisory_xact_lock(hashtextextended('seller-listing:'||p_seller_id::TEXT,0));
SELECT * INTO v_user FROM public.users WHERE id=p_seller_id FOR UPDATE;
IF NOT FOUND OR v_user.role<>'user' THEN RAISE EXCEPTION 'Individual seller not found'; END IF;
IF COALESCE(v_user.listings_locked,false) THEN RAISE EXCEPTION 'Seller listings are currently locked'; END IF;
SELECT * INTO v_config FROM public.platform_config ORDER BY id LIMIT 1;
SELECT count(*)::INTEGER INTO v_used FROM public.cars WHERE dealer_id=p_seller_id AND deleted_at IS NULL;
IF NOT COALESCE(v_config.free_market,false) AND NOT COALESCE(v_config.waive_payments,false) AND COALESCE(v_user.first_vehicle_used,false) AND v_used>0 THEN
 SELECT value INTO v_pkg FROM jsonb_array_elements(COALESCE(v_config.packages,'[]'::jsonb)) value WHERE value->>'id'=v_user.dealer_package LIMIT 1;
 IF v_pkg IS NULL OR COALESCE((v_pkg->>'isFree')::BOOLEAN,false) THEN RAISE EXCEPTION 'Your free listing has been used. Subscribe to a seller plan to list more vehicles.'; END IF;
 v_limit:=COALESCE((v_pkg->>'listingMax')::INTEGER,0);
 IF v_limit>0 AND v_used>=v_limit THEN RAISE EXCEPTION 'Seller listing entitlement exhausted'; END IF;
END IF;
INSERT INTO public.cars(dealer_id,title,slug,brand,model,year,price,mileage,fuel,transmission,body_type,color,engine,drive_type,condition,description,features,images,location_city,vin,chassis_number,registration_number,status,views,approved,inspection_status,is_verified_dealer,is_promoted,auction_status,auction_end,current_bid,bids_count,highest_bidder_id,allow_bid,allow_buy,created_at,updated_at,deleted_at,cover_image,trust_score,escrow_enabled,price_history,starting_bid,reserve_price,reserve_mode,promotion_expires_at,dealer_phone,ntsa_verified,duty_status,logbook_verified,sold,"isPaid")
VALUES(p_seller_id,NULLIF(p_listing->>'title',''),p_listing->>'slug',NULLIF(p_listing->>'brand',''),NULLIF(p_listing->>'model',''),NULLIF(p_listing->>'year','')::INTEGER,NULLIF(p_listing->>'price','')::NUMERIC,NULLIF(p_listing->>'mileage','')::INTEGER,p_listing->>'fuel',p_listing->>'transmission',p_listing->>'body_type',p_listing->>'color',p_listing->>'engine',p_listing->>'drive_type',p_listing->>'condition',p_listing->>'description',CASE WHEN jsonb_typeof(COALESCE(p_listing->'features','[]'::jsonb))='array' THEN ARRAY(SELECT jsonb_array_elements_text(COALESCE(p_listing->'features','[]'::jsonb))) ELSE '{}'::text[] END,COALESCE(p_listing->'images','[]'::jsonb),p_listing->>'location_city',p_listing->>'vin',p_listing->>'chassis_number',p_listing->>'registration_number',COALESCE(NULLIF(p_listing->>'status',''),'pending'),COALESCE(NULLIF(p_listing->>'views','')::INTEGER,0),COALESCE((p_listing->>'approved')::BOOLEAN,true),COALESCE(NULLIF(p_listing->>'inspection_status',''),'pending'),false,COALESCE((p_listing->>'is_promoted')::BOOLEAN,false),COALESCE(NULLIF(p_listing->>'auction_status',''),'none'),NULLIF(p_listing->>'auction_end','')::TIMESTAMPTZ,COALESCE(NULLIF(p_listing->>'current_bid','')::NUMERIC,0),COALESCE(NULLIF(p_listing->>'bids_count','')::INTEGER,0),NULLIF(p_listing->>'highest_bidder_id','')::UUID,COALESCE((p_listing->>'allow_bid')::BOOLEAN,false),COALESCE((p_listing->>'allow_buy')::BOOLEAN,true),now(),now(),NULL,COALESCE(NULLIF(p_listing->>'cover_image','')::INTEGER,0),COALESCE(NULLIF(p_listing->>'trust_score','')::NUMERIC,0),true,COALESCE(p_listing->'price_history','[]'::jsonb),NULLIF(p_listing->>'starting_bid','')::NUMERIC,NULLIF(p_listing->>'reserve_price','')::NUMERIC,p_listing->>'reserve_mode',NULLIF(p_listing->>'promotion_expires_at','')::TIMESTAMPTZ,p_listing->>'dealer_phone',false,p_listing->>'duty_status',false,false) RETURNING * INTO v_car;
UPDATE public.users SET listing_count=COALESCE(listing_count,0)+1,first_vehicle_used=true,updated_at=now() WHERE id=p_seller_id;
RETURN jsonb_build_object('listing',to_jsonb(v_car),'idempotent',false);
END; $function$
;

-- function kayad_create_support_ticket_atomic
CREATE OR REPLACE FUNCTION public.kayad_create_support_ticket_atomic(p_user_id uuid, p_category text, p_priority text, p_subject text, p_description text, p_related_escrow uuid DEFAULT NULL::uuid, p_related_car uuid DEFAULT NULL::uuid, p_related_payment text DEFAULT NULL::text)
 RETURNS support_tickets
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v public.support_tickets;
begin
  if p_user_id is null then raise exception 'Support ticket user is required'; end if;
  if p_subject is null or btrim(p_subject)='' then raise exception 'Support ticket subject is required'; end if;
  if p_description is null or btrim(p_description)='' then raise exception 'Support ticket description is required'; end if;
  insert into public.support_tickets(user_id,category,priority,subject,description,related_escrow,related_car,related_payment,ticket_number)
  values(p_user_id,nullif(btrim(p_category),''),coalesce(nullif(btrim(p_priority),''),'medium'),btrim(p_subject),btrim(p_description),p_related_escrow,p_related_car,p_related_payment,'KAYAD-'||to_char(clock_timestamp(),'YYYYMMDDHH24MISSMS')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6))) returning * into v;
  return v;
end; $function$
;

-- function kayad_escrow_eligibility
CREATE OR REPLACE FUNCTION public.kayad_escrow_eligibility(p_seller_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare u public.users%rowtype; rules jsonb; enabled boolean; eligible boolean; reason text;
begin
 select * into u from public.users where id=p_seller_id;
 if not found then raise exception 'Seller not found'; end if;
 select escrow_rules into rules from public.platform_config limit 1;
 enabled := coalesce((rules->>'enabled')::boolean,false);
 if u.role='dealer' then
   eligible := enabled;
   reason := case when not enabled then 'platform_disabled' else 'dealer_optional' end;
 elsif u.role='user' then
   eligible := enabled and u.status='approved' and not coalesce(u.is_banned,false)
     and coalesce(u.email_verified,false) and coalesce(u.phone_verified,false)
     and coalesce(u.escrow_approved,false);
   reason := case
     when not enabled then 'platform_disabled'
     when u.status<>'approved' or coalesce(u.is_banned,false) then 'seller_not_active'
     when not coalesce(u.email_verified,false) or not coalesce(u.phone_verified,false) then 'seller_identity_not_fully_verified'
     when not coalesce(u.escrow_approved,false) then 'admin_approval_required'
     else 'eligible' end;
 else eligible:=false; reason:='seller_type_not_supported'; end if;
 return jsonb_build_object('sellerId',u.id,'eligible',eligible,'reason',reason,'escrowEnabled',enabled,
   'sellerRole',u.role,'adminApproved',coalesce(u.escrow_approved,false),'forced',coalesce(u.escrow_forced,false));
end; $function$
;

-- function kayad_get_inspection_quote
CREATE OR REPLACE FUNCTION public.kayad_get_inspection_quote(p_provider_id uuid, p_package_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare p public.inspection_providers%rowtype; k public.inspection_packages%rowtype; gross numeric;
begin
 select * into p from public.inspection_providers where id=p_provider_id and verification_status='verified';
 if not found then raise exception 'Inspection provider is not verified or unavailable'; end if;
 select * into k from public.inspection_packages where id=p_package_id and provider_id=p_provider_id and is_active;
 if not found then raise exception 'Inspection package is not available'; end if;
 gross:=greatest(coalesce(k.price,0),2500);
 return jsonb_build_object(
   'providerId',p.id,'packageId',k.id,'inspectionType',k.inspection_type,
   'checklistPoints',k.checklist_points,'grossAmount',gross,'currency',coalesce(k.currency,'KES'),
   'settlementMode',p.settlement_mode,'commissionRate',greatest(coalesce(p.commission_rate,0),0),
   'providerRules',p.commercial_rules,'serviceTerms',p.service_terms
 );
end; $function$
;

-- function kayad_get_inspection_report_access
CREATE OR REPLACE FUNCTION public.kayad_get_inspection_report_access(p_report_id uuid, p_buyer_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r public.inspection_reports%rowtype; b public.inspection_bookings%rowtype; c public.cars%rowtype; cfg public.inspection_commercial_config%rowtype;
begin
 select * into r from public.inspection_reports where id=p_report_id;
 if not found then raise exception 'Report not found'; end if;
 select * into b from public.inspection_bookings where id=r.booking_id;
 select * into c from public.cars where id=b.vehicle_id;
 if r.marketplace_access_status<>'active' or (r.valid_until is not null and r.valid_until<now()) then
   return jsonb_build_object('accessible',false,'reason','report_not_current'); end if;
 if c.status in ('sold','hidden') or c.deleted_at is not null then
   return jsonb_build_object('accessible',false,'reason','vehicle_left_marketplace'); end if;
 select * into cfg from public.inspection_commercial_config where id=true;
 if exists(select 1 from public.inspection_report_downloads where report_id=r.id and buyer_id=p_buyer_id and status='paid') then
   return jsonb_build_object('accessible',true,'reason','already_purchased','fee',0); end if;
 return jsonb_build_object('accessible',true,'reason','purchase_required','fee',cfg.report_download_fee,'currency','KES');
end; $function$
;

-- function kayad_open_service_job_dispute_atomic
CREATE OR REPLACE FUNCTION public.kayad_open_service_job_dispute_atomic(p_job_id uuid, p_actor_id uuid, p_type text, p_description text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare j public.service_jobs%rowtype; d uuid;
begin
 if nullif(trim(coalesce(p_description,'')),'') is null then raise exception 'Description required'; end if;
 select * into j from public.service_jobs where id=p_job_id for update; if not found then raise exception 'Service job not found'; end if;
 if p_actor_id<>j.requester_id and not exists(select 1 from public.inspection_providers where id=j.provider_id and user_id=p_actor_id) then raise exception 'Actor is not a participant'; end if;
 if j.status not in ('completed','disputed') then raise exception 'Service job is not disputable from its current state'; end if;
 if exists(select 1 from public.service_job_disputes where job_id=j.id and status in ('open','investigating','pending_review')) then raise exception 'Active service dispute already exists'; end if;
 insert into public.service_job_disputes(job_id,raised_by,against_provider_id,dispute_type,description,status,created_at,updated_at)
 values(j.id,p_actor_id,j.provider_id,p_type,p_description,'open',now(),now()) returning id into d;
 update public.service_jobs set status='disputed',updated_at=now() where id=j.id;
 insert into public.service_job_events(job_id,event_type,actor_id,payload) values(j.id,'dispute_opened',p_actor_id,jsonb_build_object('disputeId',d,'type',p_type));
 return d;
end; $function$
;

-- function kayad_purchase_inspection_report_download
CREATE OR REPLACE FUNCTION public.kayad_purchase_inspection_report_download(p_report_id uuid, p_buyer_id uuid, p_payment_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r public.inspection_reports%rowtype; b public.inspection_bookings%rowtype; c public.cars%rowtype;
p public.inspection_providers%rowtype; cfg public.inspection_commercial_config%rowtype; gross numeric; ps numeric; ashare numeric;
begin
 if nullif(trim(coalesce(p_payment_reference,'')),'') is null then raise exception 'Payment reference is required'; end if;
 select * into r from public.inspection_reports where id=p_report_id for update;
 if not found then raise exception 'Inspection report not found'; end if;
 select * into b from public.inspection_bookings where id=r.booking_id;
 if not found or b.vehicle_id is null then raise exception 'Report is not linked to a marketplace vehicle'; end if;
 select * into c from public.cars where id=b.vehicle_id;
 if not found or c.deleted_at is not null or c.status in ('sold','hidden') then raise exception 'Report downloads are closed because the vehicle has left the marketplace'; end if;
 select * into p from public.inspection_providers where id=b.provider_id;
 if not found then raise exception 'Inspection provider not found'; end if;
 select * into cfg from public.inspection_commercial_config where id=true;
 gross:=round(cfg.report_download_fee,2); ps:=round(gross*cfg.report_provider_share_pct/100,2); ashare:=round(gross-ps,2);
 if exists(select 1 from public.inspection_report_downloads where report_id=r.id and buyer_id=p_buyer_id and payment_reference=p_payment_reference) then
   return jsonb_build_object('reportId',r.id,'status','paid','idempotent',true);
 end if;
 if gross>0 then
   perform public.kayad_post_ledger_entry_atomic(p_payment_reference||':report-provider',p_buyer_id,ps,'KES','inspection_report_download','inspection_provider','Inspection report download provider share',jsonb_build_object('report_id',r.id,'car_id',c.id),'1000','5100');
   if ashare>0 then perform public.kayad_post_ledger_entry_atomic(p_payment_reference||':report-platform',p_buyer_id,ashare,'KES','inspection_report_download','platform','Inspection report download platform share',jsonb_build_object('report_id',r.id,'car_id',c.id),'1000','4000'); end if;
 end if;
 insert into public.inspection_report_downloads(report_id,car_id,provider_id,buyer_id,payment_reference,gross_amount,provider_amount,platform_amount)
 values(r.id,c.id,p.id,p_buyer_id,p_payment_reference,gross,ps,ashare);
 return jsonb_build_object('reportId',r.id,'status','paid','grossAmount',gross,'providerAmount',ps,'platformAmount',ashare,'idempotent',false);
end; $function$
;

-- function kayad_transition_service_job_atomic
CREATE OR REPLACE FUNCTION public.kayad_transition_service_job_atomic(p_job_id uuid, p_actor_id uuid, p_next_status text, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare j public.service_jobs%rowtype; next_ok boolean:=false;
begin
 select * into j from public.service_jobs where id=p_job_id for update;
 if not found then raise exception 'Service job not found'; end if;
 if p_next_status='accepted' and j.status='requested' then next_ok:=true;
 elsif p_next_status='scheduled' and j.status='accepted' then next_ok:=true;
 elsif p_next_status='in_progress' and j.status='scheduled' then next_ok:=true;
 elsif p_next_status='completed' and j.status='in_progress' then next_ok:=true;
 elsif p_next_status='cancelled' and j.status in ('requested','quoted','accepted','scheduled') then next_ok:=true;
 elsif p_next_status='disputed' and j.status='completed' then next_ok:=true;
 elsif p_next_status='refunded' and j.status='disputed' then next_ok:=true;
 end if;
 if not next_ok then raise exception 'Invalid service job transition % -> %',j.status,p_next_status; end if;
 update public.service_jobs set status=p_next_status,
 accepted_at=case when p_next_status='accepted' then now() else accepted_at end,
 scheduled_at=case when p_next_status='scheduled' then coalesce(scheduled_at,now()) else scheduled_at end,
 started_at=case when p_next_status='in_progress' then now() else started_at end,
 completed_at=case when p_next_status='completed' then now() else completed_at end,
 cancelled_at=case when p_next_status='cancelled' then now() else cancelled_at end,
 cancellation_reason=case when p_next_status='cancelled' then p_reason else cancellation_reason end,
 updated_at=now() where id=j.id;
 insert into public.service_job_events(job_id,event_type,actor_id,payload) values(j.id,'status_changed',p_actor_id,jsonb_build_object('from',j.status,'to',p_next_status,'reason',p_reason));
 return jsonb_build_object('jobId',j.id,'status',p_next_status);
end; $function$
;


-- ===== privileges: captured functions are service_role only (hosted grants exactly this) =====
DO $priv$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, p.proname FROM pg_proc p
           WHERE p.pronamespace='public'::regnamespace AND p.proname = ANY (ARRAY['kayad_add_service_job_dispute_evidence_atomic','kayad_admin_approve_action','kayad_admin_authorize_capability','kayad_admin_execute_auction_action','kayad_admin_execute_escrow_action','kayad_admin_execute_identity_action','kayad_admin_execute_listing_action','kayad_admin_execute_payment_action','kayad_admin_get_control_plane','kayad_admin_request_action','kayad_admin_resolve_inspection_dispute_atomic','kayad_admin_resolve_service_job_dispute_atomic','kayad_admin_set_control_state','kayad_admin_set_provider_status','kayad_audit_logs_append_only','kayad_create_private_listing_atomic','kayad_create_support_ticket_atomic','kayad_escrow_eligibility','kayad_get_inspection_quote','kayad_get_inspection_report_access','kayad_open_service_job_dispute_atomic','kayad_purchase_inspection_report_download','kayad_transition_service_job_atomic'])
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    IF r.proname <> 'kayad_audit_logs_append_only' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    END IF;
  END LOOP;
END $priv$;

COMMIT;
