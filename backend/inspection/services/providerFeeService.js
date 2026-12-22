// Platform fee terms for inspection/garage businesses. The platform sets them (admins holding provider_fee_manage); the provider can only read.
// History is append-only (DB trigger), and the fee on a booking is snapshotted at payment, so changing terms never rewrites the past.
import { getSupabase } from '../../utils/supabase.js';
import { AppError } from '../../utils/AppError.js';

const sb = () => getSupabase();
const COLS = 'id,provider_id,mode,commission_percent,flat_fee,min_fee,max_fee,account_fee_monthly,effective_from,set_by,reason,created_at';

export const toTerms = (r) => r && ({
  id: r.id, providerId: r.provider_id, mode: r.mode,
  commissionPercent: Number(r.commission_percent), flatFee: Number(r.flat_fee),
  minFee: r.min_fee == null ? null : Number(r.min_fee), maxFee: r.max_fee == null ? null : Number(r.max_fee),
  accountFeeMonthly: Number(r.account_fee_monthly), effectiveFrom: r.effective_from, reason: r.reason, createdAt: r.created_at,
  // Per-account fees are recorded only: nothing is collected or deducted until provider billing exists.
  accountFeeCollected: false,
});

/** Same arithmetic as the DB quote function, used to show a provider what a price nets after the platform fee. */
export function quoteFee(terms, gross) {
  const g = Math.max(Number(gross) || 0, 0);
  if (!terms) return { commission: 0, net: g, summary: 'no terms' };
  if (terms.mode === 'per_account') return { commission: 0, net: g, summary: 'per-account plan, no per-deal fee' };
  let fee = Math.round((g * terms.commissionPercent / 100 + terms.flatFee) * 100) / 100;
  if (terms.minFee != null) fee = Math.max(fee, terms.minFee);
  if (terms.maxFee != null) fee = Math.min(fee, terms.maxFee);
  fee = Math.min(fee, g);
  return { commission: fee, net: Math.round((g - fee) * 100) / 100, summary: `${terms.commissionPercent}% + KES ${terms.flatFee}` };
}

export async function getFeeState(providerId) {
  const { data: prov, error: pe } = await sb().from('inspection_providers').select('id,user_id,company_name,commission_rate').eq('id', providerId).maybeSingle();
  if (pe) throw new AppError(pe.message, 500);
  if (!prov) throw new AppError('Provider not found', 404);
  const { data: rows, error } = await sb().from('inspection_provider_fee_terms').select(COLS).eq('provider_id', providerId).order('effective_from', { ascending: false }).order('created_at', { ascending: false }).limit(50);
  if (error) throw new AppError(error.message, 500);
  const now = Date.now();
  const history = (rows || []).map(toTerms);
  const current = history.find((t) => new Date(t.effectiveFrom).getTime() <= now) || null;
  const upcoming = history.filter((t) => new Date(t.effectiveFrom).getTime() > now);
  return {
    provider: { id: prov.id, userId: prov.user_id, name: prov.company_name },
    current: current || { id: null, providerId, mode: 'per_deal', commissionPercent: Number(prov.commission_rate ?? 15), flatFee: 0, minFee: null, maxFee: null, accountFeeMonthly: 0, effectiveFrom: null, reason: 'Platform default', accountFeeCollected: false, isDefault: true },
    upcoming, history,
  };
}

export async function setFeeTerms(providerId, actorId, input) {
  const state = await getFeeState(providerId); // 404s for an unknown provider
  const effectiveFrom = input.effectiveFrom ? new Date(input.effectiveFrom) : new Date();
  const row = {
    provider_id: providerId, mode: input.mode,
    commission_percent: input.mode === 'per_deal' ? input.commissionPercent : 0,
    flat_fee: input.mode === 'per_deal' ? input.flatFee : 0,
    min_fee: input.mode === 'per_deal' ? input.minFee ?? null : null,
    max_fee: input.mode === 'per_deal' ? input.maxFee ?? null : null,
    account_fee_monthly: input.mode === 'per_account' ? input.accountFeeMonthly : 0,
    effective_from: effectiveFrom.toISOString(), set_by: actorId, reason: input.reason.trim(),
  };
  const { data, error } = await sb().from('inspection_provider_fee_terms').insert(row).select(COLS).single();
  if (error) throw new AppError(error.message, error.code === '23514' ? 400 : 500);
  return { before: state.current, after: toTerms(data), provider: state.provider };
}
