// Shared, truthful handling of the dealer approval decision in the admin screens.
//
// The server decides (reason required, application must be complete, acting account must be a database administrator). These helpers only
// translate its answer: the server's own message and code are shown, never a generic "failed", and the screen never assumes success.

export const DEALER_REASON_MIN = 8;

export interface DealerApplicationSummary {
  blockers: { code: string; message: string }[];
  warnings?: string[];
  alreadyApproved?: boolean;
}

type ErrLike = { response?: { status?: number; data?: { code?: unknown; message?: unknown; blockers?: unknown } }; message?: unknown } | null | undefined;

export const isReasonValid = (reason: string) => reason.trim().length >= DEALER_REASON_MIN;

/** Server message plus `[HTTP status · code]` so a refusal can be identified exactly. */
export function describeDealerDecisionError(error: unknown, fallback: string): string {
  const e = error as ErrLike;
  const status = e?.response?.status;
  const data = e?.response?.data;
  const code = typeof data?.code === 'string' ? data.code : null;
  const message = typeof data?.message === 'string' && data.message.trim() ? data.message.trim() : null;
  const tag = status ? ` [HTTP ${status}${code ? ` · ${code}` : ''}]` : '';
  return `${message ?? fallback}${tag}`;
}

/**
 * Can Approve be offered for this row?
 *  - `unknown`: the application could not be inspected by the server (null/undefined); the attempt is allowed and the server validates.
 *  - `blocked`: the server listed what is missing; Approve is withheld and the reasons are shown.
 */
export function approvalEligibility(application: DealerApplicationSummary | null | undefined): { state: 'ready' | 'blocked' | 'unknown'; reasons: string[] } {
  if (application === null || application === undefined) return { state: 'unknown', reasons: [] };
  const reasons = (application.blockers || []).map((b) => b.message);
  return reasons.length ? { state: 'blocked', reasons } : { state: 'ready', reasons: [] };
}

// ---- Application stage (what the server found, never inferred from users.status) -------------------------------------------------------
export type DealerStage = 'draft' | 'incomplete' | 'in_review' | 'unknown';
export interface DealerApplicationStageInput extends DealerApplicationSummary { stage?: string; possibleDuplicateAccounts?: number }

/** draft = never submitted (not actionable); incomplete = submitted but blocked; in_review = actionable; unknown = server could not inspect it. */
export function dealerStage(application: DealerApplicationStageInput | null | undefined): DealerStage {
  if (application === null || application === undefined) return 'unknown';
  if (application.stage === 'draft' || application.stage === 'incomplete' || application.stage === 'in_review') return application.stage;
  const codes = new Set((application.blockers || []).map((b) => b.code));
  if (codes.has('DEALER_VERIFICATION_NOT_SUBMITTED') || codes.has('DEALER_PROFILE_MISSING')) return 'draft';
  return codes.size ? 'incomplete' : 'in_review';
}

export const STAGE_LABEL: Record<DealerStage, string> = {
  draft: 'Draft / Not submitted', incomplete: 'Incomplete application', in_review: 'Pending review', unknown: 'Pending approval',
};

const COPY: Record<string, { title: string; message: string; next?: string }> = {
  DEALER_VERIFICATION_NOT_SUBMITTED: { title: 'Verification not submitted', message: 'This dealer has created an account but has not submitted the required verification documents. The application cannot be approved yet.', next: 'View the dealer profile.' },
  DEALER_PROFILE_MISSING: { title: 'Dealer profile not started', message: 'This dealer has not started onboarding, so there is no business profile to review.', next: 'The dealer must sign in and complete the business profile.' },
  DEALER_PROFILE_INCOMPLETE: { title: 'Business profile incomplete', message: 'The dealer profile is missing required details.', next: 'Ask the dealer to complete it, or request corrections.' },
  DEALER_REQUIRED_DOCUMENTS_MISSING: { title: 'Required documents missing', message: 'The required paperwork has not been supplied, so approval is blocked.', next: 'Request corrections naming the missing documents.' },
  DEALER_VERIFICATION_REJECTED: { title: 'Application was rejected', message: 'The application was rejected. The dealer must resubmit before it can be approved.' },
  DEALER_VERIFICATION_SUSPENDED: { title: 'Verification suspended', message: 'The dealer verification is suspended, so approval is blocked.' },
  DEALER_SUSPENDED: { title: 'Dealer suspended', message: 'The dealer is suspended. Lift the suspension through the verification workflow first.' },
  ACCOUNT_BANNED: { title: 'Account banned', message: 'The account is banned. Reinstate it before approving.' },
  PAPERWORK_POLICY_UNAVAILABLE: { title: 'Requirements could not be read', message: 'The paperwork requirements could not be loaded, so completeness cannot be confirmed. Nothing was changed. Try again shortly.' },
  DEALER_APPLICATION_NOT_PENDING: { title: 'Application is not pending', message: 'Only an application that is awaiting review can be decided.' },
  REASON_REQUIRED: { title: 'A reason is required', message: 'State the reason for this decision.' },
  DATABASE_MIGRATION_REQUIRED: { title: 'Database update required', message: 'A required database update has not been applied. Nothing was changed.' },
};

/** Human-readable explanation of a refused decision. The stable code is NOT the headline; a request id, when the server gave one, is kept for support. */
export function explainDealerDecisionError(error: unknown, fallback: string): string {
  const e = error as ErrLike & { response?: { data?: { requestId?: unknown } } };
  const data = e?.response?.data;
  const blockers = (data as { blockers?: Array<{ code?: unknown }> } | undefined)?.blockers;
  // The server answers DEALER_APPLICATION_INCOMPLETE with the specific blocker(s); explain the first specific one.
  const specific = Array.isArray(blockers) && typeof blockers[0]?.code === 'string' ? (blockers[0].code as string) : null;
  const code = specific && COPY[specific] ? specific : typeof data?.code === 'string' ? data.code : null;
  const c = code ? COPY[code] : undefined;
  const ref = typeof data?.requestId === 'string' && data.requestId ? ` (Reference ${data.requestId})` : '';
  if (c) return `${c.title}. ${c.message}${c.next ? ` ${c.next}` : ''}${ref}`;
  const message = typeof data?.message === 'string' && data.message.trim() ? data.message.trim() : fallback;
  return `${message}${ref}`;
}
