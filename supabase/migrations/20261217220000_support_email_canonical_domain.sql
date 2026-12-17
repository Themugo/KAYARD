-- Canonical support contact (2026-12-17, superseded-data cleanup).
-- WHY: a read-only audit found platform_config.support_email still set to the retired kayad.space domain. The canonical contact is
-- support@kayard.co.ke (the backend default). Narrow and idempotent: only rows still on the retired value are touched.
-- Forward-only; NOT applied to any hosted database (owner approval required). Rollback: supabase/rollbacks/20261217220000_support_email_canonical_domain.down.sql
UPDATE public.platform_config
   SET support_email = 'support@kayard.co.ke'
 WHERE support_email = 'support@kayad.space';
