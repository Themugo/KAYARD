/** Never infer approval from an empty or malformed command-centre payload. Explicit
 * negative session states take precedence; only a positive, server-checked marker
 * can recover an unavailable session projection. */
export function resolveDealerApprovalStatus(projected: string | null | undefined, commandCentre: { approval?: string; onboarding?: { status?: string } | null } | null | undefined): string {
  const status = projected || 'unavailable';
  if (status !== 'unavailable' && status !== 'approved') return status;
  if (status === 'approved' && (commandCentre?.approval === 'pending' || commandCentre?.onboarding?.status === 'pending_review')) return 'pending';
  if (status === 'approved') return status;
  if (commandCentre?.onboarding?.status === 'pending_review' || commandCentre?.approval === 'pending') return 'unavailable';
  return commandCentre?.approval === 'approved' ? 'approved' : 'unavailable';
}
