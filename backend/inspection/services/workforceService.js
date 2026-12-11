// KAYARD INSPECTION WORKFORCE - canonical inspector authorization and lifecycle helpers
import db from './dbAdapter.js';
import { AppError } from '../../utils/AppError.js';
import { standingFor, isCurrent, assertValidProfessional } from '../../professionals/standing.js';

export async function getAssignedStaff(booking) {
  if (!booking?.assigned_staff_id) throw new AppError('No inspector assigned', 400);
  const staff = await db.findById('inspection_staff', booking.assigned_staff_id);
  if (!staff) throw new AppError('Assigned inspector not found', 404);
  if (!staff.is_active) throw new AppError('Assigned inspector is inactive', 403);
  return staff;
}

/**
 * R16B single policy for "may this person act as an inspector?" (confirmed membership in the business is ALWAYS required as well):
 * only an APPROVED, UNEXPIRED professional inspector profile qualifies. Pending, rejected, suspended, revoked and expired profiles are
 * refused, and the legacy `ghost_checker` role alone no longer qualifies (owner decision 1). The database enforces the same rule.
 */
export async function inspectorStanding(userId) {
  return isCurrent(await standingFor(userId, 'inspector'));
}

export async function assertInspectorAccess(booking, userId, role) {
  const staff = await getAssignedStaff(booking);
  if (role === 'admin' || role === 'superadmin') return staff;
  if (!(await inspectorStanding(userId))) throw new AppError('An approved, current inspector profile is required', 403, { code: 'PROF_NOT_VERIFIED' });
  if (String(staff.user_id) !== String(userId)) throw new AppError('Not your inspection assignment', 403);
  return staff;
}

export async function assertStaffAssignable(providerId, staffId) {
  const staff = await db.findById('inspection_staff', staffId);
  if (!staff || String(staff.provider_id) !== String(providerId)) {
    throw new AppError('Invalid inspector', 400);
  }
  if (staff.affiliation_status !== 'confirmed') {
    throw new AppError('Inspector affiliation is not confirmed with this business', 409);
  }
  const provider = await db.findById('inspection_providers', providerId);
  if (!provider || provider.lifecycle_stage !== 'ACTIVE' || provider.status !== 'active' || provider.verification_status !== 'verified') {
    throw new AppError('This business is not currently eligible to take jobs', 409);
  }
  if (!staff.is_active || !staff.is_available) {
    throw new AppError('Inspector is inactive or unavailable', 409);
  }
  if (!staff.user_id) {
    throw new AppError('Inspector has no linked user account', 409);
  }
  // R17: only members whose role performs inspections can be assigned one (a finance or report-reviewer member cannot).
  if (staff.access_role && !['inspector', 'technician'].includes(staff.access_role)) {
    throw new AppError('This member does not perform inspections', 409);
  }
  const user = await db.findById('users', staff.user_id, 'id,role');
  if (!user) throw new AppError('Inspector account is not authorized', 403);
  await assertValidProfessional(user.id, 'inspector', 'This person does not hold an approved, current inspector profile');
  return staff;
}

export default { getAssignedStaff, assertInspectorAccess, assertStaffAssignable };
