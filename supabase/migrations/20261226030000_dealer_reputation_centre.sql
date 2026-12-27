-- Phase 3C: use the canonical reviews table and Phase 3B completed purchase projection.
-- Backend-only review writes. A browser cannot set its own moderation decision or rating cache.
REVOKE INSERT, UPDATE, DELETE ON public.reviews FROM anon, authenticated;
CREATE TABLE IF NOT EXISTS public.dealer_review_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES public.reviews(id) ON DELETE CASCADE,
  dealer_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  UNIQUE(review_id,actor_id)
);
CREATE TABLE IF NOT EXISTS public.dealer_review_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL,
  dealer_id uuid NOT NULL,
  actor_id uuid,
  action text NOT NULL CHECK (action IN ('submitted','moderated','deleted','response','reported')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS dealer_response text CHECK (length(dealer_response) BETWEEN 1 AND 2000);
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS dealer_response_at timestamptz;
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS dealer_response_by uuid;
ALTER TABLE public.dealer_review_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dealer_review_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dealer_review_reports,public.dealer_review_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.dealer_review_reports TO service_role;
GRANT SELECT,INSERT ON public.dealer_review_audit TO service_role;
CREATE INDEX IF NOT EXISTS idx_dealer_review_audit_dealer ON public.dealer_review_audit(dealer_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS idx_dealer_review_report_pending ON public.dealer_review_reports(review_id) WHERE status='pending';

-- Serialize review changes for each dealership before changing the review.
-- The AFTER trigger refreshes both denormalized fields in the same transaction.
CREATE OR REPLACE FUNCTION public.kayard_review_rating_lock() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='UPDATE' AND (NEW.dealer_id IS DISTINCT FROM OLD.dealer_id OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id) THEN
    RAISE EXCEPTION 'Review identity cannot be changed' USING ERRCODE='23514';
  END IF;
  PERFORM 1 FROM public.users WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.dealer_id ELSE NEW.dealer_id END FOR UPDATE;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.kayard_review_rating_refresh(p_dealer uuid) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
  PERFORM 1 FROM public.users WHERE id=p_dealer FOR UPDATE;
  UPDATE public.users u SET dealer_rating=s.rating, review_count=s.total
  FROM (SELECT coalesce(round(avg(rating)::numeric,1),0) AS rating,count(*)::int AS total
        FROM public.reviews WHERE dealer_id=p_dealer AND status='approved') s WHERE u.id=p_dealer;
END $$;
CREATE OR REPLACE FUNCTION public.kayard_review_after_change() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM public.kayard_review_rating_refresh(OLD.dealer_id);
    INSERT INTO public.dealer_review_audit(review_id,dealer_id,action,details)
      VALUES(OLD.id,OLD.dealer_id,'deleted',jsonb_build_object('previousStatus',OLD.status));
    RETURN OLD;
  END IF;
  IF TG_OP='INSERT' THEN
    PERFORM public.kayard_review_rating_refresh(NEW.dealer_id);
    INSERT INTO public.dealer_review_audit(review_id,dealer_id,actor_id,action)
      VALUES(NEW.id,NEW.dealer_id,NEW.reviewer_id,'submitted');
  ELSE
    IF NEW.rating IS DISTINCT FROM OLD.rating OR NEW.status IS DISTINCT FROM OLD.status THEN
      PERFORM public.kayard_review_rating_refresh(NEW.dealer_id);
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status OR NEW.moderated_at IS DISTINCT FROM OLD.moderated_at THEN
      INSERT INTO public.dealer_review_audit(review_id,dealer_id,actor_id,action,details)
        VALUES(NEW.id,NEW.dealer_id,NEW.moderated_by,'moderated',jsonb_build_object('previousStatus',OLD.status,'status',NEW.status));
      UPDATE public.dealer_review_reports SET status='resolved',resolved_at=now() WHERE review_id=NEW.id AND status='pending';
    END IF;
    IF NEW.dealer_response IS DISTINCT FROM OLD.dealer_response THEN
      INSERT INTO public.dealer_review_audit(review_id,dealer_id,actor_id,action)
        VALUES(NEW.id,NEW.dealer_id,NEW.dealer_response_by,'response');
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS kayard_review_rating_lock ON public.reviews;
CREATE TRIGGER kayard_review_rating_lock BEFORE INSERT OR UPDATE OR DELETE ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.kayard_review_rating_lock();
DROP TRIGGER IF EXISTS kayard_review_after_change ON public.reviews;
CREATE TRIGGER kayard_review_after_change AFTER INSERT OR UPDATE OR DELETE ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.kayard_review_after_change();
-- Repair existing summary caches, not review history.
SELECT public.kayard_review_rating_refresh(id) FROM public.users WHERE role='dealer';

-- All aggregate values and the paginated public records are read in one SQL snapshot.
-- No PostgREST row cap is applied to the internal aggregate. Only approved reviews
-- can enter the result; no reviewer email/phone, internal actor or report reason.
CREATE OR REPLACE FUNCTION public.kayard_dealer_reputation_page(
 p_dealer uuid,p_search text DEFAULT NULL,p_rating integer DEFAULT NULL,
 p_verified boolean DEFAULT NULL,p_page integer DEFAULT 1,p_limit integer DEFAULT 20,
 p_workspace boolean DEFAULT false
) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 WITH purchases AS MATERIALIZED (SELECT * FROM public.kayard_dealer_customer_purchases(p_dealer)),
 approved AS MATERIALIZED (
   SELECT r.*,u.name AS reviewer_name,u.avatar AS reviewer_avatar,c.title AS vehicle,
     EXISTS(SELECT 1 FROM purchases p WHERE p.buyer_id=r.reviewer_id AND (r.car_id IS NULL OR p.vehicle_id=r.car_id)) AS verified
   FROM public.reviews r LEFT JOIN public.users u ON u.id=r.reviewer_id
   LEFT JOIN public.cars c ON c.id=r.car_id WHERE r.dealer_id=p_dealer AND r.status='approved'
 ), filtered AS (
   SELECT * FROM approved a WHERE (p_rating IS NULL OR a.rating=p_rating)
   AND (p_verified IS NULL OR a.verified=p_verified)
   AND (nullif(trim(p_search),'') IS NULL OR strpos(lower(concat_ws(' ',a.comment,a.reviewer_name,a.vehicle)),lower(trim(p_search)))>0)
 ), page AS (
   SELECT * FROM filtered ORDER BY created_at DESC NULLS LAST,id
   LIMIT least(greatest(p_limit,1),100) OFFSET ((greatest(p_page,1)-1)::bigint*least(greatest(p_limit,1),100))
 ), months AS (
   SELECT generate_series(date_trunc('month',now() AT TIME ZONE 'Africa/Nairobi')-interval '5 months',
     date_trunc('month',now() AT TIME ZONE 'Africa/Nairobi'),interval '1 month') AS month
 )
 SELECT jsonb_build_object(
   'overall', (SELECT jsonb_build_object('rating',round(avg(rating)::numeric,1),'totalReviews',count(*),'verifiedReviews',count(*) FILTER(WHERE verified)) FROM approved),
   'distribution', (SELECT jsonb_agg(jsonb_build_object('stars',s,'count',(SELECT count(*) FROM approved WHERE rating=s)) ORDER BY s DESC) FROM generate_series(1,5) s),
   'trends',(SELECT jsonb_agg(jsonb_build_object('month',to_char(m.month,'YYYY-MM'),'count',(SELECT count(*) FROM approved a WHERE date_trunc('month',a.created_at AT TIME ZONE 'Africa/Nairobi')=m.month),'rating',(SELECT round(avg(rating)::numeric,1) FROM approved a WHERE date_trunc('month',a.created_at AT TIME ZONE 'Africa/Nairobi')=m.month)) ORDER BY m.month) FROM months m),
   'recentReviews',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',coalesce(p.reviewer_name,'Buyer'),'avatar',p.reviewer_avatar,'rating',p.rating,'text',p.comment,'vehicle',p.vehicle,'date',p.created_at,'status','approved','verifiedPurchase',p.verified,'response',p.dealer_response,'responseAt',p.dealer_response_at,
   'reportPending',CASE WHEN p_workspace THEN EXISTS(SELECT 1 FROM public.dealer_review_reports dr WHERE dr.review_id=p.id AND dr.status='pending') ELSE NULL END) ORDER BY p.created_at DESC NULLS LAST,p.id) FROM page p),'[]'::jsonb),
   'pagination',jsonb_build_object('page',greatest(p_page,1),'limit',least(greatest(p_limit,1),100),'total',(SELECT count(*) FROM filtered),'pages',ceil((SELECT count(*) FROM filtered)::numeric/least(greatest(p_limit,1),100))),
   'moderation',CASE WHEN p_workspace THEN (SELECT jsonb_build_object('pending',count(*) FILTER(WHERE status='pending'),'rejected',count(*) FILTER(WHERE status='rejected')) FROM public.reviews WHERE dealer_id=p_dealer) ELSE NULL END)
$$;

-- Actual authenticated tenant and acting member are provided by the existing
-- dealer workspace guard. Scope the write again at the row boundary.
CREATE OR REPLACE FUNCTION public.kayard_dealer_review_action(p_dealer uuid,p_actor uuid,p_review uuid,p_action text,p_text text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE r public.reviews%ROWTYPE; report_id uuid;
BEGIN
  SELECT * INTO r FROM public.reviews WHERE id=p_review AND dealer_id=p_dealer AND status='approved' FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF p_action='respond' AND length(trim(p_text)) BETWEEN 1 AND 2000 THEN
    UPDATE public.reviews SET dealer_response=trim(p_text),dealer_response_at=now(),dealer_response_by=p_actor WHERE id=p_review;
    RETURN jsonb_build_object('id',p_review,'response',trim(p_text));
  ELSIF p_action='report' AND length(trim(p_text)) BETWEEN 1 AND 1000 THEN
    INSERT INTO public.dealer_review_reports(review_id,dealer_id,actor_id,reason) VALUES(p_review,p_dealer,p_actor,trim(p_text))
    ON CONFLICT(review_id,actor_id) DO NOTHING RETURNING id INTO report_id;
    IF report_id IS NOT NULL THEN
      INSERT INTO public.dealer_review_audit(review_id,dealer_id,actor_id,action) VALUES(p_review,p_dealer,p_actor,'reported');
    END IF;
    RETURN jsonb_build_object('id',p_review,'reported',true);
  ELSE RAISE EXCEPTION 'Invalid review action' USING ERRCODE='22023';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.kayard_review_rating_lock(),public.kayard_review_rating_refresh(uuid),public.kayard_review_after_change(),public.kayard_dealer_reputation_page(uuid,text,integer,boolean,integer,integer,boolean),public.kayard_dealer_review_action(uuid,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_review_rating_lock(),public.kayard_review_rating_refresh(uuid),public.kayard_review_after_change(),public.kayard_dealer_reputation_page(uuid,text,integer,boolean,integer,integer,boolean),public.kayard_dealer_review_action(uuid,uuid,uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.kayard_review_moderation_context(p_reviews uuid[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
 SELECT coalesce(jsonb_object_agg(r.id::text,jsonb_build_object(
   'pendingReports',(SELECT count(*) FROM public.dealer_review_reports d WHERE d.review_id=r.id AND d.status='pending'),
   'recentReports',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.id) FROM
     (SELECT id,reason,status,created_at FROM public.dealer_review_reports WHERE review_id=r.id ORDER BY created_at DESC,id LIMIT 5) x),'[]'::jsonb),
   'history',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC,x.id) FROM
     (SELECT id,actor_id,action,details,created_at FROM public.dealer_review_audit WHERE review_id=r.id ORDER BY created_at DESC,id LIMIT 10) x),'[]'::jsonb)
 )),'{}'::jsonb) FROM public.reviews r WHERE r.id=ANY(p_reviews)
$$;
REVOKE ALL ON FUNCTION public.kayard_review_moderation_context(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_review_moderation_context(uuid[]) TO service_role;
