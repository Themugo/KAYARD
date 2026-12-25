// The dealer's own receiving methods for the BALANCE a buyer pays the dealer directly (Paybill, Till, Bank, Cash).
// Not KAYARD M-Pesa: nothing here initiates, verifies or settles a payment, and the amount is never taken from these records.
import { findAll, findOne, create, update } from "../db/index.js";
import { getSupabase } from "../utils/supabase.js";
import { logAuditEvent } from "./auditService.js";

export const METHOD_TYPES = Object.freeze(["paybill", "till", "bank", "cash"]);
const err = (message, status = 400, code = "VALIDATION_FAILED") => Object.assign(new Error(message), { status, code });
const clean = (v, max = 120) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, max);
const digits = (v) => String(v ?? "").replace(/\s+/g, "");

/** Required fields per method. Returns { details, missing } with only whitelisted, normalised fields. */
export const normaliseMethod = (type, input = {}) => {
  const d = input.details || input;
  if (type === "paybill") {
    const businessNumber = digits(d.businessNumber);
    if (businessNumber && !/^\d{5,7}$/.test(businessNumber)) throw err("Paybill business number must be 5 to 7 digits");
    const accountReference = clean(d.accountReference, 30);
    if (accountReference && !/^[A-Za-z0-9 _.\-/]+$/.test(accountReference)) throw err("Paybill account reference may only contain letters, numbers and - _ . /");
    return { details: { businessNumber, accountReference, accountName: clean(d.accountName) }, missing: [!businessNumber && "businessNumber"].filter(Boolean) };
  }
  if (type === "till") {
    const tillNumber = digits(d.tillNumber);
    if (tillNumber && !/^\d{5,7}$/.test(tillNumber)) throw err("Till number must be 5 to 7 digits");
    return { details: { tillNumber, accountName: clean(d.accountName) }, missing: [!tillNumber && "tillNumber"].filter(Boolean) };
  }
  if (type === "bank") {
    const accountNumber = digits(d.accountNumber);
    if (accountNumber && !/^\d{6,20}$/.test(accountNumber)) throw err("Bank account number must be 6 to 20 digits");
    const bankName = clean(d.bankName), accountName = clean(d.accountName);
    return { details: { bankName, accountName, accountNumber, branch: clean(d.branch) }, missing: [!bankName && "bankName", !accountName && "accountName", !accountNumber && "accountNumber"].filter(Boolean) };
  }
  if (type === "cash") {
    const collectionPoint = clean(d.collectionPoint, 200);
    return { details: { collectionPoint }, missing: [!collectionPoint && "collectionPoint"].filter(Boolean) };
  }
  throw err("Unknown payment method");
};

const shape = (type, row) => {
  const norm = normaliseMethod(type, { details: row?.details || {} });
  return { type, enabled: Boolean(row?.enabled) && norm.missing.length === 0, configured: Boolean(row), complete: norm.missing.length === 0, missing: norm.missing, details: norm.details, instructions: row?.instructions || "", updatedAt: row?.updatedAt || row?.updated_at || null };
};

/** Dealer/manager view: every method, including disabled or incomplete ones. */
export const listForDealer = async (dealerId) => {
  const rows = await findAll("dealer_balance_payment_methods", { filters: { dealer_id: dealerId }, limit: 10 });
  const by = new Map((rows || []).map((r) => [r.methodType || r.method_type, r]));
  return METHOD_TYPES.map((t) => shape(t, by.get(t)));
};

/** Save ONE method for the caller's dealership. dealerId always comes from the authorised organisation, never from the body. */
export const saveMethod = async ({ dealerId, actor, type, enabled, details, instructions, req }) => {
  if (!METHOD_TYPES.includes(type)) throw err("Unknown payment method", 404, "NOT_FOUND");
  const norm = normaliseMethod(type, { details });
  const wantEnabled = Boolean(enabled);
  if (wantEnabled && norm.missing.length) throw err(`Complete the required details before enabling: ${norm.missing.join(", ")}`, 422, "METHOD_INCOMPLETE");
  const existing = await findOne("dealer_balance_payment_methods", { dealer_id: dealerId, method_type: type });
  const payload = { enabled: wantEnabled, details: norm.details, instructions: clean(instructions, 500), updated_by: actor.id, updated_at: new Date().toISOString() };
  const row = existing ? await update("dealer_balance_payment_methods", existing.id, payload) : await create("dealer_balance_payment_methods", { dealer_id: dealerId, method_type: type, ...payload });
  await logAuditEvent({
    action: "DEALER_BALANCE_METHOD_UPDATED", actor: actor.id, actorRole: actor.role, target: dealerId, targetModel: "Dealer",
    oldValue: existing ? { enabled: existing.enabled } : null, newValue: { type, enabled: wantEnabled }, ipAddress: req?.ip, userAgent: req?.headers?.["user-agent"],
    details: { method: type, changedFields: Object.keys(norm.details).filter((k) => String(existing?.details?.[k] ?? "") !== String(norm.details[k] ?? "")) }, severity: "info",
  });
  return shape(type, row || { ...payload, details: norm.details });
};

/** Buyer view: ONLY enabled + complete methods, no timestamps or internals. */
export const listForBuyer = async (dealerId) =>
  (await listForDealer(dealerId)).filter((m) => m.enabled && m.complete).map(({ type, details, instructions }) => ({ type, details, instructions }));

/** The winning bidder of an auction whose balance is due may see the ORGANISING dealer's enabled methods. Nobody else. */
export const listForAuctionWinner = async ({ auctionId, userId }) => {
  const outcome = await findOne("auction_outcomes", { car_id: auctionId });
  const winner = outcome?.winnerUserId || outcome?.winner_user_id;
  if (!outcome || !winner || String(winner) !== String(userId) || !["payment_due", "payment_received"].includes(outcome.status)) throw err("No balance payment is due for you on this auction", 403, "NOT_BALANCE_PAYER");
  const organizer = outcome.organizerId || outcome.organizer_id;
  const setup = await findOne("auction_setups",{car_id:auctionId,publication_status:"published"});
  if (setup?.config?.commitment?.collectionMode === "manual") {
    const {data:dest,error}=await getSupabase().rpc("kayard_manual_collection_current",{p_car_id:auctionId});
    if(error) throw err("Dealer payment details could not be confirmed",503);
    const reconciled=(outcome.securityReconciliationStatus||outcome.security_reconciliation_status)==="reconciled";
    const due=Number(outcome.paymentDueAmount??outcome.payment_due_amount);
    const manualProof=outcome.manualBalanceProof||outcome.manual_balance_proof;
    const methods=dest&&outcome.status==="payment_due"&&reconciled&&due>0&&(!manualProof||manualProof.status==="reject")?[{type:dest.kind,details:dest.kind==="paybill"?{businessNumber:dest.shortcode,accountReference:dest.paymentReference,accountName:dest.accountLabel}:{tillNumber:dest.tillNumber,accountName:dest.accountLabel}}]:[];
    return {dealerNotice:"Pay the verified dealership directly, not KAYARD. Submit the receipt for dealer confirmation. Never pay twice while verification is pending.",methods,manual:true,amount:due,proofStatus:manualProof?.status||null,receipt:manualProof?.receipt||null,canSubmit:methods.length>0&&Date.parse(outcome.paymentDueAt||outcome.payment_due_at)>Date.now()};
  }
  const car=await findOne("cars",{id:auctionId});
  const methods=(await listForBuyer(organizer)).map(m=>m.type==="paybill"&&car?.paymentReference?{...m,details:{...m.details,accountReference:car.paymentReference}}:m);
  return { dealerNotice: "These are the dealership's own payment details. Paying here is NOT a KAYARD M-Pesa payment; keep your proof of payment and tell the dealer.", methods };
};
