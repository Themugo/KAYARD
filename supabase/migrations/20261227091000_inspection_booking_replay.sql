-- LOCAL CANDIDATE: requires isolated rehearsal. No new booking system.
BEGIN;
ALTER TABLE public.inspection_bookings
  ADD COLUMN booking_request_key text,
  ADD COLUMN booking_request_hash text,
  ADD CONSTRAINT inspection_booking_replay_pair CHECK (
    (booking_request_key IS NULL AND booking_request_hash IS NULL)
    OR (booking_request_key IS NOT NULL AND booking_request_hash IS NOT NULL
        AND booking_request_key ~ '^[a-f0-9]{64}$'
        AND booking_request_hash ~ '^[a-f0-9]{64}$')
  );
CREATE UNIQUE INDEX inspection_booking_customer_request_key
  ON public.inspection_bookings(customer_id, booking_request_key)
  WHERE booking_request_key IS NOT NULL;

CREATE FUNCTION public.kayard_inspection_new_booking_history()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  -- Historical and unrelated insert paths retain their existing semantics.
  IF NEW.booking_request_key IS NOT NULL THEN
    IF NEW.customer_id IS NULL OR NEW.status IS DISTINCT FROM 'booked' OR NEW.payment_status IS DISTINCT FROM 'pending' OR NEW.appointment_window IS NULL THEN
      RAISE EXCEPTION 'Invalid new booking state' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.inspection_status_history(booking_id, from_status, to_status, changed_by)
    VALUES (NEW.id, NULL, 'booked', NEW.customer_id);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER inspection_new_booking_history
AFTER INSERT ON public.inspection_bookings FOR EACH ROW EXECUTE FUNCTION public.kayard_inspection_new_booking_history();
REVOKE ALL ON FUNCTION public.kayard_inspection_new_booking_history() FROM PUBLIC, anon, authenticated;
COMMIT;
