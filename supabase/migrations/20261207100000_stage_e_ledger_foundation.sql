-- Stage E1: double-entry ledger foundation (additive; legacy ledger_entries / kayad_post_ledger_entry_atomic are NOT modified).
-- Prerequisites: ledger_accounts (code unique, type check), roles service_role/anon/authenticated.
-- Rollback / forward recovery: while ledger_transactions is empty: DROP the objects created here (see end of file).
-- After the first posted transaction: forward recovery only (post reversing transactions); never drop.
-- NOT APPLIED TO HOSTED. Requires owner authorisation (see docs/migration/stage-e).

-- 1. Chart additions (idempotent; never alters an existing account).
INSERT INTO public.ledger_accounts (code, name, type, category, description) VALUES
 ('1000','Cash - M-Pesa','asset','cash','Money received from or paid to the payment provider'),
 ('2000','Escrow Payable','liability','escrow','Obligation for funds held in escrow'),
 ('2100','Refund Payable','liability','refund','Refunds approved/initiated, not yet paid'),
 ('2300','B2C Disbursement Payable','liability','payout','Approved payouts awaiting provider confirmation (D5 resolution of account 5000 clash)'),
 ('4000','Commission Revenue','revenue','revenue','Platform commission recognised'),
 ('4100','Subscription Revenue','revenue','revenue','Dealer subscription income'),
 ('5100','Inspection Provider Payable','liability','payable','Owed to inspection providers')
ON CONFLICT (code) DO NOTHING;
-- Conditional accounts (owner decisions DEC-F4, DEC-B6): seeded only if absent, same meaning as local seed.
INSERT INTO public.ledger_accounts (code, name, type, category, description) VALUES
 ('1200','Bank Account','asset','cash','Bank settlement account (only if bank rails are used)'),
 ('4400','Auction Bid Confirmation Revenue','revenue','revenue','Auction bid confirmation fee'),
 ('4410','Auction Security Forfeiture Revenue','revenue','revenue','Forfeited auction winner security')
ON CONFLICT (code) DO NOTHING;
-- 1100, 2200, 3000, 4200, 4300, 5000: deliberately NOT touched (unresolved decision DEC-F1 / no consumer / DEC-F2).

-- 2. Tables
CREATE TABLE IF NOT EXISTS public.ledger_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  txn_type text NOT NULL,
  currency text NOT NULL DEFAULT 'KES' CHECK (currency = 'KES'),
  reference text NOT NULL,
  idempotency_key text NOT NULL,
  payload_hash text NOT NULL,
  provider text,
  provider_reference text,
  source_table text,
  source_id text,
  actor_id uuid,
  actor_kind text NOT NULL DEFAULT 'service' CHECK (actor_kind IN ('user','admin','superadmin','service','provider_callback')),
  op_class text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','posted','failed','reversed')),
  reverses_txn_id uuid REFERENCES public.ledger_transactions(id),
  reason text,
  audit jsonb NOT NULL DEFAULT '{}'::jsonb,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  posted_at timestamptz,
  CONSTRAINT ledger_txn_idem UNIQUE (txn_type, idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS ledger_txn_reverses_once ON public.ledger_transactions (reverses_txn_id) WHERE reverses_txn_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ledger_txn_provider_ref ON public.ledger_transactions (provider, provider_reference, txn_type) WHERE provider_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS ledger_txn_source ON public.ledger_transactions (source_table, source_id);

CREATE TABLE IF NOT EXISTS public.ledger_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  txn_id uuid NOT NULL REFERENCES public.ledger_transactions(id),
  line_no integer NOT NULL,
  account_code text NOT NULL REFERENCES public.ledger_accounts(code),
  side text NOT NULL CHECK (side IN ('D','C')),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  UNIQUE (txn_id, line_no)
);
CREATE INDEX IF NOT EXISTS ledger_lines_account ON public.ledger_lines (account_code);

ALTER TABLE public.ledger_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ledger_transactions, public.ledger_lines FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ledger_transactions, public.ledger_lines TO service_role;

-- 3. Immutability and balance enforcement (database-enforced, not caller-enforced)
CREATE OR REPLACE FUNCTION public.kayad_fin_lines_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_status text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'ledger_lines are immutable (%).', TG_OP USING ERRCODE = '55000';
  END IF;
  SELECT status INTO v_status FROM public.ledger_transactions WHERE id = NEW.txn_id;
  IF v_status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'cannot add lines to a % transaction', v_status USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_ledger_lines_guard ON public.ledger_lines;
CREATE TRIGGER trg_ledger_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON public.ledger_lines
  FOR EACH ROW EXECUTE FUNCTION public.kayad_fin_lines_guard();
DROP TRIGGER IF EXISTS trg_ledger_lines_truncate ON public.ledger_lines;
CREATE TRIGGER trg_ledger_lines_truncate BEFORE TRUNCATE ON public.ledger_lines
  FOR EACH STATEMENT EXECUTE FUNCTION public.kayad_fin_lines_guard();

CREATE OR REPLACE FUNCTION public.kayad_fin_txn_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_d numeric; v_c numeric; v_n integer;
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'ledger_transactions cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.id, NEW.txn_type, NEW.currency, NEW.reference, NEW.idempotency_key, NEW.payload_hash, NEW.op_class, NEW.created_at, NEW.reverses_txn_id)
       IS DISTINCT FROM (OLD.id, OLD.txn_type, OLD.currency, OLD.reference, OLD.idempotency_key, OLD.payload_hash, OLD.op_class, OLD.created_at, OLD.reverses_txn_id) THEN
      RAISE EXCEPTION 'ledger transaction identity fields are immutable' USING ERRCODE = '55000';
    END IF;
    IF NOT ((OLD.status = 'pending' AND NEW.status IN ('posted','failed'))
         OR (OLD.status = 'posted' AND NEW.status IN ('posted','reversed'))
         OR (OLD.status = NEW.status AND OLD.status IN ('failed','reversed'))) THEN
      RAISE EXCEPTION 'illegal ledger transaction status transition % -> %', OLD.status, NEW.status USING ERRCODE = '55000';
    END IF;
    IF OLD.status IN ('failed','reversed') AND NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'terminal ledger transaction is immutable' USING ERRCODE = '55000';
    END IF;
    IF OLD.status = 'posted' AND NEW.status = 'posted' AND NEW IS DISTINCT FROM OLD THEN
      RAISE EXCEPTION 'posted ledger transaction is immutable' USING ERRCODE = '55000';
    END IF;
    IF OLD.status = 'pending' AND NEW.status = 'posted' THEN
      SELECT COALESCE(SUM(amount_minor) FILTER (WHERE side='D'),0), COALESCE(SUM(amount_minor) FILTER (WHERE side='C'),0), COUNT(*)
        INTO v_d, v_c, v_n FROM public.ledger_lines WHERE txn_id = NEW.id;
      IF v_n < 2 OR v_d <> v_c OR v_d = 0 THEN
        RAISE EXCEPTION 'ledger transaction % does not balance (debits %, credits %, lines %)', NEW.id, v_d, v_c, v_n USING ERRCODE = '23514';
      END IF;
      NEW.posted_at := now();
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_ledger_txn_guard ON public.ledger_transactions;
CREATE TRIGGER trg_ledger_txn_guard BEFORE UPDATE OR DELETE ON public.ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION public.kayad_fin_txn_guard();
DROP TRIGGER IF EXISTS trg_ledger_txn_truncate ON public.ledger_transactions;
CREATE TRIGGER trg_ledger_txn_truncate BEFORE TRUNCATE ON public.ledger_transactions
  FOR EACH STATEMENT EXECUTE FUNCTION public.kayad_fin_txn_guard();
-- Posted-state integrity if the row is inserted directly as posted is blocked here:
CREATE OR REPLACE FUNCTION public.kayad_fin_txn_insert_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status <> 'pending' THEN
    RAISE EXCEPTION 'ledger transactions must be inserted as pending' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_ledger_txn_insert_guard ON public.ledger_transactions;
CREATE TRIGGER trg_ledger_txn_insert_guard BEFORE INSERT ON public.ledger_transactions
  FOR EACH ROW EXECUTE FUNCTION public.kayad_fin_txn_insert_guard();

-- 4. Derived balances (type-aware). Source of truth for the new ledger; ledger_accounts.balance remains the legacy ledger's cache.
CREATE OR REPLACE VIEW public.ledger_account_balances_v AS
SELECT a.code, a.name, a.type,
  COALESCE(SUM(CASE WHEN t.status IN ('posted','reversed') THEN
     CASE WHEN a.type IN ('asset','expense') THEN (CASE l.side WHEN 'D' THEN l.amount_minor ELSE -l.amount_minor END)
          ELSE (CASE l.side WHEN 'C' THEN l.amount_minor ELSE -l.amount_minor END) END END),0)::bigint AS balance_minor
FROM public.ledger_accounts a
LEFT JOIN public.ledger_lines l ON l.account_code = a.code
LEFT JOIN public.ledger_transactions t ON t.id = l.txn_id
GROUP BY a.code, a.name, a.type;
REVOKE ALL ON public.ledger_account_balances_v FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ledger_account_balances_v TO service_role;

-- 5. Posting primitive. p_lines = [{"account":"1000","side":"D","amount_minor":1000}, ...]
CREATE OR REPLACE FUNCTION public.kayad_fin_post(
  p_txn_type text, p_reference text, p_idempotency_key text, p_lines jsonb,
  p_op_class text, p_actor uuid DEFAULT NULL, p_actor_kind text DEFAULT 'service',
  p_source_table text DEFAULT NULL, p_source_id text DEFAULT NULL,
  p_provider text DEFAULT NULL, p_provider_reference text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb, p_forbid_negative text[] DEFAULT '{}',
  p_emergency boolean DEFAULT false, p_currency text DEFAULT 'KES',
  p_reverses uuid DEFAULT NULL, p_reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_hash text; v_existing public.ledger_transactions%ROWTYPE; v_id uuid; v_line jsonb; v_i int := 0;
  v_amt numeric; v_acc text; v_codes text[];
  v_bal bigint; v_type text;
BEGIN
  IF p_txn_type IS NULL OR p_reference IS NULL OR p_idempotency_key IS NULL OR length(p_idempotency_key) < 8 THEN
    RAISE EXCEPTION 'FIN_INVALID_ARGUMENT: txn_type, reference and idempotency_key (>=8 chars) required' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(p_currency,'KES') <> 'KES' THEN RAISE EXCEPTION 'FIN_CURRENCY_UNSUPPORTED: %', p_currency USING ERRCODE = '22023'; END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) < 2 THEN
    RAISE EXCEPTION 'FIN_INVALID_LINES: at least two lines required' USING ERRCODE = '22023';
  END IF;
  -- authoritative pause check inside this transaction
  PERFORM public.kayad_fin_assert_open(p_op_class, p_emergency, p_actor);
  v_hash := md5(p_lines::text || '|' || p_op_class || '|' || p_reference || '|' || COALESCE(p_reverses::text,''));
  PERFORM pg_advisory_xact_lock(hashtextextended('fin:' || p_txn_type || ':' || p_idempotency_key, 0));
  SELECT * INTO v_existing FROM public.ledger_transactions WHERE txn_type = p_txn_type AND idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing.payload_hash <> v_hash THEN
      RAISE EXCEPTION 'FIN_IDEMPOTENCY_KEY_REUSED: same key with different payload' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('id', v_existing.id, 'status', v_existing.status, 'idempotent', true);
  END IF;
  IF p_provider_reference IS NOT NULL AND EXISTS (SELECT 1 FROM public.ledger_transactions WHERE provider IS NOT DISTINCT FROM p_provider AND provider_reference = p_provider_reference AND txn_type = p_txn_type) THEN
    RAISE EXCEPTION 'FIN_PROVIDER_REFERENCE_DUPLICATE: %', p_provider_reference USING ERRCODE = '23505';
  END IF;
  -- validate lines before inserting anything
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_acc := v_line->>'account';
    IF v_acc IS NULL OR NOT EXISTS (SELECT 1 FROM public.ledger_accounts WHERE code = v_acc) THEN
      RAISE EXCEPTION 'FIN_ACCOUNT_NOT_FOUND: %', COALESCE(v_acc,'<null>') USING ERRCODE = '23503';
    END IF;
    IF (v_line->>'side') NOT IN ('D','C') THEN RAISE EXCEPTION 'FIN_INVALID_SIDE' USING ERRCODE = '22023'; END IF;
    IF jsonb_typeof(v_line->'amount_minor') <> 'number' THEN RAISE EXCEPTION 'FIN_INVALID_AMOUNT: must be a JSON number' USING ERRCODE = '22023'; END IF;
    v_amt := (v_line->>'amount_minor')::numeric;
    IF v_amt <= 0 OR v_amt <> trunc(v_amt) OR v_amt > 9007199254740991 THEN
      RAISE EXCEPTION 'FIN_INVALID_AMOUNT: % (positive whole minor units up to 2^53-1)', v_amt USING ERRCODE = '22003';
    END IF;
  END LOOP;
  -- deterministic lock order on affected accounts (deadlock avoidance + negative-balance serialisation)
  SELECT array_agg(DISTINCT e->>'account' ORDER BY e->>'account') INTO v_codes FROM jsonb_array_elements(p_lines) e;
  PERFORM 1 FROM public.ledger_accounts WHERE code = ANY(v_codes) ORDER BY code FOR UPDATE;
  INSERT INTO public.ledger_transactions (txn_type, currency, reference, idempotency_key, payload_hash, provider, provider_reference,
      source_table, source_id, actor_id, actor_kind, op_class, reverses_txn_id, reason, metadata, audit)
  VALUES (p_txn_type, 'KES', p_reference, p_idempotency_key, v_hash, p_provider, p_provider_reference,
      p_source_table, p_source_id, p_actor, p_actor_kind, p_op_class, p_reverses, p_reason, COALESCE(p_metadata,'{}'::jsonb),
      jsonb_build_object('emergency', p_emergency, 'recorded_at', now()))
  RETURNING id INTO v_id;
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_i := v_i + 1;
    INSERT INTO public.ledger_lines (txn_id, line_no, account_code, side, amount_minor)
    VALUES (v_id, v_i, v_line->>'account', v_line->>'side', (v_line->>'amount_minor')::numeric::bigint);
  END LOOP;
  UPDATE public.ledger_transactions SET status = 'posted' WHERE id = v_id;  -- balance enforced by trigger
  IF p_reverses IS NOT NULL THEN
    UPDATE public.ledger_transactions SET status = 'reversed' WHERE id = p_reverses AND status = 'posted';
    IF NOT FOUND THEN RAISE EXCEPTION 'FIN_REVERSAL_TARGET_NOT_POSTED' USING ERRCODE = '55000'; END IF;
  END IF;
  -- negative balance protection for requested accounts (after posting, inside same transaction -> rollback on violation)
  IF array_length(p_forbid_negative,1) IS NOT NULL THEN
    FOR v_acc IN SELECT unnest(p_forbid_negative) LOOP
      SELECT balance_minor INTO v_bal FROM public.ledger_account_balances_v WHERE code = v_acc;
      IF v_bal < 0 THEN RAISE EXCEPTION 'FIN_INSUFFICIENT_BALANCE: account % would be %', v_acc, v_bal USING ERRCODE = '23514'; END IF;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('id', v_id, 'status', 'posted', 'idempotent', false);
END $$;

CREATE OR REPLACE FUNCTION public.kayad_fin_reverse(p_txn_id uuid, p_reason text, p_idempotency_key text, p_actor uuid, p_emergency boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_t public.ledger_transactions%ROWTYPE; v_lines jsonb;
BEGIN
  IF p_reason IS NULL OR length(btrim(p_reason)) < 3 THEN RAISE EXCEPTION 'FIN_REASON_REQUIRED' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_t FROM public.ledger_transactions WHERE id = p_txn_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FIN_TXN_NOT_FOUND' USING ERRCODE = '02000'; END IF;
  IF v_t.status <> 'posted' THEN
    -- idempotent replay of the same reversal
    IF v_t.status = 'reversed' AND EXISTS (SELECT 1 FROM public.ledger_transactions r WHERE r.reverses_txn_id = v_t.id AND r.idempotency_key = p_idempotency_key) THEN
      RETURN jsonb_build_object('id', (SELECT id FROM public.ledger_transactions WHERE reverses_txn_id = v_t.id), 'status','posted','idempotent', true);
    END IF;
    RAISE EXCEPTION 'FIN_REVERSAL_TARGET_NOT_POSTED: status %', v_t.status USING ERRCODE = '55000';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('account', account_code, 'side', CASE side WHEN 'D' THEN 'C' ELSE 'D' END, 'amount_minor', amount_minor) ORDER BY line_no)
    INTO v_lines FROM public.ledger_lines WHERE txn_id = v_t.id;
  RETURN public.kayad_fin_post('reversal:' || v_t.txn_type, 'REV-' || v_t.reference, p_idempotency_key, v_lines, 'REVERSAL', p_actor, 'admin',
      v_t.source_table, v_t.source_id, NULL, NULL, '{}'::jsonb, '{}', p_emergency, 'KES', v_t.id, p_reason);
END $$;

REVOKE ALL ON FUNCTION public.kayad_fin_lines_guard(), public.kayad_fin_txn_guard(), public.kayad_fin_txn_insert_guard() FROM PUBLIC, anon, authenticated;
-- kayad_fin_post / kayad_fin_reverse / kayad_fin_assert_open grants are set in the financial-controls migration (depends on it).

-- Rollback (ONLY while ledger_transactions is empty):
--   DROP VIEW public.ledger_account_balances_v; DROP FUNCTION public.kayad_fin_reverse(uuid,text,text,uuid,boolean);
--   DROP FUNCTION public.kayad_fin_post(text,text,text,jsonb,text,uuid,text,text,text,text,text,jsonb,text[],boolean,text,uuid,text);
--   DROP TABLE public.ledger_lines; DROP TABLE public.ledger_transactions; (seeded accounts may be removed only if they have no lines)
