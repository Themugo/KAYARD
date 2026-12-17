-- Rollback of the unverified-account lifecycle. Accounts already purged are NOT restored (see audit_logs UNVERIFIED_ACCOUNT_PURGED).
DROP FUNCTION IF EXISTS public.kayad_purge_expired_unverified_accounts(integer,integer);
DROP FUNCTION IF EXISTS public.kayad_unverified_candidates(integer,integer);
DROP FUNCTION IF EXISTS public.kayad_purge_unverified_account(uuid,uuid,text,interval);
DROP FUNCTION IF EXISTS public.kayad_unverified_purge_blocker(uuid);
DROP FUNCTION IF EXISTS public.kayad_mark_email_bounced(text,text);
ALTER TABLE public.users DROP COLUMN IF EXISTS email_bounce_reason;
ALTER TABLE public.users DROP COLUMN IF EXISTS email_bounced_at;
NOTIFY pgrst, 'reload schema';
