
select coalesce(jsonb_agg(x order by x.distance_km), '[]'::jsonb)
from (
 select p.id,p.company_name,p.trading_name,p.business_type,p.verification_status,p.average_rating,p.reviews_count,
        p.starting_price,p.mobile_inspection_fee,p.offers_mobile,p.has_workshop,p.service_radius_km,
        p.town,p.county,p.latitude,p.longitude,
        round((6371 * acos(least(1,greatest(-1,
          cos(radians(p_lat))*cos(radians(p.latitude))*cos(radians(p.longitude)-radians(p_lon))
          +sin(radians(p_lat))*sin(radians(p.latitude))
        ))))::numeric,2) distance_km
 from public.inspection_providers p
 where p.verification_status='verified'
   and p.lifecycle_stage in ('VERIFIED','ACTIVE')
   and p.status not in ('rejected','suspended','inactive')
   and p.latitude is not null and p.longitude is not null
   and 6371 * acos(least(1,greatest(-1,
          cos(radians(p_lat))*cos(radians(p.latitude))*cos(radians(p.longitude)-radians(p_lon))
          +sin(radians(p_lat))*sin(radians(p.latitude))
        ))) <= least(coalesce(p_radius_km,50),coalesce(p.service_radius_km,50))
   and (p_service_type is null or p_service_type = any(select jsonb_array_elements_text(coalesce(p.inspection_types,'[]'::jsonb))))
) x;
