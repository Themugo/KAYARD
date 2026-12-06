
DECLARE u public.users%ROWTYPE; c public.admin_control_registry%ROWTYPE; req public.admin_action_requests%ROWTYPE;
BEGIN
 SELECT * INTO u FROM public.users WHERE id=p_actor_id;
 IF NOT FOUND OR u.status<>'approved' OR COALESCE(u.is_banned,false) OR u.role NOT IN ('admin','superadmin') THEN RAISE EXCEPTION 'Administrative actor is not active'; END IF;
 SELECT * INTO c FROM public.admin_control_registry WHERE capability=p_capability AND enabled;
 IF NOT FOUND THEN RAISE EXCEPTION 'Administrative capability is disabled or unknown'; END IF;
 IF c.minimum_role='superadmin' AND u.role<>'superadmin' THEN RAISE EXCEPTION 'Superadmin privileges required'; END IF;
 IF c.requires_reason AND nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN RAISE EXCEPTION 'A reason is required'; END IF;
 INSERT INTO public.admin_action_requests(capability,actor_id,target_type,target_id,reason,payload,status)
 VALUES(p_capability,p_actor_id,p_target_type,p_target_id,p_reason,coalesce(p_payload,'{}'::jsonb),CASE WHEN c.requires_approval THEN 'pending' ELSE 'approved' END)
 RETURNING * INTO req;
 RETURN jsonb_build_object('requestId',req.id,'status',req.status,'approvalRequired',c.requires_approval,'approvalRole',c.approval_role,'riskLevel',c.risk_level);
END; 