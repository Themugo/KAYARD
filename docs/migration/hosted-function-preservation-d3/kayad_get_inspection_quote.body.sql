
declare p public.inspection_providers%rowtype; k public.inspection_packages%rowtype; gross numeric;
begin
 select * into p from public.inspection_providers where id=p_provider_id and verification_status='verified';
 if not found then raise exception 'Inspection provider is not verified or unavailable'; end if;
 select * into k from public.inspection_packages where id=p_package_id and provider_id=p_provider_id and is_active;
 if not found then raise exception 'Inspection package is not available'; end if;
 gross:=greatest(coalesce(k.price,0),2500);
 return jsonb_build_object(
   'providerId',p.id,'packageId',k.id,'inspectionType',k.inspection_type,
   'checklistPoints',k.checklist_points,'grossAmount',gross,'currency',coalesce(k.currency,'KES'),
   'settlementMode',p.settlement_mode,'commissionRate',greatest(coalesce(p.commission_rate,0),0),
   'providerRules',p.commercial_rules,'serviceTerms',p.service_terms
 );
end; 