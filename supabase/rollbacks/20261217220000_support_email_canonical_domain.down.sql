-- Restores the retired value only if the owner explicitly wants it back; not recommended.
UPDATE public.platform_config
   SET support_email = 'support@kayad.space'
 WHERE support_email = 'support@kayard.co.ke';
