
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
END; 