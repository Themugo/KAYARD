-- Provider fee terms. The platform charges each inspection/garage business either PER DEAL (a percentage and/or a flat fee on every paid booking)
-- or PER ACCOUNT (a monthly amount; RECORD ONLY for now: nothing is collected or deducted until provider billing exists). Admins with the
-- delegated provider_fee_manage permission set the terms; the provider only reads them and sets its own prices.
--  * Terms are APPEND-ONLY history; the fee on a booking is SNAPSHOTTED into its commission transaction at payment time, so a later change never
--    rewrites a past booking.
--  * Settlements now sum those snapshots instead of recomputing from today's rate.
-- Pre-rename spelling (kayad_) on purpose: the identifier-rename migration that follows renames these like every other function.

CREATE TABLE IF NOT EXISTS public.inspection_provider_fee_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES public.inspection_providers(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('per_deal','per_account')),
  commission_percent numeric(5,2) NOT NULL DEFAULT 15 CHECK (commission_percent >= 0 AND commission_percent <= 50),
  flat_fee numeric(12,2) NOT NULL DEFAULT 0 CHECK (flat_fee >= 0 AND flat_fee <= 100000),
  min_fee numeric(12,2) CHECK (min_fee IS NULL OR min_fee >= 0),
  max_fee numeric(12,2) CHECK (max_fee IS NULL OR max_fee >= 0),
  account_fee_monthly numeric(12,2) NOT NULL DEFAULT 0 CHECK (account_fee_monthly >= 0 AND account_fee_monthly <= 1000000),
  effective_from timestamptz NOT NULL DEFAULT now(),
  set_by uuid REFERENCES public.users(id),
  reason text NOT NULL CHECK (length(btrim(reason)) >= 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (min_fee IS NULL OR max_fee IS NULL OR min_fee <= max_fee)
);
CREATE INDEX IF NOT EXISTS idx_inspection_fee_terms_provider ON public.inspection_provider_fee_terms (provider_id, effective_from DESC, created_at DESC);
ALTER TABLE public.inspection_provider_fee_terms ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.kayad_inspection_fee_terms_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'Provider fee terms are append-only history'; END; $f$;
DROP TRIGGER IF EXISTS trg_kayad_inspection_fee_terms_immutable ON public.inspection_provider_fee_terms;
CREATE TRIGGER trg_kayad_inspection_fee_terms_immutable BEFORE UPDATE OR DELETE ON public.inspection_provider_fee_terms
  FOR EACH ROW EXECUTE FUNCTION public.kayad_inspection_fee_terms_immutable();

-- The terms in force for a provider at a moment (NULL when none were ever set: the legacy providers.commission_rate then applies).
CREATE OR REPLACE FUNCTION public.kayad_inspection_fee_terms_at(p_provider_id uuid, p_at timestamptz DEFAULT now())
RETURNS public.inspection_provider_fee_terms LANGUAGE sql STABLE SET search_path TO 'public','pg_temp' AS $f$
  SELECT t FROM public.inspection_provider_fee_terms t WHERE t.provider_id=p_provider_id AND t.effective_from<=p_at
  ORDER BY t.effective_from DESC, t.created_at DESC LIMIT 1;
$f$;

-- The platform fee on one paid booking. per_deal: percent of gross plus flat fee, clamped to [min,max], never above the gross.
-- per_account: no per-deal fee (the monthly account fee is recorded only). No terms yet: the provider's legacy commission_rate, no flat fee.
CREATE OR REPLACE FUNCTION public.kayad_inspection_fee_quote(p_provider_id uuid, p_gross numeric, p_at timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'public','pg_temp' AS $f$
declare t public.inspection_provider_fee_terms; prov public.inspection_providers; pct numeric; flat numeric := 0; fee numeric; mode text;
begin
  select * into t from public.kayad_inspection_fee_terms_at(p_provider_id, p_at);
  if t.id is null then
    select * into prov from public.inspection_providers where id=p_provider_id;
    pct := greatest(coalesce(prov.commission_rate,0),0); mode := 'per_deal';
    fee := round(p_gross*pct/100,2);
    return jsonb_build_object('mode',mode,'percent',pct,'flat',0,'commission',least(fee,p_gross),'termsId',null,'summary','default '||pct||'%');
  end if;
  mode := t.mode;
  if t.mode='per_account' then
    return jsonb_build_object('mode',mode,'percent',0,'flat',0,'commission',0,'termsId',t.id,'summary','per-account plan, no per-deal fee');
  end if;
  pct := t.commission_percent; flat := t.flat_fee;
  fee := round(p_gross*pct/100 + flat,2);
  if t.min_fee is not null then fee := greatest(fee,t.min_fee); end if;
  if t.max_fee is not null then fee := least(fee,t.max_fee); end if;
  fee := least(fee,p_gross);
  return jsonb_build_object('mode',mode,'percent',pct,'flat',flat,'commission',fee,'termsId',t.id,'summary',pct||'% + KES '||flat);
end; $f$;

-- Payment: the fee now comes from the provider's terms and is snapshotted into the commission transaction.
CREATE OR REPLACE FUNCTION public.kayad_process_inspection_payment_atomic(p_booking_id uuid, p_payment_method text, p_payment_reference text, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $f$
declare b public.inspection_bookings%rowtype; p public.inspection_providers%rowtype; e public.inspection_transactions%rowtype;
gross numeric; rate numeric; commission numeric; provider_amount numeric; fee_q jsonb;
begin
 if nullif(trim(coalesce(p_payment_reference,'')),'') is null then raise exception 'Payment reference is required'; end if;
 select * into b from public.inspection_bookings where id=p_booking_id for update;
 if not found then raise exception 'Booking not found'; end if;
 if b.payment_status='fully_paid' then
   if b.payment_reference=p_payment_reference then return jsonb_build_object('bookingId',b.id,'paymentStatus','fully_paid','idempotent',true); end if;
   raise exception 'Booking already paid with a different payment reference';
 end if;
 select * into e from public.inspection_transactions where transaction_type='inspection_payment' and reference=p_payment_reference limit 1 for update;
 if found then raise exception 'Payment reference already belongs to another transaction'; end if;
 select * into p from public.inspection_providers where id=b.provider_id for update;
 if not found or p.verification_status<>'verified' or p.lifecycle_stage not in ('VERIFIED','ACTIVE') then raise exception 'Inspection provider is not verified/active'; end if;
 gross:=greatest(round(coalesce(b.total_price,0)::numeric,2),2500);
 fee_q:=public.kayad_inspection_fee_quote(p.id,gross,now());
 rate:=coalesce((fee_q->>'percent')::numeric,0);
 commission:=(fee_q->>'commission')::numeric;
 provider_amount:=round(gross-commission,2);
 if p.settlement_mode='platform_collect' then
   perform public.kayad_post_ledger_entry_atomic(p_payment_reference||':provider',p_user_id,provider_amount,coalesce(b.currency,'KES'),'inspection_payment','inspection_provider','Inspection provider payable',jsonb_build_object('booking_id',b.id,'event','inspection_payment_provider'),'1000','5100');
   if commission>0 then perform public.kayad_post_ledger_entry_atomic(p_payment_reference||':commission',p_user_id,commission,coalesce(b.currency,'KES'),'inspection_commission','platform','Inspection commission',jsonb_build_object('booking_id',b.id,'event','inspection_commission'),'1000','4000'); end if;
 else
   insert into public.financial_workflow_events(workflow,aggregate_id,event_key,event_type,amount,currency,ledger_reference,metadata,created_at)
   values('inspection',b.id,p_payment_reference||':direct_provider','inspection_direct_provider_payment',gross,coalesce(b.currency,'KES'),p_payment_reference,
          jsonb_build_object('providerId',p.id,'grossAmount',gross,'commissionAmount',commission,'providerAmount',provider_amount,'settlementMode',p.settlement_mode),now());
 end if;
 update public.inspection_bookings set payment_status='fully_paid',payment_method=p_payment_method,payment_reference=p_payment_reference,paid_at=now(),total_price=gross,updated_at=now() where id=b.id;
 insert into public.inspection_transactions(provider_id,booking_id,transaction_type,amount,currency,status,description,reference,created_at)
 values(p.id,b.id,'inspection_payment',gross,coalesce(b.currency,'KES'),'completed',case when p.settlement_mode='direct_provider' then 'Direct provider inspection payment recorded' else 'Inspection payment' end,p_payment_reference,now());
 insert into public.inspection_transactions(provider_id,booking_id,transaction_type,amount,currency,status,description,reference,created_at)
 values(p.id,b.id,'commission',-commission,coalesce(b.currency,'KES'),'completed','KAYAD inspection commission ('||(fee_q->>'summary')||')','COMM-'||b.booking_reference,now());
 return jsonb_build_object('bookingId',b.id,'grossAmount',gross,'commissionAmount',commission,'netAmount',provider_amount,'paymentStatus','fully_paid','settlementMode',p.settlement_mode,'idempotent',false);
end; $f$;

-- Settlement: commission is the sum of the per-booking snapshots.
CREATE OR REPLACE FUNCTION public.kayad_generate_inspection_settlement_atomic(p_provider_id uuid, p_period_start date, p_period_end date, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $f$
DECLARE v_provider public.inspection_providers%ROWTYPE; v_existing public.inspection_settlements%ROWTYPE; v_id UUID; v_ref TEXT; v_rate NUMERIC; v_gross NUMERIC; v_commission NUMERIC; v_net NUMERIC; v_count INTEGER; v_ids UUID[]; v_breakdown JSONB;
BEGIN
 IF p_provider_id IS NULL OR p_period_start IS NULL OR p_period_end IS NULL THEN RAISE EXCEPTION 'Provider and settlement period are required'; END IF;
 IF p_period_end<p_period_start THEN RAISE EXCEPTION 'Invalid settlement period'; END IF;
 SELECT * INTO v_provider FROM public.inspection_providers WHERE id=p_provider_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Provider not found'; END IF;
 SELECT * INTO v_existing FROM public.inspection_settlements WHERE provider_id=p_provider_id AND period_start=p_period_start AND period_end=p_period_end AND status IN ('pending','processing','paid') LIMIT 1 FOR UPDATE;
 IF FOUND THEN RETURN jsonb_build_object('settlement',to_jsonb(v_existing),'idempotent',true); END IF;
 SELECT COALESCE(SUM(b.total_price),0),COUNT(*)::INTEGER,ARRAY_AGG(b.id ORDER BY b.paid_at),jsonb_agg(jsonb_build_object('bookingId',b.id,'reference',b.booking_reference,'amount',ROUND(b.total_price::NUMERIC,2),'paidAt',b.paid_at) ORDER BY b.paid_at)
 INTO v_gross,v_count,v_ids,v_breakdown
 FROM public.inspection_bookings b
 WHERE b.provider_id=p_provider_id AND b.status='closed' AND b.payment_status='fully_paid' AND b.paid_at>=p_period_start::TIMESTAMPTZ AND b.paid_at<(p_period_end+1)::TIMESTAMPTZ
 AND EXISTS(SELECT 1 FROM public.inspection_reports r WHERE r.booking_id=b.id)
 AND NOT EXISTS(SELECT 1 FROM public.inspection_transactions t WHERE t.booking_id=b.id AND t.transaction_type='inspection_payment' AND t.settlement_id IS NOT NULL);
 IF v_count=0 THEN RAISE EXCEPTION 'No eligible closed paid inspections in this period'; END IF;
 v_rate:=COALESCE(v_provider.commission_rate,15);
 -- Commission is what was SNAPSHOTTED when each booking was paid (the provider's terms at that moment), never today's terms.
 SELECT COALESCE(SUM(COALESCE((SELECT -SUM(t.amount) FROM public.inspection_transactions t WHERE t.booking_id=b2.id AND t.transaction_type='commission' AND t.status='completed'),ROUND(b2.total_price*v_rate/100,2))),0) INTO v_commission FROM public.inspection_bookings b2 WHERE b2.id=ANY(v_ids);
 v_commission:=ROUND(v_commission,2); v_net:=ROUND(v_gross-v_commission,2);
 v_ref:='KAYAD-SET-'||to_char(p_period_start,'YYYYMM')||'-'||upper(substr(replace(gen_random_uuid()::TEXT,'-',''),1,8));
 INSERT INTO public.inspection_settlements(provider_id,settlement_reference,period_start,period_end,gross_amount,commission_amount,tax_amount,net_amount,currency,status,bookings_count,breakdown,created_at)
 VALUES(p_provider_id,v_ref,p_period_start,p_period_end,v_gross,v_commission,0,v_net,'KES','pending',v_count,v_breakdown,now()) RETURNING id INTO v_id;
 UPDATE public.inspection_transactions SET settlement_id=v_id WHERE booking_id=ANY(v_ids) AND transaction_type IN('inspection_payment','commission') AND settlement_id IS NULL;
 RETURN jsonb_build_object('settlement',(SELECT to_jsonb(s) FROM public.inspection_settlements s WHERE s.id=v_id),'idempotent',false);
END; $f$;

REVOKE ALL ON FUNCTION public.kayad_inspection_fee_terms_at(uuid,timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_inspection_fee_quote(uuid,numeric,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_inspection_fee_terms_at(uuid,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_inspection_fee_quote(uuid,numeric,timestamptz) TO service_role;
