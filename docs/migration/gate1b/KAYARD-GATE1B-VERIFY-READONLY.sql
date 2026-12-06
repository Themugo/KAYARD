-- Read-only verification for Gate 1b. Expect svc_exec = true and anon/auth = false for all 7 rows after approval+apply; before apply svc_exec = false.
select p.oid::regprocedure::text sig, has_function_privilege('service_role',p.oid,'EXECUTE') svc_exec,
       has_function_privilege('anon',p.oid,'EXECUTE') anon_exec, has_function_privilege('authenticated',p.oid,'EXECUTE') auth_exec, p.proacl::text acl
from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in
('kayad_activate_dealer_subscription_atomic','kayad_cancel_dealer_subscription_atomic','kayad_grant_dealer_subscription_atomic','kayad_reactivate_dealer_subscription_atomic','kayad_revoke_dealer_subscription_atomic','kayad_change_improvement_status_atomic','kayad_vote_innovation_idea_atomic') order by 1;
