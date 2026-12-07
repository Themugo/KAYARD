-- Prerequisite for governance E1 (20261209100000): the append-only trigger function used by account_status_events.
-- The function is defined VERBATIM as in 20261201100000_garage_roles_and_professional_profiles.sql (CREATE OR REPLACE, same signature and body), so applying that
-- migration later replaces it with an identical function. It creates no table and changes no data. Rollback: supabase/rollbacks/20261209095000_kayad_append_only_guard_prerequisite.down.sql
CREATE OR REPLACE FUNCTION public.kayad_append_only_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '42501'; END $$;
