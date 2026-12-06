-- Stage E4 (service-job refunds). HOSTED-SHAPED objects (service_jobs, service_job_disputes, admin_action_requests, service_job_events exist on hosted only);
-- guarded so the migration is a no-op on a database without them. Depends on 20261207100000/110000.
-- Fixes DEF-D3-08 / D4 F2: uphold_customer used to set service_jobs.status='refunded' with no refund and no ledger entry.
-- Now: uphold_customer records an approved refund REQUEST and leaves the job 'disputed'; 'refunded' is only reachable through a
-- completed refund request that carries a committed ledger transaction (database trigger). Completing a refund (money movement) is NOT
-- implemented here: the service-job payment model is an unresolved owner decision (service_jobs has no payment link on hosted).
-- Rollback: restore preserved hosted body of kayad_admin_resolve_service_job_dispute_atomic; DROP trigger/table (only if empty).
CREATE TABLE IF NOT EXISTS public.service_job_refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL, dispute_id uuid NOT NULL UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','initiated','completed','failed','reversed')),
  approved_by uuid, provider_reference text, ledger_txn_id uuid REFERENCES public.ledger_transactions(id),
  failure_reason text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT completed_requires_ledger CHECK (status NOT IN ('completed') OR ledger_txn_id IS NOT NULL)
);
ALTER TABLE public.service_job_refund_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.service_job_refund_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_job_refund_requests TO service_role;

DO $mig$
BEGIN
  IF to_regclass('public.service_jobs') IS NULL OR to_regclass('public.service_job_disputes') IS NULL OR to_regclass('public.service_job_events') IS NULL OR to_regclass('public.admin_action_requests') IS NULL THEN
    RAISE NOTICE 'service-job / admin control-plane tables not all present: hosted-shaped service-job refund guard skipped';
    RETURN;
  END IF;
  EXECUTE $f$
  CREATE OR REPLACE FUNCTION public.kayad_service_job_refunded_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $b$
  BEGIN
    IF NEW.status = 'refunded' AND OLD.status IS DISTINCT FROM 'refunded' THEN
      IF NOT EXISTS (SELECT 1 FROM public.service_job_refund_requests r WHERE r.job_id = NEW.id AND r.status = 'completed' AND r.ledger_txn_id IS NOT NULL) THEN
        RAISE EXCEPTION 'SERVICE_JOB_REFUND_NOT_RECORDED: a job cannot be refunded without a completed refund request and ledger transaction' USING ERRCODE = '55000';
      END IF;
    END IF;
    RETURN NEW;
  END $b$ $f$;
  EXECUTE 'REVOKE ALL ON FUNCTION public.kayad_service_job_refunded_guard() FROM PUBLIC, anon, authenticated';
  EXECUTE 'DROP TRIGGER IF EXISTS trg_service_job_refunded_guard ON public.service_jobs';
  EXECUTE 'CREATE TRIGGER trg_service_job_refunded_guard BEFORE UPDATE OF status ON public.service_jobs FOR EACH ROW EXECUTE FUNCTION public.kayad_service_job_refunded_guard()';

  EXECUTE $f$
  CREATE OR REPLACE FUNCTION public.kayad_admin_resolve_service_job_dispute_atomic(p_actor_id uuid, p_request_id uuid, p_decision text, p_reason text)
  RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $b$
  declare a public.users%rowtype; r public.admin_action_requests%rowtype; d public.service_job_disputes%rowtype; j public.service_jobs%rowtype; v_refund uuid; v_minor bigint;
  begin
   if p_decision not in ('uphold_customer','uphold_provider','dismiss') then raise exception 'Invalid service dispute decision'; end if;
   if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Reason required'; end if;
   select * into a from public.users where id=p_actor_id for update;
   if not found or a.status<>'approved' or coalesce(a.is_banned,false) or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;
   select * into r from public.admin_action_requests where id=p_request_id for update;
   if not found or r.status<>'approved' or r.actor_id<>p_actor_id or r.capability<>'disputes.manage' then raise exception 'Invalid approved dispute action'; end if;
   select * into d from public.service_job_disputes where id=r.target_id for update; if not found then raise exception 'Service dispute not found'; end if;
   if d.status in ('resolved','dismissed') then raise exception 'SERVICE_DISPUTE_ALREADY_RESOLVED' using errcode='55000'; end if;
   select * into j from public.service_jobs where id=d.job_id for update;
   update public.service_job_disputes set status=case when p_decision='dismiss' then 'dismissed' else 'resolved' end,
     resolution=p_decision||': '||p_reason,resolved_by=p_actor_id,resolved_at=now(),updated_at=now() where id=d.id;
   if p_decision='uphold_customer' then
     v_minor := round(coalesce(j.final_amount, j.quoted_amount, 0) * 100)::bigint;
     insert into public.service_job_refund_requests(job_id,dispute_id,amount_minor,status,approved_by) values (j.id,d.id,v_minor,'approved',p_actor_id)
       on conflict (dispute_id) do nothing returning id into v_refund;
     -- job stays 'disputed' until a refund is COMPLETED with a ledger transaction; a status update is not proof of a refund
     update public.service_jobs set status='disputed',updated_at=now() where id=j.id and status <> 'disputed';
   else
     update public.service_jobs set status='completed',updated_at=now() where id=j.id;
   end if;
   insert into public.service_job_events(job_id,event_type,actor_id,payload) values(j.id,'dispute_resolved',p_actor_id,jsonb_build_object('disputeId',d.id,'decision',p_decision,'reason',p_reason,'refundRequestId',v_refund));
   insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
   values(a.id,'admin_service_job_dispute_resolved','service_job_dispute',d.id,jsonb_build_object('requestId',r.id,'decision',p_decision,'reason',p_reason,'refundRequestId',v_refund),a.role,a.name,now());
   update public.admin_action_requests set status='executed',executed_at=now(),updated_at=now(),result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed') where id=r.id;
   return jsonb_build_object('status','executed','disputeId',d.id,'decision',p_decision,'refundRequestId',v_refund,'refundStatus',case when p_decision='uphold_customer' then 'approved_not_paid' else null end);
  end $b$ $f$;
END
$mig$;
