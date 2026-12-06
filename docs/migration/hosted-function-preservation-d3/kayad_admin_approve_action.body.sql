
DECLARE a public.users%ROWTYPE; r public.admin_action_requests%ROWTYPE; c public.admin_control_registry%ROWTYPE;
BEGIN
 SELECT * INTO a FROM public.users WHERE id=p_approver_id;
 IF NOT FOUND OR a.status<>'approved' OR COALESCE(a.is_banned,false) OR a.role NOT IN ('admin','superadmin') THEN RAISE EXCEPTION 'Approver is not active'; END IF;
 SELECT * INTO r FROM public.admin_action_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' THEN RAISE EXCEPTION 'Action request is not pending'; END IF;
 SELECT * INTO c FROM public.admin_control_registry WHERE capability=r.capability AND enabled;
 IF c.approval_role='superadmin' AND a.role<>'superadmin' THEN RAISE EXCEPTION 'Superadmin approval required'; END IF;
 IF r.actor_id=a.id THEN RAISE EXCEPTION 'Separation of duties: actor cannot approve own action'; END IF;
 UPDATE public.admin_action_requests SET status='approved',approved_by=a.id,approved_at=now(),updated_at=now(),
 result=jsonb_build_object('approvalReason',coalesce(p_reason,'')) WHERE id=r.id RETURNING * INTO r;
 RETURN jsonb_build_object('requestId',r.id,'status',r.status,'approvedBy',a.id);
END; 