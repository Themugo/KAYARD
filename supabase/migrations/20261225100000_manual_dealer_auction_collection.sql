-- Dealer-owned manual collection. No platform custody or synthetic provider confirmation.
BEGIN;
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
COMMIT;
