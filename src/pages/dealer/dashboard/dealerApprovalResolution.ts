/**
 * Resolve the dealer's approval status for display/gating.
 * The session projection (user.dealerApprovalStatus) is display state and can be missing. The command-centre response is server-enforced:
 * the API returns the pending-review shape ONLY for a dealer that is not approved, so a full response proves approval.
 * An approved dealer is therefore never locked, or shown onboarding wording, merely because the projection is absent.
 */
export function resolveDealerApprovalStatus(projected: string | null | undefined, commandCentre: { onboarding?: { status?: string } | null } | null | undefined): string {
  const status = projected || 'unavailable';
  if (status !== 'unavailable') return status;
  return commandCentre && commandCentre.onboarding?.status !== 'pending_review' ? 'approved' : 'unavailable';
}
