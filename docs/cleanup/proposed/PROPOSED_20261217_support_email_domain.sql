-- PROPOSED ONLY. Not in supabase/migrations on purpose; not applied anywhere.
-- Requires explicit owner approval before being moved into supabase/migrations.
-- Finding (read-only SELECT, 2026-12-17): platform_config.support_email = 'support@kayad.space' (1 row).
-- Canonical contact is support@kayard.co.ke (matches backend default SUPPORT_EMAIL).
-- Narrow, idempotent: only touches rows still on the retired domain.
update public.platform_config
   set support_email = 'support@kayard.co.ke'
 where support_email = 'support@kayad.space';
