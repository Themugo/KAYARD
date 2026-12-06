
declare u public.users%rowtype; rules jsonb; enabled boolean; eligible boolean; reason text;
begin
 select * into u from public.users where id=p_seller_id;
 if not found then raise exception 'Seller not found'; end if;
 select escrow_rules into rules from public.platform_config limit 1;
 enabled := coalesce((rules->>'enabled')::boolean,false);
 if u.role='dealer' then
   eligible := enabled;
   reason := case when not enabled then 'platform_disabled' else 'dealer_optional' end;
 elsif u.role='individual_seller' then
   eligible := enabled and u.status='approved' and not coalesce(u.is_banned,false)
     and coalesce(u.email_verified,false) and coalesce(u.phone_verified,false)
     and coalesce(u.escrow_approved,false);
   reason := case
     when not enabled then 'platform_disabled'
     when u.status<>'approved' or coalesce(u.is_banned,false) then 'seller_not_active'
     when not coalesce(u.email_verified,false) or not coalesce(u.phone_verified,false) then 'seller_identity_not_fully_verified'
     when not coalesce(u.escrow_approved,false) then 'admin_approval_required'
     else 'eligible' end;
 else eligible:=false; reason:='seller_type_not_supported'; end if;
 return jsonb_build_object('sellerId',u.id,'eligible',eligible,'reason',reason,'escrowEnabled',enabled,
   'sellerRole',u.role,'adminApproved',coalesce(u.escrow_approved,false),'forced',coalesce(u.escrow_forced,false));
end; 