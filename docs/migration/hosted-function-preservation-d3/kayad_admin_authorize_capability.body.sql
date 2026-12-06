
DECLARE u public.users%ROWTYPE; c public.admin_control_registry%ROWTYPE;
BEGIN
 SELECT * INTO u FROM public.users WHERE id=p_actor_id;
 IF NOT FOUND OR u.status<>'approved' OR COALESCE(u.is_banned,false) THEN RAISE EXCEPTION 'Administrative actor is not active'; END IF;
 SELECT * INTO c FROM public.admin_control_registry WHERE capability=p_capability AND enabled;
 IF NOT FOUND THEN RAISE EXCEPTION 'Administrative capability is disabled or unknown'; END IF;
 IF c.minimum_role='superadmin' AND u.role<>'superadmin' THEN RAISE EXCEPTION 'Superadmin privileges required'; END IF;
 IF c.minimum_role='admin' AND u.role NOT IN ('admin','superadmin') THEN RAISE EXCEPTION 'Administrator privileges required'; END IF;
 IF c.requires_reason AND nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN RAISE EXCEPTION 'A reason is required for this administrative action'; END IF;
 IF c.requires_approval THEN RETURN jsonb_build_object('authorized',false,'approvalRequired',true,'capability',c.capability,'riskLevel',c.risk_level); END IF;
 RETURN jsonb_build_object('authorized',true,'approvalRequired',false,'capability',c.capability,'riskLevel',c.risk_level);
END; 