-- Rollback for M1. Drops ONLY objects created by M1. Legacy users columns are untouched.
-- WARNING: destroys governance history held in these tables. Export first (pg_dump -t public.account_status_events ...).
DROP TABLE IF EXISTS public.account_event_notifications;
DROP TABLE IF EXISTS public.account_status_events;
DROP TABLE IF EXISTS public.account_restrictions;
DROP TABLE IF EXISTS public.registration_applications;
DROP TABLE IF EXISTS public.governance_settings;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_access_state_check;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_deletion_state_check;
ALTER TABLE public.users DROP COLUMN IF EXISTS access_state;
ALTER TABLE public.users DROP COLUMN IF EXISTS deletion_state;
