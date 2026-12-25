-- KAYARD AUCTION RECONCILIATION CANDIDATE — DISCONNECTED LOCAL REHEARSAL ONLY.
-- Source: clean PostgreSQL 17 migration-chain schema through 20261225100000.
-- Never run this file on a hosted database. The named clone is required.
-- No hosted function body, customer record, secret or production schema dump is embedded.
-- Existing historical auction obligations, partial object sets or divergent functions
-- are explicit stop conditions; no blind legacy migration replay.
BEGIN;
SET LOCAL search_path = public, pg_catalog, pg_temp;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';
DO $guard$
DECLARE t text; c text;
BEGIN
  IF current_database() !~ '^kayard_auction_rehearsal_[0-9]{8,14}$' THEN
    RAISE EXCEPTION 'REHEARSAL ONLY: wrong database name';
  END IF;
  IF (inet_client_addr() IS NOT NULL AND inet_client_addr() NOT IN ('127.0.0.1'::inet,'::1'::inet)) OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999 THEN
    RAISE EXCEPTION 'Use a local connection in the disconnected PostgreSQL 17 clone';
  END IF;
  FOREACH t IN ARRAY ARRAY['auction_comment_reports', 'auction_comments', 'auction_daily_visits', 'auction_follows', 'auction_fulfilment_events', 'auction_likes', 'auction_platform_fees', 'auction_registration_events', 'auction_registrations', 'auction_security_holds', 'auction_watch_peaks', 'dealer_balance_payment_methods', 'dealer_payment_accounts', 'personal_auction_grants', 'private_seller_auction_evidence_events', 'private_seller_auction_proposals', 'vehicle_custody_capabilities', 'vehicle_custody_capability_events', 'wallet_transactions', 'wallet_withdrawals', 'wallets'] LOOP
    IF to_regclass(format('public.%I', t)) IS NOT NULL THEN
      RAISE EXCEPTION 'Unexpected pre-existing reconciliation table: %; review partial state, do not overwrite', t;
    END IF;
  END LOOP;
  FOREACH c IN ARRAY ARRAY['collection_reference', 'collection_notes', 'collection_at', 'collection_updated_by', 'transfer_reference', 'transfer_notes', 'transfer_at', 'transfer_updated_by', 'owner_vehicle_id', 'escrow_release_at', 'cancellation_reason', 'cancelled_at', 'cancelled_by', 'dispute_reference', 'dispute_opened_at', 'commitment_applied_amount', 'payment_due_amount', 'security_reconciliation_status', 'security_reconciled_at', 'manual_balance_proof'] LOOP
    IF EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.auction_outcomes'::regclass AND attname=c AND attnum>0 AND NOT attisdropped) THEN
      RAISE EXCEPTION 'Unexpected pre-existing auction outcome column: %', c;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM auction_outcomes) OR EXISTS (SELECT 1 FROM cars WHERE auction_status='live')
     OR EXISTS (SELECT 1 FROM payments WHERE type IN ('bid_security','bid_commitment','auction_win')) THEN
    RAISE EXCEPTION 'Existing auction financial history or live auctions require an independently reviewed transition';
  END IF;
  IF EXISTS (SELECT 1 FROM system_settings WHERE key='dealer_listing_policy' AND value->>'subscriptionRequired'='true') THEN
    RAISE EXCEPTION 'Commercial mode is not FREE; no configuration has been changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auction_platform_policies WHERE id=1) OR EXISTS (SELECT 1 FROM auction_platform_policies WHERE id=1 AND config->>'allowCommitmentOnlyDealerAuctions'='true') THEN
    RAISE EXCEPTION 'Auction policy is absent or already active; review before reconciliation';
  END IF;
  IF to_regprocedure('public.kayard_post_ledger_entry_atomic(text,uuid,numeric,text,text,text,text,jsonb,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Canonical ledger RPC missing; do not create a substitute';
  END IF;
END $guard$;


ALTER TABLE public.auction_outcomes
  ADD COLUMN IF NOT EXISTS collection_reference TEXT,
  ADD COLUMN IF NOT EXISTS collection_notes TEXT,
  ADD COLUMN IF NOT EXISTS collection_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS collection_updated_by UUID REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS transfer_reference TEXT,
  ADD COLUMN IF NOT EXISTS transfer_notes TEXT,
  ADD COLUMN IF NOT EXISTS transfer_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS transfer_updated_by UUID REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS owner_vehicle_id UUID REFERENCES public.owner_vehicles(id),
  ADD COLUMN IF NOT EXISTS escrow_release_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by UUID REFERENCES public.users(id),
  ADD COLUMN IF NOT EXISTS dispute_reference UUID,
  ADD COLUMN IF NOT EXISTS dispute_opened_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_auction_outcomes_collection ON public.auction_outcomes(collection_status);
CREATE INDEX IF NOT EXISTS idx_auction_outcomes_transfer ON public.auction_outcomes(transfer_status);
CREATE INDEX IF NOT EXISTS idx_auction_outcomes_organizer_status ON public.auction_outcomes(organizer_id, status);



ALTER TABLE auction_outcomes ADD COLUMN IF NOT EXISTS commitment_applied_amount NUMERIC NOT NULL DEFAULT 0;
ALTER TABLE auction_outcomes ADD COLUMN IF NOT EXISTS payment_due_amount NUMERIC;
ALTER TABLE auction_outcomes ADD COLUMN IF NOT EXISTS security_reconciliation_status TEXT NOT NULL DEFAULT 'pending'
  CHECK (security_reconciliation_status IN ('pending','reconciled','needs_external_refund'));
ALTER TABLE auction_outcomes ADD COLUMN IF NOT EXISTS security_reconciled_at TIMESTAMPTZ;

-- Dedicated revenue account for the nominal KES 1 bid-confirmation charge.
INSERT INTO ledger_accounts (code, name, type, category, description)
VALUES ('4400', 'Auction Bid Confirmation Revenue', 'revenue', 'auction_fees', 'Nominal KES bid-confirmation charge')
ON CONFLICT (code) DO NOTHING;



INSERT INTO ledger_accounts (code, name, type, category, description)
VALUES ('4410', 'Auction Security Forfeiture Revenue', 'revenue', 'auction_security', 'Auction security amounts forfeited under published default policy')
ON CONFLICT (code) DO NOTHING;



--
-- PostgreSQL database dump
--


-- Dumped from database version 17.12 (Debian 17.12-0+deb13u1)
-- Dumped by pg_dump version 17.12 (Debian 17.12-0+deb13u1)




--
-- Name: private_seller_auction_proposals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.private_seller_auction_proposals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    car_id uuid NOT NULL,
    seller_user_id uuid NOT NULL,
    proposal_version integer DEFAULT 1 NOT NULL,
    evidence_version integer DEFAULT 1 NOT NULL,
    proposal_status text DEFAULT 'draft'::text NOT NULL,
    verification_status text DEFAULT 'not_started'::text NOT NULL,
    custody_status text DEFAULT 'awaiting_partner'::text NOT NULL,
    appeal_status text DEFAULT 'not_requested'::text NOT NULL,
    inspection_payment_id uuid,
    inspection_payment_confirmed_at timestamp with time zone,
    assigned_provider_id uuid,
    inspection_report_id uuid,
    inspection_passed_at timestamp with time zone,
    custody_received_at timestamp with time zone,
    custody_received_by uuid,
    custody_location_id uuid,
    custody_intake_evidence jsonb DEFAULT '{}'::jsonb NOT NULL,
    admin_decision_by uuid,
    admin_decision_at timestamp with time zone,
    admin_decision_reason text,
    approved_proposal_version integer,
    approved_evidence_version integer,
    policy_version text DEFAULT 'private-seller-auction-v1'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    inspection_booking_id uuid,
    inspection_provider_id uuid,
    authority_verified_at timestamp with time zone,
    authority_verified_by uuid,
    inspection_valid_until timestamp with time zone,
    custody_vin_confirmed boolean DEFAULT false NOT NULL,
    custody_status_before_hold text,
    custody_hold_reason text,
    custody_released_at timestamp with time zone,
    custody_released_by uuid,
    CONSTRAINT chk_psap_approved_has_decision CHECK (((proposal_status <> 'approved'::text) OR ((admin_decision_by IS NOT NULL) AND (admin_decision_at IS NOT NULL) AND (approved_proposal_version IS NOT NULL) AND (approved_evidence_version IS NOT NULL)))),
    CONSTRAINT chk_psap_in_custody_has_receipt CHECK (((custody_status <> ALL (ARRAY['in_custody'::text, 'release_authorized'::text, 'released'::text])) OR ((custody_received_at IS NOT NULL) AND (custody_received_by IS NOT NULL) AND (assigned_provider_id IS NOT NULL)))),
    CONSTRAINT chk_psap_passed_has_report CHECK (((verification_status <> 'passed'::text) OR ((inspection_report_id IS NOT NULL) AND (inspection_passed_at IS NOT NULL) AND (inspection_booking_id IS NOT NULL)))),
    CONSTRAINT private_seller_auction_proposals_appeal_status_check CHECK ((appeal_status = ANY (ARRAY['not_requested'::text, 'submitted'::text, 'under_review'::text, 'upheld'::text, 'overturned'::text, 'closed'::text]))),
    CONSTRAINT private_seller_auction_proposals_custody_status_check CHECK ((custody_status = ANY (ARRAY['awaiting_partner'::text, 'handover_scheduled'::text, 'received'::text, 'in_custody'::text, 'release_authorized'::text, 'released'::text, 'refused'::text, 'incident_hold'::text]))),
    CONSTRAINT private_seller_auction_proposals_evidence_version_check CHECK ((evidence_version > 0)),
    CONSTRAINT private_seller_auction_proposals_proposal_status_check CHECK ((proposal_status = ANY (ARRAY['draft'::text, 'submitted'::text, 'under_review'::text, 'changes_requested'::text, 'approved'::text, 'rejected'::text, 'withdrawn'::text]))),
    CONSTRAINT private_seller_auction_proposals_proposal_version_check CHECK ((proposal_version > 0)),
    CONSTRAINT private_seller_auction_proposals_verification_status_check CHECK ((verification_status = ANY (ARRAY['not_started'::text, 'awaiting_payment'::text, 'assigned'::text, 'in_progress'::text, 'passed'::text, 'failed'::text, 'inconclusive'::text, 'expired'::text, 'disputed'::text])))
);


--
-- Name: TABLE private_seller_auction_proposals; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.private_seller_auction_proposals IS 'Versioned private-seller auction trust states; not auction live state or financial escrow.';


--
-- Name: auction_comment_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_comment_reports (
    comment_id uuid NOT NULL,
    reporter_id uuid NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auction_comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    auction_id uuid NOT NULL,
    user_id uuid NOT NULL,
    author_tag text NOT NULL,
    is_organizer boolean DEFAULT false NOT NULL,
    body text NOT NULL,
    status text DEFAULT 'visible'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT auction_comments_body_check CHECK (((char_length(body) >= 1) AND (char_length(body) <= 500))),
    CONSTRAINT auction_comments_status_check CHECK ((status = ANY (ARRAY['visible'::text, 'hidden'::text, 'removed'::text])))
);


--
-- Name: auction_daily_visits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_daily_visits (
    auction_id uuid NOT NULL,
    day date NOT NULL,
    visitor_hash text NOT NULL,
    hits integer DEFAULT 1 NOT NULL
);


--
-- Name: auction_follows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_follows (
    auction_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auction_fulfilment_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_fulfilment_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    auction_outcome_id uuid NOT NULL,
    event_type text NOT NULL,
    from_status text,
    to_status text,
    actor_id uuid,
    reference text,
    notes text,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auction_likes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_likes (
    auction_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auction_platform_fees; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_platform_fees (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    outcome_id uuid NOT NULL,
    car_id uuid NOT NULL,
    dealer_id uuid NOT NULL,
    winning_amount numeric NOT NULL,
    rate_percent numeric NOT NULL,
    fee_amount numeric NOT NULL,
    status text DEFAULT 'accrued'::text NOT NULL,
    note text,
    settled_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT auction_platform_fees_fee_amount_check CHECK ((fee_amount >= (0)::numeric)),
    CONSTRAINT auction_platform_fees_rate_percent_check CHECK ((rate_percent >= (0)::numeric)),
    CONSTRAINT auction_platform_fees_status_check CHECK ((status = ANY (ARRAY['accrued'::text, 'paid'::text, 'waived'::text, 'void'::text]))),
    CONSTRAINT auction_platform_fees_winning_amount_check CHECK ((winning_amount > (0)::numeric))
);


--
-- Name: auction_registration_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_registration_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    registration_id uuid NOT NULL,
    event_type text NOT NULL,
    actor_id uuid,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auction_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_registrations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    auction_id uuid NOT NULL,
    bidder_id uuid NOT NULL,
    status text DEFAULT 'registration_started'::text NOT NULL,
    eligibility_status text DEFAULT 'pending'::text NOT NULL,
    eligibility_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    terms_version text NOT NULL,
    terms_accepted_at timestamp with time zone NOT NULL,
    commitment_required boolean DEFAULT false NOT NULL,
    commitment_amount numeric,
    commitment_status text DEFAULT 'not_required'::text NOT NULL,
    commitment_transaction_id uuid,
    commitment_receipt text,
    bidder_number text NOT NULL,
    registration_source text DEFAULT 'web'::text NOT NULL,
    idempotency_key text,
    activated_at timestamp with time zone,
    suspended_at timestamp with time zone,
    withdrawn_at timestamp with time zone,
    disqualified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT auction_registrations_commitment_status_check CHECK ((commitment_status = ANY (ARRAY['not_required'::text, 'pending'::text, 'payment_pending'::text, 'satisfied'::text, 'failed'::text, 'refunded'::text, 'forfeited'::text]))),
    CONSTRAINT auction_registrations_eligibility_status_check CHECK ((eligibility_status = ANY (ARRAY['pending'::text, 'eligible'::text, 'ineligible'::text]))),
    CONSTRAINT auction_registrations_status_check CHECK ((status = ANY (ARRAY['not_registered'::text, 'registration_started'::text, 'pending_verification'::text, 'pending_eligibility'::text, 'pending_commitment'::text, 'active'::text, 'suspended'::text, 'withdrawn'::text, 'disqualified'::text, 'expired'::text])))
);


--
-- Name: auction_security_holds; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_security_holds (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    auction_id uuid NOT NULL,
    bidder_id uuid NOT NULL,
    registration_id uuid,
    hold_type text NOT NULL,
    amount numeric NOT NULL,
    currency text DEFAULT 'KES'::text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    checkout_request_id text,
    payment_transaction_id uuid,
    mpesa_receipt text,
    ledger_reference text,
    applied_outcome_id uuid,
    applied_amount numeric,
    external_refund_reference text,
    policy_snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    custody text DEFAULT 'kayard'::text NOT NULL,
    refund_destination text,
    refund_requested_at timestamp with time zone,
    refund_method text,
    refunded_by uuid,
    refund_marked_at timestamp with time zone,
    CONSTRAINT auction_security_holds_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT auction_security_holds_applied_amount_check CHECK (((applied_amount IS NULL) OR (applied_amount >= (0)::numeric))),
    CONSTRAINT auction_security_holds_currency_check CHECK ((currency = 'KES'::text)),
    CONSTRAINT auction_security_holds_custody_check CHECK ((custody = ANY (ARRAY['kayard'::text, 'dealer'::text]))),
    CONSTRAINT auction_security_holds_hold_type_check CHECK ((hold_type = ANY (ARRAY['commitment'::text, 'high_value_deposit'::text]))),
    CONSTRAINT auction_security_holds_refund_destination_check CHECK ((refund_destination = ANY (ARRAY['wallet'::text, 'mpesa'::text]))),
    CONSTRAINT auction_security_holds_refund_method_check CHECK (((refund_method IS NULL) OR (refund_method = ANY (ARRAY['mpesa'::text, 'bank'::text, 'cash'::text, 'other'::text])))),
    CONSTRAINT auction_security_holds_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'held'::text, 'applied'::text, 'refund_pending'::text, 'refunded'::text, 'forfeited'::text, 'failed'::text, 'cancelled'::text])))
);


--
-- Name: auction_watch_peaks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auction_watch_peaks (
    auction_id uuid NOT NULL,
    peak_watchers integer DEFAULT 0 NOT NULL,
    peak_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: dealer_balance_payment_methods; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dealer_balance_payment_methods (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    dealer_id uuid NOT NULL,
    method_type text NOT NULL,
    enabled boolean DEFAULT false NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    instructions text,
    updated_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT dealer_balance_payment_methods_method_type_check CHECK ((method_type = ANY (ARRAY['paybill'::text, 'till'::text, 'bank'::text, 'cash'::text])))
);


--
-- Name: dealer_payment_accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dealer_payment_accounts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    kind text NOT NULL,
    shortcode text NOT NULL,
    till_number text,
    account_label text,
    credentials_enc text,
    status text DEFAULT 'pending'::text NOT NULL,
    verified_by uuid,
    verified_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    collection_mode text DEFAULT 'automated'::text NOT NULL,
    CONSTRAINT dealer_collection_credentials_required CHECK (((collection_mode = 'manual'::text) OR (credentials_enc IS NOT NULL))),
    CONSTRAINT dealer_payment_accounts_collection_mode_check CHECK ((collection_mode = ANY (ARRAY['automated'::text, 'manual'::text]))),
    CONSTRAINT dealer_payment_accounts_kind_check CHECK ((kind = ANY (ARRAY['paybill'::text, 'till'::text]))),
    CONSTRAINT dealer_payment_accounts_shortcode_check CHECK ((shortcode ~ '^[0-9]{5,8}$'::text)),
    CONSTRAINT dealer_payment_accounts_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'verified'::text, 'disabled'::text]))),
    CONSTRAINT dealer_payment_accounts_till_number_check CHECK (((till_number IS NULL) OR (till_number ~ '^[0-9]{5,8}$'::text)))
);


--
-- Name: personal_auction_grants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.personal_auction_grants (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    status text NOT NULL,
    granted_by uuid,
    granted_at timestamp with time zone,
    revoked_by uuid,
    revoked_at timestamp with time zone,
    reason text,
    history jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT personal_auction_grants_status_check CHECK ((status = ANY (ARRAY['granted'::text, 'revoked'::text])))
);


--
-- Name: private_seller_auction_evidence_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.private_seller_auction_evidence_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    proposal_id uuid NOT NULL,
    proposal_version integer NOT NULL,
    evidence_version integer NOT NULL,
    event_type text NOT NULL,
    actor_user_id uuid,
    actor_role text NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    idempotency_key text,
    CONSTRAINT private_seller_auction_evidence_events_event_type_check CHECK ((event_type = ANY (ARRAY['proposal_created'::text, 'proposal_submitted'::text, 'proposal_withdrawn'::text, 'evidence_submitted'::text, 'authority_verified'::text, 'payment_confirmed'::text, 'inspection_assigned'::text, 'inspection_result'::text, 'custody_assigned'::text, 'custody_received'::text, 'custody_movement'::text, 'custody_refused'::text, 'custody_incident'::text, 'custody_hold_released'::text, 'admin_decision'::text, 'correction_requested'::text, 'reinspection_requested'::text, 'appeal_submitted'::text, 'appeal_decision'::text, 'release_authorized'::text, 'vehicle_released'::text, 'inspection_expired'::text])))
);


--
-- Name: TABLE private_seller_auction_evidence_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.private_seller_auction_evidence_events IS 'Audit events for private-seller evidence, custody, decisions and appeals.';


--
-- Name: vehicle_custody_capabilities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vehicle_custody_capabilities (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    provider_id uuid NOT NULL,
    provider_kind text NOT NULL,
    capability_status text DEFAULT 'pending'::text NOT NULL,
    approved_by uuid,
    approved_at timestamp with time zone,
    approved_premises jsonb DEFAULT '[]'::jsonb NOT NULL,
    agreement_version text,
    insurance_expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    requested_by uuid,
    status_reason text,
    CONSTRAINT chk_vcc_active_is_approved CHECK (((capability_status <> 'active'::text) OR ((approved_by IS NOT NULL) AND (approved_at IS NOT NULL) AND (agreement_version IS NOT NULL) AND (jsonb_array_length(approved_premises) > 0)))),
    CONSTRAINT vehicle_custody_capabilities_capability_status_check CHECK ((capability_status = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text, 'revoked'::text]))),
    CONSTRAINT vehicle_custody_capabilities_provider_kind_check CHECK ((provider_kind = ANY (ARRAY['garage'::text, 'dealer'::text])))
);


--
-- Name: TABLE vehicle_custody_capabilities; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON TABLE public.vehicle_custody_capabilities IS 'Explicit custody approval for garages/dealers, independent from inspection capability.';


--
-- Name: vehicle_custody_capability_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vehicle_custody_capability_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    capability_id uuid NOT NULL,
    event_type text NOT NULL,
    actor_user_id uuid,
    actor_role text NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vehicle_custody_capability_events_event_type_check CHECK ((event_type = ANY (ARRAY['requested'::text, 'approved'::text, 'suspended'::text, 'revoked'::text, 'reinstated'::text])))
);


--
-- Name: wallet_transactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallet_transactions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    direction text NOT NULL,
    amount numeric NOT NULL,
    balance_after numeric NOT NULL,
    reason text NOT NULL,
    idempotency_key text NOT NULL,
    auction_id uuid,
    hold_id uuid,
    withdrawal_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wallet_transactions_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT wallet_transactions_direction_check CHECK ((direction = ANY (ARRAY['credit'::text, 'debit'::text])))
);


--
-- Name: wallet_withdrawals; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallet_withdrawals (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    amount numeric NOT NULL,
    phone text NOT NULL,
    status text DEFAULT 'requested'::text NOT NULL,
    idempotency_key text NOT NULL,
    conversation_id text,
    mpesa_receipt text,
    failure_reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wallet_withdrawals_amount_check CHECK ((amount > (0)::numeric)),
    CONSTRAINT wallet_withdrawals_status_check CHECK ((status = ANY (ARRAY['requested'::text, 'processing'::text, 'paid'::text, 'failed'::text])))
);


--
-- Name: wallets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallets (
    user_id uuid NOT NULL,
    balance numeric DEFAULT 0 NOT NULL,
    currency text DEFAULT 'KES'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wallets_balance_check CHECK ((balance >= (0)::numeric)),
    CONSTRAINT wallets_currency_check CHECK ((currency = 'KES'::text))
);


--
-- Name: TABLE private_seller_auction_proposals; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.private_seller_auction_proposals TO service_role;
GRANT SELECT ON TABLE public.private_seller_auction_proposals TO authenticated;


--
-- Name: TABLE auction_comment_reports; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_comment_reports TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_comment_reports TO authenticated;
GRANT ALL ON TABLE public.auction_comment_reports TO service_role;


--
-- Name: TABLE auction_comments; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_comments TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_comments TO authenticated;
GRANT ALL ON TABLE public.auction_comments TO service_role;


--
-- Name: TABLE auction_daily_visits; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_daily_visits TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_daily_visits TO authenticated;
GRANT ALL ON TABLE public.auction_daily_visits TO service_role;


--
-- Name: TABLE auction_follows; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_follows TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_follows TO authenticated;
GRANT ALL ON TABLE public.auction_follows TO service_role;


--
-- Name: TABLE auction_fulfilment_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.auction_fulfilment_events TO service_role;
GRANT SELECT ON TABLE public.auction_fulfilment_events TO authenticated;


--
-- Name: TABLE auction_likes; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_likes TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_likes TO authenticated;
GRANT ALL ON TABLE public.auction_likes TO service_role;


--
-- Name: TABLE auction_platform_fees; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_platform_fees TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_platform_fees TO authenticated;
GRANT ALL ON TABLE public.auction_platform_fees TO service_role;


--
-- Name: TABLE auction_registration_events; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.auction_registration_events TO anon;
GRANT SELECT ON TABLE public.auction_registration_events TO authenticated;
GRANT ALL ON TABLE public.auction_registration_events TO service_role;


--
-- Name: TABLE auction_registrations; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.auction_registrations TO anon;
GRANT SELECT ON TABLE public.auction_registrations TO authenticated;
GRANT ALL ON TABLE public.auction_registrations TO service_role;


--
-- Name: TABLE auction_security_holds; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT ON TABLE public.auction_security_holds TO anon;
GRANT SELECT ON TABLE public.auction_security_holds TO authenticated;
GRANT ALL ON TABLE public.auction_security_holds TO service_role;


--
-- Name: TABLE auction_watch_peaks; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_watch_peaks TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.auction_watch_peaks TO authenticated;
GRANT ALL ON TABLE public.auction_watch_peaks TO service_role;


--
-- Name: TABLE dealer_balance_payment_methods; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.dealer_balance_payment_methods TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.dealer_balance_payment_methods TO authenticated;
GRANT ALL ON TABLE public.dealer_balance_payment_methods TO service_role;


--
-- Name: TABLE dealer_payment_accounts; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.dealer_payment_accounts TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.dealer_payment_accounts TO authenticated;
GRANT ALL ON TABLE public.dealer_payment_accounts TO service_role;


--
-- Name: TABLE personal_auction_grants; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.personal_auction_grants TO service_role;


--
-- Name: TABLE private_seller_auction_evidence_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.private_seller_auction_evidence_events TO service_role;
GRANT SELECT ON TABLE public.private_seller_auction_evidence_events TO authenticated;


--
-- Name: TABLE vehicle_custody_capabilities; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.vehicle_custody_capabilities TO service_role;
GRANT SELECT ON TABLE public.vehicle_custody_capabilities TO authenticated;


--
-- Name: TABLE vehicle_custody_capability_events; Type: ACL; Schema: public; Owner: -
--

GRANT ALL ON TABLE public.vehicle_custody_capability_events TO service_role;


--
-- Name: TABLE wallet_transactions; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.wallet_transactions TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.wallet_transactions TO authenticated;
GRANT ALL ON TABLE public.wallet_transactions TO service_role;


--
-- Name: TABLE wallet_withdrawals; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.wallet_withdrawals TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.wallet_withdrawals TO authenticated;
GRANT ALL ON TABLE public.wallet_withdrawals TO service_role;


--
-- Name: TABLE wallets; Type: ACL; Schema: public; Owner: -
--

GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.wallets TO anon;
GRANT SELECT,REFERENCES,TRIGGER,MAINTAIN ON TABLE public.wallets TO authenticated;
GRANT ALL ON TABLE public.wallets TO service_role;


--
-- PostgreSQL database dump complete
--


-- Install canonical auction routines. Reject unexpected divergent existing definitions unless this release explicitly corrects that routine.
SET LOCAL check_function_bodies = off;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_auction_engagement_counts(uuid)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_auction_engagement_counts(uuid)'))) <> '584fe97f16fa1e7be0f220e2830e2045' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_auction_engagement_counts(uuid)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_auction_engagement_counts(p_auction_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'follows', (SELECT count(*) FROM auction_follows WHERE auction_id = p_auction_id),
    'likes', (SELECT count(*) FROM auction_likes WHERE auction_id = p_auction_id),
    'comments', (SELECT count(*) FROM auction_comments WHERE auction_id = p_auction_id AND status = 'visible'),
    'visits', COALESCE((SELECT sum(hits) FROM auction_daily_visits WHERE auction_id = p_auction_id), 0),
    'unique_visitors', (SELECT count(DISTINCT visitor_hash) FROM auction_daily_visits WHERE auction_id = p_auction_id)
  );
$function$;

REVOKE ALL ON FUNCTION public.kayard_auction_engagement_counts(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_auction_engagement_counts(uuid) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_auction_engagement_insights(uuid,integer)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_auction_engagement_insights(uuid,integer)'))) <> 'e9bd179c81f59e1e64892071e6b9e00b' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_auction_engagement_insights(uuid,integer)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_auction_engagement_insights(p_auction_id uuid, p_days integer DEFAULT 14)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT kayard_auction_engagement_counts(p_auction_id) || jsonb_build_object(
    'peak_watchers', COALESCE((SELECT peak_watchers FROM auction_watch_peaks WHERE auction_id = p_auction_id), 0),
    'registered', COALESCE((SELECT count(*) FROM auction_registrations WHERE auction_id = p_auction_id AND status = 'active'), 0),
    'bidders', COALESCE((SELECT count(DISTINCT user_id) FROM bids WHERE car_id = p_auction_id), 0),
    'daily', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('day', d.day, 'visits', d.visits, 'unique', d.uniq) ORDER BY d.day)
      FROM (SELECT day, sum(hits) AS visits, count(*) AS uniq FROM auction_daily_visits
            WHERE auction_id = p_auction_id AND day >= ((now() AT TIME ZONE 'Africa/Nairobi')::date - GREATEST(p_days,1)) GROUP BY day) d
    ), '[]'::jsonb)
  );
$function$;

REVOKE ALL ON FUNCTION public.kayard_auction_engagement_insights(uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_auction_engagement_insights(uuid,integer) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_auction_refund_to_wallet_atomic(uuid,uuid,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_auction_refund_to_wallet_atomic(uuid,uuid,text)'))) <> 'eedc878ca70d323f84dd835e75a5e5fa' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_auction_refund_to_wallet_atomic(uuid,uuid,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_auction_refund_to_wallet_atomic(p_hold_id uuid, p_user_id uuid, p_destination text DEFAULT 'wallet'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_hold auction_security_holds%ROWTYPE; v_wallet wallets%ROWTYPE; v_tx_id UUID;
BEGIN
  SELECT * INTO v_hold FROM auction_security_holds WHERE id = p_hold_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Security hold not found'; END IF;
  IF v_hold.bidder_id <> p_user_id THEN RAISE EXCEPTION 'Hold does not belong to this bidder'; END IF;
  IF COALESCE(v_hold.custody,'kayard') = 'dealer' THEN RAISE EXCEPTION 'This commitment was paid to the dealer directly; the dealer refunds it'; END IF;
  IF v_hold.status = 'refunded' THEN
    SELECT balance INTO v_wallet.balance FROM wallets WHERE user_id = p_user_id;
    RETURN jsonb_build_object('hold_id', v_hold.id, 'amount', v_hold.amount, 'status', 'refunded', 'idempotent', true, 'balance', COALESCE(v_wallet.balance,0));
  END IF;
  IF v_hold.status <> 'refund_pending' THEN RAISE EXCEPTION 'Hold is not awaiting refund'; END IF;
  INSERT INTO wallets(user_id) VALUES (p_user_id) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_wallet FROM wallets WHERE user_id = p_user_id FOR UPDATE;
  UPDATE wallets SET balance = balance + v_hold.amount, updated_at = now() WHERE user_id = p_user_id RETURNING * INTO v_wallet;
  INSERT INTO wallet_transactions(user_id, direction, amount, balance_after, reason, idempotency_key, auction_id, hold_id)
  VALUES (p_user_id, 'credit', v_hold.amount, v_wallet.balance, 'auction_commitment_refund', 'refund:' || v_hold.id::text, v_hold.auction_id, v_hold.id)
  RETURNING id INTO v_tx_id;
  UPDATE auction_security_holds SET status = 'refunded', refund_destination = COALESCE(p_destination,'wallet'),
         external_refund_reference = 'wallet:' || v_tx_id::text, updated_at = now() WHERE id = v_hold.id;
  -- The money stays a customer liability (2100 Refund Payable); only its form changes, so no cash ledger entry is needed here.
  RETURN jsonb_build_object('hold_id', v_hold.id, 'amount', v_hold.amount, 'status', 'refunded', 'idempotent', false, 'balance', v_wallet.balance);
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_auction_refund_to_wallet_atomic(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_auction_refund_to_wallet_atomic(uuid,uuid,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_auction_request_refund_atomic(uuid,uuid)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_auction_request_refund_atomic(uuid,uuid)'))) <> '5d1b5c2b6db9f54c09538bad209ceae1' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_auction_request_refund_atomic(uuid,uuid)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_auction_request_refund_atomic(p_hold_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_hold auction_security_holds%ROWTYPE; v_dealer UUID;
BEGIN
  SELECT * INTO v_hold FROM auction_security_holds WHERE id = p_hold_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Security hold not found'; END IF;
  IF v_hold.bidder_id <> p_user_id THEN RAISE EXCEPTION 'Hold does not belong to this bidder'; END IF;
  IF COALESCE(v_hold.custody,'kayard') <> 'dealer' THEN RAISE EXCEPTION 'This commitment is held by KAYARD KE: refund it to your wallet instead'; END IF;
  SELECT dealer_id INTO v_dealer FROM cars WHERE id = v_hold.auction_id;
  IF v_hold.status = 'refunded' OR (v_hold.status = 'refund_pending' AND v_hold.refund_requested_at IS NOT NULL) THEN
    RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id, 'amount', v_hold.amount, 'status', v_hold.status,
      'requested_at', v_hold.refund_requested_at, 'dealer_id', v_dealer, 'idempotent', true);
  END IF;
  IF v_hold.status <> 'refund_pending' THEN RAISE EXCEPTION 'Hold is not awaiting refund'; END IF;
  UPDATE auction_security_holds SET refund_requested_at = now(), updated_at = now() WHERE id = v_hold.id RETURNING * INTO v_hold;
  RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id, 'amount', v_hold.amount, 'status', v_hold.status,
    'requested_at', v_hold.refund_requested_at, 'dealer_id', v_dealer, 'idempotent', false);
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_auction_request_refund_atomic(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_auction_request_refund_atomic(uuid,uuid) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_auction_setups_private_seller_backstop()') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_auction_setups_private_seller_backstop()'))) <> '4909f38d80d6c0fbb5242876f369b2f0' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_auction_setups_private_seller_backstop()';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_auction_setups_private_seller_backstop()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_g jsonb;
BEGIN
  IF NEW.publication_status = 'published' AND (TG_OP = 'INSERT' OR OLD.publication_status IS DISTINCT FROM 'published') THEN
    v_g := kayard_private_seller_gate(NEW.car_id, true);
    IF NOT (v_g->>'eligible')::boolean THEN
      RAISE EXCEPTION 'PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE' USING DETAIL = v_g->>'blockers', ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_auction_setups_private_seller_backstop() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_auction_setups_private_seller_backstop() TO service_role;

CREATE OR REPLACE FUNCTION public.kayard_auto_bid_atomic(p_car_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_car cars%ROWTYPE;
  v_setup JSONB := '{}'::jsonb;
  v_top_user UUID; v_top_max NUMERIC; v_second_max NUMERIC; v_phone TEXT; v_amount NUMERIC; v_increment NUMERIC;
  v_snipe_window_seconds INTEGER := 120; v_snipe_extension_seconds INTEGER := 120; v_max_extensions INTEGER := 3;
  v_bid_id UUID; v_gate JSONB;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;
  IF v_car.auction_status <> 'live' OR (v_car.auction_end IS NOT NULL AND v_car.auction_end <= now()) THEN RETURN jsonb_build_object('created', false, 'reason', 'auction_not_live'); END IF;

  -- Stage 5F.10: an automatic proxy bid must never be created for an ineligible private-seller auction.
  v_gate := kayard_private_seller_gate(p_car_id, true);
  IF NOT (v_gate->>'eligible')::boolean THEN
    RETURN jsonb_build_object('created', false, 'reason', 'private_seller_not_eligible', 'blockers', v_gate->'blockers');
  END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_setup FROM auction_setups WHERE car_id = p_car_id AND publication_status = 'published' LIMIT 1;
  IF COALESCE((v_setup->>'antiSnipe')::boolean, true) THEN
    v_snipe_window_seconds := GREATEST(10, LEAST(3600, COALESCE(NULLIF(v_setup->>'antiSnipeWindowSeconds','')::integer, 120)));
    v_snipe_extension_seconds := GREATEST(10, LEAST(3600, COALESCE(NULLIF(v_setup->>'antiSnipeExtensionSeconds','')::integer, 120)));
    v_max_extensions := GREATEST(0, LEAST(10, COALESCE(NULLIF(v_setup->>'maxExtensions','')::integer, 3)));
  END IF;

  SELECT user_id, max_bid, phone INTO v_top_user, v_top_max, v_phone
  FROM (SELECT user_id, MAX(max_bid) AS max_bid, MAX(phone) AS phone FROM bids WHERE car_id = p_car_id AND status = 'paid' AND max_bid IS NOT NULL AND max_bid > 0 AND user_id IS NOT NULL GROUP BY user_id ORDER BY MAX(max_bid) DESC LIMIT 2) ranked
  ORDER BY max_bid DESC LIMIT 1;

  SELECT max_bid INTO v_second_max
  FROM (SELECT user_id, MAX(max_bid) AS max_bid FROM bids WHERE car_id = p_car_id AND status = 'paid' AND max_bid IS NOT NULL AND max_bid > 0 AND user_id IS NOT NULL GROUP BY user_id ORDER BY MAX(max_bid) DESC OFFSET 1 LIMIT 1) second_rank;

  IF v_top_user IS NULL OR v_second_max IS NULL THEN RETURN jsonb_build_object('created', false, 'reason', 'insufficient_auto_bidders'); END IF;
  IF v_car.highest_bidder_id = v_top_user THEN RETURN jsonb_build_object('created', false, 'reason', 'already_highest'); END IF;

  v_increment := CASE
    WHEN (v_setup->>'bidIncrement') ~ '^[0-9]+([.][0-9]+)?$' AND (v_setup->>'bidIncrement')::numeric > 0 THEN (v_setup->>'bidIncrement')::numeric
    WHEN GREATEST(COALESCE(v_car.current_bid, 0), COALESCE(v_car.price, 0)) < 100000 THEN 1000
    WHEN GREATEST(COALESCE(v_car.current_bid, 0), COALESCE(v_car.price, 0)) < 500000 THEN 5000
    WHEN GREATEST(COALESCE(v_car.current_bid, 0), COALESCE(v_car.price, 0)) < 2000000 THEN 10000
    ELSE 25000 END;
  v_amount := LEAST(v_top_max, v_second_max + v_increment);
  IF v_amount <= GREATEST(COALESCE(v_car.current_bid, 0), COALESCE(v_car.price, 0)) OR v_amount <= v_second_max THEN RETURN jsonb_build_object('created', false, 'reason', 'max_bid_exhausted'); END IF;
  IF EXISTS (SELECT 1 FROM bids WHERE car_id = p_car_id AND user_id = v_top_user AND amount = v_amount AND is_auto = true) THEN RETURN jsonb_build_object('created', false, 'reason', 'duplicate_auto_bid'); END IF;

  INSERT INTO bids (car_id, user_id, amount, max_bid, is_auto, bidder_tag, phone, status) VALUES (p_car_id, v_top_user, v_amount, v_top_max, true, 'Bidder', v_phone, 'paid') RETURNING id INTO v_bid_id;

  UPDATE cars
     SET current_bid = v_amount, highest_bidder_id = v_top_user, bids_count = COALESCE(bids_count, 0) + 1,
         extension_count = CASE
           WHEN COALESCE((v_setup->>'antiSnipe')::boolean, true) AND auction_end IS NOT NULL AND auction_end > now()
            AND auction_end - now() < make_interval(secs => v_snipe_window_seconds) AND extension_count < v_max_extensions
           THEN extension_count + 1 ELSE extension_count END,
         auction_end = CASE
           WHEN COALESCE((v_setup->>'antiSnipe')::boolean, true) AND auction_end IS NOT NULL AND auction_end > now()
            AND auction_end - now() < make_interval(secs => v_snipe_window_seconds) AND extension_count < v_max_extensions
           THEN auction_end + make_interval(secs => v_snipe_extension_seconds) ELSE auction_end END,
         updated_at = now()
   WHERE id = p_car_id;

  RETURN jsonb_build_object('created', true, 'bid_id', v_bid_id, 'user_id', v_top_user, 'amount', v_amount, 'max_bid', v_top_max, 'current_bid', v_amount, 'auction_end', (SELECT auction_end FROM cars WHERE id = p_car_id));
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_auto_bid_atomic(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_auto_bid_atomic(uuid) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_cars_private_seller_backstop()') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_cars_private_seller_backstop()'))) <> 'e351753caaab7c4f45011871cb0d2e17' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_cars_private_seller_backstop()';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_cars_private_seller_backstop()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_g jsonb;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.dealer_id IS DISTINCT FROM OLD.dealer_id
     AND (OLD.auction_status = 'live' OR EXISTS (SELECT 1 FROM private_seller_auction_proposals p WHERE p.car_id = OLD.id AND p.proposal_status NOT IN ('rejected','withdrawn'))) THEN
    RAISE EXCEPTION 'Vehicle ownership cannot change while it is in a live auction or has an open verification proposal' USING ERRCODE = 'P0001';
  END IF;
  IF NEW.auction_status = 'live' AND (
        TG_OP = 'INSERT'
        OR OLD.auction_status IS DISTINCT FROM 'live'
        OR NEW.current_bid IS DISTINCT FROM OLD.current_bid
        OR NEW.highest_bidder_id IS DISTINCT FROM OLD.highest_bidder_id
        OR NEW.bids_count IS DISTINCT FROM OLD.bids_count) THEN
    v_g := kayard_private_seller_gate(NEW.id, true);
    IF NOT (v_g->>'eligible')::boolean THEN
      RAISE EXCEPTION 'PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE' USING DETAIL = v_g->>'blockers', ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_cars_private_seller_backstop() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_cars_private_seller_backstop() TO service_role;

CREATE OR REPLACE FUNCTION public.kayard_close_auction_atomic(p_car_id uuid, p_winner_bid_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_car cars%ROWTYPE;
  v_winner bids%ROWTYPE;
  v_final_bid NUMERIC := 0;
  v_winner_json JSONB := NULL;
  v_total INTEGER := 0;
  v_reserve_met BOOLEAN := true;
  v_manual JSONB;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  SELECT config INTO v_manual FROM auction_setups WHERE car_id=p_car_id AND publication_status='published' AND config#>>'{commitment,collectionMode}'='manual';
  IF v_manual IS NOT NULL AND v_car.auction_status IN ('draft','live') THEN
    IF v_car.auction_end IS NULL OR v_car.auction_end > clock_timestamp() THEN RAISE EXCEPTION 'Published auction bidding window has not ended'; END IF;
    IF p_winner_bid_id IS NOT NULL THEN RAISE EXCEPTION 'Scheduled live auction winner is determined by the highest valid bid'; END IF;
    IF v_car.auction_status='draft' THEN
      UPDATE cars SET auction_status='ended',allow_bid=false,allow_buy=COALESCE((v_manual#>>'{manualCollection,previousAllowBuy}')::boolean,false),winner=NULL,updated_at=now() WHERE id=p_car_id;
      RETURN jsonb_build_object('success',true,'already_closed',false,'winner',NULL,'final_bid',0,'total_bids',0,'reserve_met',false);
    END IF;
  END IF;
  IF v_car.auction_status <> 'live' THEN
    SELECT COUNT(*) INTO v_total FROM bids WHERE car_id = p_car_id AND status IN ('paid','won','lost');
    RETURN jsonb_build_object(
      'success', true, 'already_closed', true,
      'winner', v_car.winner, 'final_bid', COALESCE(v_car.current_bid, 0),
      'total_bids', v_total
    );
  END IF;

  IF p_winner_bid_id IS NOT NULL THEN
    SELECT * INTO v_winner FROM bids
     WHERE id = p_winner_bid_id AND car_id = p_car_id AND status = 'paid'
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Selected winner bid is not a confirmed bid for this auction'; END IF;
  ELSE
    SELECT * INTO v_winner FROM bids
     WHERE car_id = p_car_id AND status = 'paid'
     ORDER BY amount DESC, created_at ASC
     LIMIT 1
     FOR UPDATE;
  END IF;

  IF v_winner.id IS NOT NULL THEN
    v_final_bid := v_winner.amount;
    v_reserve_met := v_car.reserve_mode IS DISTINCT FROM 'hard'
      OR v_car.reserve_price IS NULL
      OR v_winner.amount >= v_car.reserve_price;
  END IF;

  UPDATE cars
     SET auction_status = 'ended', allow_bid = false, updated_at = now()
   WHERE id = p_car_id;

  IF v_winner.id IS NOT NULL AND v_reserve_met THEN
    v_winner_json := jsonb_build_object('user', v_winner.user_id, 'amount', v_winner.amount, 'bidId', v_winner.id, 'bidderTag', v_winner.bidder_tag);
    UPDATE bids SET status = 'won' WHERE id = v_winner.id;
    UPDATE bids SET status = 'lost' WHERE car_id = p_car_id AND status = 'paid' AND id <> v_winner.id;
    UPDATE cars
       SET current_bid = v_winner.amount,
           highest_bidder_id = v_winner.user_id,
           winner = v_winner_json,
           sold = true,
           status = 'sold',
           updated_at = now()
     WHERE id = p_car_id;
  ELSE
    UPDATE bids SET status = 'lost' WHERE car_id = p_car_id AND status = 'paid';
    UPDATE cars SET winner = NULL, sold = false, allow_buy = CASE WHEN v_manual IS NOT NULL THEN COALESCE((v_manual#>>'{manualCollection,previousAllowBuy}')::boolean,false) ELSE allow_buy END, updated_at = now() WHERE id = p_car_id;
  END IF;

  SELECT COUNT(*) INTO v_total FROM bids WHERE car_id = p_car_id AND status IN ('paid','won','lost');

  RETURN jsonb_build_object(
    'success', true,
    'already_closed', false,
    'winner', v_winner_json,
    'winner_bid_id', CASE WHEN v_winner_json IS NULL THEN NULL ELSE v_winner.id END,
    'final_bid', v_final_bid,
    'total_bids', v_total,
    'reserve_met', v_reserve_met
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_close_auction_atomic(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_close_auction_atomic(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.kayard_confirm_bid_payment_atomic(p_checkout_request_id text, p_receipt text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_payment payments%ROWTYPE;
  v_result JSONB;
BEGIN
  SELECT * INTO v_payment
  FROM payments
  WHERE checkout_request_id = p_checkout_request_id AND type = 'bid'
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    SELECT kayard_settle_bid_payment_atomic(v_payment.id, p_receipt) INTO v_result;
    RETURN v_result || jsonb_build_object('already_paid', COALESCE((v_result->>'confirmation_fee') IS NOT NULL, false));
  END IF;

  -- Compatibility for legacy foundations that used the bids table directly.
  RETURN jsonb_build_object('bid_id', NULL, 'applied_to_market', false, 'legacy_payment_missing', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_confirm_bid_payment_atomic(text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_confirm_bid_payment_atomic(text,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_dealer_mark_hold_refunded_atomic(uuid,uuid,text,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_dealer_mark_hold_refunded_atomic(uuid,uuid,text,text)'))) <> '6ed8e63694a33276d717f76f27100d51' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_dealer_mark_hold_refunded_atomic(uuid,uuid,text,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_dealer_mark_hold_refunded_atomic(p_hold_id uuid, p_dealer_id uuid, p_method text, p_reference text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_hold auction_security_holds%ROWTYPE; v_dealer UUID;
BEGIN
  IF p_method NOT IN ('mpesa','bank','cash','other') THEN RAISE EXCEPTION 'Invalid refund method'; END IF;
  IF p_reference IS NULL OR length(btrim(p_reference)) < 4 THEN RAISE EXCEPTION 'A refund reference is required'; END IF;
  SELECT * INTO v_hold FROM auction_security_holds WHERE id = p_hold_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Security hold not found'; END IF;
  IF COALESCE(v_hold.custody,'kayard') <> 'dealer' THEN RAISE EXCEPTION 'This commitment is held by KAYARD KE, not the dealer'; END IF;
  SELECT dealer_id INTO v_dealer FROM cars WHERE id = v_hold.auction_id;
  IF v_dealer IS DISTINCT FROM p_dealer_id THEN RAISE EXCEPTION 'This commitment does not belong to your auction'; END IF;
  IF v_hold.status = 'refunded' THEN
    RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id, 'bidder_id', v_hold.bidder_id, 'amount', v_hold.amount, 'status', 'refunded', 'idempotent', true);
  END IF;
  IF v_hold.status <> 'refund_pending' THEN RAISE EXCEPTION 'Hold is not awaiting refund'; END IF;
  UPDATE auction_security_holds
     SET status = 'refunded', external_refund_reference = btrim(p_reference), refund_method = p_method,
         refunded_by = p_dealer_id, refund_marked_at = now(), updated_at = now()
   WHERE id = v_hold.id;
  RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id, 'bidder_id', v_hold.bidder_id, 'amount', v_hold.amount, 'status', 'refunded', 'idempotent', false);
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_dealer_mark_hold_refunded_atomic(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_dealer_mark_hold_refunded_atomic(uuid,uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.kayard_default_auction_winner_atomic(p_outcome_id uuid, p_actor_id uuid, p_reaward_allowed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_outcome auction_outcomes%ROWTYPE;
  v_now TIMESTAMPTZ := now();
BEGIN
  SELECT * INTO v_outcome FROM public.auction_outcomes WHERE id = p_outcome_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction outcome not found'; END IF;

  -- Already defaulted (by a previous call, or lost the race to a concurrent
  -- payment that landed first and moved status off payment_due) — idempotent
  -- no-op rather than a duplicate forfeiture.
  IF v_outcome.status IN ('defaulted', 'reaward_pending') THEN
    RETURN jsonb_build_object('id', v_outcome.id, 'status', v_outcome.status, 'idempotent', true);
  END IF;

  IF v_outcome.status <> 'payment_due' THEN
    RAISE EXCEPTION 'Auction is not awaiting winner payment (current status: %)', v_outcome.status;
  END IF;
  IF v_outcome.payment_due_at IS NULL OR v_outcome.payment_due_at > v_now THEN
    RAISE EXCEPTION 'Winner payment deadline has not passed';
  END IF;

  UPDATE public.auction_outcomes SET
    status = CASE WHEN p_reaward_allowed THEN 'reaward_pending' ELSE 'defaulted' END,
    payment_status = 'defaulted',
    defaulted_at = v_now,
    defaulted_by = p_actor_id,
    collection_status = 'blocked',
    transfer_status = 'blocked',
    updated_at = v_now
  WHERE id = v_outcome.id;

  RETURN jsonb_build_object(
    'id', v_outcome.id,
    'carId', v_outcome.car_id,
    'reawardAllowed', p_reaward_allowed,
    'idempotent', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_default_auction_winner_atomic(uuid,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_default_auction_winner_atomic(uuid,uuid,boolean) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_forfeit_auction_winner_security_holds_atomic(uuid,uuid)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_forfeit_auction_winner_security_holds_atomic(uuid,uuid)'))) <> '5a6da421749b81647c20ff49d05659fd' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_forfeit_auction_winner_security_holds_atomic(uuid,uuid)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_forfeit_auction_winner_security_holds_atomic(p_outcome_id uuid, p_actor_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_outcome public.auction_outcomes%ROWTYPE;
  v_hold public.auction_security_holds%ROWTYPE;
  v_count INTEGER := 0;
  v_total NUMERIC := 0;
  v_debit TEXT;
BEGIN
  SELECT * INTO v_outcome FROM public.auction_outcomes
   WHERE id = p_outcome_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction outcome not found'; END IF;
  IF v_outcome.status NOT IN ('defaulted','reaward_pending') THEN
    RAISE EXCEPTION 'Security forfeiture requires a defaulted or re-award-pending auction outcome';
  END IF;

  FOR v_hold IN
    SELECT * FROM public.auction_security_holds
     WHERE applied_outcome_id = p_outcome_id
       AND bidder_id = v_outcome.winner_user_id
       AND hold_type = 'commitment'
       AND status IN ('held','applied')
     ORDER BY created_at, id
     FOR UPDATE
  LOOP
    IF v_hold.status = 'applied' THEN
      v_debit := CASE WHEN v_outcome.settlement_mode = 'escrow' THEN '2000' ELSE '5000' END;
      IF COALESCE(v_hold.custody, 'kayard') <> 'dealer' THEN
        PERFORM public.kayard_post_ledger_entry_atomic(
          'auction-security-forfeit-applied:' || v_hold.id::text,
          v_hold.bidder_id, COALESCE(v_hold.applied_amount, v_hold.amount), 'KES',
          'auction_security_forfeit', 'platform',
          'Applied auction commitment forfeited after winner default',
          jsonb_build_object('hold_id', v_hold.id, 'outcome_id', p_outcome_id, 'actor_id', p_actor_id,
                             'reversal_of', 'auction-commitment-apply:' || v_hold.id::text),
          v_debit, '4410'
        );
      END IF;
      v_total := v_total + COALESCE(v_hold.applied_amount, v_hold.amount);
    ELSE
      IF COALESCE(v_hold.custody, 'kayard') <> 'dealer' THEN
        PERFORM public.kayard_post_ledger_entry_atomic(
          'auction-security-forfeit:' || v_hold.id::text,
          v_hold.bidder_id, v_hold.amount, 'KES', 'auction_security_forfeit', 'platform',
          'Auction security forfeited after winner default',
          jsonb_build_object('hold_id', v_hold.id, 'outcome_id', p_outcome_id, 'actor_id', p_actor_id),
          '2100', '4410'
        );
      END IF;
      v_total := v_total + v_hold.amount;
    END IF;

    UPDATE public.auction_security_holds
       SET status = 'forfeited', applied_amount = COALESCE(applied_amount, amount),
           updated_at = now()
     WHERE id = v_hold.id;
    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('outcome_id', p_outcome_id, 'forfeited_count', v_count, 'forfeited_amount', v_total);
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_forfeit_auction_winner_security_holds_atomic(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_forfeit_auction_winner_security_holds_atomic(uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.kayard_place_bid_atomic(p_car_id uuid, p_user_id uuid, p_amount numeric, p_bidder_tag text, p_phone text, p_max_bid numeric, p_status text, p_checkout_request_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_car cars%ROWTYPE;
  v_setup JSONB := '{}'::jsonb;
  v_current NUMERIC;
  v_increment NUMERIC;
  v_snipe_window_seconds INTEGER := 120;
  v_snipe_extension_seconds INTEGER := 120;
  v_max_extensions INTEGER := 3;
  v_bid_id UUID;
  v_bids_count INTEGER;
  v_previous UUID;
  v_registration auction_registrations%ROWTYPE;
  v_policy JSONB;
  v_commitment_only BOOLEAN := false;
  v_deadline TIMESTAMPTZ;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Invalid bid amount'; END IF;

  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  -- Stage 5F.10: private-seller verification + custody gate, inside this transaction, after the car lock.
  PERFORM kayard_private_seller_assert_eligible(p_car_id);

  SELECT COALESCE(config, '{}'::jsonb) INTO v_setup FROM auction_setups WHERE car_id = p_car_id AND publication_status = 'published' LIMIT 1;

  v_commitment_only := COALESCE(v_setup->>'biddingMode', '') = 'commitment_only';
  IF v_commitment_only THEN
    SELECT config INTO v_policy FROM auction_platform_policies WHERE id = 1;
    IF COALESCE(v_policy->>'allowCommitmentOnlyDealerAuctions', 'false') <> 'true' THEN
      RAISE EXCEPTION 'Commitment-only bidding is disabled' USING ERRCODE = '42501';
    END IF;
    IF p_status <> 'paid' OR p_checkout_request_id IS NOT NULL OR p_max_bid IS NOT NULL
       OR v_car.deleted_at IS NOT NULL OR v_car.status <> 'available'
       OR v_car.auction_status <> 'live' OR v_car.auction_end IS NULL OR v_car.auction_end <= clock_timestamp()
       OR (v_setup->>'startsAt')::timestamptz > clock_timestamp()
       OR NOT EXISTS (SELECT 1 FROM users WHERE id = v_car.dealer_id AND role = 'dealer') THEN
      RAISE EXCEPTION 'Commitment-only auction is not accepting bids' USING ERRCODE = '42501';
    END IF;
    v_deadline := LEAST((v_setup->>'startsAt')::timestamptz, COALESCE((v_setup->>'registrationDeadline')::timestamptz, (v_setup->>'startsAt')::timestamptz));
    SELECT * INTO v_registration FROM auction_registrations WHERE auction_id = p_car_id AND bidder_id = p_user_id FOR UPDATE;
    IF NOT FOUND OR v_registration.status <> 'active' OR v_registration.eligibility_status <> 'eligible'
      OR NOT v_registration.commitment_required OR v_registration.commitment_status <> 'satisfied'
      OR v_registration.activated_at IS NULL OR v_deadline IS NULL OR v_registration.activated_at >= v_deadline
      OR v_registration.terms_version <> v_setup->>'termsVersion'
      OR NOT EXISTS (SELECT 1 FROM auction_security_holds h WHERE h.registration_id = v_registration.id
        AND h.auction_id = p_car_id AND h.bidder_id = p_user_id AND h.hold_type = 'commitment'
        AND h.status = 'held' AND h.payment_transaction_id IS NOT NULL AND h.amount >= v_registration.commitment_amount
        AND h.payment_transaction_id = v_registration.commitment_transaction_id)
      THEN RAISE EXCEPTION 'Verified pre-start bidder commitment required' USING ERRCODE = '42501';
    END IF;
    IF p_amount > COALESCE((v_policy->>'highValueBidThresholdKes')::numeric, 5000000)
      AND NOT EXISTS (SELECT 1 FROM auction_security_holds h WHERE h.auction_id = p_car_id AND h.bidder_id = p_user_id
        AND h.hold_type = 'high_value_deposit' AND h.status = 'held' AND h.payment_transaction_id IS NOT NULL
        AND h.amount >= COALESCE((v_policy->>'highValueDepositKes')::numeric, 50000)) THEN
      RAISE EXCEPTION 'High-value security deposit required' USING ERRCODE = '42501';
    END IF;
    -- Never accept a caller-supplied public identity in a commitment-only room.
    p_bidder_tag := v_registration.bidder_number;
  END IF;

  IF v_car.dealer_id = p_user_id THEN RAISE EXCEPTION 'You cannot bid on your own car'; END IF;
  IF v_car.auction_status <> 'live' THEN RAISE EXCEPTION 'Auction not live'; END IF;
  IF v_car.auction_end IS NOT NULL AND v_car.auction_end <= now() THEN RAISE EXCEPTION 'Auction has ended'; END IF;
  IF v_car.highest_bidder_id = p_user_id THEN RAISE EXCEPTION 'You are already the highest bidder'; END IF;

  v_current := GREATEST(
    COALESCE((SELECT MAX(amount) FROM bids WHERE car_id = p_car_id AND status = 'paid'), 0),
    COALESCE(v_car.current_bid, 0),
    CASE WHEN v_commitment_only THEN COALESCE((v_setup->>'startingBid')::numeric, 0) ELSE COALESCE(v_car.price, 0) END
  );

  v_increment := CASE
    WHEN (v_setup->>'bidIncrement') ~ '^[0-9]+([.][0-9]+)?$' AND (v_setup->>'bidIncrement')::numeric > 0 THEN (v_setup->>'bidIncrement')::numeric
    WHEN v_current < 100000 THEN 1000
    WHEN v_current < 500000 THEN 5000
    WHEN v_current < 2000000 THEN 10000
    ELSE 25000
  END;

  IF p_amount < v_current + v_increment THEN
    RAISE EXCEPTION 'Minimum bid increment is KES %', (v_current + v_increment)::NUMERIC;
  END IF;

  IF COALESCE((v_setup->>'antiSnipe')::boolean, true) THEN
    v_snipe_window_seconds := GREATEST(10, LEAST(3600, COALESCE(NULLIF(v_setup->>'antiSnipeWindowSeconds','')::integer, 120)));
    v_snipe_extension_seconds := GREATEST(10, LEAST(3600, COALESCE(NULLIF(v_setup->>'antiSnipeExtensionSeconds','')::integer, 120)));
    v_max_extensions := GREATEST(0, LEAST(10, COALESCE(NULLIF(v_setup->>'maxExtensions','')::integer, 3)));
  END IF;

  v_previous := v_car.highest_bidder_id;

  INSERT INTO bids (car_id, user_id, amount, max_bid, is_auto, bidder_tag, phone, status, checkout_request_id)
  VALUES (p_car_id, p_user_id, p_amount, p_max_bid, false, p_bidder_tag, p_phone, p_status, p_checkout_request_id)
  RETURNING id INTO v_bid_id;

  v_bids_count := COALESCE(v_car.bids_count, 0) + CASE WHEN p_status = 'paid' THEN 1 ELSE 0 END;

  IF p_status = 'paid' THEN
    UPDATE cars
       SET current_bid = p_amount,
           highest_bidder_id = p_user_id,
           bids_count = v_bids_count,
           extension_count = CASE
             WHEN COALESCE((v_setup->>'antiSnipe')::boolean, true) AND auction_end IS NOT NULL AND auction_end > now()
              AND auction_end - now() < make_interval(secs => v_snipe_window_seconds) AND extension_count < v_max_extensions
             THEN extension_count + 1 ELSE extension_count END,
           auction_end = CASE
             WHEN COALESCE((v_setup->>'antiSnipe')::boolean, true) AND auction_end IS NOT NULL AND auction_end > now()
              AND auction_end - now() < make_interval(secs => v_snipe_window_seconds) AND extension_count < v_max_extensions
             THEN auction_end + make_interval(secs => v_snipe_extension_seconds) ELSE auction_end END,
           updated_at = now()
     WHERE id = p_car_id;
  END IF;

  RETURN jsonb_build_object(
    'bid_id', v_bid_id, 'previous_highest_bidder', v_previous,
    'current_bid', CASE WHEN p_status = 'paid' THEN p_amount ELSE v_car.current_bid END,
    'auction_end', (SELECT auction_end FROM cars WHERE id = p_car_id),
    'bids_count', v_bids_count, 'status', p_status, 'bid_increment', v_increment
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_place_bid_atomic(uuid,uuid,numeric,text,text,numeric,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_place_bid_atomic(uuid,uuid,numeric,text,text,numeric,text,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_private_seller_assert_eligible(uuid)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_private_seller_assert_eligible(uuid)'))) <> 'c7a5d2aad240b8af7aca954f94144006' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_private_seller_assert_eligible(uuid)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_private_seller_assert_eligible(p_car_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_g jsonb;
BEGIN
  v_g := kayard_private_seller_gate(p_car_id, true);
  IF NOT (v_g->>'eligible')::boolean THEN
    RAISE EXCEPTION 'PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE' USING DETAIL = v_g->>'blockers', ERRCODE = 'P0001';
  END IF;
  RETURN v_g;
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_private_seller_assert_eligible(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_private_seller_assert_eligible(uuid) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_private_seller_gate(uuid,boolean)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_private_seller_gate(uuid,boolean)'))) <> '02390767798a550ceb8f02f1da88e5df' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_private_seller_gate(uuid,boolean)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_private_seller_gate(p_car_id uuid, p_lock boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_car cars%ROWTYPE;
  v_owner_role text;
  v_owner users%ROWTYPE;
  v_p private_seller_auction_proposals%ROWTYPE;
  v_cap vehicle_custody_capabilities%ROWTYPE;
  v_booking inspection_bookings%ROWTYPE;
  v_b text[] := ARRAY[]::text[];
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('eligible', false, 'scope', 'unknown', 'code', 'VEHICLE_NOT_FOUND', 'blockers', jsonb_build_array('Vehicle not found'));
  END IF;

  SELECT * INTO v_owner FROM users WHERE id = v_car.dealer_id;
  v_owner_role := CASE WHEN FOUND THEN v_owner.role ELSE NULL END;

  -- Professional sellers keep their existing lifecycle. Everything else (including unknown / NULL owner) is a private-seller auction.
  IF v_owner_role = 'dealer' THEN
    RETURN jsonb_build_object('eligible', true, 'scope', 'dealer_exempt', 'code', 'ELIGIBLE', 'blockers', '[]'::jsonb);
  END IF;
  IF v_car.dealer_id IS NULL OR v_owner_role IS NULL THEN
    v_b := array_append(v_b, 'Seller classification cannot be established for this vehicle');
  END IF;

  -- Current proposal = highest version that is not terminal-withdrawn / rejected.
  IF p_lock THEN
    SELECT * INTO v_p FROM private_seller_auction_proposals
     WHERE car_id = p_car_id AND proposal_status NOT IN ('rejected','withdrawn')
     ORDER BY proposal_version DESC LIMIT 1 FOR SHARE;
  ELSE
    SELECT * INTO v_p FROM private_seller_auction_proposals
     WHERE car_id = p_car_id AND proposal_status NOT IN ('rejected','withdrawn')
     ORDER BY proposal_version DESC LIMIT 1;
  END IF;

  IF NOT FOUND THEN
    v_b := array_append(v_b, 'No private-seller verification proposal exists for this vehicle');
    RETURN jsonb_build_object('eligible', false, 'scope', 'private_seller', 'code', 'PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE', 'blockers', to_jsonb(v_b));
  END IF;

  -- seller authority / identity
  IF v_p.seller_user_id IS DISTINCT FROM v_car.dealer_id THEN v_b := array_append(v_b, 'Proposal seller does not match the current vehicle owner'); END IF;
  IF v_owner_role IS NOT NULL AND (COALESCE(v_owner.is_banned, false) OR v_owner.deactivated_at IS NOT NULL) THEN v_b := array_append(v_b, 'Seller account is suspended or deactivated'); END IF;
  IF v_p.authority_verified_at IS NULL OR v_p.authority_verified_by IS NULL THEN v_b := array_append(v_b, 'Seller authority to sell has not been verified'); END IF;

  -- admin approval bound to the current versions
  IF v_p.proposal_status <> 'approved' THEN v_b := array_append(v_b, 'Admin approval is not current'); END IF;
  IF v_p.admin_decision_by IS NULL OR v_p.admin_decision_at IS NULL THEN v_b := array_append(v_b, 'Admin decision is missing'); END IF;
  IF v_p.approved_proposal_version IS DISTINCT FROM v_p.proposal_version THEN v_b := array_append(v_b, 'Approval does not match the current proposal version'); END IF;
  IF v_p.approved_evidence_version IS DISTINCT FROM v_p.evidence_version THEN v_b := array_append(v_b, 'Approval does not match the current evidence version'); END IF;

  -- canonical payment + inspection (re-derived from the canonical records, never from denormalised flags alone)
  IF v_p.inspection_booking_id IS NULL THEN
    v_b := array_append(v_b, 'No paid inspection booking is linked');
  ELSE
    SELECT * INTO v_booking FROM inspection_bookings WHERE id = v_p.inspection_booking_id;
    IF NOT FOUND THEN
      v_b := array_append(v_b, 'Linked inspection booking not found');
    ELSE
      IF v_booking.payment_status IS DISTINCT FROM 'fully_paid' OR v_booking.paid_at IS NULL THEN v_b := array_append(v_b, 'Seller inspection/custody payment is not confirmed'); END IF;
      IF v_booking.vehicle_id IS DISTINCT FROM p_car_id THEN v_b := array_append(v_b, 'Inspection was performed for a different vehicle'); END IF;
      IF v_booking.customer_id IS DISTINCT FROM v_p.seller_user_id THEN v_b := array_append(v_b, 'Inspection was not paid for by the seller of record'); END IF;
      IF v_booking.status IN ('cancelled','refunded') THEN v_b := array_append(v_b, 'Inspection booking was cancelled'); END IF;
      IF v_p.inspection_provider_id IS DISTINCT FROM v_booking.provider_id THEN v_b := array_append(v_b, 'Inspection provider does not match the booking'); END IF;
    END IF;
  END IF;
  IF v_p.verification_status <> 'passed' THEN v_b := array_append(v_b, 'Vehicle verification has not passed'); END IF;
  IF v_p.inspection_report_id IS NULL OR v_p.inspection_passed_at IS NULL THEN v_b := array_append(v_b, 'Passed inspection evidence is missing'); END IF;
  IF v_p.inspection_valid_until IS NOT NULL AND v_p.inspection_valid_until <= now() THEN v_b := array_append(v_b, 'Inspection result has expired'); END IF;
  IF v_p.inspection_report_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM inspection_reports r WHERE r.id = v_p.inspection_report_id AND r.booking_id = v_p.inspection_booking_id) THEN
    v_b := array_append(v_b, 'Inspection report does not belong to the linked booking');
  END IF;

  -- physical custody
  IF v_p.custody_status <> 'in_custody' THEN v_b := array_append(v_b, 'Vehicle is not recorded in approved physical custody'); END IF;
  IF v_p.custody_status IN ('incident_hold','refused') THEN v_b := array_append(v_b, 'Vehicle custody is on hold or was refused'); END IF;
  IF v_p.custody_status IN ('release_authorized','released') THEN v_b := array_append(v_b, 'Vehicle custody has ended or release is authorised'); END IF;
  IF v_p.custody_received_at IS NULL OR v_p.custody_received_by IS NULL OR NOT v_p.custody_vin_confirmed THEN v_b := array_append(v_b, 'Physical custody receipt (with VIN confirmation) is missing'); END IF;
  IF v_p.assigned_provider_id IS NULL THEN
    v_b := array_append(v_b, 'Approved custody partner is not assigned');
  ELSE
    IF p_lock THEN
      SELECT * INTO v_cap FROM vehicle_custody_capabilities WHERE provider_id = v_p.assigned_provider_id FOR SHARE;
    ELSE
      SELECT * INTO v_cap FROM vehicle_custody_capabilities WHERE provider_id = v_p.assigned_provider_id;
    END IF;
    IF NOT FOUND OR v_cap.capability_status <> 'active' OR v_cap.approved_by IS NULL THEN
      v_b := array_append(v_b, 'Assigned partner lacks active approved custody capability');
    ELSE
      IF v_cap.insurance_expires_at IS NOT NULL AND v_cap.insurance_expires_at <= now() THEN v_b := array_append(v_b, 'Custody partner authorization has expired'); END IF;
      IF v_p.custody_location_id IS NULL OR NOT (v_cap.approved_premises @> to_jsonb(v_p.custody_location_id::text)) THEN
        v_b := array_append(v_b, 'Custody location is not an approved premises of the partner');
      END IF;
      IF NOT kayard_psap_partner_in_good_standing(v_cap.provider_id, v_cap.provider_kind) THEN v_b := array_append(v_b, 'Custody partner is not in good standing'); END IF;
    END IF;
  END IF;

  -- disputes
  IF v_p.appeal_status IN ('submitted','under_review') THEN v_b := array_append(v_b, 'Verification appeal is unresolved'); END IF;

  RETURN jsonb_build_object(
    'eligible', cardinality(v_b) = 0,
    'scope', 'private_seller',
    'code', CASE WHEN cardinality(v_b) = 0 THEN 'ELIGIBLE' ELSE 'PRIVATE_SELLER_AUCTION_NOT_ELIGIBLE' END,
    'blockers', to_jsonb(v_b),
    'proposal_id', v_p.id, 'proposal_version', v_p.proposal_version, 'evidence_version', v_p.evidence_version);
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_private_seller_gate(uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_private_seller_gate(uuid,boolean) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_private_seller_gate_batch(uuid[])') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_private_seller_gate_batch(uuid[])'))) <> 'a0b3db3daf235ad8d5bf66fa860e0dac' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_private_seller_gate_batch(uuid[])';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_private_seller_gate_batch(p_car_ids uuid[])
 RETURNS TABLE(car_id uuid, eligible boolean, scope text, blockers jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_g jsonb;
BEGIN
  FOREACH v_id IN ARRAY COALESCE(p_car_ids, '{}'::uuid[]) LOOP
    v_g := kayard_private_seller_gate(v_id, false);
    car_id := v_id; eligible := (v_g->>'eligible')::boolean; scope := v_g->>'scope'; blockers := v_g->'blockers';
    RETURN NEXT;
  END LOOP;
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_private_seller_gate_batch(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_private_seller_gate_batch(uuid[]) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_psap_append_only()') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_psap_append_only()'))) <> 'e7817e5485d9881a36a80f318a50d297' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_psap_append_only()';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_psap_append_only()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'Audit table % is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_psap_append_only() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_psap_append_only() TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_psap_apply_event(uuid,text,uuid,text,jsonb,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_psap_apply_event(uuid,text,uuid,text,jsonb,text)'))) <> '36b5442cbb4942fefd0de72eb9b837ce' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_psap_apply_event(uuid,text,uuid,text,jsonb,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_psap_apply_event(p_proposal_id uuid, p_event text, p_actor_user_id uuid, p_actor_role text, p_payload jsonb DEFAULT '{}'::jsonb, p_idem text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_p private_seller_auction_proposals%ROWTYPE;
  v_car cars%ROWTYPE;
  v_actor users%ROWTYPE;
  v_booking inspection_bookings%ROWTYPE;
  v_cap vehicle_custody_capabilities%ROWTYPE;
  v_ids uuid[];
  v_existing uuid;
  v_outcome text;
  v_reason text;
  v_loc uuid;
  v_vin text;
  v_reg text;
  v_report uuid;
  v_event uuid;
  v_decision text;
BEGIN
  PERFORM set_config('kayard.psap_fn', 'on', true);
  p_payload := COALESCE(p_payload, '{}'::jsonb);

  SELECT * INTO v_p FROM private_seller_auction_proposals WHERE id = p_proposal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROPOSAL_NOT_FOUND'; END IF;

  -- idempotent retry: same key => same outcome, no second transition, no second audit row
  IF p_idem IS NOT NULL THEN
    SELECT id INTO v_existing FROM private_seller_auction_evidence_events WHERE proposal_id = p_proposal_id AND idempotency_key = p_idem;
    IF FOUND THEN RETURN jsonb_build_object('proposal_id', v_p.id, 'idempotent', true, 'event_id', v_existing, 'proposal_status', v_p.proposal_status, 'verification_status', v_p.verification_status, 'custody_status', v_p.custody_status); END IF;
  END IF;

  SELECT * INTO v_car FROM cars WHERE id = v_p.car_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'VEHICLE_NOT_FOUND'; END IF;
  SELECT * INTO v_actor FROM users WHERE id = p_actor_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ACTOR_NOT_FOUND' USING ERRCODE = '42501'; END IF;
  IF COALESCE(v_actor.is_banned,false) OR v_actor.deactivated_at IS NOT NULL THEN RAISE EXCEPTION 'ACTOR_SUSPENDED' USING ERRCODE = '42501'; END IF;

  -- actor-capacity verification: the claimed role is checked against the database, never trusted
  IF p_actor_role = 'seller' THEN
    IF p_actor_user_id IS DISTINCT FROM v_p.seller_user_id THEN RAISE EXCEPTION 'NOT_PROPOSAL_SELLER' USING ERRCODE = '42501'; END IF;
  ELSIF p_actor_role = 'admin' THEN
    IF v_actor.role NOT IN ('admin','superadmin') THEN RAISE EXCEPTION 'NOT_AN_ADMIN' USING ERRCODE = '42501'; END IF;
    IF p_actor_user_id = v_p.seller_user_id THEN RAISE EXCEPTION 'SELF_REVIEW_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  ELSIF p_actor_role = 'provider' THEN
    v_ids := kayard_psap_provider_ids(p_actor_user_id);
    IF p_actor_user_id = v_p.seller_user_id THEN RAISE EXCEPTION 'SELF_REVIEW_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  ELSE
    RAISE EXCEPTION 'UNKNOWN_ACTOR_ROLE' USING ERRCODE = '42501';
  END IF;

  IF v_p.proposal_status IN ('rejected','withdrawn') AND p_event NOT IN ('appeal_submitted','appeal_decision') THEN
    RAISE EXCEPTION 'PROPOSAL_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  -- ===================================================================== transitions
  IF p_event = 'evidence_submitted' THEN
    IF p_actor_role <> 'seller' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_car.auction_status = 'live' THEN RAISE EXCEPTION 'AUCTION_LIVE_EVIDENCE_LOCKED' USING ERRCODE = 'P0001'; END IF;
    IF jsonb_typeof(p_payload->'documents') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'documents') = 0 THEN RAISE EXCEPTION 'EVIDENCE_REQUIRED'; END IF;
    -- A new evidence version invalidates any approval tied to the previous version (gate compares versions) and returns the case to review.
    UPDATE private_seller_auction_proposals
       SET evidence_version = evidence_version + 1,
           proposal_status = CASE WHEN proposal_status IN ('approved','under_review','submitted') THEN 'submitted' ELSE proposal_status END
     WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'proposal_submitted' THEN
    IF p_actor_role <> 'seller' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.proposal_status NOT IN ('draft','changes_requested') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    IF NOT EXISTS (SELECT 1 FROM private_seller_auction_evidence_events e WHERE e.proposal_id = v_p.id AND e.event_type = 'evidence_submitted') THEN RAISE EXCEPTION 'EVIDENCE_REQUIRED'; END IF;
    UPDATE private_seller_auction_proposals
       SET proposal_status = 'submitted',
           verification_status = CASE WHEN verification_status = 'not_started' THEN 'awaiting_payment' ELSE verification_status END
     WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'proposal_withdrawn' THEN
    IF p_actor_role <> 'seller' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_car.auction_status = 'live' THEN RAISE EXCEPTION 'AUCTION_LIVE_WITHDRAWAL_REQUIRES_ADMIN' USING ERRCODE = 'P0001'; END IF;
    IF v_p.custody_status IN ('in_custody','received','release_authorized') THEN RAISE EXCEPTION 'CUSTODY_ACTIVE_RELEASE_REQUIRED' USING ERRCODE = 'P0001'; END IF;
    UPDATE private_seller_auction_proposals SET proposal_status = 'withdrawn' WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'inspection_assigned' THEN
    -- Links a booking ONLY after the canonical payment record is fully paid. A browser redirect or client payload cannot satisfy this.
    IF p_actor_role NOT IN ('seller','admin') THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.proposal_status NOT IN ('submitted','under_review','changes_requested') OR v_p.verification_status NOT IN ('awaiting_payment','failed','inconclusive','expired') THEN
      RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001';
    END IF;
    SELECT * INTO v_booking FROM inspection_bookings WHERE id = NULLIF(p_payload->>'booking_id','')::uuid FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
    IF v_booking.payment_status IS DISTINCT FROM 'fully_paid' OR v_booking.paid_at IS NULL THEN RAISE EXCEPTION 'PAYMENT_NOT_CONFIRMED' USING ERRCODE = 'P0001'; END IF;
    IF v_booking.vehicle_id IS DISTINCT FROM v_p.car_id THEN RAISE EXCEPTION 'BOOKING_VEHICLE_MISMATCH' USING ERRCODE = 'P0001'; END IF;
    IF v_booking.customer_id IS DISTINCT FROM v_p.seller_user_id THEN RAISE EXCEPTION 'BOOKING_NOT_PAID_BY_SELLER' USING ERRCODE = 'P0001'; END IF;
    IF v_booking.status IN ('cancelled','refunded') THEN RAISE EXCEPTION 'BOOKING_CANCELLED' USING ERRCODE = 'P0001'; END IF;
    IF v_p.inspection_booking_id IS NOT NULL AND v_p.inspection_booking_id = v_booking.id THEN RAISE EXCEPTION 'BOOKING_ALREADY_LINKED' USING ERRCODE = 'P0001'; END IF;
    IF EXISTS (SELECT 1 FROM private_seller_auction_proposals x WHERE x.inspection_booking_id = v_booking.id AND x.id <> v_p.id) THEN RAISE EXCEPTION 'BOOKING_ALREADY_USED' USING ERRCODE = 'P0001'; END IF;
    -- A booking is single-use: one that already produced a report, or was linked to this proposal before, is consumed. Re-linking a failed
    -- inspection's booking would bypass the required reinspection.
    IF EXISTS (SELECT 1 FROM inspection_reports r WHERE r.booking_id = v_booking.id)
       OR EXISTS (SELECT 1 FROM private_seller_auction_evidence_events e WHERE e.proposal_id = v_p.id AND e.event_type = 'payment_confirmed' AND e.payload->>'booking_id' = v_booking.id::text) THEN
      RAISE EXCEPTION 'BOOKING_ALREADY_USED' USING ERRCODE = 'P0001';
    END IF;
    UPDATE private_seller_auction_proposals
       SET inspection_booking_id = v_booking.id, inspection_provider_id = v_booking.provider_id,
           inspection_payment_confirmed_at = v_booking.paid_at,
           verification_status = 'assigned', inspection_report_id = NULL, inspection_passed_at = NULL, inspection_valid_until = NULL,
           evidence_version = evidence_version + CASE WHEN v_p.verification_status IN ('failed','inconclusive','expired') THEN 1 ELSE 0 END,
           proposal_status = CASE WHEN proposal_status = 'changes_requested' THEN 'submitted' ELSE proposal_status END
     WHERE id = v_p.id RETURNING * INTO v_p;
    PERFORM kayard_psap_event(v_p, 'payment_confirmed', p_actor_user_id, p_actor_role, jsonb_build_object('booking_id', v_booking.id, 'paid_at', v_booking.paid_at), NULL);

  ELSIF p_event = 'inspection_result' THEN
    IF p_actor_role <> 'provider' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.inspection_provider_id IS NULL OR NOT (v_p.inspection_provider_id = ANY (v_ids)) THEN RAISE EXCEPTION 'NOT_ASSIGNED_INSPECTION_PROVIDER' USING ERRCODE = '42501'; END IF;
    IF v_p.verification_status NOT IN ('assigned','in_progress') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    v_outcome := p_payload->>'outcome';
    IF v_outcome NOT IN ('passed','failed','inconclusive') THEN RAISE EXCEPTION 'INVALID_OUTCOME'; END IF;
    v_report := NULLIF(p_payload->>'report_id','')::uuid;
    IF v_report IS NULL OR NOT EXISTS (SELECT 1 FROM inspection_reports r WHERE r.id = v_report AND r.booking_id = v_p.inspection_booking_id) THEN RAISE EXCEPTION 'REPORT_BOOKING_MISMATCH' USING ERRCODE = 'P0001'; END IF;
    UPDATE private_seller_auction_proposals
       SET verification_status = v_outcome, inspection_report_id = v_report,
           inspection_passed_at = CASE WHEN v_outcome = 'passed' THEN now() ELSE NULL END,
           inspection_valid_until = CASE WHEN v_outcome = 'passed' THEN NULLIF(p_payload->>'valid_until','')::timestamptz ELSE NULL END,
           proposal_status = CASE WHEN v_outcome = 'passed' THEN 'under_review' ELSE 'changes_requested' END
     WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'reinspection_requested' THEN
    IF p_actor_role <> 'seller' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.verification_status NOT IN ('failed','inconclusive','expired') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    IF v_p.appeal_status IN ('submitted','under_review') THEN RAISE EXCEPTION 'APPEAL_PENDING' USING ERRCODE = 'P0001'; END IF;
    UPDATE private_seller_auction_proposals
       SET verification_status = 'awaiting_payment', inspection_booking_id = NULL, inspection_report_id = NULL, inspection_passed_at = NULL,
           inspection_valid_until = NULL, inspection_payment_confirmed_at = NULL, evidence_version = evidence_version + 1,
           proposal_status = 'submitted'
     WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'authority_verified' THEN
    IF p_actor_role <> 'admin' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    UPDATE private_seller_auction_proposals SET authority_verified_at = now(), authority_verified_by = p_actor_user_id WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'custody_assigned' THEN
    IF p_actor_role <> 'admin' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.proposal_status NOT IN ('submitted','under_review','changes_requested','approved') OR v_p.custody_status NOT IN ('awaiting_partner','handover_scheduled','refused') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    v_loc := NULLIF(p_payload->>'location_id','')::uuid;
    SELECT * INTO v_cap FROM vehicle_custody_capabilities WHERE provider_id = NULLIF(p_payload->>'partner_id','')::uuid FOR SHARE;
    IF NOT FOUND OR v_cap.capability_status <> 'active' THEN RAISE EXCEPTION 'PARTNER_LACKS_ACTIVE_CUSTODY_CAPABILITY' USING ERRCODE = 'P0001'; END IF;
    IF v_loc IS NULL OR NOT (v_cap.approved_premises @> to_jsonb(v_loc::text)) THEN RAISE EXCEPTION 'LOCATION_NOT_APPROVED_PREMISES' USING ERRCODE = 'P0001'; END IF;
    IF NOT kayard_psap_partner_in_good_standing(v_cap.provider_id, v_cap.provider_kind) THEN RAISE EXCEPTION 'PARTNER_NOT_IN_GOOD_STANDING' USING ERRCODE = 'P0001'; END IF;
    IF v_cap.provider_id = v_p.seller_user_id THEN RAISE EXCEPTION 'SELLER_CANNOT_BE_CUSTODIAN' USING ERRCODE = '42501'; END IF;
    UPDATE private_seller_auction_proposals
       SET assigned_provider_id = v_cap.provider_id, custody_location_id = v_loc, custody_status = 'handover_scheduled',
           custody_received_at = NULL, custody_received_by = NULL, custody_vin_confirmed = false, custody_intake_evidence = '{}'::jsonb
     WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'custody_received' THEN
    IF p_actor_role <> 'provider' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.assigned_provider_id IS NULL OR NOT (v_p.assigned_provider_id = ANY (v_ids)) THEN RAISE EXCEPTION 'NOT_ASSIGNED_CUSTODY_PARTNER' USING ERRCODE = '42501'; END IF;
    IF v_p.custody_status <> 'handover_scheduled' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    SELECT * INTO v_cap FROM vehicle_custody_capabilities WHERE provider_id = v_p.assigned_provider_id FOR SHARE;
    IF NOT FOUND OR v_cap.capability_status <> 'active' THEN RAISE EXCEPTION 'PARTNER_LACKS_ACTIVE_CUSTODY_CAPABILITY' USING ERRCODE = 'P0001'; END IF;
    v_loc := NULLIF(p_payload->>'location_id','')::uuid;
    IF v_loc IS DISTINCT FROM v_p.custody_location_id OR NOT (v_cap.approved_premises @> to_jsonb(v_loc::text)) THEN RAISE EXCEPTION 'LOCATION_NOT_APPROVED_PREMISES' USING ERRCODE = 'P0001'; END IF;
    IF jsonb_typeof(p_payload->'condition_evidence') IS DISTINCT FROM 'array' OR jsonb_array_length(p_payload->'condition_evidence') = 0 THEN RAISE EXCEPTION 'CONDITION_EVIDENCE_REQUIRED'; END IF;
    v_vin := upper(btrim(COALESCE(p_payload->>'vin','')));
    v_reg := upper(regexp_replace(COALESCE(p_payload->>'registration',''), '\s+', '', 'g'));
    IF v_vin = '' OR v_reg = '' THEN RAISE EXCEPTION 'VIN_AND_REGISTRATION_REQUIRED'; END IF;
    IF v_car.vin IS NULL OR upper(btrim(v_car.vin)) <> v_vin
       OR v_car.registration_number IS NULL OR upper(regexp_replace(v_car.registration_number, '\s+', '', 'g')) <> v_reg THEN
      -- discrepancy: the vehicle presented is not the vehicle on record. Never accepted; recorded as an incident and held.
      UPDATE private_seller_auction_proposals
         SET custody_status = 'incident_hold', custody_status_before_hold = v_p.custody_status, custody_hold_reason = 'VIN/registration discrepancy at intake'
       WHERE id = v_p.id RETURNING * INTO v_p;
      v_event := kayard_psap_event(v_p, 'custody_incident', p_actor_user_id, p_actor_role,
                   jsonb_build_object('reason', 'VIN/registration discrepancy at intake', 'location_id', v_loc), p_idem);
      RETURN jsonb_build_object('proposal_id', v_p.id, 'accepted', false, 'outcome', 'discrepancy_hold', 'event_id', v_event, 'custody_status', v_p.custody_status);
    END IF;
    UPDATE private_seller_auction_proposals
       SET custody_status = 'in_custody', custody_received_at = now(), custody_received_by = p_actor_user_id, custody_vin_confirmed = true,
           custody_intake_evidence = jsonb_build_object('vin_confirmed', true, 'registration_confirmed', true, 'location_id', v_loc,
                                                        'condition_evidence', p_payload->'condition_evidence', 'notes', p_payload->>'notes')
     WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'custody_refused' THEN
    IF p_actor_role <> 'provider' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.assigned_provider_id IS NULL OR NOT (v_p.assigned_provider_id = ANY (v_ids)) THEN RAISE EXCEPTION 'NOT_ASSIGNED_CUSTODY_PARTNER' USING ERRCODE = '42501'; END IF;
    IF v_p.custody_status NOT IN ('handover_scheduled','received') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    v_reason := NULLIF(btrim(COALESCE(p_payload->>'reason','')), '');
    IF v_reason IS NULL THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
    UPDATE private_seller_auction_proposals SET custody_status = 'refused', custody_hold_reason = v_reason WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'custody_incident' THEN
    IF p_actor_role = 'provider' THEN
      IF v_p.assigned_provider_id IS NULL OR NOT (v_p.assigned_provider_id = ANY (v_ids)) THEN RAISE EXCEPTION 'NOT_ASSIGNED_CUSTODY_PARTNER' USING ERRCODE = '42501'; END IF;
    ELSIF p_actor_role <> 'admin' THEN
      RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501';
    END IF;
    IF v_p.custody_status IN ('released','incident_hold') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    v_reason := NULLIF(btrim(COALESCE(p_payload->>'reason','')), '');
    IF v_reason IS NULL THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
    UPDATE private_seller_auction_proposals SET custody_status = 'incident_hold', custody_status_before_hold = v_p.custody_status, custody_hold_reason = v_reason WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'custody_hold_released' THEN
    IF p_actor_role <> 'admin' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.custody_status <> 'incident_hold' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    v_reason := NULLIF(btrim(COALESCE(p_payload->>'reason','')), '');
    IF v_reason IS NULL THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
    -- lifting a hold never restores an approval: the case returns to review
    UPDATE private_seller_auction_proposals
       SET custody_status = CASE WHEN custody_status_before_hold = 'in_custody' THEN 'in_custody' ELSE 'handover_scheduled' END,
           custody_hold_reason = NULL, proposal_status = CASE WHEN proposal_status = 'approved' THEN 'under_review' ELSE proposal_status END,
           evidence_version = evidence_version + 1
     WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'admin_decision' THEN
    IF p_actor_role <> 'admin' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    v_decision := p_payload->>'decision';
    IF v_decision NOT IN ('approve','reject','request_changes') THEN RAISE EXCEPTION 'INVALID_DECISION'; END IF;
    IF v_p.proposal_status NOT IN ('submitted','under_review') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    v_reason := NULLIF(btrim(COALESCE(p_payload->>'reason','')), '');
    IF v_decision <> 'approve' AND v_reason IS NULL THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
    IF v_decision = 'approve' THEN
      IF v_p.verification_status <> 'passed' THEN RAISE EXCEPTION 'VERIFICATION_NOT_PASSED' USING ERRCODE = 'P0001'; END IF;
      IF v_p.custody_status <> 'in_custody' THEN RAISE EXCEPTION 'CUSTODY_NOT_CONFIRMED' USING ERRCODE = 'P0001'; END IF;
      IF v_p.authority_verified_at IS NULL THEN RAISE EXCEPTION 'SELLER_AUTHORITY_NOT_VERIFIED' USING ERRCODE = 'P0001'; END IF;
      IF v_p.appeal_status IN ('submitted','under_review') THEN RAISE EXCEPTION 'APPEAL_PENDING' USING ERRCODE = 'P0001'; END IF;
      UPDATE private_seller_auction_proposals
         SET proposal_status = 'approved', admin_decision_by = p_actor_user_id, admin_decision_at = now(), admin_decision_reason = v_reason,
             approved_proposal_version = proposal_version, approved_evidence_version = evidence_version
       WHERE id = v_p.id RETURNING * INTO v_p;
    ELSE
      UPDATE private_seller_auction_proposals
         SET proposal_status = CASE WHEN v_decision = 'reject' THEN 'rejected' ELSE 'changes_requested' END,
             admin_decision_by = p_actor_user_id, admin_decision_at = now(), admin_decision_reason = v_reason,
             approved_proposal_version = NULL, approved_evidence_version = NULL
       WHERE id = v_p.id RETURNING * INTO v_p;
    END IF;

  ELSIF p_event = 'appeal_submitted' THEN
    IF p_actor_role <> 'seller' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF NOT (v_p.proposal_status = 'rejected' OR v_p.verification_status IN ('failed','inconclusive')) THEN RAISE EXCEPTION 'NOTHING_TO_APPEAL' USING ERRCODE = 'P0001'; END IF;
    IF v_p.appeal_status IN ('submitted','under_review') THEN RAISE EXCEPTION 'APPEAL_PENDING' USING ERRCODE = 'P0001'; END IF;
    UPDATE private_seller_auction_proposals SET appeal_status = 'submitted' WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'appeal_decision' THEN
    IF p_actor_role <> 'admin' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.appeal_status NOT IN ('submitted','under_review') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    v_decision := p_payload->>'decision';
    IF v_decision NOT IN ('upheld','overturned') THEN RAISE EXCEPTION 'INVALID_DECISION'; END IF;
    IF NULLIF(btrim(COALESCE(p_payload->>'reason','')), '') IS NULL THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
    -- Overturning an appeal NEVER restores eligibility: it re-opens the case for a (fee-treatment TBD by the owner) reinspection + re-review.
    UPDATE private_seller_auction_proposals
       SET appeal_status = v_decision,
           proposal_status = CASE WHEN v_decision = 'overturned' THEN 'changes_requested' ELSE proposal_status END
     WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'release_authorized' THEN
    IF p_actor_role <> 'admin' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.custody_status NOT IN ('in_custody','incident_hold','received') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    IF v_car.auction_status = 'live' THEN RAISE EXCEPTION 'AUCTION_LIVE_RELEASE_FORBIDDEN' USING ERRCODE = 'P0001'; END IF;
    IF NULLIF(btrim(COALESCE(p_payload->>'reason','')), '') IS NULL THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
    UPDATE private_seller_auction_proposals SET custody_status = 'release_authorized' WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'vehicle_released' THEN
    IF p_actor_role <> 'provider' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.assigned_provider_id IS NULL OR NOT (v_p.assigned_provider_id = ANY (v_ids)) THEN RAISE EXCEPTION 'NOT_ASSIGNED_CUSTODY_PARTNER' USING ERRCODE = '42501'; END IF;
    IF v_p.custody_status <> 'release_authorized' THEN RAISE EXCEPTION 'RELEASE_NOT_AUTHORIZED' USING ERRCODE = 'P0001'; END IF;
    IF NULLIF(btrim(COALESCE(p_payload->>'released_to','')), '') IS NULL THEN RAISE EXCEPTION 'RELEASE_RECIPIENT_REQUIRED'; END IF;
    UPDATE private_seller_auction_proposals SET custody_status = 'released', custody_released_at = now(), custody_released_by = p_actor_user_id WHERE id = v_p.id RETURNING * INTO v_p;

  ELSIF p_event = 'inspection_expired' THEN
    IF p_actor_role <> 'admin' THEN RAISE EXCEPTION 'FORBIDDEN_EVENT_FOR_ROLE' USING ERRCODE = '42501'; END IF;
    IF v_p.verification_status <> 'passed' THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
    UPDATE private_seller_auction_proposals SET verification_status = 'expired', proposal_status = CASE WHEN proposal_status = 'approved' THEN 'under_review' ELSE proposal_status END WHERE id = v_p.id RETURNING * INTO v_p;

  ELSE
    RAISE EXCEPTION 'UNKNOWN_EVENT %', p_event;
  END IF;

  v_event := kayard_psap_event(v_p, p_event, p_actor_user_id, p_actor_role, p_payload, p_idem);
  RETURN jsonb_build_object('proposal_id', v_p.id, 'event_id', v_event, 'accepted', true, 'proposal_status', v_p.proposal_status, 'verification_status', v_p.verification_status,
    'custody_status', v_p.custody_status, 'appeal_status', v_p.appeal_status, 'proposal_version', v_p.proposal_version, 'evidence_version', v_p.evidence_version);
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_psap_apply_event(uuid,text,uuid,text,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_psap_apply_event(uuid,text,uuid,text,jsonb,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_psap_create(uuid,uuid,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_psap_create(uuid,uuid,text)'))) <> '55f30496e49da9a4526a964a4b66f7cf' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_psap_create(uuid,uuid,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_psap_create(p_car_id uuid, p_seller_user_id uuid, p_idem text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_car cars%ROWTYPE; v_owner users%ROWTYPE; v_p private_seller_auction_proposals%ROWTYPE; v_ver int;
BEGIN
  PERFORM set_config('kayard.psap_fn', 'on', true);
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VEHICLE_NOT_FOUND'; END IF;
  IF v_car.dealer_id IS DISTINCT FROM p_seller_user_id THEN RAISE EXCEPTION 'NOT_VEHICLE_OWNER' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_owner FROM users WHERE id = p_seller_user_id;
  IF NOT FOUND OR v_owner.role = 'dealer' THEN RAISE EXCEPTION 'NOT_A_PRIVATE_SELLER'; END IF;
  IF COALESCE(v_owner.is_banned,false) OR v_owner.deactivated_at IS NOT NULL THEN RAISE EXCEPTION 'SELLER_SUSPENDED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_p FROM private_seller_auction_proposals WHERE car_id = p_car_id AND proposal_status NOT IN ('rejected','withdrawn') ORDER BY proposal_version DESC LIMIT 1 FOR UPDATE;
  IF FOUND THEN RETURN jsonb_build_object('proposal_id', v_p.id, 'created', false, 'proposal_version', v_p.proposal_version); END IF;
  SELECT COALESCE(MAX(proposal_version), 0) + 1 INTO v_ver FROM private_seller_auction_proposals WHERE car_id = p_car_id;
  INSERT INTO private_seller_auction_proposals(car_id, seller_user_id, proposal_version) VALUES (p_car_id, p_seller_user_id, v_ver) RETURNING * INTO v_p;
  PERFORM kayard_psap_event(v_p, 'proposal_created', p_seller_user_id, 'seller', '{}'::jsonb, p_idem);
  RETURN jsonb_build_object('proposal_id', v_p.id, 'created', true, 'proposal_version', v_p.proposal_version);
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_psap_create(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_psap_create(uuid,uuid,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_psap_event(private_seller_auction_proposals,text,uuid,text,jsonb,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_psap_event(private_seller_auction_proposals,text,uuid,text,jsonb,text)'))) <> '36f66690c90f11aa61b36cc88d7242fd' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_psap_event(private_seller_auction_proposals,text,uuid,text,jsonb,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_psap_event(p_p private_seller_auction_proposals, p_type text, p_actor uuid, p_role text, p_payload jsonb, p_idem text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid;
BEGIN
  INSERT INTO private_seller_auction_evidence_events(proposal_id, proposal_version, evidence_version, event_type, actor_user_id, actor_role, payload, idempotency_key)
  VALUES (p_p.id, p_p.proposal_version, p_p.evidence_version, p_type, p_actor, p_role, COALESCE(p_payload, '{}'::jsonb), p_idem)
  RETURNING id INTO v_id;
  RETURN v_id;
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_psap_event(private_seller_auction_proposals,text,uuid,text,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_psap_event(private_seller_auction_proposals,text,uuid,text,jsonb,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_psap_guard_writes()') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_psap_guard_writes()'))) <> 'd39581c14dae744ca098db28745ea3f0' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_psap_guard_writes()';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_psap_guard_writes()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  -- The marker is only honoured when the statement runs inside the (definer-owned) transition functions: a session that is itself
  -- anon / authenticated / service_role cannot forge it by calling set_config() itself.
  IF COALESCE(current_setting('kayard.psap_fn', true), '') = 'on'
     AND current_user NOT IN ('anon', 'authenticated', 'service_role', 'authenticator') THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Direct writes to % are not permitted; use the transition functions', TG_TABLE_NAME USING ERRCODE = '42501';
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_psap_guard_writes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_psap_guard_writes() TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_psap_partner_in_good_standing(uuid,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_psap_partner_in_good_standing(uuid,text)'))) <> '0b7c5f61271135869884ecc91faa9ce8' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_psap_partner_in_good_standing(uuid,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_psap_partner_in_good_standing(p_provider_id uuid, p_kind text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_kind = 'garage' THEN
    RETURN EXISTS (SELECT 1 FROM inspection_providers ip
                    WHERE ip.id = p_provider_id AND ip.status = 'active' AND ip.verification_status = 'verified');
  ELSIF p_kind = 'dealer' THEN
    RETURN EXISTS (SELECT 1 FROM users u
                    WHERE u.id = p_provider_id AND u.role = 'dealer' AND COALESCE(u.is_banned, false) = false AND u.deactivated_at IS NULL);
  END IF;
  RETURN false;
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_psap_partner_in_good_standing(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_psap_partner_in_good_standing(uuid,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_psap_provider_ids(uuid)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_psap_provider_ids(uuid)'))) <> 'fe670a77d64d191f4b14f5b54aa4495b' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_psap_provider_ids(uuid)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_psap_provider_ids(p_user uuid)
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(array_agg(DISTINCT x), '{}'::uuid[]) FROM (
    SELECT ip.id AS x FROM inspection_providers ip WHERE ip.user_id = p_user
    UNION
    SELECT s.provider_id FROM inspection_staff s
      WHERE s.user_id = p_user AND s.affiliation_status = 'confirmed' AND COALESCE(s.is_active, true)
    UNION
    SELECT u.id FROM users u WHERE u.id = p_user AND u.role = 'dealer'
  ) t WHERE p_user IS NOT NULL;
$function$;

REVOKE ALL ON FUNCTION public.kayard_psap_provider_ids(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_psap_provider_ids(uuid) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_psap_touch_updated_at()') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_psap_touch_updated_at()'))) <> '3eb72d2632fc1926f1a51a46b25f838f' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_psap_touch_updated_at()';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_psap_touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN NEW.updated_at := now(); RETURN NEW; END; $function$;

REVOKE ALL ON FUNCTION public.kayard_psap_touch_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_psap_touch_updated_at() TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_reaward_auction_outcome_atomic(uuid,uuid,uuid,uuid,timestamp with time zone)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_reaward_auction_outcome_atomic(uuid,uuid,uuid,uuid,timestamp with time zone)'))) <> '4db31ce591ffa4ccdb014c689b4d05b7' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_reaward_auction_outcome_atomic(uuid,uuid,uuid,uuid,timestamp with time zone)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_reaward_auction_outcome_atomic(p_outcome_id uuid, p_candidate_bid_id uuid, p_actor_id uuid, p_expected_previous_winner_id uuid, p_payment_due_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_outcome public.auction_outcomes%ROWTYPE;
  v_bid public.bids%ROWTYPE;
  v_registration public.auction_registrations%ROWTYPE;
  v_user public.users%ROWTYPE;
  v_car public.cars%ROWTYPE;
  v_setup public.auction_setups%ROWTYPE;
  v_policy JSONB := '{}'::jsonb;
  v_credit_enabled BOOLEAN := TRUE;
  v_deadline_hours NUMERIC;
  v_min_deadline NUMERIC := 1;
  v_max_deadline NUMERIC := 168;
  v_reserve_mode TEXT;
  v_reserve_price NUMERIC := 0;
  v_user_json JSONB;
  v_commitment_hold public.auction_security_holds%ROWTYPE;
  v_commitment NUMERIC := 0;
  v_due NUMERIC := 0;
BEGIN
  IF p_payment_due_at IS NULL OR p_payment_due_at <= now() THEN
    RAISE EXCEPTION 'Re-award payment deadline must be in the future';
  END IF;

  SELECT * INTO v_outcome FROM public.auction_outcomes WHERE id = p_outcome_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction outcome not found'; END IF;
  IF v_outcome.status <> 'reaward_pending'
     OR v_outcome.reaward_enabled IS DISTINCT FROM TRUE
     OR v_outcome.winner_user_id IS DISTINCT FROM p_expected_previous_winner_id THEN
    RAISE EXCEPTION 'Auction is not awaiting re-award or winner has changed';
  END IF;
  IF v_outcome.organizer_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'Only the auction organizer may re-award this outcome';
  END IF;

  SELECT * INTO v_car FROM public.cars WHERE id = v_outcome.car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction vehicle not found'; END IF;
  SELECT * INTO v_setup FROM public.auction_setups WHERE car_id = v_outcome.car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction setup not found'; END IF;

  SELECT * INTO v_bid FROM public.bids WHERE id = p_candidate_bid_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidate bid not found'; END IF;
  IF v_bid.car_id IS DISTINCT FROM v_outcome.car_id
     OR v_bid.status <> 'lost'
     OR v_bid.user_id IS NULL
     OR v_bid.user_id = p_expected_previous_winner_id
     OR COALESCE(v_bid.amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Candidate bid is no longer eligible for re-award';
  END IF;

  v_reserve_mode := COALESCE(to_jsonb(v_car)->>'reserve_mode', 'none');
  v_reserve_price := COALESCE(NULLIF(to_jsonb(v_car)->>'reserve_price','')::numeric, 0);
  IF v_reserve_mode = 'hard' AND v_reserve_price > 0 AND v_bid.amount < v_reserve_price THEN
    RAISE EXCEPTION 'Candidate bid does not meet the hard reserve';
  END IF;

  SELECT * INTO v_registration FROM public.auction_registrations
   WHERE auction_id = v_outcome.car_id AND bidder_id = v_bid.user_id
   FOR UPDATE;
  IF NOT FOUND OR v_registration.status <> 'active'
     OR v_registration.eligibility_status <> 'eligible'
     OR (v_registration.commitment_required AND v_registration.commitment_status <> 'satisfied')
     OR (NOT v_registration.commitment_required AND v_registration.commitment_status NOT IN ('not_required','satisfied')) THEN
    RAISE EXCEPTION 'Candidate bidder is not currently authorized';
  END IF;

  SELECT * INTO v_user FROM public.users WHERE id = v_bid.user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidate bidder account not found'; END IF;
  v_user_json := to_jsonb(v_user);
  IF COALESCE((v_user_json->>'is_banned')::boolean, FALSE)
     OR COALESCE((v_user_json->>'isBanned')::boolean, FALSE)
     OR lower(COALESCE(v_user_json->>'status','')) IN ('banned','suspended','rejected','deactivated','deleted')
     OR NULLIF(v_user_json->>'deactivated_at','') IS NOT NULL
     OR NULLIF(v_user_json->>'deleted_at','') IS NOT NULL THEN
    RAISE EXCEPTION 'Candidate bidder account is not active';
  END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_policy FROM public.auction_platform_policies WHERE id = 1;
  v_min_deadline := COALESCE(NULLIF(v_policy->>'minPaymentDeadlineHours','')::numeric, 1);
  v_max_deadline := COALESCE(NULLIF(v_policy->>'maxPaymentDeadlineHours','')::numeric, 168);
  v_deadline_hours := EXTRACT(EPOCH FROM (p_payment_due_at - now())) / 3600;
  IF v_deadline_hours < v_min_deadline OR v_deadline_hours > v_max_deadline THEN
    RAISE EXCEPTION 'Re-award payment deadline is outside the current platform policy';
  END IF;
  v_credit_enabled :=
    COALESCE((v_policy->>'commitmentCreditTowardWinningPayment')::boolean, TRUE)
    AND COALESCE((v_setup.config#>>'{commitment,creditTowardWinningPayment}')::boolean, TRUE);

  -- Only an unreimbursed commitment may be credited. A retained loser hold
  -- (refund policy disabled) can become this re-awarded winner's credit now;
  -- refund_pending/refunded holds are never eligible.
  IF v_credit_enabled THEN
    SELECT * INTO v_commitment_hold
      FROM public.auction_security_holds
     WHERE auction_id = v_outcome.car_id AND bidder_id = v_bid.user_id
       AND hold_type = 'commitment'
       AND (status = 'applied' AND applied_outcome_id = v_outcome.id
            OR status = 'held')
     ORDER BY updated_at DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      IF COALESCE(v_commitment_hold.amount, 0) > COALESCE(v_bid.amount, 0) THEN
        UPDATE public.auction_security_holds
           SET status = 'refund_pending', applied_outcome_id = v_outcome.id,
               policy_snapshot = COALESCE(policy_snapshot, '{}'::jsonb)
                 || jsonb_build_object('commitmentCreditEnabled', TRUE, 'creditRejectedReason', 'commitment_exceeds_winning_bid'),
               updated_at = now()
         WHERE id = v_commitment_hold.id;
      ELSE
        v_commitment := COALESCE(v_commitment_hold.amount, 0);
      END IF;
      IF v_commitment_hold.status = 'held' AND v_commitment > 0 THEN
        UPDATE public.auction_security_holds
           SET status = 'applied', applied_outcome_id = v_outcome.id,
               applied_amount = v_commitment,
               policy_snapshot = COALESCE(policy_snapshot, '{}'::jsonb)
                 || jsonb_build_object('commitmentCreditEnabled', TRUE, 'appliedOnReaward', TRUE),
               updated_at = now()
         WHERE id = v_commitment_hold.id;
        IF COALESCE(v_commitment_hold.custody, 'kayard') <> 'dealer' AND v_commitment > 0 THEN
          PERFORM public.kayard_post_ledger_entry_atomic(
            'auction-commitment-apply:' || v_commitment_hold.id::text,
            v_bid.user_id, v_commitment, 'KES',
            'auction_commitment_applied',
            CASE WHEN v_outcome.settlement_mode = 'escrow' THEN 'escrow_payable' ELSE 'seller_payable' END,
            'Auction bidder commitment credited toward re-awarded winning settlement',
            jsonb_build_object('hold_id', v_commitment_hold.id, 'outcome_id', v_outcome.id, 'reaward', TRUE),
            '2100',
            CASE WHEN v_outcome.settlement_mode = 'escrow' THEN '2000' ELSE '5000' END
          );
        END IF;
      END IF;
    END IF;
  ELSIF NOT v_credit_enabled THEN
    -- Keep a policy-retained commitment attached to this outcome as collateral,
    -- but do not treat it as payment credit.
    UPDATE public.auction_security_holds
       SET applied_outcome_id = v_outcome.id,
           policy_snapshot = COALESCE(policy_snapshot, '{}'::jsonb)
             || jsonb_build_object('commitmentCreditEnabled', FALSE, 'retainedOnReaward', TRUE),
           updated_at = now()
     WHERE auction_id = v_outcome.car_id AND bidder_id = v_bid.user_id
       AND hold_type = 'commitment' AND status = 'held';
  END IF;
  v_due := GREATEST(COALESCE(v_bid.amount, 0) - v_commitment, 0);

  UPDATE public.bids SET status = 'won' WHERE id = v_bid.id AND status = 'lost';
  IF NOT FOUND THEN RAISE EXCEPTION 'Candidate bid was concurrently claimed'; END IF;

  UPDATE public.auction_outcomes
     SET status = 'payment_due',
         winner_user_id = v_bid.user_id,
         winning_bid_id = v_bid.id,
         winning_amount = v_bid.amount,
         payment_status = 'pending',
         payment_id = NULL,
         payment_receipt = NULL,
         commitment_applied_amount = v_commitment,
         payment_due_amount = v_due,
         security_reconciliation_status = 'reconciled',
         security_reconciled_at = now(),
         payment_due_at = p_payment_due_at,
         paid_at = NULL,
         defaulted_at = NULL,
         defaulted_by = NULL,
         reaward_count = COALESCE(reaward_count, 0) + 1,
         collection_status = 'pending_payment',
         transfer_status = 'pending_payment',
         completed_at = NULL,
         updated_at = now()
   WHERE id = v_outcome.id;

  RETURN jsonb_build_object('outcome',
    (SELECT to_jsonb(o) FROM public.auction_outcomes o WHERE o.id = v_outcome.id),
    'candidate_bid_id', v_bid.id, 'winner_user_id', v_bid.user_id,
    'payment_due_amount', v_due, 'commitment_applied_amount', v_commitment);
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_reaward_auction_outcome_atomic(uuid,uuid,uuid,uuid,timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_reaward_auction_outcome_atomic(uuid,uuid,uuid,uuid,timestamp with time zone) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_reconcile_auction_security_holds_atomic(uuid,uuid,uuid)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_reconcile_auction_security_holds_atomic(uuid,uuid,uuid)'))) <> '6ff05409abd4efaaeb2d0f56d798e997' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_reconcile_auction_security_holds_atomic(uuid,uuid,uuid)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_reconcile_auction_security_holds_atomic(p_auction_id uuid, p_outcome_id uuid, p_winner_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_hold public.auction_security_holds%ROWTYPE;
  v_outcome public.auction_outcomes%ROWTYPE;
  v_policy JSONB := '{}'::jsonb;
  v_setup JSONB := '{}'::jsonb;
  v_credit_enabled BOOLEAN := TRUE;
  v_refund_non_winners BOOLEAN := TRUE;
  v_refund_count INTEGER := 0;
  v_applied_count INTEGER := 0;
  v_retained_count INTEGER := 0;
BEGIN
  SELECT * INTO v_outcome
    FROM public.auction_outcomes
   WHERE id = p_outcome_id
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction outcome not found'; END IF;
  IF v_outcome.car_id IS DISTINCT FROM p_auction_id THEN
    RAISE EXCEPTION 'Auction outcome does not belong to auction';
  END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_policy
    FROM public.auction_platform_policies WHERE id = 1;
  SELECT COALESCE(config, '{}'::jsonb) INTO v_setup
    FROM public.auction_setups WHERE car_id = p_auction_id;
  v_credit_enabled :=
    COALESCE((v_policy->>'commitmentCreditTowardWinningPayment')::boolean, TRUE)
    AND COALESCE((v_setup#>>'{commitment,creditTowardWinningPayment}')::boolean, TRUE);
  v_refund_non_winners :=
    COALESCE((v_policy->>'nonWinnerCommitmentRefundRequired')::boolean, TRUE);

  FOR v_hold IN
    SELECT * FROM public.auction_security_holds
     WHERE auction_id = p_auction_id
       AND status = 'held'
       AND applied_outcome_id IS NULL
     ORDER BY created_at, id
     FOR UPDATE
  LOOP
    IF p_winner_user_id IS NOT NULL
       AND v_hold.bidder_id = p_winner_user_id
       AND v_hold.hold_type = 'commitment'
       AND v_credit_enabled
       AND v_hold.amount <= v_outcome.winning_amount THEN
      UPDATE public.auction_security_holds
         SET status = 'applied',
             applied_outcome_id = p_outcome_id,
             applied_amount = amount,
             policy_snapshot = COALESCE(policy_snapshot, '{}'::jsonb)
               || jsonb_build_object('commitmentCreditEnabled', TRUE,
                                     'platformPolicyAtReconciliation', v_policy),
             updated_at = now()
       WHERE id = v_hold.id;

      IF COALESCE(v_hold.custody, 'kayard') <> 'dealer' THEN
        PERFORM public.kayard_post_ledger_entry_atomic(
          'auction-commitment-apply:' || v_hold.id::text,
          v_hold.bidder_id, v_hold.amount, 'KES',
          'auction_commitment_applied',
          CASE WHEN v_outcome.settlement_mode = 'escrow' THEN 'escrow_payable' ELSE 'seller_payable' END,
          'Auction bidder commitment credited toward winning settlement',
          jsonb_build_object('hold_id', v_hold.id, 'outcome_id', p_outcome_id),
          '2100',
          CASE WHEN v_outcome.settlement_mode = 'escrow' THEN '2000' ELSE '5000' END
        );
      END IF;
      v_applied_count := v_applied_count + 1;
    ELSIF p_winner_user_id IS NOT NULL
       AND v_hold.bidder_id = p_winner_user_id
       AND v_hold.hold_type = 'commitment' THEN
      -- Credit disabled: preserve the buyer liability for refund, never post it
      -- to seller/escrow payable.
      UPDATE public.auction_security_holds
         SET status = 'refund_pending', applied_outcome_id = p_outcome_id,
             policy_snapshot = COALESCE(policy_snapshot, '{}'::jsonb)
               || jsonb_build_object('commitmentCreditEnabled', FALSE,
                                     'platformPolicyAtReconciliation', v_policy),
             updated_at = now()
       WHERE id = v_hold.id;
      v_refund_count := v_refund_count + 1;
    ELSIF v_hold.hold_type <> 'commitment' OR v_refund_non_winners THEN
      -- High-value security deposits remain refundable regardless of the
      -- commitment-specific loser-refund policy.
      UPDATE public.auction_security_holds
         SET status = 'refund_pending', applied_outcome_id = p_outcome_id,
             policy_snapshot = COALESCE(policy_snapshot, '{}'::jsonb)
               || jsonb_build_object('nonWinnerRefundRequired', TRUE,
                                     'platformPolicyAtReconciliation', v_policy),
             updated_at = now()
       WHERE id = v_hold.id;
      v_refund_count := v_refund_count + 1;
    ELSE
      -- Policy explicitly does not require automatic loser refunds. Retain
      -- the hold as a liability and mark the outcome it was evaluated against
      -- so retries/re-awards cannot silently allocate it a second time.
      UPDATE public.auction_security_holds
         SET applied_outcome_id = p_outcome_id,
             policy_snapshot = COALESCE(policy_snapshot, '{}'::jsonb)
               || jsonb_build_object('nonWinnerRefundRequired', FALSE,
                                     'platformPolicyAtReconciliation', v_policy),
             updated_at = now()
       WHERE id = v_hold.id;
      v_retained_count := v_retained_count + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'auction_id', p_auction_id, 'outcome_id', p_outcome_id,
    'applied_count', v_applied_count,
    'refund_pending_count', v_refund_count,
    'retained_liability_count', v_retained_count,
    'commitment_credit_enabled', v_credit_enabled,
    'non_winner_refund_required', v_refund_non_winners
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_reconcile_auction_security_holds_atomic(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_reconcile_auction_security_holds_atomic(uuid,uuid,uuid) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_record_auction_visit(uuid,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_record_auction_visit(uuid,text)'))) <> '5df40371ad39a999a0a1c3835fd5bbba' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_record_auction_visit(uuid,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_record_auction_visit(p_auction_id uuid, p_visitor_hash text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  INSERT INTO auction_daily_visits(auction_id, day, visitor_hash) VALUES (p_auction_id, (now() AT TIME ZONE 'Africa/Nairobi')::date, p_visitor_hash)
  ON CONFLICT (auction_id, day, visitor_hash) DO UPDATE SET hits = auction_daily_visits.hits + 1;
$function$;

REVOKE ALL ON FUNCTION public.kayard_record_auction_visit(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_record_auction_visit(uuid,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_record_auction_watch_peak(uuid,integer)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_record_auction_watch_peak(uuid,integer)'))) <> 'd28a3f51ac8d8a66d147c745862950e3' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_record_auction_watch_peak(uuid,integer)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_record_auction_watch_peak(p_auction_id uuid, p_watchers integer)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  INSERT INTO auction_watch_peaks(auction_id, peak_watchers) VALUES (p_auction_id, p_watchers)
  ON CONFLICT (auction_id) DO UPDATE SET peak_watchers = EXCLUDED.peak_watchers, peak_at = now()
  WHERE EXCLUDED.peak_watchers > auction_watch_peaks.peak_watchers;
$function$;

REVOKE ALL ON FUNCTION public.kayard_record_auction_watch_peak(uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_record_auction_watch_peak(uuid,integer) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_settle_auction_security_hold_atomic(text,boolean,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_settle_auction_security_hold_atomic(text,boolean,text)'))) <> '601bdca923d93e722de11dace0f5c55c' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_settle_auction_security_hold_atomic(text,boolean,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_settle_auction_security_hold_atomic(p_checkout_request_id text, p_success boolean, p_receipt text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_hold public.auction_security_holds%ROWTYPE;
  v_ledger JSONB;
  v_policy JSONB := '{}'::jsonb;
BEGIN
  SELECT * INTO v_hold
    FROM public.auction_security_holds
   WHERE checkout_request_id = p_checkout_request_id
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction security hold not found'; END IF;

  IF v_hold.status IN ('held','applied','refund_pending','refunded','forfeited') THEN
    RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id,
      'bidder_id', v_hold.bidder_id, 'hold_type', v_hold.hold_type,
      'amount', v_hold.amount, 'status', v_hold.status,
      'already_settled', TRUE, 'receipt', v_hold.mpesa_receipt);
  END IF;

  IF NOT p_success THEN
    UPDATE public.auction_security_holds
       SET status = 'failed', mpesa_receipt = NULL, updated_at = now()
     WHERE id = v_hold.id;
    IF v_hold.registration_id IS NOT NULL AND v_hold.hold_type = 'commitment' THEN
      UPDATE public.auction_registrations
         SET commitment_status = 'failed', status = 'pending_commitment',
             updated_at = now()
       WHERE id = v_hold.registration_id
         AND status NOT IN ('suspended','withdrawn','disqualified','expired');
    END IF;
    RETURN jsonb_build_object('hold_id', v_hold.id, 'status', 'failed', 'already_settled', FALSE);
  END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_policy
    FROM public.auction_platform_policies WHERE id = 1;
  UPDATE public.auction_security_holds
     SET status = 'held', mpesa_receipt = p_receipt,
         ledger_reference = COALESCE(ledger_reference, 'auction-security:' || id::text),
         policy_snapshot = COALESCE(policy_snapshot, '{}'::jsonb)
           || jsonb_build_object('platformPolicyAtReceipt', v_policy),
         updated_at = now()
   WHERE id = v_hold.id;

  IF COALESCE(v_hold.custody, 'kayard') <> 'dealer' THEN
    SELECT public.kayard_post_ledger_entry_atomic(
      'auction-security:' || v_hold.id::text, v_hold.bidder_id, v_hold.amount,
      'KES',
      CASE WHEN v_hold.hold_type = 'commitment' THEN 'auction_commitment' ELSE 'auction_high_value_deposit' END,
      'buyer_security',
      CASE WHEN v_hold.hold_type = 'commitment' THEN 'Auction bidder commitment received'
           ELSE 'Auction high-value security deposit received' END,
      jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id,
                         'hold_type', v_hold.hold_type, 'receipt', p_receipt),
      '1000', '2100'
    ) INTO v_ledger;
  END IF;

  IF v_hold.hold_type = 'commitment' AND v_hold.registration_id IS NOT NULL THEN
    UPDATE public.auction_registrations
       SET commitment_status = 'satisfied',
           commitment_receipt = p_receipt,
           status = CASE WHEN status IN ('suspended','withdrawn','disqualified','expired')
                         THEN status ELSE 'pending_eligibility' END,
           eligibility_status = CASE WHEN status IN ('suspended','withdrawn','disqualified','expired')
                                     THEN eligibility_status ELSE 'pending' END,
           updated_at = now()
     WHERE id = v_hold.registration_id;
    INSERT INTO public.auction_registration_events(registration_id, event_type, actor_id, metadata)
    VALUES (v_hold.registration_id, 'commitment_payment_confirmed_eligibility_pending',
      v_hold.bidder_id, jsonb_build_object('holdId', v_hold.id, 'receipt', p_receipt));
  END IF;

  RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id,
    'bidder_id', v_hold.bidder_id, 'hold_type', v_hold.hold_type,
    'amount', v_hold.amount, 'status', 'held', 'already_settled', FALSE, 'ledger', v_ledger);
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_settle_auction_security_hold_atomic(text,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_settle_auction_security_hold_atomic(text,boolean,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_settle_auction_winner_payment_atomic(uuid,uuid,uuid,numeric,numeric,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_settle_auction_winner_payment_atomic(uuid,uuid,uuid,numeric,numeric,text)'))) <> '953b9b28e31a3db73d16c0e6d510438d' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_settle_auction_winner_payment_atomic(uuid,uuid,uuid,numeric,numeric,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_settle_auction_winner_payment_atomic(p_outcome_id uuid, p_payment_id uuid, p_winner_user_id uuid, p_expected_amount numeric, p_actual_amount numeric, p_receipt text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_outcome auction_outcomes%ROWTYPE;
  v_now TIMESTAMPTZ := now();
BEGIN
  SELECT * INTO v_outcome FROM public.auction_outcomes WHERE id = p_outcome_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction outcome not found'; END IF;

  -- Replay-safe: a retried webhook delivery for a payment already recorded
  -- against this outcome is a no-op, not an error.
  IF v_outcome.payment_status = 'paid' AND v_outcome.payment_id = p_payment_id THEN
    RETURN jsonb_build_object('id', v_outcome.id, 'status', v_outcome.status, 'idempotent', true);
  END IF;

  IF v_outcome.status <> 'payment_due' THEN
    RAISE EXCEPTION 'Auction is not awaiting winner payment (current status: %)', v_outcome.status;
  END IF;
  IF v_outcome.winner_user_id IS DISTINCT FROM p_winner_user_id THEN
    RAISE EXCEPTION 'Winner payment does not belong to the auction winner';
  END IF;
  IF ROUND(p_actual_amount, 2) <> ROUND(p_expected_amount, 2) THEN
    RAISE EXCEPTION 'Winner payment amount does not match the authoritative auction payment due';
  END IF;

  UPDATE public.auction_outcomes SET
    status = CASE WHEN settlement_mode = 'escrow' THEN 'escrow_pending_funding' ELSE 'payment_received' END,
    payment_status = 'paid',
    payment_id = p_payment_id,
    payment_receipt = p_receipt,
    paid_at = v_now,
    collection_status = 'ready_for_collection',
    transfer_status = 'pending_collection',
    updated_at = v_now
  WHERE id = v_outcome.id;

  RETURN jsonb_build_object(
    'id', v_outcome.id,
    'settlementMode', v_outcome.settlement_mode,
    'carId', v_outcome.car_id,
    'idempotent', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_settle_auction_winner_payment_atomic(uuid,uuid,uuid,numeric,numeric,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_settle_auction_winner_payment_atomic(uuid,uuid,uuid,numeric,numeric,text) TO service_role;

CREATE OR REPLACE FUNCTION public.kayard_settle_bid_payment_atomic(p_payment_id uuid, p_receipt text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_payment payments%ROWTYPE;
  v_bid bids%ROWTYPE;
  v_car cars%ROWTYPE;
  v_setup JSONB := '{}'::jsonb;
  v_fee NUMERIC := 1;
  v_applied BOOLEAN := false;
  v_ledger JSONB;
  v_gate JSONB;
BEGIN
  SELECT * INTO v_payment FROM payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;
  IF v_payment.type <> 'bid' THEN RAISE EXCEPTION 'Payment is not a bid payment'; END IF;

  SELECT COALESCE(config, '{}'::jsonb) INTO v_setup FROM auction_setups WHERE car_id = v_payment.car_id AND publication_status = 'published' LIMIT 1;
  SELECT COALESCE((SELECT config->>'bidConfirmationFeeKes' FROM auction_platform_policies WHERE id = 1)::numeric, 1) INTO v_fee;
  IF v_fee <= 0 THEN v_fee := 1; END IF;
  IF ROUND(v_payment.amount, 2) <> ROUND(v_fee, 2) THEN
    RAISE EXCEPTION 'Invalid auction bid confirmation fee: expected %, received %', v_fee, v_payment.amount;
  END IF;

  SELECT * INTO v_bid FROM bids
   WHERE checkout_request_id = v_payment.checkout_request_id AND car_id = v_payment.car_id AND user_id = v_payment.user_id
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bid not found for payment'; END IF;

  SELECT * INTO v_car FROM cars WHERE id = v_bid.car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found for bid'; END IF;

  UPDATE payments SET status = 'success', mpesa_receipt = p_receipt, paid_at = COALESCE(paid_at, now()), processed = true, updated_at = now() WHERE id = v_payment.id;

  IF v_bid.status <> 'paid' THEN UPDATE bids SET status = 'paid' WHERE id = v_bid.id; END IF;

  v_gate := kayard_private_seller_gate(v_car.id, true);

  IF v_car.auction_status = 'live'
     AND (v_car.auction_end IS NULL OR v_car.auction_end > now())
     AND v_bid.amount > COALESCE(v_car.current_bid, 0)
     AND (v_gate->>'eligible')::boolean THEN
    UPDATE cars SET current_bid = v_bid.amount, highest_bidder_id = v_bid.user_id, bids_count = COALESCE(v_car.bids_count, 0) + 1, updated_at = now() WHERE id = v_car.id;
    v_applied := true;
  END IF;

  SELECT kayard_post_ledger_entry_atomic(
    'auction-bid-confirmation:' || v_payment.id::text, v_payment.user_id, v_payment.amount, 'KES', 'auction_bid_confirmation', 'platform',
    'Nominal KES auction bid-confirmation charge',
    jsonb_build_object('payment_id', v_payment.id, 'bid_id', v_bid.id, 'auction_id', v_bid.car_id, 'receipt', p_receipt),
    '1000', '4400'
  ) INTO v_ledger;

  RETURN jsonb_build_object('payment_id', v_payment.id, 'bid_id', v_bid.id, 'car_id', v_bid.car_id, 'user_id', v_bid.user_id, 'amount', v_bid.amount,
    'confirmation_fee', v_payment.amount, 'applied_to_market', v_applied, 'ledger', v_ledger,
    'not_applied_reason', CASE WHEN v_applied THEN NULL WHEN NOT (v_gate->>'eligible')::boolean THEN 'private_seller_not_eligible' ELSE 'not_live_or_not_highest' END);
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_settle_bid_payment_atomic(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_settle_bid_payment_atomic(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.kayard_start_auction_atomic(p_car_id uuid, p_duration_ms bigint, p_starting_bid numeric, p_reserve_price numeric DEFAULT NULL::numeric, p_reserve_mode text DEFAULT 'none'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_car cars%ROWTYPE;
  v_end TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  -- Stage 5F.10: no start path (admin, dealer, canonical service) can bypass the private-seller gate.
  PERFORM kayard_private_seller_assert_eligible(p_car_id);

  IF v_car.auction_status = 'live' THEN RAISE EXCEPTION 'Auction already live'; END IF;
  IF v_car.auction_status = 'ended' THEN RAISE EXCEPTION 'Ended auctions cannot be restarted'; END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = v_car.dealer_id AND role = 'dealer') THEN
    IF p_duration_ms IS NULL OR p_duration_ms < 900000 THEN RAISE EXCEPTION 'Minimum dealer auction duration is 15 minutes'; END IF;
  ELSE
    IF p_duration_ms IS NULL OR p_duration_ms < 86400000 THEN RAISE EXCEPTION 'Minimum auction duration is 24 hours'; END IF;
  END IF;
  IF p_starting_bid IS NULL OR p_starting_bid < 1000 THEN RAISE EXCEPTION 'Starting bid must be at least KES 1,000'; END IF;
  IF p_reserve_price IS NOT NULL AND p_reserve_price < p_starting_bid THEN RAISE EXCEPTION 'Reserve price must be >= starting bid'; END IF;
  IF p_reserve_mode NOT IN ('none','soft','hard') THEN RAISE EXCEPTION 'Invalid reserve mode'; END IF;

  v_end := now() + (p_duration_ms::double precision * interval '1 millisecond');

  UPDATE cars
     SET auction_status = 'live', allow_bid = true, starting_bid = p_starting_bid, current_bid = p_starting_bid, highest_bidder_id = NULL,
         auction_start_time = now(), auction_end = v_end, reserve_price = p_reserve_price, reserve_mode = p_reserve_mode,
         extension_count = 0, winner = NULL, sold = false, updated_at = now()
   WHERE id = p_car_id;

  RETURN jsonb_build_object('car_id', p_car_id, 'starting_bid', p_starting_bid, 'reserve_price', p_reserve_price, 'reserve_mode', p_reserve_mode,
    'auction_start_time', (SELECT auction_start_time FROM cars WHERE id = p_car_id), 'auction_end', v_end, 'extension_count', 0);
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_start_auction_atomic(uuid,bigint,numeric,numeric,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_start_auction_atomic(uuid,bigint,numeric,numeric,text) TO service_role;

CREATE OR REPLACE FUNCTION public.kayard_start_scheduled_auction_atomic(p_car_id uuid, p_scheduled_end_at timestamp with time zone, p_starting_bid numeric, p_reserve_price numeric DEFAULT NULL::numeric, p_reserve_mode text DEFAULT 'none'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_car cars%ROWTYPE;
  v_setup JSONB;
  v_start TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_minimum INTERVAL;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  -- Stage 5F.10: eligibility is re-evaluated at activation time, not trusted from the moment the job was scheduled.
  PERFORM kayard_private_seller_assert_eligible(p_car_id);

  IF v_car.auction_status = 'live' THEN RAISE EXCEPTION 'Auction already live'; END IF;
  IF v_car.auction_status = 'ended' THEN RAISE EXCEPTION 'Ended auctions cannot be restarted'; END IF;
  SELECT config INTO v_setup FROM auction_setups WHERE car_id = p_car_id AND publication_status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction setup must be published'; END IF;
  v_start := (v_setup->>'startsAt')::timestamptz;
  v_end := (v_setup->>'endsAt')::timestamptz;
  v_minimum := CASE WHEN EXISTS (SELECT 1 FROM users WHERE id = v_car.dealer_id AND role = 'dealer')
    THEN interval '15 minutes' ELSE interval '24 hours' END;
  IF v_start IS NULL OR v_end IS NULL OR p_scheduled_end_at IS DISTINCT FROM v_end
    OR v_end - v_start < v_minimum THEN RAISE EXCEPTION 'Invalid published auction duration or end time'; END IF;
  IF now() < v_start THEN RAISE EXCEPTION 'Published auction has not started'; END IF;
  IF p_scheduled_end_at <= now() THEN RAISE EXCEPTION 'Published auction schedule has expired'; END IF;
  IF p_starting_bid IS NULL OR p_starting_bid < 1000 THEN RAISE EXCEPTION 'Starting bid must be at least KES 1,000'; END IF;
  IF p_reserve_price IS NOT NULL AND p_reserve_price < p_starting_bid THEN RAISE EXCEPTION 'Reserve price must be >= starting bid'; END IF;
  IF p_reserve_mode NOT IN ('none','soft','hard') THEN RAISE EXCEPTION 'Invalid reserve mode'; END IF;

  UPDATE cars
     SET auction_status = 'live', allow_bid = true, starting_bid = p_starting_bid, current_bid = p_starting_bid, highest_bidder_id = NULL,
         auction_start_time = now(), auction_end = p_scheduled_end_at, reserve_price = p_reserve_price, reserve_mode = p_reserve_mode,
         extension_count = 0, winner = NULL, sold = false, updated_at = now()
   WHERE id = p_car_id;

  RETURN jsonb_build_object('car_id', p_car_id, 'starting_bid', p_starting_bid, 'reserve_price', p_reserve_price, 'reserve_mode', p_reserve_mode,
    'auction_start_time', (SELECT auction_start_time FROM cars WHERE id = p_car_id), 'auction_end', p_scheduled_end_at, 'extension_count', 0, 'scheduled_start', true);
END;
$function$;

REVOKE ALL ON FUNCTION public.kayard_start_scheduled_auction_atomic(uuid,timestamp with time zone,numeric,numeric,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_start_scheduled_auction_atomic(uuid,timestamp with time zone,numeric,numeric,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_vcc_apply(uuid,text,text,uuid,text,jsonb)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_vcc_apply(uuid,text,text,uuid,text,jsonb)'))) <> '002440b0a44b3014a8b4643f647c03a6' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_vcc_apply(uuid,text,text,uuid,text,jsonb)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_vcc_apply(p_provider_id uuid, p_provider_kind text, p_action text, p_actor_user_id uuid, p_actor_role text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cap vehicle_custody_capabilities%ROWTYPE;
  v_actor users%ROWTYPE;
  v_event text;
  v_ins timestamptz;
  v_prem jsonb;
BEGIN
  PERFORM set_config('kayard.psap_fn', 'on', true);
  p_payload := COALESCE(p_payload, '{}'::jsonb);
  SELECT * INTO v_actor FROM users WHERE id = p_actor_user_id;
  IF NOT FOUND OR COALESCE(v_actor.is_banned,false) OR v_actor.deactivated_at IS NOT NULL THEN RAISE EXCEPTION 'ACTOR_INVALID' USING ERRCODE = '42501'; END IF;
  IF p_provider_kind NOT IN ('garage','dealer') THEN RAISE EXCEPTION 'INVALID_PROVIDER_KIND'; END IF;

  SELECT * INTO v_cap FROM vehicle_custody_capabilities WHERE provider_id = p_provider_id FOR UPDATE;

  IF p_action = 'request' THEN
    -- the provider applies for itself; a request can never create an active capability
    IF p_actor_role <> 'provider' OR NOT (p_provider_id = ANY (kayard_psap_provider_ids(p_actor_user_id))) THEN RAISE EXCEPTION 'NOT_PROVIDER_REPRESENTATIVE' USING ERRCODE = '42501'; END IF;
    IF NOT kayard_psap_partner_in_good_standing(p_provider_id, p_provider_kind) THEN RAISE EXCEPTION 'PROVIDER_NOT_IN_GOOD_STANDING' USING ERRCODE = 'P0001'; END IF;
    IF FOUND THEN
      IF v_cap.capability_status IN ('active','pending') THEN RETURN jsonb_build_object('capability_id', v_cap.id, 'capability_status', v_cap.capability_status, 'created', false); END IF;
      IF v_cap.capability_status = 'revoked' THEN RAISE EXCEPTION 'CAPABILITY_REVOKED_ADMIN_REVIEW_REQUIRED' USING ERRCODE = 'P0001'; END IF;
      RAISE EXCEPTION 'CAPABILITY_SUSPENDED_ADMIN_REVIEW_REQUIRED' USING ERRCODE = 'P0001';
    END IF;
    INSERT INTO vehicle_custody_capabilities(provider_id, provider_kind, capability_status, requested_by) VALUES (p_provider_id, p_provider_kind, 'pending', p_actor_user_id) RETURNING * INTO v_cap;
    v_event := 'requested';
  ELSE
    IF p_actor_role <> 'admin' OR v_actor.role NOT IN ('admin','superadmin') THEN RAISE EXCEPTION 'NOT_AN_ADMIN' USING ERRCODE = '42501'; END IF;
    IF NOT FOUND THEN RAISE EXCEPTION 'CAPABILITY_NOT_FOUND'; END IF;
    IF p_actor_user_id = p_provider_id OR p_actor_user_id = ANY (SELECT user_id FROM inspection_providers WHERE id = p_provider_id) THEN RAISE EXCEPTION 'SELF_APPROVAL_FORBIDDEN' USING ERRCODE = '42501'; END IF;
    IF p_action = 'approve' THEN
      IF v_cap.capability_status NOT IN ('pending','suspended') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
      v_prem := p_payload->'approved_premises';
      IF jsonb_typeof(v_prem) IS DISTINCT FROM 'array' OR jsonb_array_length(v_prem) = 0 THEN RAISE EXCEPTION 'APPROVED_PREMISES_REQUIRED'; END IF;
      IF NULLIF(btrim(COALESCE(p_payload->>'agreement_version','')), '') IS NULL THEN RAISE EXCEPTION 'AGREEMENT_VERSION_REQUIRED'; END IF;
      v_ins := NULLIF(p_payload->>'insurance_expires_at','')::timestamptz;
      IF v_ins IS NULL OR v_ins <= now() THEN RAISE EXCEPTION 'CURRENT_INSURANCE_REQUIRED'; END IF;
      IF NOT kayard_psap_partner_in_good_standing(p_provider_id, v_cap.provider_kind) THEN RAISE EXCEPTION 'PROVIDER_NOT_IN_GOOD_STANDING' USING ERRCODE = 'P0001'; END IF;
      UPDATE vehicle_custody_capabilities SET capability_status = 'active', approved_by = p_actor_user_id, approved_at = now(), approved_premises = v_prem,
             agreement_version = p_payload->>'agreement_version', insurance_expires_at = v_ins, status_reason = NULL WHERE id = v_cap.id RETURNING * INTO v_cap;
      v_event := CASE WHEN p_payload->>'reinstate' = 'true' THEN 'reinstated' ELSE 'approved' END;
    ELSIF p_action IN ('suspend','revoke') THEN
      IF v_cap.capability_status IN ('revoked') OR (p_action = 'suspend' AND v_cap.capability_status = 'suspended') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE = 'P0001'; END IF;
      IF NULLIF(btrim(COALESCE(p_payload->>'reason','')), '') IS NULL THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
      UPDATE vehicle_custody_capabilities SET capability_status = CASE WHEN p_action = 'suspend' THEN 'suspended' ELSE 'revoked' END, status_reason = p_payload->>'reason' WHERE id = v_cap.id RETURNING * INTO v_cap;
      v_event := CASE WHEN p_action = 'suspend' THEN 'suspended' ELSE 'revoked' END;
    ELSE
      RAISE EXCEPTION 'UNKNOWN_ACTION %', p_action;
    END IF;
  END IF;

  INSERT INTO vehicle_custody_capability_events(capability_id, event_type, actor_user_id, actor_role, payload) VALUES (v_cap.id, v_event, p_actor_user_id, p_actor_role, p_payload);
  RETURN jsonb_build_object('capability_id', v_cap.id, 'capability_status', v_cap.capability_status, 'event', v_event, 'created', v_event = 'requested');
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_vcc_apply(uuid,text,text,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_vcc_apply(uuid,text,text,uuid,text,jsonb) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_wallet_request_withdrawal_atomic(uuid,numeric,text,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_wallet_request_withdrawal_atomic(uuid,numeric,text,text)'))) <> '25ee84b3b0037dde6dfa7a1cddc607b0' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_wallet_request_withdrawal_atomic(uuid,numeric,text,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_wallet_request_withdrawal_atomic(p_user_id uuid, p_amount numeric, p_phone text, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_wallet wallets%ROWTYPE; v_wd wallet_withdrawals%ROWTYPE; v_amount NUMERIC := ROUND(p_amount, 0);
BEGIN
  IF v_amount IS NULL OR v_amount < 10 THEN RAISE EXCEPTION 'Minimum withdrawal is KES 10'; END IF;
  SELECT * INTO v_wd FROM wallet_withdrawals WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN to_jsonb(v_wd) || jsonb_build_object('idempotent', true); END IF;
  SELECT * INTO v_wallet FROM wallets WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND OR v_wallet.balance < v_amount THEN RAISE EXCEPTION 'Insufficient wallet balance'; END IF;
  INSERT INTO wallet_withdrawals(user_id, amount, phone, idempotency_key) VALUES (p_user_id, v_amount, p_phone, p_idempotency_key) RETURNING * INTO v_wd;
  UPDATE wallets SET balance = balance - v_amount, updated_at = now() WHERE user_id = p_user_id RETURNING * INTO v_wallet;
  INSERT INTO wallet_transactions(user_id, direction, amount, balance_after, reason, idempotency_key, withdrawal_id)
  VALUES (p_user_id, 'debit', v_amount, v_wallet.balance, 'withdrawal_to_mpesa', 'withdraw:' || v_wd.id::text, v_wd.id);
  RETURN to_jsonb(v_wd) || jsonb_build_object('idempotent', false, 'balance', v_wallet.balance);
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_wallet_request_withdrawal_atomic(uuid,numeric,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_wallet_request_withdrawal_atomic(uuid,numeric,text,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.kayard_wallet_withdrawal_result_atomic(uuid,text,text,text,text)') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.kayard_wallet_withdrawal_result_atomic(uuid,text,text,text,text)'))) <> 'f7c92d5136c1c1cf3b7fb64b7fe5569c' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.kayard_wallet_withdrawal_result_atomic(uuid,text,text,text,text)';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.kayard_wallet_withdrawal_result_atomic(p_withdrawal_id uuid, p_status text, p_conversation_id text, p_receipt text, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_wd wallet_withdrawals%ROWTYPE; v_wallet wallets%ROWTYPE;
BEGIN
  IF p_status NOT IN ('processing','paid','failed') THEN RAISE EXCEPTION 'Invalid withdrawal status'; END IF;
  SELECT * INTO v_wd FROM wallet_withdrawals WHERE id = p_withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Withdrawal not found'; END IF;
  IF v_wd.status IN ('paid','failed') THEN RETURN to_jsonb(v_wd) || jsonb_build_object('idempotent', true); END IF;
  IF p_status = 'processing' THEN
    UPDATE wallet_withdrawals SET status='processing', conversation_id=COALESCE(p_conversation_id, conversation_id), updated_at=now() WHERE id=v_wd.id RETURNING * INTO v_wd;
  ELSIF p_status = 'paid' THEN
    UPDATE wallet_withdrawals SET status='paid', conversation_id=COALESCE(p_conversation_id, conversation_id), mpesa_receipt=p_receipt, updated_at=now() WHERE id=v_wd.id RETURNING * INTO v_wd;
    PERFORM kayard_post_ledger_entry_atomic('wallet-withdrawal:' || v_wd.id::text, v_wd.user_id, v_wd.amount, 'KES', 'wallet_withdrawal', 'customer',
      'Wallet withdrawal paid to M-Pesa', jsonb_build_object('withdrawal_id', v_wd.id, 'receipt', p_receipt), '2100', '1000');
  ELSE
    UPDATE wallet_withdrawals SET status='failed', conversation_id=COALESCE(p_conversation_id, conversation_id), failure_reason=p_reason, updated_at=now() WHERE id=v_wd.id RETURNING * INTO v_wd;
    SELECT * INTO v_wallet FROM wallets WHERE user_id = v_wd.user_id FOR UPDATE;
    UPDATE wallets SET balance = balance + v_wd.amount, updated_at = now() WHERE user_id = v_wd.user_id RETURNING * INTO v_wallet;
    INSERT INTO wallet_transactions(user_id, direction, amount, balance_after, reason, idempotency_key, withdrawal_id)
    VALUES (v_wd.user_id, 'credit', v_wd.amount, v_wallet.balance, 'withdrawal_failed_reversal', 'withdraw-reversal:' || v_wd.id::text, v_wd.id);
  END IF;
  RETURN to_jsonb(v_wd) || jsonb_build_object('idempotent', false);
END; $function$;

REVOKE ALL ON FUNCTION public.kayard_wallet_withdrawal_result_atomic(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_wallet_withdrawal_result_atomic(uuid,text,text,text,text) TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.prevent_late_auction_registration()') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.prevent_late_auction_registration()'))) <> '90d0add9490e0cd1cac94a0fd24c78f3' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.prevent_late_auction_registration()';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.prevent_late_auction_registration()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  auction_status TEXT;
  starts_at TIMESTAMPTZ;
BEGIN
  SELECT COALESCE(c.auction_status, '')
    INTO auction_status
  FROM cars c
  WHERE c.id = NEW.auction_id;

  IF lower(COALESCE(auction_status, '')) IN ('live', 'closing') THEN
    RAISE EXCEPTION 'BIDDING_ROOM_CLOSED';
  END IF;

  SELECT NULLIF((s.config->>'startsAt'), '')::timestamptz
    INTO starts_at
  FROM auction_setups s
  WHERE s.car_id = NEW.auction_id
    AND s.publication_status = 'published'
  LIMIT 1;

  IF starts_at IS NOT NULL AND starts_at <= now() THEN
    RAISE EXCEPTION 'BIDDING_ROOM_CLOSED';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_late_auction_registration() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_late_auction_registration() TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.update_auction_registration_updated_at()') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.update_auction_registration_updated_at()'))) <> 'ca6411cc082ac1a7cd9b916c97342371' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.update_auction_registration_updated_at()';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.update_auction_registration_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $function$;

REVOKE ALL ON FUNCTION public.update_auction_registration_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_auction_registration_updated_at() TO service_role;

DO $guard$ BEGIN
  IF to_regprocedure('public.update_auction_security_hold_updated_at()') IS NOT NULL AND md5(pg_get_functiondef(to_regprocedure('public.update_auction_security_hold_updated_at()'))) <> 'fe26171582917a6041a08e975e97739e' THEN
    RAISE EXCEPTION 'Existing non-release routine differs from canonical source: %', 'public.update_auction_security_hold_updated_at()';
  END IF;
END $guard$;

CREATE OR REPLACE FUNCTION public.update_auction_security_hold_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $function$;

REVOKE ALL ON FUNCTION public.update_auction_security_hold_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_auction_security_hold_updated_at() TO service_role;

-- Retain private seller backstops from the canonical eligibility contract.
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.cars'::regclass AND tgname='trg_cars_private_seller_backstop') THEN
   CREATE TRIGGER trg_cars_private_seller_backstop BEFORE INSERT OR UPDATE ON public.cars FOR EACH ROW EXECUTE FUNCTION public.kayard_cars_private_seller_backstop();
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.auction_setups'::regclass AND tgname='trg_auction_setups_private_seller_backstop') THEN
   CREATE TRIGGER trg_auction_setups_private_seller_backstop BEFORE INSERT OR UPDATE ON public.auction_setups FOR EACH ROW EXECUTE FUNCTION public.kayard_auction_setups_private_seller_backstop();
 END IF;
END $guard$;


--
-- PostgreSQL database dump
--


-- Dumped from database version 17.12 (Debian 17.12-0+deb13u1)
-- Dumped by pg_dump version 17.12 (Debian 17.12-0+deb13u1)



--
-- Name: auction_comment_reports auction_comment_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_comment_reports
    ADD CONSTRAINT auction_comment_reports_pkey PRIMARY KEY (comment_id, reporter_id);


--
-- Name: auction_comments auction_comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_comments
    ADD CONSTRAINT auction_comments_pkey PRIMARY KEY (id);


--
-- Name: auction_daily_visits auction_daily_visits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_daily_visits
    ADD CONSTRAINT auction_daily_visits_pkey PRIMARY KEY (auction_id, day, visitor_hash);


--
-- Name: auction_follows auction_follows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_follows
    ADD CONSTRAINT auction_follows_pkey PRIMARY KEY (auction_id, user_id);


--
-- Name: auction_fulfilment_events auction_fulfilment_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_fulfilment_events
    ADD CONSTRAINT auction_fulfilment_events_pkey PRIMARY KEY (id);


--
-- Name: auction_likes auction_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_likes
    ADD CONSTRAINT auction_likes_pkey PRIMARY KEY (auction_id, user_id);


--
-- Name: auction_platform_fees auction_platform_fees_outcome_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_platform_fees
    ADD CONSTRAINT auction_platform_fees_outcome_id_key UNIQUE (outcome_id);


--
-- Name: auction_platform_fees auction_platform_fees_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_platform_fees
    ADD CONSTRAINT auction_platform_fees_pkey PRIMARY KEY (id);


--
-- Name: auction_registration_events auction_registration_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_registration_events
    ADD CONSTRAINT auction_registration_events_pkey PRIMARY KEY (id);


--
-- Name: auction_registrations auction_registrations_auction_id_bidder_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_registrations
    ADD CONSTRAINT auction_registrations_auction_id_bidder_id_key UNIQUE (auction_id, bidder_id);


--
-- Name: auction_registrations auction_registrations_auction_id_bidder_number_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_registrations
    ADD CONSTRAINT auction_registrations_auction_id_bidder_number_key UNIQUE (auction_id, bidder_number);


--
-- Name: auction_registrations auction_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_registrations
    ADD CONSTRAINT auction_registrations_pkey PRIMARY KEY (id);


--
-- Name: auction_security_holds auction_security_holds_checkout_request_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_security_holds
    ADD CONSTRAINT auction_security_holds_checkout_request_id_key UNIQUE (checkout_request_id);


--
-- Name: auction_security_holds auction_security_holds_ledger_reference_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_security_holds
    ADD CONSTRAINT auction_security_holds_ledger_reference_key UNIQUE (ledger_reference);


--
-- Name: auction_security_holds auction_security_holds_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_security_holds
    ADD CONSTRAINT auction_security_holds_pkey PRIMARY KEY (id);


--
-- Name: auction_watch_peaks auction_watch_peaks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_watch_peaks
    ADD CONSTRAINT auction_watch_peaks_pkey PRIMARY KEY (auction_id);


--
-- Name: dealer_balance_payment_methods dealer_balance_payment_methods_dealer_id_method_type_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_balance_payment_methods
    ADD CONSTRAINT dealer_balance_payment_methods_dealer_id_method_type_key UNIQUE (dealer_id, method_type);


--
-- Name: dealer_balance_payment_methods dealer_balance_payment_methods_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_balance_payment_methods
    ADD CONSTRAINT dealer_balance_payment_methods_pkey PRIMARY KEY (id);


--
-- Name: dealer_payment_accounts dealer_payment_accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_payment_accounts
    ADD CONSTRAINT dealer_payment_accounts_pkey PRIMARY KEY (id);


--
-- Name: dealer_payment_accounts dealer_payment_accounts_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_payment_accounts
    ADD CONSTRAINT dealer_payment_accounts_user_id_key UNIQUE (user_id);


--
-- Name: personal_auction_grants personal_auction_grants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_auction_grants
    ADD CONSTRAINT personal_auction_grants_pkey PRIMARY KEY (id);


--
-- Name: personal_auction_grants personal_auction_grants_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_auction_grants
    ADD CONSTRAINT personal_auction_grants_user_id_key UNIQUE (user_id);


--
-- Name: private_seller_auction_evidence_events private_seller_auction_evidence_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_evidence_events
    ADD CONSTRAINT private_seller_auction_evidence_events_pkey PRIMARY KEY (id);


--
-- Name: private_seller_auction_proposals private_seller_auction_proposals_car_id_proposal_version_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT private_seller_auction_proposals_car_id_proposal_version_key UNIQUE (car_id, proposal_version);


--
-- Name: private_seller_auction_proposals private_seller_auction_proposals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT private_seller_auction_proposals_pkey PRIMARY KEY (id);


--
-- Name: vehicle_custody_capabilities vehicle_custody_capabilities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_custody_capabilities
    ADD CONSTRAINT vehicle_custody_capabilities_pkey PRIMARY KEY (id);


--
-- Name: vehicle_custody_capabilities vehicle_custody_capabilities_provider_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_custody_capabilities
    ADD CONSTRAINT vehicle_custody_capabilities_provider_id_key UNIQUE (provider_id);


--
-- Name: vehicle_custody_capability_events vehicle_custody_capability_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_custody_capability_events
    ADD CONSTRAINT vehicle_custody_capability_events_pkey PRIMARY KEY (id);


--
-- Name: wallet_transactions wallet_transactions_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: wallet_transactions wallet_transactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_pkey PRIMARY KEY (id);


--
-- Name: wallet_withdrawals wallet_withdrawals_idempotency_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_withdrawals
    ADD CONSTRAINT wallet_withdrawals_idempotency_key_key UNIQUE (idempotency_key);


--
-- Name: wallet_withdrawals wallet_withdrawals_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_withdrawals
    ADD CONSTRAINT wallet_withdrawals_pkey PRIMARY KEY (id);


--
-- Name: wallets wallets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_pkey PRIMARY KEY (user_id);


--
-- Name: idx_auction_comments_auction; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_comments_auction ON public.auction_comments USING btree (auction_id, created_at DESC) WHERE (status = 'visible'::text);


--
-- Name: idx_auction_comments_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_comments_user ON public.auction_comments USING btree (user_id, created_at DESC);


--
-- Name: idx_auction_fees_car; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_fees_car ON public.auction_platform_fees USING btree (car_id);


--
-- Name: idx_auction_fees_dealer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_fees_dealer ON public.auction_platform_fees USING btree (dealer_id, status);


--
-- Name: idx_auction_follows_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_follows_user ON public.auction_follows USING btree (user_id, created_at DESC);


--
-- Name: idx_auction_fulfilment_events_outcome; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_fulfilment_events_outcome ON public.auction_fulfilment_events USING btree (auction_outcome_id, created_at DESC);


--
-- Name: idx_auction_fulfilment_events_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_fulfilment_events_type ON public.auction_fulfilment_events USING btree (event_type);


--
-- Name: idx_auction_registration_events_registration; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_registration_events_registration ON public.auction_registration_events USING btree (registration_id, created_at DESC);


--
-- Name: idx_auction_registration_idempotency; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_auction_registration_idempotency ON public.auction_registrations USING btree (auction_id, bidder_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: idx_auction_registrations_auction_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_registrations_auction_status ON public.auction_registrations USING btree (auction_id, status);


--
-- Name: idx_auction_registrations_bidder; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_registrations_bidder ON public.auction_registrations USING btree (bidder_id, created_at DESC);


--
-- Name: idx_auction_security_active_hold; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_auction_security_active_hold ON public.auction_security_holds USING btree (auction_id, bidder_id, hold_type) WHERE (status = ANY (ARRAY['pending'::text, 'held'::text, 'refund_pending'::text, 'applied'::text]));


--
-- Name: idx_auction_security_auction_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_security_auction_status ON public.auction_security_holds USING btree (auction_id, status);


--
-- Name: idx_auction_security_bidder; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_security_bidder ON public.auction_security_holds USING btree (bidder_id, created_at DESC);


--
-- Name: idx_auction_security_outcome; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auction_security_outcome ON public.auction_security_holds USING btree (applied_outcome_id);


--
-- Name: idx_dealer_balance_methods_dealer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_dealer_balance_methods_dealer ON public.dealer_balance_payment_methods USING btree (dealer_id);


--
-- Name: idx_psap_car_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_psap_car_status ON public.private_seller_auction_proposals USING btree (car_id, proposal_status, verification_status, custody_status);


--
-- Name: idx_psap_events_proposal; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_psap_events_proposal ON public.private_seller_auction_evidence_events USING btree (proposal_id, created_at);


--
-- Name: idx_psap_provider_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_psap_provider_status ON public.private_seller_auction_proposals USING btree (assigned_provider_id, custody_status, verification_status);


--
-- Name: idx_psap_seller_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_psap_seller_status ON public.private_seller_auction_proposals USING btree (seller_user_id, proposal_status, updated_at DESC);


--
-- Name: idx_vcc_events_capability; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vcc_events_capability ON public.vehicle_custody_capability_events USING btree (capability_id, created_at);


--
-- Name: idx_vehicle_custody_capabilities_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_vehicle_custody_capabilities_active ON public.vehicle_custody_capabilities USING btree (provider_id, capability_status);


--
-- Name: idx_wallet_tx_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_wallet_tx_user ON public.wallet_transactions USING btree (user_id, created_at DESC);


--
-- Name: idx_wallet_wd_conv; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_wallet_wd_conv ON public.wallet_withdrawals USING btree (conversation_id);


--
-- Name: personal_auction_grants_status_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX personal_auction_grants_status_idx ON public.personal_auction_grants USING btree (status);


--
-- Name: uq_psap_events_idempotency; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_psap_events_idempotency ON public.private_seller_auction_evidence_events USING btree (proposal_id, idempotency_key) WHERE (idempotency_key IS NOT NULL);


--
-- Name: uq_psap_one_open_per_car; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_psap_one_open_per_car ON public.private_seller_auction_proposals USING btree (car_id) WHERE (proposal_status <> ALL (ARRAY['rejected'::text, 'withdrawn'::text]));


--
-- Name: auction_registrations trg_auction_registrations_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_auction_registrations_updated_at BEFORE UPDATE ON public.auction_registrations FOR EACH ROW EXECUTE FUNCTION public.update_auction_registration_updated_at();


--
-- Name: auction_security_holds trg_auction_security_hold_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_auction_security_hold_updated_at BEFORE UPDATE ON public.auction_security_holds FOR EACH ROW EXECUTE FUNCTION public.update_auction_security_hold_updated_at();


--
-- Name: dealer_payment_accounts trg_guard_collection_account_change; Type: TRIGGER; Schema: public; Owner: -
--



--
-- Name: auction_registrations trg_prevent_late_auction_registration; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_prevent_late_auction_registration BEFORE INSERT ON public.auction_registrations FOR EACH ROW EXECUTE FUNCTION public.prevent_late_auction_registration();


--
-- Name: private_seller_auction_evidence_events trg_psap_events_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_psap_events_append_only BEFORE DELETE OR UPDATE ON public.private_seller_auction_evidence_events FOR EACH ROW EXECUTE FUNCTION public.kayard_psap_append_only();


--
-- Name: private_seller_auction_evidence_events trg_psap_events_guard_writes; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_psap_events_guard_writes BEFORE INSERT ON public.private_seller_auction_evidence_events FOR EACH ROW EXECUTE FUNCTION public.kayard_psap_guard_writes();


--
-- Name: private_seller_auction_evidence_events trg_psap_events_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_psap_events_no_truncate BEFORE TRUNCATE ON public.private_seller_auction_evidence_events FOR EACH STATEMENT EXECUTE FUNCTION public.kayard_psap_append_only();


--
-- Name: private_seller_auction_proposals trg_psap_guard_writes; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_psap_guard_writes BEFORE INSERT OR DELETE OR UPDATE ON public.private_seller_auction_proposals FOR EACH ROW EXECUTE FUNCTION public.kayard_psap_guard_writes();


--
-- Name: private_seller_auction_proposals trg_psap_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_psap_updated_at BEFORE UPDATE ON public.private_seller_auction_proposals FOR EACH ROW EXECUTE FUNCTION public.kayard_psap_touch_updated_at();


--
-- Name: vehicle_custody_capability_events trg_vcc_events_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_vcc_events_append_only BEFORE DELETE OR UPDATE ON public.vehicle_custody_capability_events FOR EACH ROW EXECUTE FUNCTION public.kayard_psap_append_only();


--
-- Name: vehicle_custody_capability_events trg_vcc_events_guard_writes; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_vcc_events_guard_writes BEFORE INSERT ON public.vehicle_custody_capability_events FOR EACH ROW EXECUTE FUNCTION public.kayard_psap_guard_writes();


--
-- Name: vehicle_custody_capability_events trg_vcc_events_no_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_vcc_events_no_truncate BEFORE TRUNCATE ON public.vehicle_custody_capability_events FOR EACH STATEMENT EXECUTE FUNCTION public.kayard_psap_append_only();


--
-- Name: vehicle_custody_capabilities trg_vcc_guard_writes; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_vcc_guard_writes BEFORE INSERT OR DELETE OR UPDATE ON public.vehicle_custody_capabilities FOR EACH ROW EXECUTE FUNCTION public.kayard_psap_guard_writes();


--
-- Name: vehicle_custody_capabilities trg_vcc_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_vcc_updated_at BEFORE UPDATE ON public.vehicle_custody_capabilities FOR EACH ROW EXECUTE FUNCTION public.kayard_psap_touch_updated_at();


--
-- Name: auction_comment_reports auction_comment_reports_comment_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_comment_reports
    ADD CONSTRAINT auction_comment_reports_comment_id_fkey FOREIGN KEY (comment_id) REFERENCES public.auction_comments(id) ON DELETE CASCADE;


--
-- Name: auction_comment_reports auction_comment_reports_reporter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_comment_reports
    ADD CONSTRAINT auction_comment_reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auction_comments auction_comments_auction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_comments
    ADD CONSTRAINT auction_comments_auction_id_fkey FOREIGN KEY (auction_id) REFERENCES public.cars(id) ON DELETE CASCADE;


--
-- Name: auction_comments auction_comments_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_comments
    ADD CONSTRAINT auction_comments_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auction_daily_visits auction_daily_visits_auction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_daily_visits
    ADD CONSTRAINT auction_daily_visits_auction_id_fkey FOREIGN KEY (auction_id) REFERENCES public.cars(id) ON DELETE CASCADE;


--
-- Name: auction_follows auction_follows_auction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_follows
    ADD CONSTRAINT auction_follows_auction_id_fkey FOREIGN KEY (auction_id) REFERENCES public.cars(id) ON DELETE CASCADE;


--
-- Name: auction_follows auction_follows_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_follows
    ADD CONSTRAINT auction_follows_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auction_fulfilment_events auction_fulfilment_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_fulfilment_events
    ADD CONSTRAINT auction_fulfilment_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: auction_fulfilment_events auction_fulfilment_events_auction_outcome_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_fulfilment_events
    ADD CONSTRAINT auction_fulfilment_events_auction_outcome_id_fkey FOREIGN KEY (auction_outcome_id) REFERENCES public.auction_outcomes(id) ON DELETE CASCADE;


--
-- Name: auction_likes auction_likes_auction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_likes
    ADD CONSTRAINT auction_likes_auction_id_fkey FOREIGN KEY (auction_id) REFERENCES public.cars(id) ON DELETE CASCADE;


--
-- Name: auction_likes auction_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_likes
    ADD CONSTRAINT auction_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auction_platform_fees auction_platform_fees_car_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_platform_fees
    ADD CONSTRAINT auction_platform_fees_car_id_fkey FOREIGN KEY (car_id) REFERENCES public.cars(id) ON DELETE CASCADE;


--
-- Name: auction_platform_fees auction_platform_fees_dealer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_platform_fees
    ADD CONSTRAINT auction_platform_fees_dealer_id_fkey FOREIGN KEY (dealer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auction_platform_fees auction_platform_fees_outcome_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_platform_fees
    ADD CONSTRAINT auction_platform_fees_outcome_id_fkey FOREIGN KEY (outcome_id) REFERENCES public.auction_outcomes(id) ON DELETE CASCADE;


--
-- Name: auction_registration_events auction_registration_events_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_registration_events
    ADD CONSTRAINT auction_registration_events_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id);


--
-- Name: auction_registration_events auction_registration_events_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_registration_events
    ADD CONSTRAINT auction_registration_events_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.auction_registrations(id) ON DELETE CASCADE;


--
-- Name: auction_registrations auction_registrations_auction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_registrations
    ADD CONSTRAINT auction_registrations_auction_id_fkey FOREIGN KEY (auction_id) REFERENCES public.cars(id) ON DELETE CASCADE;


--
-- Name: auction_registrations auction_registrations_bidder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_registrations
    ADD CONSTRAINT auction_registrations_bidder_id_fkey FOREIGN KEY (bidder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auction_registrations auction_registrations_commitment_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_registrations
    ADD CONSTRAINT auction_registrations_commitment_transaction_id_fkey FOREIGN KEY (commitment_transaction_id) REFERENCES public.payments(id);


--
-- Name: auction_security_holds auction_security_holds_applied_outcome_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_security_holds
    ADD CONSTRAINT auction_security_holds_applied_outcome_id_fkey FOREIGN KEY (applied_outcome_id) REFERENCES public.auction_outcomes(id) ON DELETE SET NULL;


--
-- Name: auction_security_holds auction_security_holds_auction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_security_holds
    ADD CONSTRAINT auction_security_holds_auction_id_fkey FOREIGN KEY (auction_id) REFERENCES public.cars(id) ON DELETE CASCADE;


--
-- Name: auction_security_holds auction_security_holds_bidder_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_security_holds
    ADD CONSTRAINT auction_security_holds_bidder_id_fkey FOREIGN KEY (bidder_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auction_security_holds auction_security_holds_payment_transaction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_security_holds
    ADD CONSTRAINT auction_security_holds_payment_transaction_id_fkey FOREIGN KEY (payment_transaction_id) REFERENCES public.payments(id) ON DELETE SET NULL;


--
-- Name: auction_security_holds auction_security_holds_refunded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_security_holds
    ADD CONSTRAINT auction_security_holds_refunded_by_fkey FOREIGN KEY (refunded_by) REFERENCES public.users(id);


--
-- Name: auction_security_holds auction_security_holds_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_security_holds
    ADD CONSTRAINT auction_security_holds_registration_id_fkey FOREIGN KEY (registration_id) REFERENCES public.auction_registrations(id) ON DELETE SET NULL;


--
-- Name: auction_watch_peaks auction_watch_peaks_auction_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auction_watch_peaks
    ADD CONSTRAINT auction_watch_peaks_auction_id_fkey FOREIGN KEY (auction_id) REFERENCES public.cars(id) ON DELETE CASCADE;


--
-- Name: dealer_balance_payment_methods dealer_balance_payment_methods_dealer_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_balance_payment_methods
    ADD CONSTRAINT dealer_balance_payment_methods_dealer_id_fkey FOREIGN KEY (dealer_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: dealer_balance_payment_methods dealer_balance_payment_methods_updated_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_balance_payment_methods
    ADD CONSTRAINT dealer_balance_payment_methods_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES public.users(id);


--
-- Name: dealer_payment_accounts dealer_payment_accounts_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_payment_accounts
    ADD CONSTRAINT dealer_payment_accounts_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: dealer_payment_accounts dealer_payment_accounts_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dealer_payment_accounts
    ADD CONSTRAINT dealer_payment_accounts_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id);


--
-- Name: private_seller_auction_proposals fk_psap_authority_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT fk_psap_authority_by FOREIGN KEY (authority_verified_by) REFERENCES public.users(id);


--
-- Name: private_seller_auction_proposals fk_psap_booking; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT fk_psap_booking FOREIGN KEY (inspection_booking_id) REFERENCES public.inspection_bookings(id) ON DELETE RESTRICT;


--
-- Name: private_seller_auction_proposals fk_psap_car; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT fk_psap_car FOREIGN KEY (car_id) REFERENCES public.cars(id) ON DELETE RESTRICT;


--
-- Name: private_seller_auction_proposals fk_psap_inspection_provider; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT fk_psap_inspection_provider FOREIGN KEY (inspection_provider_id) REFERENCES public.inspection_providers(id) ON DELETE RESTRICT;


--
-- Name: private_seller_auction_proposals fk_psap_released_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT fk_psap_released_by FOREIGN KEY (custody_released_by) REFERENCES public.users(id);


--
-- Name: private_seller_auction_proposals fk_psap_report; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT fk_psap_report FOREIGN KEY (inspection_report_id) REFERENCES public.inspection_reports(id) ON DELETE RESTRICT;


--
-- Name: vehicle_custody_capabilities fk_vcc_requested_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_custody_capabilities
    ADD CONSTRAINT fk_vcc_requested_by FOREIGN KEY (requested_by) REFERENCES public.users(id);


--
-- Name: personal_auction_grants personal_auction_grants_granted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_auction_grants
    ADD CONSTRAINT personal_auction_grants_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: personal_auction_grants personal_auction_grants_revoked_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_auction_grants
    ADD CONSTRAINT personal_auction_grants_revoked_by_fkey FOREIGN KEY (revoked_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: personal_auction_grants personal_auction_grants_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.personal_auction_grants
    ADD CONSTRAINT personal_auction_grants_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: private_seller_auction_evidence_events private_seller_auction_evidence_events_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_evidence_events
    ADD CONSTRAINT private_seller_auction_evidence_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id);


--
-- Name: private_seller_auction_evidence_events private_seller_auction_evidence_events_proposal_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_evidence_events
    ADD CONSTRAINT private_seller_auction_evidence_events_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES public.private_seller_auction_proposals(id) ON DELETE RESTRICT;


--
-- Name: private_seller_auction_proposals private_seller_auction_proposals_admin_decision_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT private_seller_auction_proposals_admin_decision_by_fkey FOREIGN KEY (admin_decision_by) REFERENCES public.users(id);


--
-- Name: private_seller_auction_proposals private_seller_auction_proposals_custody_received_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT private_seller_auction_proposals_custody_received_by_fkey FOREIGN KEY (custody_received_by) REFERENCES public.users(id);


--
-- Name: private_seller_auction_proposals private_seller_auction_proposals_seller_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.private_seller_auction_proposals
    ADD CONSTRAINT private_seller_auction_proposals_seller_user_id_fkey FOREIGN KEY (seller_user_id) REFERENCES public.users(id);


--
-- Name: vehicle_custody_capabilities vehicle_custody_capabilities_approved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_custody_capabilities
    ADD CONSTRAINT vehicle_custody_capabilities_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES public.users(id);


--
-- Name: vehicle_custody_capability_events vehicle_custody_capability_events_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_custody_capability_events
    ADD CONSTRAINT vehicle_custody_capability_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id);


--
-- Name: vehicle_custody_capability_events vehicle_custody_capability_events_capability_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vehicle_custody_capability_events
    ADD CONSTRAINT vehicle_custody_capability_events_capability_id_fkey FOREIGN KEY (capability_id) REFERENCES public.vehicle_custody_capabilities(id) ON DELETE RESTRICT;


--
-- Name: wallet_transactions wallet_transactions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_transactions
    ADD CONSTRAINT wallet_transactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: wallet_withdrawals wallet_withdrawals_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_withdrawals
    ADD CONSTRAINT wallet_withdrawals_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: wallets wallets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallets
    ADD CONSTRAINT wallets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auction_comment_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_comment_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_comments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_comments ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_daily_visits; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_daily_visits ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_follows; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_follows ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_fulfilment_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_fulfilment_events ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_fulfilment_events auction_fulfilment_events_participant_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY auction_fulfilment_events_participant_select ON public.auction_fulfilment_events FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.auction_outcomes o
  WHERE ((o.id = auction_fulfilment_events.auction_outcome_id) AND ((o.organizer_id = ( SELECT auth.uid() AS uid)) OR (o.winner_user_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
           FROM public.users u
          WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text, 'staff'::text]))))))))));


--
-- Name: auction_likes; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_likes ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_platform_fees; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_platform_fees ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_registration_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_registration_events ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_registration_events auction_registration_events_bidder_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY auction_registration_events_bidder_select ON public.auction_registration_events FOR SELECT USING ((EXISTS ( SELECT 1
   FROM public.auction_registrations r
  WHERE ((r.id = auction_registration_events.registration_id) AND ((r.bidder_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
           FROM public.users u
          WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text, 'staff'::text]))))))))));


--
-- Name: auction_registrations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_registrations ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_registrations auction_registrations_bidder_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY auction_registrations_bidder_insert ON public.auction_registrations FOR INSERT WITH CHECK (false);


--
-- Name: auction_registrations auction_registrations_bidder_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY auction_registrations_bidder_select ON public.auction_registrations FOR SELECT USING (((bidder_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text, 'staff'::text])))))));


--
-- Name: auction_security_holds; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_security_holds ENABLE ROW LEVEL SECURITY;

--
-- Name: auction_security_holds auction_security_holds_bidder_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY auction_security_holds_bidder_select ON public.auction_security_holds FOR SELECT USING (((bidder_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM public.users u
  WHERE ((u.id = ( SELECT auth.uid() AS uid)) AND (u.role = ANY (ARRAY['admin'::text, 'super_admin'::text, 'staff'::text])))))));


--
-- Name: auction_security_holds auction_security_holds_client_write_deny_delete; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY auction_security_holds_client_write_deny_delete ON public.auction_security_holds AS RESTRICTIVE FOR DELETE USING (false);


--
-- Name: auction_security_holds auction_security_holds_client_write_deny_insert; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY auction_security_holds_client_write_deny_insert ON public.auction_security_holds AS RESTRICTIVE FOR INSERT WITH CHECK (false);


--
-- Name: auction_security_holds auction_security_holds_client_write_deny_update; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY auction_security_holds_client_write_deny_update ON public.auction_security_holds AS RESTRICTIVE FOR UPDATE USING (false);


--
-- Name: auction_watch_peaks; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.auction_watch_peaks ENABLE ROW LEVEL SECURITY;

--
-- Name: dealer_balance_payment_methods; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dealer_balance_payment_methods ENABLE ROW LEVEL SECURITY;

--
-- Name: dealer_payment_accounts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.dealer_payment_accounts ENABLE ROW LEVEL SECURITY;

--
-- Name: personal_auction_grants; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.personal_auction_grants ENABLE ROW LEVEL SECURITY;

--
-- Name: private_seller_auction_evidence_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.private_seller_auction_evidence_events ENABLE ROW LEVEL SECURITY;

--
-- Name: private_seller_auction_evidence_events private_seller_auction_evidence_events_select_merged; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY private_seller_auction_evidence_events_select_merged ON public.private_seller_auction_evidence_events FOR SELECT TO authenticated USING (((EXISTS ( SELECT 1
   FROM public.private_seller_auction_proposals p
  WHERE ((p.id = private_seller_auction_evidence_events.proposal_id) AND ((p.assigned_provider_id = ANY (public.kayard_psap_provider_ids(( SELECT auth.uid() AS uid)))) OR (p.inspection_provider_id = ANY (public.kayard_psap_provider_ids(( SELECT auth.uid() AS uid)))))))) OR (EXISTS ( SELECT 1
   FROM public.private_seller_auction_proposals p
  WHERE ((p.id = private_seller_auction_evidence_events.proposal_id) AND (p.seller_user_id = ( SELECT auth.uid() AS uid)))))));


--
-- Name: POLICY private_seller_auction_evidence_events_select_merged ON private_seller_auction_evidence_events; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON POLICY private_seller_auction_evidence_events_select_merged ON public.private_seller_auction_evidence_events IS 'Merged (OR) from: psap_events_provider_select, psap_events_seller_select';


--
-- Name: private_seller_auction_proposals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.private_seller_auction_proposals ENABLE ROW LEVEL SECURITY;

--
-- Name: private_seller_auction_proposals private_seller_auction_proposals_select_merged; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY private_seller_auction_proposals_select_merged ON public.private_seller_auction_proposals FOR SELECT TO authenticated USING (((assigned_provider_id = ANY (public.kayard_psap_provider_ids(( SELECT auth.uid() AS uid)))) OR (inspection_provider_id = ANY (public.kayard_psap_provider_ids(( SELECT auth.uid() AS uid)))) OR (seller_user_id = ( SELECT auth.uid() AS uid))));


--
-- Name: POLICY private_seller_auction_proposals_select_merged ON private_seller_auction_proposals; Type: COMMENT; Schema: public; Owner: -
--

COMMENT ON POLICY private_seller_auction_proposals_select_merged ON public.private_seller_auction_proposals IS 'Merged (OR) from: psap_provider_select, psap_seller_select';


--
-- Name: vehicle_custody_capabilities vcc_provider_select; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY vcc_provider_select ON public.vehicle_custody_capabilities FOR SELECT TO authenticated USING ((provider_id = ANY (public.kayard_psap_provider_ids(( SELECT auth.uid() AS uid)))));


--
-- Name: vehicle_custody_capabilities; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.vehicle_custody_capabilities ENABLE ROW LEVEL SECURITY;

--
-- Name: vehicle_custody_capability_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.vehicle_custody_capability_events ENABLE ROW LEVEL SECURITY;

--
-- Name: wallet_transactions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

--
-- Name: wallet_withdrawals; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.wallet_withdrawals ENABLE ROW LEVEL SECURITY;

--
-- Name: wallets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--


-- Explicit least-privilege application access. New auction tables retain RLS; no anonymous or authenticated writes.


REVOKE ALL ON TABLE public.auction_comment_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_comment_reports TO service_role;

REVOKE ALL ON TABLE public.auction_comments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_comments TO service_role;

REVOKE ALL ON TABLE public.auction_daily_visits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_daily_visits TO service_role;

REVOKE ALL ON TABLE public.auction_follows FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_follows TO service_role;

REVOKE ALL ON TABLE public.auction_fulfilment_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_fulfilment_events TO service_role;

REVOKE ALL ON TABLE public.auction_likes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_likes TO service_role;

REVOKE ALL ON TABLE public.auction_platform_fees FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_platform_fees TO service_role;

REVOKE ALL ON TABLE public.auction_registration_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_registration_events TO service_role;

REVOKE ALL ON TABLE public.auction_registrations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_registrations TO service_role;

REVOKE ALL ON TABLE public.auction_security_holds FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_security_holds TO service_role;

REVOKE ALL ON TABLE public.auction_watch_peaks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auction_watch_peaks TO service_role;

REVOKE ALL ON TABLE public.dealer_balance_payment_methods FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dealer_balance_payment_methods TO service_role;

REVOKE ALL ON TABLE public.dealer_payment_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dealer_payment_accounts TO service_role;

REVOKE ALL ON TABLE public.personal_auction_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.personal_auction_grants TO service_role;

REVOKE ALL ON TABLE public.private_seller_auction_evidence_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.private_seller_auction_evidence_events TO service_role;

REVOKE ALL ON TABLE public.private_seller_auction_proposals FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.private_seller_auction_proposals TO service_role;

REVOKE ALL ON TABLE public.vehicle_custody_capabilities FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vehicle_custody_capabilities TO service_role;

REVOKE ALL ON TABLE public.vehicle_custody_capability_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.vehicle_custody_capability_events TO service_role;

REVOKE ALL ON TABLE public.wallet_transactions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wallet_transactions TO service_role;

REVOKE ALL ON TABLE public.wallet_withdrawals FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wallet_withdrawals TO service_role;

REVOKE ALL ON TABLE public.wallets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wallets TO service_role;

INSERT INTO communication_event_controls(event_type, channel, enabled)
SELECT e.event_type, c.channel, (c.channel = 'email' AND e.event_type <> 'auction.bid_received') -- per-bid notices are in-app only (no e-mail flood)
FROM (VALUES ('auction.commitment_confirmed'), ('auction.bid_received'), ('auction.fee_accrued'), ('auction.sold'), ('auction.refund_requested'), ('auction.refund_sent')) e(event_type)
CROSS JOIN (VALUES ('email'), ('sms'), ('whatsapp')) c(channel)
ON CONFLICT (event_type, channel) DO NOTHING;



SET LOCAL check_function_bodies = on;

-- Release source: 20261224180000_dealer_commitment_only_auction_bids.sql
-- Add a certified, opt-in dealer commitment-only mode to the existing market transaction. No existing configuration is modified.
CREATE OR REPLACE FUNCTION kayard_place_bid_atomic(
  p_car_id UUID, p_user_id UUID, p_amount NUMERIC, p_bidder_tag TEXT, p_phone TEXT, p_max_bid NUMERIC, p_status TEXT, p_checkout_request_id TEXT
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_car cars%ROWTYPE;
  v_setup JSONB := '{}'::jsonb;
  v_current NUMERIC;
  v_increment NUMERIC;
  v_snipe_window_seconds INTEGER := 120;
  v_snipe_extension_seconds INTEGER := 120;
  v_max_extensions INTEGER := 3;
  v_bid_id UUID;
  v_bids_count INTEGER;
  v_previous UUID;
  v_registration auction_registrations%ROWTYPE;
  v_policy JSONB;
  v_commitment_only BOOLEAN := false;
  v_deadline TIMESTAMPTZ;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Invalid bid amount'; END IF;

  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  -- Stage 5F.10: private-seller verification + custody gate, inside this transaction, after the car lock.
  PERFORM kayard_private_seller_assert_eligible(p_car_id);

  SELECT COALESCE(config, '{}'::jsonb) INTO v_setup FROM auction_setups WHERE car_id = p_car_id AND publication_status = 'published' LIMIT 1;

  v_commitment_only := COALESCE(v_setup->>'biddingMode', '') = 'commitment_only';
  IF v_commitment_only THEN
    SELECT config INTO v_policy FROM auction_platform_policies WHERE id = 1;
    IF COALESCE(v_policy->>'allowCommitmentOnlyDealerAuctions', 'false') <> 'true' THEN
      RAISE EXCEPTION 'Commitment-only bidding is disabled' USING ERRCODE = '42501';
    END IF;
    IF p_status <> 'paid' OR p_checkout_request_id IS NOT NULL OR p_max_bid IS NOT NULL
       OR v_car.deleted_at IS NOT NULL OR v_car.status <> 'available'
       OR v_car.auction_status <> 'live' OR v_car.auction_end IS NULL OR v_car.auction_end <= clock_timestamp()
       OR (v_setup->>'startsAt')::timestamptz > clock_timestamp()
       OR NOT EXISTS (SELECT 1 FROM users WHERE id = v_car.dealer_id AND role = 'dealer') THEN
      RAISE EXCEPTION 'Commitment-only auction is not accepting bids' USING ERRCODE = '42501';
    END IF;
    v_deadline := LEAST((v_setup->>'startsAt')::timestamptz, COALESCE((v_setup->>'registrationDeadline')::timestamptz, (v_setup->>'startsAt')::timestamptz));
    SELECT * INTO v_registration FROM auction_registrations WHERE auction_id = p_car_id AND bidder_id = p_user_id FOR UPDATE;
    IF NOT FOUND OR v_registration.status <> 'active' OR v_registration.eligibility_status <> 'eligible'
      OR NOT v_registration.commitment_required OR v_registration.commitment_status <> 'satisfied'
      OR v_registration.activated_at IS NULL OR v_deadline IS NULL OR v_registration.activated_at >= v_deadline
      OR v_registration.terms_version <> v_setup->>'termsVersion'
      OR NOT EXISTS (SELECT 1 FROM auction_security_holds h WHERE h.registration_id = v_registration.id
        AND h.auction_id = p_car_id AND h.bidder_id = p_user_id AND h.hold_type = 'commitment'
        AND h.status = 'held' AND h.payment_transaction_id IS NOT NULL AND h.amount >= v_registration.commitment_amount
        AND h.payment_transaction_id = v_registration.commitment_transaction_id)
      THEN RAISE EXCEPTION 'Verified pre-start bidder commitment required' USING ERRCODE = '42501';
    END IF;
    IF p_amount > COALESCE((v_policy->>'highValueBidThresholdKes')::numeric, 5000000)
      AND NOT EXISTS (SELECT 1 FROM auction_security_holds h WHERE h.auction_id = p_car_id AND h.bidder_id = p_user_id
        AND h.hold_type = 'high_value_deposit' AND h.status = 'held' AND h.payment_transaction_id IS NOT NULL
        AND h.amount >= COALESCE((v_policy->>'highValueDepositKes')::numeric, 50000)) THEN
      RAISE EXCEPTION 'High-value security deposit required' USING ERRCODE = '42501';
    END IF;
    -- Never accept a caller-supplied public identity in a commitment-only room.
    p_bidder_tag := v_registration.bidder_number;
  END IF;

  IF v_car.dealer_id = p_user_id THEN RAISE EXCEPTION 'You cannot bid on your own car'; END IF;
  IF v_car.auction_status <> 'live' THEN RAISE EXCEPTION 'Auction not live'; END IF;
  IF v_car.auction_end IS NOT NULL AND v_car.auction_end <= now() THEN RAISE EXCEPTION 'Auction has ended'; END IF;
  IF v_car.highest_bidder_id = p_user_id THEN RAISE EXCEPTION 'You are already the highest bidder'; END IF;

  v_current := GREATEST(
    COALESCE((SELECT MAX(amount) FROM bids WHERE car_id = p_car_id AND status = 'paid'), 0),
    COALESCE(v_car.current_bid, 0),
    CASE WHEN v_commitment_only THEN COALESCE((v_setup->>'startingBid')::numeric, 0) ELSE COALESCE(v_car.price, 0) END
  );

  v_increment := CASE
    WHEN (v_setup->>'bidIncrement') ~ '^[0-9]+([.][0-9]+)?$' AND (v_setup->>'bidIncrement')::numeric > 0 THEN (v_setup->>'bidIncrement')::numeric
    WHEN v_current < 100000 THEN 1000
    WHEN v_current < 500000 THEN 5000
    WHEN v_current < 2000000 THEN 10000
    ELSE 25000
  END;

  IF p_amount < v_current + v_increment THEN
    RAISE EXCEPTION 'Minimum bid increment is KES %', (v_current + v_increment)::NUMERIC;
  END IF;

  IF COALESCE((v_setup->>'antiSnipe')::boolean, true) THEN
    v_snipe_window_seconds := GREATEST(10, LEAST(3600, COALESCE(NULLIF(v_setup->>'antiSnipeWindowSeconds','')::integer, 120)));
    v_snipe_extension_seconds := GREATEST(10, LEAST(3600, COALESCE(NULLIF(v_setup->>'antiSnipeExtensionSeconds','')::integer, 120)));
    v_max_extensions := GREATEST(0, LEAST(10, COALESCE(NULLIF(v_setup->>'maxExtensions','')::integer, 3)));
  END IF;

  v_previous := v_car.highest_bidder_id;

  INSERT INTO bids (car_id, user_id, amount, max_bid, is_auto, bidder_tag, phone, status, checkout_request_id)
  VALUES (p_car_id, p_user_id, p_amount, p_max_bid, false, p_bidder_tag, p_phone, p_status, p_checkout_request_id)
  RETURNING id INTO v_bid_id;

  v_bids_count := COALESCE(v_car.bids_count, 0) + CASE WHEN p_status = 'paid' THEN 1 ELSE 0 END;

  IF p_status = 'paid' THEN
    UPDATE cars
       SET current_bid = p_amount,
           highest_bidder_id = p_user_id,
           bids_count = v_bids_count,
           extension_count = CASE
             WHEN COALESCE((v_setup->>'antiSnipe')::boolean, true) AND auction_end IS NOT NULL AND auction_end > now()
              AND auction_end - now() < make_interval(secs => v_snipe_window_seconds) AND extension_count < v_max_extensions
             THEN extension_count + 1 ELSE extension_count END,
           auction_end = CASE
             WHEN COALESCE((v_setup->>'antiSnipe')::boolean, true) AND auction_end IS NOT NULL AND auction_end > now()
              AND auction_end - now() < make_interval(secs => v_snipe_window_seconds) AND extension_count < v_max_extensions
             THEN auction_end + make_interval(secs => v_snipe_extension_seconds) ELSE auction_end END,
           updated_at = now()
     WHERE id = p_car_id;
  END IF;

  RETURN jsonb_build_object(
    'bid_id', v_bid_id, 'previous_highest_bidder', v_previous,
    'current_bid', CASE WHEN p_status = 'paid' THEN p_amount ELSE v_car.current_bid END,
    'auction_end', (SELECT auction_end FROM cars WHERE id = p_car_id),
    'bids_count', v_bids_count, 'status', p_status, 'bid_increment', v_increment
  );
END;
$$;
REVOKE ALL ON FUNCTION kayard_place_bid_atomic(UUID,UUID,NUMERIC,TEXT,TEXT,NUMERIC,TEXT,TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kayard_place_bid_atomic(UUID,UUID,NUMERIC,TEXT,TEXT,NUMERIC,TEXT,TEXT) TO service_role;


REVOKE ALL ON FUNCTION kayard_place_bid_atomic(UUID,UUID,NUMERIC,TEXT,TEXT,NUMERIC,TEXT,TEXT) FROM anon, authenticated;

-- Release source: 20261225090000_dealer_auction_minimum_fifteen_minutes.sql
-- Dealer auction schedule minimum: 15 minutes; personal-account minimum remains 24 hours.
-- Keep published start/end authoritative, including when the scheduler is a few seconds late.
CREATE OR REPLACE FUNCTION kayard_start_auction_atomic(
  p_car_id UUID, p_duration_ms BIGINT, p_starting_bid NUMERIC, p_reserve_price NUMERIC DEFAULT NULL, p_reserve_mode TEXT DEFAULT 'none'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_car cars%ROWTYPE;
  v_end TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  -- Stage 5F.10: no start path (admin, dealer, canonical service) can bypass the private-seller gate.
  PERFORM kayard_private_seller_assert_eligible(p_car_id);

  IF v_car.auction_status = 'live' THEN RAISE EXCEPTION 'Auction already live'; END IF;
  IF v_car.auction_status = 'ended' THEN RAISE EXCEPTION 'Ended auctions cannot be restarted'; END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = v_car.dealer_id AND role = 'dealer') THEN
    IF p_duration_ms IS NULL OR p_duration_ms < 900000 THEN RAISE EXCEPTION 'Minimum dealer auction duration is 15 minutes'; END IF;
  ELSE
    IF p_duration_ms IS NULL OR p_duration_ms < 86400000 THEN RAISE EXCEPTION 'Minimum auction duration is 24 hours'; END IF;
  END IF;
  IF p_starting_bid IS NULL OR p_starting_bid < 1000 THEN RAISE EXCEPTION 'Starting bid must be at least KES 1,000'; END IF;
  IF p_reserve_price IS NOT NULL AND p_reserve_price < p_starting_bid THEN RAISE EXCEPTION 'Reserve price must be >= starting bid'; END IF;
  IF p_reserve_mode NOT IN ('none','soft','hard') THEN RAISE EXCEPTION 'Invalid reserve mode'; END IF;

  v_end := now() + (p_duration_ms::double precision * interval '1 millisecond');

  UPDATE cars
     SET auction_status = 'live', allow_bid = true, starting_bid = p_starting_bid, current_bid = p_starting_bid, highest_bidder_id = NULL,
         auction_start_time = now(), auction_end = v_end, reserve_price = p_reserve_price, reserve_mode = p_reserve_mode,
         extension_count = 0, winner = NULL, sold = false, updated_at = now()
   WHERE id = p_car_id;

  RETURN jsonb_build_object('car_id', p_car_id, 'starting_bid', p_starting_bid, 'reserve_price', p_reserve_price, 'reserve_mode', p_reserve_mode,
    'auction_start_time', (SELECT auction_start_time FROM cars WHERE id = p_car_id), 'auction_end', v_end, 'extension_count', 0);
END;
$$;
REVOKE ALL ON FUNCTION kayard_start_auction_atomic(UUID,BIGINT,NUMERIC,NUMERIC,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION kayard_start_auction_atomic(UUID,BIGINT,NUMERIC,NUMERIC,TEXT) TO service_role;

CREATE OR REPLACE FUNCTION kayard_start_scheduled_auction_atomic(
  p_car_id UUID, p_scheduled_end_at TIMESTAMPTZ, p_starting_bid NUMERIC, p_reserve_price NUMERIC DEFAULT NULL, p_reserve_mode TEXT DEFAULT 'none'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_car cars%ROWTYPE;
  v_setup JSONB;
  v_start TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_minimum INTERVAL;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  -- Stage 5F.10: eligibility is re-evaluated at activation time, not trusted from the moment the job was scheduled.
  PERFORM kayard_private_seller_assert_eligible(p_car_id);

  IF v_car.auction_status = 'live' THEN RAISE EXCEPTION 'Auction already live'; END IF;
  IF v_car.auction_status = 'ended' THEN RAISE EXCEPTION 'Ended auctions cannot be restarted'; END IF;
  SELECT config INTO v_setup FROM auction_setups WHERE car_id = p_car_id AND publication_status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction setup must be published'; END IF;
  v_start := (v_setup->>'startsAt')::timestamptz;
  v_end := (v_setup->>'endsAt')::timestamptz;
  v_minimum := CASE WHEN EXISTS (SELECT 1 FROM users WHERE id = v_car.dealer_id AND role = 'dealer')
    THEN interval '15 minutes' ELSE interval '24 hours' END;
  IF v_start IS NULL OR v_end IS NULL OR p_scheduled_end_at IS DISTINCT FROM v_end
    OR v_end - v_start < v_minimum THEN RAISE EXCEPTION 'Invalid published auction duration or end time'; END IF;
  IF now() < v_start THEN RAISE EXCEPTION 'Published auction has not started'; END IF;
  IF p_scheduled_end_at <= now() THEN RAISE EXCEPTION 'Published auction schedule has expired'; END IF;
  IF p_starting_bid IS NULL OR p_starting_bid < 1000 THEN RAISE EXCEPTION 'Starting bid must be at least KES 1,000'; END IF;
  IF p_reserve_price IS NOT NULL AND p_reserve_price < p_starting_bid THEN RAISE EXCEPTION 'Reserve price must be >= starting bid'; END IF;
  IF p_reserve_mode NOT IN ('none','soft','hard') THEN RAISE EXCEPTION 'Invalid reserve mode'; END IF;

  UPDATE cars
     SET auction_status = 'live', allow_bid = true, starting_bid = p_starting_bid, current_bid = p_starting_bid, highest_bidder_id = NULL,
         auction_start_time = now(), auction_end = p_scheduled_end_at, reserve_price = p_reserve_price, reserve_mode = p_reserve_mode,
         extension_count = 0, winner = NULL, sold = false, updated_at = now()
   WHERE id = p_car_id;

  RETURN jsonb_build_object('car_id', p_car_id, 'starting_bid', p_starting_bid, 'reserve_price', p_reserve_price, 'reserve_mode', p_reserve_mode,
    'auction_start_time', (SELECT auction_start_time FROM cars WHERE id = p_car_id), 'auction_end', p_scheduled_end_at, 'extension_count', 0, 'scheduled_start', true);
END;
$$;
REVOKE ALL ON FUNCTION kayard_start_scheduled_auction_atomic(UUID,TIMESTAMPTZ,NUMERIC,NUMERIC,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION kayard_start_scheduled_auction_atomic(UUID,TIMESTAMPTZ,NUMERIC,NUMERIC,TEXT) TO service_role;


-- Release source: 20261225100000_manual_dealer_auction_collection.sql
-- Dealer-owned manual collection. No platform custody or synthetic provider confirmation.
-- A global immutable vehicle payment identifier, independent of dealership-local listing numbers.
CREATE SEQUENCE IF NOT EXISTS public.kayard_vehicle_payment_reference_seq AS bigint MINVALUE 1 MAXVALUE 9999999999 NO CYCLE;
-- Only the SECURITY DEFINER reference trigger may advance the sequence; clients cannot reset or reserve identifiers.
REVOKE ALL ON SEQUENCE public.kayard_vehicle_payment_reference_seq FROM PUBLIC, anon, authenticated, service_role;
-- Backfill through ADD COLUMN with a volatile default, without firing unrelated
-- listing UPDATE triggers (timestamps, sold-listing guards and audit events).
ALTER TABLE public.cars ADD COLUMN IF NOT EXISTS payment_reference text
  DEFAULT ('KY' || lpad(nextval('public.kayard_vehicle_payment_reference_seq')::text,10,'0'));
ALTER TABLE public.cars ALTER COLUMN payment_reference DROP DEFAULT;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.cars WHERE payment_reference IS NULL) THEN
    RAISE EXCEPTION 'Partially migrated vehicle references require explicit reconciliation';
  END IF;
END $$;
CREATE OR REPLACE FUNCTION public.kayard_assign_vehicle_payment_reference() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.payment_reference IS NOT NULL THEN
    IF NEW.payment_reference IS DISTINCT FROM OLD.payment_reference THEN RAISE EXCEPTION 'Vehicle payment reference is immutable'; END IF;
  ELSE
    NEW.payment_reference := 'KY' || lpad(nextval('public.kayard_vehicle_payment_reference_seq')::text,10,'0');
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayard_assign_vehicle_payment_reference() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_vehicle_payment_reference ON public.cars;
CREATE TRIGGER trg_vehicle_payment_reference BEFORE INSERT OR UPDATE OF payment_reference ON public.cars
FOR EACH ROW EXECUTE FUNCTION public.kayard_assign_vehicle_payment_reference();
ALTER TABLE public.cars ALTER COLUMN payment_reference SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_cars_global_payment_reference ON public.cars(payment_reference);
ALTER TABLE public.dealer_payment_accounts ADD COLUMN IF NOT EXISTS collection_mode text NOT NULL DEFAULT 'automated' CHECK (collection_mode IN ('automated','manual'));
ALTER TABLE public.dealer_payment_accounts ALTER COLUMN credentials_enc DROP NOT NULL;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.dealer_payment_accounts'::regclass AND conname='dealer_collection_credentials_required') THEN
  ALTER TABLE public.dealer_payment_accounts ADD CONSTRAINT dealer_collection_credentials_required CHECK (collection_mode='manual' OR credentials_enc IS NOT NULL);
END IF; END $$;

-- Freeze the verified destination at publication. Do not trust a client-supplied snapshot.
CREATE OR REPLACE FUNCTION public.kayard_manual_collection_snapshot() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a dealer_payment_accounts%ROWTYPE; c cars%ROWTYPE; deposit numeric;
BEGIN
  IF NEW.publication_status <> 'published' OR NEW.config#>>'{commitment,collectionMode}' IS DISTINCT FROM 'manual' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.publication_status='published' THEN RETURN NEW; END IF;
  SELECT * INTO c FROM cars WHERE id=NEW.car_id;
  IF c.dealer_id IS DISTINCT FROM NEW.organizer_id OR c.status <> 'available' OR c.deleted_at IS NOT NULL
    OR NOT EXISTS (SELECT 1 FROM users WHERE id=c.dealer_id AND role='dealer' AND status='approved' AND NOT COALESCE(is_banned,false))
    OR NEW.config->>'biddingMode' IS DISTINCT FROM 'commitment_only'
    OR NEW.config#>>'{settlement,mode}' IS DISTINCT FROM 'direct'
    OR NEW.config#>>'{commitment,recipient}' IS DISTINCT FROM 'organizer'
    OR NEW.config#>>'{commitment,required}' IS DISTINCT FROM 'true'
    OR NOT EXISTS (SELECT 1 FROM auction_platform_policies WHERE id=1 AND config->>'allowCommitmentOnlyDealerAuctions'='true')
  THEN RAISE EXCEPTION 'Manual collection requires an authorised approved dealer, direct settlement and commitment-only bidding'; END IF;
  deposit:=CASE WHEN NEW.config#>>'{commitment,type}'='percent' THEN round((NEW.config->>'startingBid')::numeric*(NEW.config#>>'{commitment,percent}')::numeric/100) ELSE (NEW.config#>>'{commitment,amount}')::numeric END;
  IF deposit IS NULL OR deposit<=0 OR deposit<>trunc(deposit) OR deposit>(NEW.config->>'startingBid')::numeric THEN RAISE EXCEPTION 'Invalid manual commitment amount'; END IF;
  SELECT * INTO a FROM dealer_payment_accounts WHERE user_id=NEW.organizer_id AND status='verified' AND collection_mode='manual' FOR SHARE;
  IF NOT FOUND OR nullif(trim(a.account_label),'') IS NULL OR (a.kind='till' AND a.till_number IS NULL) THEN RAISE EXCEPTION 'A verified manual dealer collection account is required'; END IF;
  NEW.config := jsonb_set(NEW.config,'{manualCollection}',jsonb_build_object('accountId',a.id,'kind',a.kind,'shortcode',a.shortcode,'tillNumber',a.till_number,'accountLabel',a.account_label,'paymentReference',c.payment_reference,'previousAllowBuy',c.allow_buy),true);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayard_manual_collection_snapshot() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_manual_collection_snapshot ON auction_setups;
CREATE TRIGGER trg_manual_collection_snapshot BEFORE INSERT OR UPDATE ON auction_setups FOR EACH ROW EXECUTE FUNCTION public.kayard_manual_collection_snapshot();

CREATE OR REPLACE FUNCTION public.kayard_mirror_manual_auction_schedule() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF NEW.publication_status='published' AND NEW.config#>>'{commitment,collectionMode}'='manual'
     AND (TG_OP='INSERT' OR OLD.publication_status IS DISTINCT FROM 'published') THEN
    UPDATE cars SET auction_status='draft', auction_start_time=(NEW.config->>'startsAt')::timestamptz,
      auction_end=(NEW.config->>'endsAt')::timestamptz,allow_bid=false,allow_buy=false WHERE id=NEW.car_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayard_mirror_manual_auction_schedule() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_mirror_manual_auction_schedule ON auction_setups;
CREATE TRIGGER trg_mirror_manual_auction_schedule AFTER INSERT OR UPDATE ON auction_setups FOR EACH ROW EXECUTE FUNCTION public.kayard_mirror_manual_auction_schedule();

-- Do not advertise a destination if the verified account has since changed or been disabled.
CREATE OR REPLACE FUNCTION public.kayard_manual_collection_current(p_car_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE s jsonb; d uuid;
BEGIN
  SELECT config->'manualCollection',organizer_id INTO s,d FROM auction_setups WHERE car_id=p_car_id AND publication_status='published' AND config#>>'{commitment,collectionMode}'='manual';
  IF NOT FOUND OR s IS NULL OR NOT EXISTS (SELECT 1 FROM dealer_payment_accounts a JOIN users u ON u.id=a.user_id
    WHERE a.id=(s->>'accountId')::uuid AND a.user_id=d AND a.status='verified' AND a.collection_mode='manual'
      AND a.kind=s->>'kind' AND a.shortcode=s->>'shortcode' AND a.till_number IS NOT DISTINCT FROM s->>'tillNumber'
      AND a.account_label=s->>'accountLabel' AND u.role='dealer' AND u.status='approved' AND NOT COALESCE(u.is_banned,false)
      AND u.deleted_at IS NULL AND u.deactivated_at IS NULL) THEN RETURN NULL; END IF;
  RETURN s;
END $$;
REVOKE ALL ON FUNCTION public.kayard_manual_collection_current(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_manual_collection_current(uuid) TO service_role;

-- Canonical payment records are created only on dealer confirmation. A receipt cannot be used twice.
CREATE UNIQUE INDEX IF NOT EXISTS uq_dealer_manual_confirmed_receipt ON payments (upper(btrim(mpesa_receipt)))
  WHERE mode='dealer_manual' AND status='success' AND mpesa_receipt IS NOT NULL;
CREATE OR REPLACE FUNCTION public.kayard_manual_dealer_payment(p_car_id uuid,p_user_id uuid,p_amount numeric,p_receipt text,p_phone text,p_type text,p_actor uuid,p_snapshot jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE v_id uuid; ref text := upper(trim(p_receipt));
BEGIN
  IF ref IS NULL OR ref !~ '^[A-Z0-9]{6,32}$' OR p_amount IS NULL OR p_amount<=0 OR p_amount<>trunc(p_amount) THEN RAISE EXCEPTION 'Invalid payment receipt or amount'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('auction-receipt:'||ref,0));
  IF EXISTS (SELECT 1 FROM payments WHERE upper(btrim(mpesa_receipt))=ref AND status='success') THEN RAISE EXCEPTION 'Payment receipt is already recorded'; END IF;
  INSERT INTO payments(user_id,car_id,amount,type,status,mode,phone,mpesa_receipt,paid_at,processed,metadata)
  VALUES(p_user_id,p_car_id,p_amount,p_type,'success','dealer_manual',p_phone,ref,clock_timestamp(),true,
    jsonb_build_object('custody','dealer','collectionMode','manual','verifiedBy',p_actor,'accountReference',p_snapshot->>'paymentReference','collection',p_snapshot))
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.kayard_manual_dealer_payment(uuid,uuid,numeric,text,text,text,uuid,jsonb) FROM PUBLIC,anon,authenticated;

-- Bidder submits receipt evidence (not payment confirmation), using the existing security hold.
CREATE OR REPLACE FUNCTION public.kayard_submit_manual_auction_security(p_car_id uuid,p_user_id uuid,p_hold_type text,p_receipt text,p_amount numeric,p_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c cars%ROWTYPE; r auction_registrations%ROWTYPE; h auction_security_holds%ROWTYPE; cfg jsonb; dest jsonb; a numeric; deadline timestamptz; ref text:=upper(trim(p_receipt));
BEGIN
  SELECT * INTO c FROM cars WHERE id=p_car_id FOR UPDATE;
  SELECT config INTO cfg FROM auction_setups WHERE car_id=p_car_id AND publication_status='published';
  dest:=cfg->'manualCollection';
  IF dest IS NULL OR cfg#>>'{commitment,collectionMode}' IS DISTINCT FROM 'manual' OR p_hold_type NOT IN ('commitment','high_value_deposit') THEN RAISE EXCEPTION 'Manual collection is unavailable'; END IF;
  SELECT * INTO r FROM auction_registrations WHERE auction_id=p_car_id AND bidder_id=p_user_id FOR UPDATE;
  IF NOT FOUND OR r.eligibility_status <> 'eligible' OR r.terms_version IS DISTINCT FROM cfg->>'termsVersion' OR c.dealer_id=p_user_id THEN RAISE EXCEPTION 'Eligible registration required'; END IF;
  deadline:=LEAST((cfg->>'startsAt')::timestamptz,COALESCE((cfg->>'registrationDeadline')::timestamptz,(cfg->>'startsAt')::timestamptz));
  IF p_hold_type='commitment' THEN
    IF r.status NOT IN ('pending_commitment','expired') OR r.commitment_status='satisfied' OR NOT r.commitment_required THEN RAISE EXCEPTION 'Registration is not awaiting commitment evidence'; END IF;
    a:=r.commitment_amount;
  ELSE
    IF r.status<>'active' OR r.commitment_status<>'satisfied' THEN RAISE EXCEPTION 'Active bidder pass required for security deposit'; END IF;
    SELECT COALESCE((config->>'highValueDepositKes')::numeric,50000) INTO a FROM auction_platform_policies WHERE id=1;
  END IF;
  IF a IS NULL OR p_amount IS DISTINCT FROM a OR ref IS NULL OR ref !~ '^[A-Z0-9]{6,32}$' OR p_phone IS NULL OR p_phone !~ '^\+?[0-9]{9,15}$' THEN RAISE EXCEPTION 'Receipt, paying phone and exact required amount are required'; END IF;
  SELECT * INTO h FROM auction_security_holds WHERE auction_id=p_car_id AND bidder_id=p_user_id AND hold_type=p_hold_type AND status IN ('pending','held','refund_pending','applied') FOR UPDATE;
  IF FOUND THEN
    IF h.status='pending' AND h.custody='dealer' AND h.metadata#>>'{manualProof,receipt}'=ref AND h.amount=a AND h.metadata#>>'{manualProof,phone}'=p_phone THEN RETURN jsonb_build_object('holdId',h.id,'status','pending','idempotent',true); END IF;
    RAISE EXCEPTION 'An existing security payment must be resolved before submitting another';
  END IF;
  INSERT INTO auction_security_holds(auction_id,bidder_id,registration_id,hold_type,amount,status,custody,metadata)
  VALUES(p_car_id,p_user_id,r.id,p_hold_type,a,'pending','dealer',jsonb_build_object('manualProof',jsonb_build_object('receipt',ref,'phone',p_phone,'submittedAt',clock_timestamp(),'collection',dest)))
  RETURNING * INTO h;
  IF p_hold_type='commitment' THEN UPDATE auction_registrations SET commitment_status='payment_pending' WHERE id=r.id; END IF;
  INSERT INTO auction_registration_events(registration_id,event_type,actor_id,metadata) VALUES(r.id,'manual_security_submitted',p_user_id,jsonb_build_object('holdId',h.id,'type',p_hold_type));
  RETURN jsonb_build_object('holdId',h.id,'status','pending','idempotent',false);
END $$;
REVOKE ALL ON FUNCTION public.kayard_submit_manual_auction_security(uuid,uuid,text,text,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_submit_manual_auction_security(uuid,uuid,text,text,numeric,text) TO service_role;

-- Owner checks the actual receiving statement. Lock car -> registration -> hold so review cannot race admission/close.
CREATE OR REPLACE FUNCTION public.kayard_review_manual_auction_security(p_hold_id uuid,p_dealer_id uuid,p_decision text,p_receipt text,p_amount numeric,p_reason text,p_eligible boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE h auction_security_holds%ROWTYPE; r auction_registrations%ROWTYPE; c cars%ROWTYPE; cfg jsonb; proof jsonb; pid uuid; deadline timestamptz; active_ok boolean; new_status text; u users%ROWTYPE;
BEGIN
  SELECT * INTO h FROM auction_security_holds WHERE id=p_hold_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Manual security payment not found'; END IF;
  SELECT * INTO c FROM cars WHERE id=h.auction_id FOR UPDATE;
  IF c.dealer_id IS DISTINCT FROM p_dealer_id OR NOT EXISTS (SELECT 1 FROM users WHERE id=p_dealer_id AND role='dealer' AND status='approved' AND NOT COALESCE(is_banned,false) AND deleted_at IS NULL AND deactivated_at IS NULL) THEN RAISE EXCEPTION 'Not authorised for this auction'; END IF;
  SELECT * INTO r FROM auction_registrations WHERE id=h.registration_id FOR UPDATE;
  SELECT * INTO h FROM auction_security_holds WHERE id=p_hold_id FOR UPDATE;
  proof:=h.metadata->'manualProof';
  IF h.custody<>'dealer' OR proof IS NULL THEN RAISE EXCEPTION 'Not a manual security payment'; END IF;
  IF h.status<>'pending' THEN
    IF h.metadata->>'reviewDecision'=p_decision THEN RETURN jsonb_build_object('holdId',h.id,'status',h.status,'idempotent',true); END IF;
    RAISE EXCEPTION 'Payment has already been reviewed';
  END IF;
  IF p_decision='reject' THEN
    IF length(trim(coalesce(p_reason,'')))<4 THEN RAISE EXCEPTION 'A rejection reason is required'; END IF;
    UPDATE auction_security_holds SET status='failed',metadata=metadata||jsonb_build_object('reviewDecision','reject','reviewedBy',p_dealer_id,'reviewedAt',clock_timestamp(),'reason',left(p_reason,500)) WHERE id=h.id;
    IF h.hold_type='commitment' AND r.status='pending_commitment' THEN UPDATE auction_registrations SET commitment_status='failed' WHERE id=r.id; END IF;
    new_status:='failed';
  ELSIF p_decision='confirm' THEN
    IF upper(trim(p_receipt)) IS DISTINCT FROM proof->>'receipt' OR p_amount IS DISTINCT FROM h.amount THEN RAISE EXCEPTION 'Statement receipt and exact amount must match'; END IF;
    SELECT config INTO cfg FROM auction_setups WHERE car_id=c.id AND publication_status='published';
    SELECT * INTO u FROM users WHERE id=r.bidder_id FOR SHARE;
    deadline:=LEAST((cfg->>'startsAt')::timestamptz,COALESCE((cfg->>'registrationDeadline')::timestamptz,(cfg->>'startsAt')::timestamptz));
    active_ok:=COALESCE(p_eligible,false) AND u.id IS NOT NULL AND NOT COALESCE(u.is_banned,false)
      AND u.deleted_at IS NULL AND u.deactivated_at IS NULL AND COALESCE(u.status,'') NOT IN ('banned','suspended','rejected','deactivated','deleted')
      AND (cfg#>>'{bidderRequirements,phoneVerified}'='false' OR (u.phone_verified AND nullif(u.phone,'') IS NOT NULL))
      AND (cfg#>>'{bidderRequirements,emailVerified}' IS DISTINCT FROM 'true' OR u.email_verified)
      AND c.status='available' AND c.deleted_at IS NULL AND r.eligibility_status='eligible' AND r.terms_version=cfg->>'termsVersion'
      AND CASE WHEN h.hold_type='commitment' THEN r.status='pending_commitment' AND clock_timestamp()<deadline AND c.auction_status NOT IN ('live','ended','cancelled','suspended')
          ELSE r.status='active' AND r.commitment_status='satisfied' AND c.auction_status IN ('draft','live') AND (c.auction_status<>'live' OR c.auction_end>clock_timestamp()) END;
    -- Late/blocked money is recorded as dealer refund due, never a late pass.
    new_status:=CASE WHEN active_ok THEN 'held' ELSE 'refund_pending' END;
    pid:=kayard_manual_dealer_payment(c.id,r.bidder_id,h.amount,p_receipt,proof->>'phone',CASE WHEN h.hold_type='commitment' THEN 'bid_commitment' ELSE 'bid_security' END,p_dealer_id,proof->'collection');
    UPDATE auction_security_holds SET status=new_status,payment_transaction_id=pid,mpesa_receipt=upper(trim(p_receipt)),metadata=metadata||jsonb_build_object('reviewDecision','confirm','reviewedBy',p_dealer_id,'reviewedAt',clock_timestamp()) WHERE id=h.id;
    IF h.hold_type='commitment' THEN
      UPDATE auction_registrations SET commitment_status='satisfied',commitment_transaction_id=pid,commitment_receipt=upper(trim(p_receipt)),
        status=CASE WHEN active_ok THEN 'active' WHEN status IN ('suspended','withdrawn','disqualified','expired') THEN status ELSE 'expired' END,
        activated_at=CASE WHEN active_ok THEN clock_timestamp() ELSE activated_at END WHERE id=r.id;
    END IF;
  ELSE RAISE EXCEPTION 'Unknown review decision'; END IF;
  INSERT INTO auction_registration_events(registration_id,event_type,actor_id,metadata) VALUES(r.id,'manual_security_'||p_decision,p_dealer_id,jsonb_build_object('holdId',h.id,'paymentId',pid,'status',new_status,'reason',left(coalesce(p_reason,''),500)));
  RETURN jsonb_build_object('holdId',h.id,'status',new_status,'idempotent',false);
END $$;
REVOKE ALL ON FUNCTION public.kayard_review_manual_auction_security(uuid,uuid,text,text,numeric,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_review_manual_auction_security(uuid,uuid,text,text,numeric,text,boolean) TO service_role;
CREATE OR REPLACE FUNCTION public.kayard_guard_manual_receipt_reuse() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE ref text := upper(btrim(NEW.mpesa_receipt));
BEGIN
  IF NEW.status='success' AND ref IS NOT NULL AND ref<>'' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('auction-receipt:'||ref,0));
    IF EXISTS (SELECT 1 FROM payments p WHERE p.id IS DISTINCT FROM NEW.id AND p.status='success' AND upper(btrim(p.mpesa_receipt))=ref AND (p.mode='dealer_manual' OR NEW.mode='dealer_manual')) THEN
      RAISE EXCEPTION 'Payment receipt is already recorded';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayard_guard_manual_receipt_reuse() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_manual_receipt_reuse ON payments;
CREATE TRIGGER trg_manual_receipt_reuse BEFORE INSERT OR UPDATE OF status,mpesa_receipt,mode ON payments FOR EACH ROW EXECUTE FUNCTION public.kayard_guard_manual_receipt_reuse();

-- Prevent normal listing actions from withdrawing a published manual auction or bypassing its fixed schedule.
-- Moderation rejection remains available, while paid claims still reconcile in the money desk.
CREATE OR REPLACE FUNCTION public.kayard_lock_manual_auction_listing() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cfg jsonb;
BEGIN
  IF OLD.auction_status IN ('ended','cancelled') THEN RETURN NEW; END IF;
  SELECT config INTO cfg FROM auction_setups WHERE car_id=OLD.id AND publication_status='published' AND config#>>'{commitment,collectionMode}'='manual';
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status NOT IN ('available','rejected') THEN RAISE EXCEPTION 'AUCTION_OR_BID_LOCK: published auction must be resolved before listing status changes'; END IF;
  IF NEW.deleted_at IS DISTINCT FROM OLD.deleted_at OR NEW.dealer_id IS DISTINCT FROM OLD.dealer_id THEN RAISE EXCEPTION 'AUCTION_OR_BID_LOCK: published auction must be resolved before removal or ownership change'; END IF;
  IF NEW.auction_status='live' AND OLD.auction_status IS DISTINCT FROM 'live' AND clock_timestamp()<(cfg->>'startsAt')::timestamptz THEN RAISE EXCEPTION 'Published auction has not started'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayard_lock_manual_auction_listing() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_lock_manual_auction_listing ON cars;
CREATE TRIGGER trg_lock_manual_auction_listing BEFORE UPDATE ON cars FOR EACH ROW EXECUTE FUNCTION public.kayard_lock_manual_auction_listing();

-- Winner's remaining balance goes to the same published dealer receiving account.
ALTER TABLE auction_outcomes ADD COLUMN IF NOT EXISTS manual_balance_proof jsonb;
CREATE OR REPLACE FUNCTION public.kayard_submit_manual_auction_balance(p_car_id uuid,p_user_id uuid,p_receipt text,p_amount numeric,p_phone text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o auction_outcomes%ROWTYPE; dest jsonb; ref text:=upper(trim(p_receipt));
BEGIN
  SELECT * INTO o FROM auction_outcomes WHERE car_id=p_car_id FOR UPDATE;
  IF NOT FOUND OR o.winner_user_id IS DISTINCT FROM p_user_id OR o.settlement_mode<>'direct' OR o.status<>'payment_due' OR o.security_reconciliation_status<>'reconciled' OR o.payment_due_at<=clock_timestamp() THEN RAISE EXCEPTION 'No reconciled dealer balance is currently due'; END IF;
  dest:=kayard_manual_collection_current(p_car_id);
  IF dest IS NULL OR p_amount IS DISTINCT FROM o.payment_due_amount OR p_amount<=0 OR ref IS NULL OR ref !~ '^[A-Z0-9]{6,32}$' OR p_phone IS NULL OR p_phone !~ '^\+?[0-9]{9,15}$' THEN RAISE EXCEPTION 'Receipt, paying phone and exact outstanding balance are required'; END IF;
  IF o.manual_balance_proof->>'status'='pending' THEN
    IF o.manual_balance_proof->>'receipt'=ref AND o.manual_balance_proof->>'phone'=p_phone THEN RETURN jsonb_build_object('status','pending','idempotent',true); END IF;
    RAISE EXCEPTION 'An earlier balance claim is awaiting review';
  END IF;
  UPDATE auction_outcomes SET manual_balance_proof=jsonb_build_object('receipt',ref,'phone',p_phone,'amount',p_amount,'status','pending','submittedAt',clock_timestamp(),'collection',dest) WHERE id=o.id;
  RETURN jsonb_build_object('status','pending','idempotent',false);
END $$;
REVOKE ALL ON FUNCTION public.kayard_submit_manual_auction_balance(uuid,uuid,text,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_submit_manual_auction_balance(uuid,uuid,text,numeric,text) TO service_role;
CREATE OR REPLACE FUNCTION public.kayard_review_manual_auction_balance(p_outcome_id uuid,p_dealer_id uuid,p_decision text,p_receipt text,p_amount numeric,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE o auction_outcomes%ROWTYPE; proof jsonb; pid uuid; result jsonb;
BEGIN
  SELECT * INTO o FROM auction_outcomes WHERE id=p_outcome_id FOR UPDATE;
  IF NOT FOUND OR o.organizer_id IS DISTINCT FROM p_dealer_id OR NOT EXISTS (SELECT 1 FROM users WHERE id=p_dealer_id AND role='dealer' AND status='approved' AND NOT COALESCE(is_banned,false) AND deleted_at IS NULL AND deactivated_at IS NULL) THEN RAISE EXCEPTION 'Not authorised for this outcome'; END IF;
  proof:=o.manual_balance_proof;
  IF proof IS NULL THEN RAISE EXCEPTION 'No manual balance claim'; END IF;
  IF proof->>'status'=p_decision THEN RETURN jsonb_build_object('status',p_decision,'idempotent',true); END IF;
  IF proof->>'status'<>'pending' OR o.status<>'payment_due' OR o.settlement_mode<>'direct' OR o.security_reconciliation_status<>'reconciled' THEN RAISE EXCEPTION 'Balance is not awaiting review; contact support if money arrived after default'; END IF;
  IF p_decision='confirm' THEN
    IF p_amount IS DISTINCT FROM o.payment_due_amount OR p_amount IS DISTINCT FROM (proof->>'amount')::numeric OR upper(trim(p_receipt)) IS DISTINCT FROM proof->>'receipt' THEN RAISE EXCEPTION 'Statement receipt and exact balance must match'; END IF;
    pid:=kayard_manual_dealer_payment(o.car_id,o.winner_user_id,p_amount,p_receipt,proof->>'phone','auction_win',p_dealer_id,proof->'collection');
    result:=kayard_settle_auction_winner_payment_atomic(o.id,pid,o.winner_user_id,o.payment_due_amount,p_amount,upper(trim(p_receipt)));
    UPDATE cars SET sold=true,status='sold',"isPaid"=true,payment_status='paid' WHERE id=o.car_id;
  ELSIF p_decision='reject' THEN
    IF length(trim(coalesce(p_reason,'')))<4 THEN RAISE EXCEPTION 'A rejection reason is required'; END IF;
  ELSE RAISE EXCEPTION 'Unknown review decision'; END IF;
  UPDATE auction_outcomes SET manual_balance_proof=proof||jsonb_build_object('status',p_decision,'reviewedBy',p_dealer_id,'reviewedAt',clock_timestamp(),'reason',left(coalesce(p_reason,''),500),'paymentId',pid) WHERE id=o.id;
  RETURN jsonb_build_object('status',p_decision,'idempotent',false);
END $$;
REVOKE ALL ON FUNCTION public.kayard_review_manual_auction_balance(uuid,uuid,text,text,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_review_manual_auction_balance(uuid,uuid,text,text,numeric,text) TO service_role;
CREATE OR REPLACE FUNCTION public.kayard_guard_collection_account_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
  IF (NEW.kind,NEW.shortcode,NEW.till_number,NEW.collection_mode,NEW.account_label) IS DISTINCT FROM (OLD.kind,OLD.shortcode,OLD.till_number,OLD.collection_mode,OLD.account_label)
    AND EXISTS (SELECT 1 FROM auction_setups s JOIN cars c ON c.id=s.car_id
      WHERE s.organizer_id=OLD.user_id AND s.publication_status='published' AND s.config#>>'{commitment,recipient}'='organizer'
      AND (c.auction_status IN ('draft','live') OR EXISTS(SELECT 1 FROM auction_outcomes o WHERE o.car_id=c.id AND o.status='payment_due'))) THEN
    RAISE EXCEPTION 'Resolve published auctions and outstanding balances before changing the receiving account';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayard_guard_collection_account_change() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_guard_collection_account_change ON dealer_payment_accounts;
CREATE TRIGGER trg_guard_collection_account_change BEFORE UPDATE ON dealer_payment_accounts FOR EACH ROW EXECUTE FUNCTION public.kayard_guard_collection_account_change();
CREATE OR REPLACE FUNCTION kayard_close_auction_atomic(
  p_car_id UUID,
  p_winner_bid_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_car cars%ROWTYPE;
  v_winner bids%ROWTYPE;
  v_final_bid NUMERIC := 0;
  v_winner_json JSONB := NULL;
  v_total INTEGER := 0;
  v_reserve_met BOOLEAN := true;
  v_manual JSONB;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  SELECT config INTO v_manual FROM auction_setups WHERE car_id=p_car_id AND publication_status='published' AND config#>>'{commitment,collectionMode}'='manual';
  IF v_manual IS NOT NULL AND v_car.auction_status IN ('draft','live') THEN
    IF v_car.auction_end IS NULL OR v_car.auction_end > clock_timestamp() THEN RAISE EXCEPTION 'Published auction bidding window has not ended'; END IF;
    IF p_winner_bid_id IS NOT NULL THEN RAISE EXCEPTION 'Scheduled live auction winner is determined by the highest valid bid'; END IF;
    IF v_car.auction_status='draft' THEN
      UPDATE cars SET auction_status='ended',allow_bid=false,allow_buy=COALESCE((v_manual#>>'{manualCollection,previousAllowBuy}')::boolean,false),winner=NULL,updated_at=now() WHERE id=p_car_id;
      RETURN jsonb_build_object('success',true,'already_closed',false,'winner',NULL,'final_bid',0,'total_bids',0,'reserve_met',false);
    END IF;
  END IF;
  IF v_car.auction_status <> 'live' THEN
    SELECT COUNT(*) INTO v_total FROM bids WHERE car_id = p_car_id AND status IN ('paid','won','lost');
    RETURN jsonb_build_object(
      'success', true, 'already_closed', true,
      'winner', v_car.winner, 'final_bid', COALESCE(v_car.current_bid, 0),
      'total_bids', v_total
    );
  END IF;

  IF p_winner_bid_id IS NOT NULL THEN
    SELECT * INTO v_winner FROM bids
     WHERE id = p_winner_bid_id AND car_id = p_car_id AND status = 'paid'
     FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Selected winner bid is not a confirmed bid for this auction'; END IF;
  ELSE
    SELECT * INTO v_winner FROM bids
     WHERE car_id = p_car_id AND status = 'paid'
     ORDER BY amount DESC, created_at ASC
     LIMIT 1
     FOR UPDATE;
  END IF;

  IF v_winner.id IS NOT NULL THEN
    v_final_bid := v_winner.amount;
    v_reserve_met := v_car.reserve_mode IS DISTINCT FROM 'hard'
      OR v_car.reserve_price IS NULL
      OR v_winner.amount >= v_car.reserve_price;
  END IF;

  UPDATE cars
     SET auction_status = 'ended', allow_bid = false, updated_at = now()
   WHERE id = p_car_id;

  IF v_winner.id IS NOT NULL AND v_reserve_met THEN
    v_winner_json := jsonb_build_object('user', v_winner.user_id, 'amount', v_winner.amount, 'bidId', v_winner.id, 'bidderTag', v_winner.bidder_tag);
    UPDATE bids SET status = 'won' WHERE id = v_winner.id;
    UPDATE bids SET status = 'lost' WHERE car_id = p_car_id AND status = 'paid' AND id <> v_winner.id;
    UPDATE cars
       SET current_bid = v_winner.amount,
           highest_bidder_id = v_winner.user_id,
           winner = v_winner_json,
           sold = true,
           status = 'sold',
           updated_at = now()
     WHERE id = p_car_id;
  ELSE
    UPDATE bids SET status = 'lost' WHERE car_id = p_car_id AND status = 'paid';
    UPDATE cars SET winner = NULL, sold = false, allow_buy = CASE WHEN v_manual IS NOT NULL THEN COALESCE((v_manual#>>'{manualCollection,previousAllowBuy}')::boolean,false) ELSE allow_buy END, updated_at = now() WHERE id = p_car_id;
  END IF;

  SELECT COUNT(*) INTO v_total FROM bids WHERE car_id = p_car_id AND status IN ('paid','won','lost');

  RETURN jsonb_build_object(
    'success', true,
    'already_closed', false,
    'winner', v_winner_json,
    'winner_bid_id', CASE WHEN v_winner_json IS NULL THEN NULL ELSE v_winner.id END,
    'final_bid', v_final_bid,
    'total_bids', v_total,
    'reserve_met', v_reserve_met
  );
END;
$$;

REVOKE ALL ON FUNCTION kayard_close_auction_atomic(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION kayard_close_auction_atomic(uuid,uuid) TO service_role;

DO $verify$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['auction_comment_reports', 'auction_comments', 'auction_daily_visits', 'auction_follows', 'auction_fulfilment_events', 'auction_likes', 'auction_platform_fees', 'auction_registration_events', 'auction_registrations', 'auction_security_holds', 'auction_watch_peaks', 'dealer_balance_payment_methods', 'dealer_payment_accounts', 'personal_auction_grants', 'private_seller_auction_evidence_events', 'private_seller_auction_proposals', 'vehicle_custody_capabilities', 'vehicle_custody_capability_events', 'wallet_transactions', 'wallet_withdrawals', 'wallets'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid=to_regclass(format('public.%I',t)) AND relrowsecurity)
       OR EXISTS (SELECT 1 FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) p WHERE NOT has_table_privilege('service_role',format('public.%I',t),p))
       OR has_table_privilege('anon',format('public.%I',t),'INSERT,UPDATE,DELETE')
       OR has_table_privilege('authenticated',format('public.%I',t),'INSERT,UPDATE,DELETE') THEN
       RAISE EXCEPTION 'Unexpected access control on reconciled table %',t;
    END IF;
  END LOOP;
  IF has_sequence_privilege('anon','public.kayard_vehicle_payment_reference_seq','USAGE,SELECT,UPDATE') OR has_sequence_privilege('authenticated','public.kayard_vehicle_payment_reference_seq','USAGE,SELECT,UPDATE') OR has_sequence_privilege('service_role','public.kayard_vehicle_payment_reference_seq','USAGE,SELECT,UPDATE') THEN
    RAISE EXCEPTION 'Client can modify or read vehicle reference sequence';
  END IF;
  IF EXISTS(SELECT 1 FROM cars WHERE payment_reference IS NULL OR payment_reference !~ '^KY[0-9]{10}$') OR
     EXISTS(SELECT 1 FROM cars GROUP BY payment_reference HAVING count(*)>1) THEN
      RAISE EXCEPTION 'Vehicle references are not valid and unique';
  END IF;
  IF EXISTS (SELECT 1 FROM system_settings WHERE key='dealer_listing_policy' AND value->>'subscriptionRequired'='true') OR
     EXISTS (SELECT 1 FROM auction_platform_policies WHERE id=1 AND config->>'allowCommitmentOnlyDealerAuctions'='true') THEN
      RAISE EXCEPTION 'Commercial or auction activation changed unexpectedly';
  END IF;
END $verify$;
COMMIT;
SELECT 'LOCAL AUCTION RECONCILIATION SQL APPLIED — schema checks and application acceptance still required' AS result;

