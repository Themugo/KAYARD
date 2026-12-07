// Owner-controlled dealer application actions (governance Slice 2). The OWNER of the application is the only actor: callers pass the
// signed-in user's id, never an id taken from the request body, and there is deliberately no administrator variant of withdrawal.
// The database function public.gov_owner_withdraw_application is the transactional authority (row locks shared with the approval function).
export class OwnerApplicationError extends Error {
  constructor(code, message, status = 409) { super(message); this.code = code; this.status = status; }
}

const defaultRpc = async () => (await import("../utils/supabase.js")).getSupabase();

export function mapOwnerApplicationError(err) {
  const msg = String(err?.message || "");
  const code = String(err?.code || "");
  if (code === "PGRST202" || code === "42883") return new OwnerApplicationError("DATABASE_MIGRATION_REQUIRED", "Application withdrawal is not available in this database yet. Nothing was changed.", 503);
  if (/GOV_NO_APPLICATION/.test(msg)) return new OwnerApplicationError("DEALER_APPLICATION_NOT_FOUND", "There is no dealer application to withdraw.", 404);
  if (/GOV_INVALID_TRANSITION/.test(msg)) return new OwnerApplicationError("DEALER_APPLICATION_NOT_WITHDRAWABLE", "This application can no longer be withdrawn. An approved or decided application is changed through the correction or support process, not withdrawn.", 409);
  if (/GOV_ACCOUNT_RESTRICTED/.test(msg)) return new OwnerApplicationError("ACCOUNT_RESTRICTED", "This account is restricted and cannot change its application.", 403);
  if (/GOV_TARGET_NOT_FOUND/.test(msg)) return new OwnerApplicationError("USER_NOT_FOUND", "The account no longer exists.", 404);
  return null;
}

const cleanReason = (v) => (typeof v === "string" ? [...v].map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch)).join("").trim().slice(0, 300) : "");

/** Withdraw the signed-in owner's open dealer application. Idempotent: repeating it returns { changed:false }. */
export async function withdrawOwnApplication({ ownerId, reason }, deps) {
  if (!ownerId) throw new OwnerApplicationError("AUTH_REQUIRED", "Sign in to withdraw an application.", 401);
  const sb = deps?.client || (await defaultRpc());
  const { data, error } = await sb.rpc("gov_owner_withdraw_application", { p_owner: String(ownerId), p_reason: cleanReason(reason) || null });
  if (error) {
    const mapped = mapOwnerApplicationError(error);
    if (mapped) throw mapped;
    throw error;
  }
  return data;
}

/** The owner's own application history: every attempt with its state and the submission revisions (no document contents). */
export async function ownApplicationHistory({ ownerId }, deps) {
  if (!ownerId) throw new OwnerApplicationError("AUTH_REQUIRED", "Sign in to view your application.", 401);
  const sb = deps?.client || (await defaultRpc());
  const apps = await sb.from("registration_applications").select("id,attempt_no,state,submitted_at,decided_at,decision_reason,withdrawn_at,withdraw_reason,prior_attempt_id,created_at")
    .eq("user_id", String(ownerId)).eq("kind", "dealer").order("attempt_no", { ascending: true });
  if (apps.error) throw apps.error;
  const ids = (apps.data || []).map((a) => a.id);
  let revisions = [];
  if (ids.length) {
    const rev = await sb.from("registration_application_revisions").select("application_id,revision_no,submitted_at,superseded_at").in("application_id", ids).order("revision_no", { ascending: true });
    if (rev.error) throw rev.error;
    revisions = rev.data || [];
  }
  const attempts = (apps.data || []).map((a) => ({
    attemptNo: a.attempt_no, state: a.state, submittedAt: a.submitted_at, decidedAt: a.decided_at, decisionReason: a.decision_reason,
    withdrawnAt: a.withdrawn_at, withdrawReason: a.withdraw_reason, createdAt: a.created_at,
    revisions: revisions.filter((r) => r.application_id === a.id).map((r) => ({ revisionNo: r.revision_no, submittedAt: r.submitted_at, current: !r.superseded_at })),
  }));
  const current = attempts.length ? attempts[attempts.length - 1] : null;
  return { current, attempts, canWithdraw: !!current && ["draft", "pending_review", "correction_required"].includes(current.state) };
}
