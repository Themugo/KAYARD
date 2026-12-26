-- Keep the canonical database publication guard aligned with the application
-- approval projection. No updates to live identities, listings or approval records.
CREATE OR REPLACE FUNCTION public.gov__dealer_may_publish(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users u
    JOIN public.dealers d ON d."user" = u.id
    LEFT JOIN LATERAL (
      SELECT v.id, v.verification_status
      FROM public.dealer_verifications v
      WHERE v."user" = u.id
      ORDER BY v.updated_at DESC NULLS LAST, v.id DESC LIMIT 1
    ) v ON true
    WHERE u.id = p_user AND u.role = 'dealer'
      AND u.access_state = 'active' AND u.status = 'approved'
      AND NOT COALESCE(u.is_banned, false)
      AND u.deactivated_at IS NULL AND u.deleted_at IS NULL
      AND NOT COALESCE(d.is_suspended, false)
      AND COALESCE(d.approved, false) = true
      AND (v.id IS NULL OR v.verification_status = 'approved')
  )
$$;
REVOKE ALL ON FUNCTION public.gov__dealer_may_publish(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gov__dealer_may_publish(uuid) TO service_role;
