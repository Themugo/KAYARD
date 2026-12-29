-- Additive review candidate. New dealer-direct outcomes only: historic sales,
-- existing liabilities and bidder/dealer money are deliberately untouched.
ALTER TABLE public.auction_outcomes ADD COLUMN IF NOT EXISTS fee_policy_snapshot jsonb;
ALTER TABLE public.auction_platform_fees ADD COLUMN IF NOT EXISTS calculation_snapshot jsonb;

-- Policy mutations must go through the permission-checked server route;
-- existing SELECT policy remains available for authorised administrative reads.
DROP POLICY IF EXISTS auction_platform_policy_admin_write ON public.auction_platform_policies;

CREATE OR REPLACE FUNCTION public.kayard_capture_dealer_auction_fee_policy()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE cfg jsonb;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.fee_policy_snapshot := OLD.fee_policy_snapshot;
    RETURN NEW;
  END IF;
  NEW.fee_policy_snapshot := NULL;
  IF NEW.settlement_mode <> 'direct' OR NOT EXISTS (
    SELECT 1 FROM users WHERE id = NEW.organizer_id AND role = 'dealer'
  ) THEN RETURN NEW; END IF;
  SELECT config INTO cfg FROM auction_platform_policies WHERE id=1;
  IF cfg IS NULL OR cfg->>'successFeeActive' IS DISTINCT FROM 'true'
    OR cfg->>'successFeeMode' NOT IN ('above_reserve','fixed')
    OR COALESCE(cfg->>'successFeePolicyVersion','') !~ '^[1-9][0-9]*$'
    OR COALESCE(cfg->>'successFeeEffectiveAt','') = ''
    THEN RETURN NEW; END IF;
  -- The policy API stores a normalized UTC timestamp. A malformed legacy
  -- configuration must not create a liability or prevent auction closure.
  BEGIN
    IF (cfg->>'successFeeEffectiveAt')::timestamptz > now() THEN RETURN NEW; END IF;
    NEW.fee_policy_snapshot := jsonb_build_object(
      'successFeeMode',cfg->'successFeeMode',
      'successFeeActive',true,
      'successFeePercent',cfg->'successFeePercent',
      'successFeeFixedKes',cfg->'successFeeFixedKes',
      'successFeeMinKes',cfg->'successFeeMinKes',
      'successFeeMaxKes',cfg->'successFeeMaxKes',
      'successFeeEffectiveAt',cfg->'successFeeEffectiveAt',
      'successFeePolicyVersion',cfg->'successFeePolicyVersion',
      'capturedAt', now()
    );
  EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
    NEW.fee_policy_snapshot := NULL;
  END;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayard_capture_dealer_auction_fee_policy() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS kayard_capture_dealer_auction_fee_policy ON public.auction_outcomes;
CREATE TRIGGER kayard_capture_dealer_auction_fee_policy BEFORE INSERT OR UPDATE OF fee_policy_snapshot ON public.auction_outcomes
FOR EACH ROW EXECUTE FUNCTION public.kayard_capture_dealer_auction_fee_policy();

CREATE OR REPLACE FUNCTION public.kayard_accrue_completed_dealer_auction_fee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  p jsonb := NEW.fee_policy_snapshot;
  cfg jsonb;
  reserve numeric;
  basis numeric;
  fee numeric;
  pct numeric;
  min_fee numeric;
  max_fee numeric;
BEGIN
  IF NEW.status <> 'completed' OR NEW.payment_status <> 'paid'
     OR NEW.collection_status <> 'collected' OR NEW.transfer_status <> 'completed'
     OR NEW.winner_user_id IS NULL OR NEW.reserve_met IS DISTINCT FROM true
     OR NEW.settlement_mode <> 'direct' OR NEW.winning_amount <= 0
     OR NEW.winning_amount <> trunc(NEW.winning_amount) OR p IS NULL
     OR p->>'successFeeActive' IS DISTINCT FROM 'true'
     OR NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.organizer_id AND role='dealer')
     THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM auction_platform_fees WHERE outcome_id=NEW.id) THEN RETURN NEW; END IF;
  IF COALESCE(p->>'successFeePercent','') !~ '^[0-9]+(\.[0-9]+)?$'
    OR COALESCE(p->>'successFeeFixedKes','') !~ '^[0-9]+$'
    OR COALESCE(p->>'successFeeMinKes','') !~ '^[0-9]+$'
    OR COALESCE(p->>'successFeeMaxKes','') !~ '^[0-9]+$'
    THEN RETURN NEW; END IF;
  pct := (p->>'successFeePercent')::numeric;
  min_fee := (p->>'successFeeMinKes')::numeric;
  max_fee := (p->>'successFeeMaxKes')::numeric;
  IF pct > 20 OR (max_fee > 0 AND max_fee < min_fee) THEN RETURN NEW; END IF;
  IF p->>'successFeeMode' = 'above_reserve' THEN
    SELECT config INTO cfg FROM auction_setups WHERE id=NEW.auction_setup_id AND publication_status='published';
    IF cfg IS NULL OR cfg->>'reserveMode' IS NULL OR cfg->>'reserveMode' = 'none'
       OR COALESCE(cfg->>'reservePrice','') !~ '^[0-9]+$' OR pct <= 0 THEN RETURN NEW; END IF;
    reserve := (cfg->>'reservePrice')::numeric;
    IF reserve <= 0 THEN RETURN NEW; END IF;
    basis := greatest(NEW.winning_amount-reserve,0);
    fee := round(basis*pct/100);
  ELSIF p->>'successFeeMode' = 'fixed' THEN
    pct := 0; fee := (p->>'successFeeFixedKes')::numeric; basis := NULL;
  ELSE RETURN NEW;
  END IF;
  IF fee <= 0 THEN RETURN NEW; END IF;
  fee := greatest(fee,min_fee);
  IF max_fee > 0 THEN fee := least(fee,max_fee); END IF;
  INSERT INTO auction_platform_fees(outcome_id,car_id,dealer_id,winning_amount,rate_percent,fee_amount,status,calculation_snapshot)
  VALUES(NEW.id,NEW.car_id,NEW.organizer_id,NEW.winning_amount,pct,fee,'accrued',
    jsonb_build_object('policy',p,'basisKes',basis,'reserveKes',reserve,'winningAmountKes',NEW.winning_amount,'reawardCount',NEW.reaward_count,'calculatedAt',now()))
  ON CONFLICT (outcome_id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.kayard_accrue_completed_dealer_auction_fee() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS kayard_accrue_completed_dealer_auction_fee ON public.auction_outcomes;
CREATE TRIGGER kayard_accrue_completed_dealer_auction_fee AFTER INSERT OR UPDATE OF status ON public.auction_outcomes
FOR EACH ROW EXECUTE FUNCTION public.kayard_accrue_completed_dealer_auction_fee();
