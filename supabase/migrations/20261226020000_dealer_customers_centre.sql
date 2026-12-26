-- Phase 3B: a read-only dealer customer projection. No second identity or
-- editable customer table; no changes to transaction, payment or lead state.
-- The backend authenticates the dealership/membership before calling these
-- service-role-only functions. UUIDs, not names or emails, establish identity.
CREATE INDEX IF NOT EXISTS idx_customer_released_escrows ON public.escrows(seller,buyer) WHERE status='released';
CREATE INDEX IF NOT EXISTS idx_customer_completed_purchases ON public.purchase_outcomes(seller_user_id,buyer_user_id) WHERE status='completed';
CREATE INDEX IF NOT EXISTS idx_customer_completed_auctions ON public.auction_outcomes(organizer_id,winner_user_id) WHERE status='completed';
CREATE INDEX IF NOT EXISTS idx_customer_leads ON public.leads(dealer,buyer,created_at DESC);

CREATE OR REPLACE FUNCTION public.kayard_dealer_customer_purchases(p_dealer uuid)
RETURNS TABLE(buyer_id uuid, transaction_id uuid, source text, vehicle_id uuid, vehicle_title text,
 vehicle_reference text, amount numeric, completed_at timestamptz, payment_id uuid, purchase_outcome_id uuid, auction_outcome_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 WITH candidates AS (
   -- Keep the existing canonical released-escrow relationship. Gross buyer
   -- spend is escrow.amount, never net sellerAmount. Unknown dates stay null.
   SELECT e.buyer AS buyer_id,e.id AS transaction_id,'released_escrow'::text AS source,
     e.car AS vehicle_id,CASE WHEN e.amount>0 THEN e.amount END AS amount,e."releasedAt" AS completed_at,
     e.payment AS payment_id,
     (SELECT p.id FROM public.purchase_outcomes p WHERE p.escrow_id=e.id AND p.seller_user_id=e.seller AND p.buyer_user_id=e.buyer AND p.car_id=e.car AND p.status='completed' ORDER BY p.id LIMIT 1) AS purchase_outcome_id,
     (SELECT a.id FROM public.auction_outcomes a WHERE a.escrow_id=e.id AND a.organizer_id=e.seller AND a.winner_user_id=e.buyer AND a.car_id=e.car AND a.status='completed' ORDER BY a.id LIMIT 1) AS auction_outcome_id,
     1 AS priority
   FROM public.escrows e WHERE e.seller=p_dealer AND e.buyer<>p_dealer AND e.status='released'
   UNION ALL
   -- Escrow-backed outcomes are represented once above, not counted again.
   SELECT p.buyer_user_id,p.id,'marketplace_purchase',p.car_id,p.amount,p.completed_at,p.payment_id,p.id,NULL::uuid,2
   FROM public.purchase_outcomes p JOIN public.payments pay ON pay.id=p.payment_id AND pay.user_id=p.buyer_user_id
     AND pay.car_id=p.car_id AND pay.status='success' AND pay.type='purchase' AND pay.amount=p.amount
   WHERE p.seller_user_id=p_dealer AND p.buyer_user_id<>p_dealer AND p.status='completed'
     AND p.collection_status='collected' AND p.transfer_status='completed'
     AND p.settlement_mode='direct' AND p.escrow_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.escrows e WHERE e.payment=p.payment_id)
   UNION ALL
   -- A win or outstanding balance is NOT a completed purchase. Only the
   -- existing reconciled, paid, collected and transferred outcome qualifies.
   SELECT a.winner_user_id,a.id,'completed_auction',a.car_id,a.winning_amount,a.completed_at,a.payment_id,NULL::uuid,a.id,3
   FROM public.auction_outcomes a
   WHERE a.organizer_id=p_dealer AND a.winner_user_id IS NOT NULL AND a.winner_user_id<>p_dealer
     AND a.status='completed' AND a.reserve_met AND a.payment_status='paid'
     AND a.collection_status='collected' AND a.transfer_status='completed'
     AND a.security_reconciliation_status='reconciled' AND a.winning_amount>0
     AND a.settlement_mode='direct' AND a.escrow_id IS NULL
     AND (EXISTS (SELECT 1 FROM public.payments pay WHERE pay.id=a.payment_id AND pay.user_id=a.winner_user_id
        AND pay.car_id=a.car_id AND pay.status='success' AND pay.type='auction_win' AND pay.amount=a.payment_due_amount)
        OR (a.payment_id IS NULL AND a.payment_due_amount=0))
     AND NOT EXISTS (SELECT 1 FROM public.escrows e WHERE e.payment=a.payment_id)
 ), eligible AS (
   SELECT c.* FROM candidates c WHERE NOT EXISTS (
     SELECT 1 FROM public.refunds r WHERE (r.payment_id=c.payment_id OR (c.source='released_escrow' AND r.escrow_id=c.transaction_id)) AND r.status IN ('pending','processing','completed'))
 ), dedup AS (
   SELECT DISTINCT ON (c.buyer_id,coalesce(c.payment_id,c.transaction_id)) c.*
   FROM eligible c ORDER BY c.buyer_id,coalesce(c.payment_id,c.transaction_id),c.priority,c.completed_at DESC NULLS LAST,c.transaction_id
 )
 SELECT d.buyer_id,d.transaction_id,d.source,d.vehicle_id,c.title,
   to_jsonb(c)->>'payment_reference',d.amount,d.completed_at,d.payment_id,d.purchase_outcome_id,d.auction_outcome_id
 FROM dedup d LEFT JOIN public.cars c ON c.id=d.vehicle_id
$$;

CREATE OR REPLACE FUNCTION public.kayard_dealer_customers_page(
 p_dealer uuid,p_search text DEFAULT NULL,p_filter text DEFAULT 'all',p_sort text DEFAULT 'recent',p_page integer DEFAULT 1,p_limit integer DEFAULT 20
) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 WITH purchases AS MATERIALIZED (SELECT * FROM public.kayard_dealer_customer_purchases(p_dealer)),
 customers AS MATERIALIZED (
   SELECT u.id,u.name,u.email,u.phone,count(*)::int AS purchases,
     CASE WHEN count(p.amount)=count(*) THEN sum(p.amount) END AS "totalSpent",
     CASE WHEN count(p.completed_at)=count(*) THEN min(p.completed_at) END AS "firstPurchaseAt",
     max(p.completed_at) AS "lastPurchaseAt"
   FROM purchases p JOIN public.users u ON u.id=p.buyer_id GROUP BY u.id,u.name,u.email,u.phone
 ), filtered AS (
   SELECT c.* FROM customers c
   WHERE (p_filter='all' OR (p_filter='repeat' AND c.purchases>1) OR (p_filter='new' AND c."firstPurchaseAt" >= (date_trunc('month',now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi')))
   AND (nullif(trim(p_search),'') IS NULL OR strpos(lower(concat_ws(' ',c.name,c.email,c.phone)),lower(trim(p_search)))>0 OR EXISTS (
     SELECT 1 FROM purchases p WHERE p.buyer_id=c.id AND strpos(lower(concat_ws(' ',p.vehicle_title,p.vehicle_reference,p.transaction_id::text)),lower(trim(p_search)))>0))
 ), page AS (
   SELECT * FROM filtered ORDER BY
     CASE WHEN p_sort='name' THEN lower(name) END ASC NULLS LAST,
     CASE WHEN p_sort='spend' THEN "totalSpent" END DESC NULLS LAST,
     CASE WHEN p_sort='purchases' THEN purchases END DESC NULLS LAST,
     "lastPurchaseAt" DESC NULLS LAST,id
   LIMIT least(greatest(p_limit,1),100) OFFSET ((greatest(p_page,1)-1)::bigint*least(greatest(p_limit,1),100))
 )
 SELECT jsonb_build_object(
   'items',coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY CASE WHEN p_sort='name' THEN lower(name) END ASC NULLS LAST, CASE WHEN p_sort='spend' THEN "totalSpent" END DESC NULLS LAST, CASE WHEN p_sort='purchases' THEN purchases END DESC NULLS LAST, "lastPurchaseAt" DESC NULLS LAST,id) FROM page),'[]'::jsonb),
   'stats',(SELECT jsonb_build_object('total',count(*),'repeat',count(*) FILTER(WHERE purchases>1),
      'newThisMonth',CASE WHEN count(*) FILTER(WHERE "firstPurchaseAt" IS NULL)=0 THEN count(*) FILTER(WHERE "firstPurchaseAt" >= (date_trunc('month',now() AT TIME ZONE 'Africa/Nairobi') AT TIME ZONE 'Africa/Nairobi')) END,
      'completedPurchases',coalesce(sum(purchases),0),'unknownFirstPurchaseDates',count(*) FILTER(WHERE "firstPurchaseAt" IS NULL),
      'lifetimeValue',CASE WHEN count("totalSpent")=count(*) THEN coalesce(sum("totalSpent"),0) END) FROM customers),
   'coverage',jsonb_build_object('releasedEscrows',(SELECT count(*) FROM purchases WHERE source='released_escrow'),
      'marketplacePurchases',(SELECT count(*) FROM purchases WHERE source='marketplace_purchase'),
      'completedAuctions',(SELECT count(*) FROM purchases WHERE source='completed_auction')),
   'pagination',jsonb_build_object('page',greatest(p_page,1),'limit',least(greatest(p_limit,1),100),'total',(SELECT count(*) FROM filtered),
      'pages',ceil((SELECT count(*) FROM filtered)::numeric/least(greatest(p_limit,1),100))))
$$;

CREATE OR REPLACE FUNCTION public.kayard_dealer_customer_timeline(
 p_dealer uuid,p_buyer uuid,p_kind text DEFAULT 'all',p_page integer DEFAULT 1,p_limit integer DEFAULT 20
) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 WITH purchases AS MATERIALIZED (SELECT * FROM public.kayard_dealer_customer_purchases(p_dealer) WHERE buyer_id=p_buyer),
 customer AS (
   SELECT u.id,u.name,u.email,u.phone,count(*)::int AS purchases,
     CASE WHEN count(p.amount)=count(*) THEN sum(p.amount) END AS "totalSpent",
     CASE WHEN count(p.completed_at)=count(*) THEN min(p.completed_at) END AS "firstPurchaseAt",
     max(p.completed_at) AS "lastPurchaseAt"
   FROM purchases p JOIN public.users u ON u.id=p.buyer_id GROUP BY u.id,u.name,u.email,u.phone
 ), enquiries AS MATERIALIZED (SELECT l.* FROM public.leads l WHERE l.dealer=p_dealer AND l.buyer=p_buyer),
 chats AS (
   SELECT ch.*, (SELECT l.id FROM enquiries l WHERE l.source='chat' AND l.source_reference=ch.id::text
      ORDER BY l.created_at DESC NULLS LAST,l.id LIMIT 1) AS lead_id
   FROM public.chats ch WHERE ch.participants @> ARRAY[p_dealer,p_buyer]::uuid[] AND cardinality(ch.participants)=2
 ), events AS (
   SELECT 'purchase'::text AS kind,p.transaction_id AS id,p.completed_at AS date,jsonb_build_object(
     'type','purchase','id',p.transaction_id,'date',p.completed_at,'source',p.source,'title',coalesce(p.vehicle_title,'Vehicle unavailable'),
     'vehicleId',p.vehicle_id,'vehicleReference',p.vehicle_reference,'amount',p.amount,'paymentId',p.payment_id,
     'purchaseOutcomeId',p.purchase_outcome_id,'auctionOutcomeId',p.auction_outcome_id) AS event FROM purchases p
   UNION ALL
   SELECT 'enquiry',l.id,l.created_at,jsonb_build_object('type','enquiry','id',l.id,'date',l.created_at,'title',coalesce(c.title,'Vehicle enquiry'),
      'stage',l.stage,'source',l.source,'lastActivityAt',l.last_activity_at,'vehicleId',l.vehicle)
   FROM enquiries l LEFT JOIN public.cars c ON c.id=l.vehicle
   UNION ALL
   SELECT 'conversation',ch.id,ch."lastMessageAt",jsonb_build_object('type','conversation','id',ch.id,'date',ch."lastMessageAt",
      'title',coalesce(c.title,'Buyer conversation'),'leadId',ch.lead_id,
      'messageCount',CASE WHEN jsonb_typeof(ch.messages)='array' THEN jsonb_array_length(ch.messages) END)
   FROM chats ch LEFT JOIN public.cars c ON c.id=ch.car
   UNION ALL
   SELECT 'feedback',r.id,r.created_at,jsonb_build_object('type','feedback','id',r.id,'date',r.created_at,'title','Approved dealer review',
      'rating',r.rating,'comment',r.comment)
   FROM public.reviews r WHERE r.dealer_id=p_dealer AND r.reviewer_id=p_buyer AND r.status='approved'
 ), filtered AS (SELECT * FROM events WHERE p_kind='all' OR kind=p_kind),
 page AS (SELECT * FROM filtered ORDER BY date DESC NULLS LAST,kind,id LIMIT least(greatest(p_limit,1),100)
    OFFSET ((greatest(p_page,1)-1)::bigint*least(greatest(p_limit,1),100)))
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM customer) THEN NULL ELSE jsonb_build_object(
   'customerId',p_buyer,'customer',(SELECT to_jsonb(customer) FROM customer),
   'events',coalesce((SELECT jsonb_agg(event ORDER BY date DESC NULLS LAST,kind,id) FROM page),'[]'::jsonb),
   'counts',(SELECT jsonb_build_object('purchase',count(*) FILTER(WHERE kind='purchase'),'enquiry',count(*) FILTER(WHERE kind='enquiry'),
      'conversation',count(*) FILTER(WHERE kind='conversation'),'feedback',count(*) FILTER(WHERE kind='feedback')) FROM events),
   'pagination',jsonb_build_object('page',greatest(p_page,1),'limit',least(greatest(p_limit,1),100),'total',(SELECT count(*) FROM filtered),
      'pages',ceil((SELECT count(*) FROM filtered)::numeric/least(greatest(p_limit,1),100)))) END
$$;

REVOKE ALL ON FUNCTION public.kayard_dealer_customer_purchases(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.kayard_dealer_customers_page(uuid,text,text,text,integer,integer) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.kayard_dealer_customer_timeline(uuid,uuid,text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_dealer_customer_purchases(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayard_dealer_customers_page(uuid,text,text,text,integer,integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayard_dealer_customer_timeline(uuid,uuid,text,integer,integer) TO service_role;
