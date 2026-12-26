-- Preserve issued staff identities even when the first code assignment races
-- with the first accepted staff member's number allocation.
-- Never erase the account reference on an escrow if deletion races creation.
BEGIN;
CREATE OR REPLACE FUNCTION public.kayard_set_staff_code(p_dealer uuid, p_code text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c text := upper(trim(coalesce(p_code, ''))); saved text;
BEGIN
  IF c !~ '^[A-Z0-9]{2,8}$' THEN RAISE EXCEPTION 'STAFF_CODE_INVALID' USING errcode = 'P0001'; END IF;
  PERFORM 1 FROM public.users WHERE id = p_dealer AND role = 'dealer';
  IF NOT FOUND THEN RAISE EXCEPTION 'DEALER_NOT_FOUND' USING errcode = 'P0002'; END IF;
  BEGIN
    INSERT INTO public.dealer_staff_settings(dealer, staff_code) VALUES (p_dealer, c)
    ON CONFLICT (dealer) DO UPDATE SET staff_code = excluded.staff_code, updated_at = now()
      WHERE dealer_staff_settings.next_seq = 1
    RETURNING staff_code INTO saved;
    IF NOT FOUND THEN RAISE EXCEPTION 'STAFF_CODE_LOCKED' USING errcode = 'P0001'; END IF;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'STAFF_CODE_TAKEN' USING errcode = 'P0001';
  END;
  RETURN saved;
END; $$;
REVOKE ALL ON FUNCTION public.kayard_set_staff_code(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_set_staff_code(uuid, text) TO service_role;

ALTER TABLE public.escrows
  DROP CONSTRAINT escrows_custodian_account_fkey,
  ADD CONSTRAINT escrows_custodian_account_fkey FOREIGN KEY (custodian_account)
    REFERENCES public.escrow_accounts(id) ON DELETE RESTRICT;
COMMIT;
NOTIFY pgrst, 'reload schema';
