-- ROLLBACK for 20261201100000_garage_roles_and_professional_profiles.sql. NOT a migration (never auto-applied).
-- Refuses to run while any member holds a garage role, and refuses to drop professional data unless the operator explicitly sets
--   SET kayard.allow_data_loss = 'on';   -- credentials, qualifications and the audit history would be deleted
-- Run AFTER the rollbacks of 20261202100000 and 20261201110000 (reverse order).
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM inspection_staff WHERE access_role IN ('garage_admin', 'service_adviser', 'mechanic', 'recovery_operator')) THEN
    RAISE EXCEPTION 'members still hold garage roles; reassign or end them first' USING ERRCODE = 'P0001';
  END IF;
  IF current_setting('kayard.allow_data_loss', true) IS DISTINCT FROM 'on' AND (
       (SELECT count(*) FROM professional_profiles) + (SELECT count(*) FROM professional_qualifications) + (SELECT count(*) FROM professional_events)) > 0 THEN
    RAISE EXCEPTION 'professional verification data exists; set kayard.allow_data_loss = ''on'' only with explicit owner approval' USING ERRCODE = 'P0001';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.kayard_professional_qualification_decide(UUID, UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.kayard_professional_decide(UUID, UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.kayard_professional_submit(UUID, UUID);
DROP TABLE IF EXISTS public.professional_events, public.professional_qualifications, public.professional_profiles;
DROP FUNCTION IF EXISTS public.kayard__prof_fail(TEXT, TEXT);
DROP TRIGGER IF EXISTS trg_inspection_staff_garage_role_model ON inspection_staff;
DROP FUNCTION IF EXISTS public.kayard_garage_role_model_guard();
ALTER TABLE inspection_staff DROP CONSTRAINT IF EXISTS chk_inspection_staff_access_role;
ALTER TABLE inspection_staff DROP CONSTRAINT IF EXISTS chk_inspection_staff_role_scope;
ALTER TABLE inspection_staff ADD CONSTRAINT chk_inspection_staff_access_role CHECK (access_role IN
  ('org_admin', 'operations_manager', 'branch_manager', 'inspector', 'technician', 'finance', 'report_reviewer'));
ALTER TABLE inspection_staff ADD CONSTRAINT chk_inspection_staff_role_scope CHECK (
    (access_role IN ('org_admin', 'operations_manager', 'finance') AND branch_id IS NULL)
    OR (access_role = 'branch_manager' AND branch_id IS NOT NULL)
    OR access_role IN ('inspector', 'technician', 'report_reviewer'));

CREATE OR REPLACE FUNCTION public.kayard_org_role_rank(p_role TEXT) RETURNS INT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_role WHEN 'owner' THEN 100 WHEN 'org_admin' THEN 80 WHEN 'operations_manager' THEN 60
                     WHEN 'branch_manager' THEN 50 WHEN 'finance' THEN 30 WHEN 'report_reviewer' THEN 30
                     WHEN 'inspector' THEN 20 WHEN 'technician' THEN 20 ELSE 0 END
$$;

CREATE OR REPLACE FUNCTION public.kayard__org_valid_scope(p_role TEXT, p_branch UUID, p_provider UUID) RETURNS VOID
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_role NOT IN ('org_admin', 'operations_manager', 'branch_manager', 'inspector', 'technician', 'finance', 'report_reviewer') THEN
    PERFORM kayard__org_fail('ORG_INVALID', 'unknown access role');
  END IF;
  IF p_role IN ('org_admin', 'operations_manager', 'finance') AND p_branch IS NOT NULL THEN
    PERFORM kayard__org_fail('ORG_INVALID', p_role || ' is organization-wide and cannot be tied to a branch');
  END IF;
  IF p_role = 'branch_manager' AND p_branch IS NULL THEN
    PERFORM kayard__org_fail('ORG_INVALID', 'a branch manager must be assigned to a branch');
  END IF;
  IF p_branch IS NOT NULL AND NOT EXISTS (SELECT 1 FROM inspection_branches b WHERE b.id = p_branch AND b.provider_id = p_provider AND b.status = 'active') THEN
    PERFORM kayard__org_fail('ORG_BRANCH_NOT_FOUND', 'branch not found in this organization or not active');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.kayard__org_can_manage_member(p_is_owner BOOLEAN, p_actor_role TEXT, p_actor_branch UUID,
  p_cur_role TEXT, p_cur_branch UUID, p_new_role TEXT, p_new_branch UUID) RETURNS BOOLEAN
LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF p_is_owner THEN RETURN true; END IF;
  IF p_actor_role = 'org_admin' THEN
    RETURN kayard_org_role_rank(p_cur_role) < 80 AND kayard_org_role_rank(p_new_role) < 80;
  END IF;
  IF p_actor_role = 'branch_manager' THEN
    RETURN p_actor_branch IS NOT NULL
       AND p_cur_role IN ('inspector', 'technician') AND p_cur_branch IS NOT DISTINCT FROM p_actor_branch
       AND p_new_role IN ('inspector', 'technician') AND p_new_branch IS NOT DISTINCT FROM p_actor_branch;
  END IF;
  RETURN false;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
