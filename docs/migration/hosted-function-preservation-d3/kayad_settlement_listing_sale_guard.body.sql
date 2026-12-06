
DECLARE v_status text;
BEGIN
  -- Opening a settlement is the guarded event; moving an existing one to paid/cancelled/expired is the normal payment lifecycle.
  IF NEW.status = 'awaiting_payment' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    SELECT status INTO v_status FROM public.cars WHERE id = NEW.vehicle_id FOR SHARE;
    IF v_status = 'sold' AND public.kayad_listing_manually_sold(NEW.vehicle_id) THEN RAISE EXCEPTION 'LISTING_ALREADY_SOLD' USING ERRCODE = 'P0001'; END IF;
  END IF;
  RETURN NEW;
END; 