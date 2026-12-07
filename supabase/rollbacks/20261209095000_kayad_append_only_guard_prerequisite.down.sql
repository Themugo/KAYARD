-- Drops the shim function. Fails (by design, no CASCADE) while any trigger still uses it, e.g. account_status_events: roll back governance E1 first.
DROP FUNCTION IF EXISTS public.kayad_append_only_guard();
