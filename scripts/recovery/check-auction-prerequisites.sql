-- Read-only inventory of canonical auction prerequisites on the disconnected
-- production-restore rehearsal database. No application data is selected.
-- Missing entries require a reviewed additive reconciliation, NOT blind replay.
-- A PASS here is a presence check only; definitions, RLS, permissions, historical
-- records, integration behaviour and migration rehearsals still require review.
BEGIN TRANSACTION READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, public;

WITH required_tables(table_name) AS (
  VALUES ('cars'), ('users'), ('bids'), ('payments'), ('system_settings'),
    ('auction_setups'), ('auction_setup_amendments'), ('auction_platform_policies'),
    ('auction_registrations'), ('auction_registration_events'), ('auction_security_holds'),
    ('auction_outcomes'), ('auction_fulfilment_events'), ('auction_platform_fees'),
    ('dealer_payment_accounts'), ('dealer_balance_payment_methods'),
    ('wallets'), ('wallet_transactions'), ('wallet_withdrawals'),
    ('auction_follows'), ('auction_likes'), ('auction_comments'), ('auction_comment_reports'),
    ('auction_daily_visits'), ('auction_watch_peaks'), ('personal_auction_grants'),
    ('private_seller_auction_proposals'), ('private_seller_auction_evidence_events'),
    ('vehicle_custody_capabilities')
),
required_column_groups(table_name, column_names) AS (
  VALUES
    ('cars', 'id dealer_id status deleted_at price allow_bid allow_buy auction_status auction_start_time auction_end starting_bid current_bid highest_bidder_id bids_count extension_count reserve_mode reserve_price winner sold isPaid payment_status updated_at'),
    ('users', 'id role status is_banned deleted_at deactivated_at phone_verified phone email_verified'),
    ('bids', 'id car_id user_id amount max_bid is_auto bidder_tag phone status checkout_request_id created_at'),
    ('payments', 'id user_id car_id amount type status mode phone mpesa_receipt paid_at processed metadata'),
    ('auction_setups', 'car_id organizer_id publication_status config'),
    ('auction_platform_policies', 'id config'),
    ('auction_registrations', 'id auction_id bidder_id status eligibility_status commitment_required commitment_status commitment_amount commitment_transaction_id commitment_receipt terms_version bidder_number activated_at'),
    ('auction_registration_events', 'registration_id event_type actor_id metadata'),
    ('auction_security_holds', 'id auction_id bidder_id registration_id hold_type amount status custody metadata payment_transaction_id mpesa_receipt'),
    ('dealer_payment_accounts', 'id user_id status kind shortcode till_number account_label credentials_enc'),
    ('auction_outcomes', 'id car_id organizer_id winner_user_id auction_setup_id status winning_bid_id winning_amount reserve_met settlement_mode payment_status payment_due_at payment_due_amount security_reconciliation_status collection_status transfer_status collection_reference collection_at transfer_reference transfer_at owner_vehicle_id completed_at'),
    ('auction_fulfilment_events', 'auction_outcome_id event_type actor_id metadata')
),
required_columns AS (
  SELECT table_name, unnest(string_to_array(column_names, ' ')) AS column_name
  FROM required_column_groups
),
required_functions(signature) AS (
  VALUES
    ('public.kayard_private_seller_assert_eligible(uuid)'),
    ('public.kayard_settle_auction_winner_payment_atomic(uuid,uuid,uuid,numeric,numeric,text)'),
    ('public.kayard_reconcile_auction_security_holds_atomic(uuid,uuid,uuid)'),
    ('public.kayard_settle_auction_security_hold_atomic(text,boolean,text)'),
    ('public.kayard_reaward_auction_outcome_atomic(uuid,uuid,uuid,uuid,timestamptz)'),
    ('public.kayard_start_scheduled_auction_atomic(uuid,timestamptz,numeric,numeric,text)'),
    ('public.kayard_auction_refund_to_wallet_atomic(uuid,uuid,text)'),
    ('public.gov__dealer_may_publish(uuid)'),
    ('public.kayard_create_dealer_listing_atomic(uuid,jsonb,text,text)')
),
checks AS (
  SELECT 'table' AS kind, 'public.' || table_name AS item,
         to_regclass(format('public.%I', table_name)) IS NOT NULL AS present
  FROM required_tables
  UNION ALL
  SELECT 'column', 'public.' || t.table_name || '.' || t.column_name,
         EXISTS (SELECT 1 FROM pg_catalog.pg_attribute a
                 WHERE a.attrelid = to_regclass(format('public.%I', t.table_name))
                   AND a.attname = t.column_name AND a.attnum > 0 AND NOT a.attisdropped)
  FROM required_columns t
  UNION ALL
  SELECT 'function', signature, to_regprocedure(signature) IS NOT NULL
  FROM required_functions
)
SELECT kind, item, CASE WHEN present THEN 'PRESENT' ELSE 'MISSING' END AS status
FROM checks
WHERE NOT present
UNION ALL
SELECT 'summary', 'checked=' || count(*) || '; missing=' || count(*) FILTER (WHERE NOT present),
       CASE WHEN bool_and(present) THEN 'PRESENCE PASS ONLY' ELSE 'RECONCILIATION REQUIRED' END
FROM checks
ORDER BY kind, item;

ROLLBACK;
