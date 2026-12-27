-- LOCAL CANDIDATE: rehearse against an isolated restored schema before authorization.
-- Keep one provider-wide reservation model. Backfill only future/current scheduled
-- active bookings; unknown legacy end times block the entire day, never guessed.
BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE public.inspection_bookings ADD COLUMN appointment_window int4range;
CREATE FUNCTION public.kayard_inspection_minute(p_time text)
RETURNS integer LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
  SELECT CASE WHEN p_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9](:00)?$'
    THEN substring(p_time,1,2)::integer * 60 + substring(p_time,4,2)::integer END
$$;
UPDATE public.inspection_bookings
SET appointment_window = CASE
  WHEN public.kayard_inspection_minute(scheduled_time) < public.kayard_inspection_minute(estimated_end_time)
  THEN int4range(public.kayard_inspection_minute(scheduled_time), public.kayard_inspection_minute(estimated_end_time), '[)')
  ELSE int4range(0, 1440, '[)') END
WHERE scheduled_date >= (now() AT TIME ZONE 'Africa/Nairobi')::date
  AND status NOT IN ('cancelled','no_show');
-- Aborts transaction if historical active reservations already overlap. Resolve
-- these with reviewed actual appointment evidence, not automated cancellation.
ALTER TABLE public.inspection_bookings ADD CONSTRAINT inspection_bookings_no_overlap
  EXCLUDE USING gist (provider_id WITH =, scheduled_date WITH =, appointment_window WITH &&)
  WHERE (appointment_window IS NOT NULL AND status NOT IN ('cancelled','no_show'));

CREATE FUNCTION public.kayard_inspection_appointment_window()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  v_start integer;
  v_end integer;
  v_duration integer;
BEGIN
  -- Preserve historic/unscheduled records. A new marketplace booking always
  -- supplies a complete schedule; old cancelled records cannot regain an
  -- unprotected future slot via a status-only update.
  IF TG_OP = 'UPDATE' THEN
    IF NEW.provider_id IS NOT DISTINCT FROM OLD.provider_id
      AND NEW.package_id IS NOT DISTINCT FROM OLD.package_id
      AND NEW.scheduled_date IS NOT DISTINCT FROM OLD.scheduled_date
      AND NEW.scheduled_time IS NOT DISTINCT FROM OLD.scheduled_time
      AND NEW.estimated_end_time IS NOT DISTINCT FROM OLD.estimated_end_time
      AND NEW.appointment_window IS NOT DISTINCT FROM OLD.appointment_window
      AND (OLD.appointment_window IS NOT NULL OR OLD.status NOT IN ('cancelled','no_show') OR NEW.status IN ('cancelled','no_show'))
    THEN RETURN NEW; END IF;
  END IF;
  IF NEW.scheduled_date IS NULL AND NEW.scheduled_time IS NULL THEN
    IF NEW.appointment_window IS NOT NULL THEN RAISE EXCEPTION 'Invalid appointment window'; END IF;
    RETURN NEW;
  END IF;
  v_start := public.kayard_inspection_minute(NEW.scheduled_time);
  v_end := public.kayard_inspection_minute(NEW.estimated_end_time);
  SELECT estimated_duration_minutes INTO v_duration FROM public.inspection_packages
    WHERE id = NEW.package_id AND provider_id = NEW.provider_id AND is_active IS TRUE FOR SHARE;
  IF NEW.status IS NULL OR NEW.scheduled_date IS NULL OR v_start IS NULL OR v_end IS NULL
    OR v_duration IS NULL OR v_duration NOT BETWEEN 15 AND 600
    OR v_end <> v_start + v_duration OR v_start % 30 <> 0 THEN
    RAISE EXCEPTION 'Invalid or unavailable appointment duration' USING ERRCODE = '23514';
  END IF;
  NEW.appointment_window := int4range(v_start, v_end, '[)');
  RETURN NEW;
END;
$$;
CREATE TRIGGER inspection_appointment_window_guard
BEFORE INSERT OR UPDATE OF provider_id, package_id, scheduled_date, scheduled_time, estimated_end_time, appointment_window, status
ON public.inspection_bookings FOR EACH ROW EXECUTE FUNCTION public.kayard_inspection_appointment_window();
REVOKE ALL ON FUNCTION public.kayard_inspection_appointment_window() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayard_inspection_minute(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_inspection_minute(text) TO service_role;
COMMIT;
