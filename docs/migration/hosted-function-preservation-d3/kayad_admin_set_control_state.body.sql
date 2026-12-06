
DECLARE u public.users%ROWTYPE; s public.admin_control_state%ROWTYPE;
BEGIN
 SELECT * INTO u FROM public.users WHERE id=p_actor_id;
 IF NOT FOUND OR u.status<>'approved' OR COALESCE(u.is_banned,false) OR u.role<>'superadmin' THEN RAISE EXCEPTION 'Superadmin privileges required'; END IF;
 IF nullif(trim(coalesce(p_reason,'')),'') IS NULL THEN RAISE EXCEPTION 'A reason is required for control-state changes'; END IF;
 UPDATE public.admin_control_state SET
 maintenance_mode=coalesce(p_maintenance_mode,maintenance_mode),
 read_only_mode=coalesce(p_read_only_mode,read_only_mode),
 marketplace_paused=coalesce(p_marketplace_paused,marketplace_paused),
 auctions_paused=coalesce(p_auctions_paused,auctions_paused),
 payments_paused=coalesce(p_payments_paused,payments_paused),
 payouts_paused=coalesce(p_payouts_paused,payouts_paused),
 listings_paused=coalesce(p_listings_paused,listings_paused),
 registrations_paused=coalesce(p_registrations_paused,registrations_paused),
 communications_paused=coalesce(p_communications_paused,communications_paused),
 inspections_paused=coalesce(p_inspections_paused,inspections_paused),
 changes_locked=coalesce(p_changes_locked,changes_locked),
 emergency_message=coalesce(p_emergency_message,emergency_message),
 changed_by=u.id,changed_at=now()
 WHERE id=true RETURNING * INTO s;
 INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role)
 VALUES(u.id,'admin.control_state.changed','admin_control_state',NULL,
 jsonb_build_object('reason',p_reason,'maintenanceMode',s.maintenance_mode,'readOnlyMode',s.read_only_mode,
 'marketplacePaused',s.marketplace_paused,'auctionsPaused',s.auctions_paused,'paymentsPaused',s.payments_paused,
 'payoutsPaused',s.payouts_paused,'listingsPaused',s.listings_paused,'registrationsPaused',s.registrations_paused,
 'communicationsPaused',s.communications_paused,'inspectionsPaused',s.inspections_paused,'changesLocked',s.changes_locked),
 u.role);
 RETURN to_jsonb(s);
END; 