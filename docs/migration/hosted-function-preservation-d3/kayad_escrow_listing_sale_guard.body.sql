
DECLARE v_status text;
BEGIN
  IF NEW.car IS NULL THEN RETURN NEW; END IF;
  IF NEW.status IN ('pending','funded','vehicle_confirmed','delivered','disputed')
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status AND OLD.status NOT IN ('pending','funded','vehicle_confirmed','delivered','disputed')) THEN
    SELECT status INTO v_status FROM public.cars WHERE id = NEW.car FOR SHARE;
    -- Only a sale COMPLETED BY THE OWNER through a lifecycle action blocks a new transaction. A payment-driven sale (the purchase flow marks
    -- the car sold and then records escrow / settlement state) is not a manual sale and must keep working.
    IF v_status = 'sold' AND public.kayad_listing_manually_sold(NEW.car) THEN RAISE EXCEPTION 'LISTING_ALREADY_SOLD' USING ERRCODE = 'P0001'; END IF;
  END IF;
  RETURN NEW;
END; 