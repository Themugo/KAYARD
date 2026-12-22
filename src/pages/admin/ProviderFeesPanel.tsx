// Platform fee terms for one provider business. Any admin can read them (monitoring); only an admin who has been given the
// "Set provider platform fees" permission one by one can change them. The server enforces both; the form is just the front of it.
import React, { useCallback, useEffect, useState } from 'react';
import { getProviderFees, setProviderFees, type FeeInput, type FeeState } from '../../services/adminApplicationsApi';
import { useAuth } from '../../context/AuthContext';
import { PERM, userHasPermission } from '../../utils/permissions';

const inp = 'w-full min-h-[44px] rounded-xl border border-[#D7E7E4] bg-white px-3 text-sm text-[#12576D]';
const lbl = 'text-xs font-bold text-[#64748B] block mb-1';
const kes = (n: number) => `KES ${n.toLocaleString()}`;
const msg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'The request could not be completed.');

export default function ProviderFeesPanel({ providerId }: { providerId: string }) {
  const { user } = useAuth();
  // Delegated-only: a superadmin does NOT hold it implicitly (only the platform owner does, or an admin it was assigned to).
  const canSet = !!user && ((user.role as string) === 'webhoist' || (user.role !== 'superadmin' && userHasPermission(user as any, PERM.PROVIDER_FEE_MANAGE)) || ((user as any).grantedPermissions || []).includes(PERM.PROVIDER_FEE_MANAGE));
  const [state, setState] = useState<FeeState | null>(null);
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ mode: 'per_deal' as 'per_deal' | 'per_account', pct: '15', flat: '0', min: '', max: '', monthly: '0', from: '', reason: '' });
  const load = useCallback(async () => { try { setState(await getProviderFees(providerId)); setErr(''); } catch (e) { setErr(msg(e)); } }, [providerId]);
  useEffect(() => { void load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setOk(''); setErr('');
    const body: FeeInput = f.mode === 'per_deal'
      ? { mode: 'per_deal', commissionPercent: Number(f.pct || 0), flatFee: Number(f.flat || 0), minFee: f.min === '' ? null : Number(f.min), maxFee: f.max === '' ? null : Number(f.max), reason: f.reason }
      : { mode: 'per_account', accountFeeMonthly: Number(f.monthly || 0), reason: f.reason };
    if (f.from) body.effectiveFrom = new Date(f.from).toISOString();
    try { await setProviderFees(providerId, body); setOk('Fee terms saved. The provider has been notified.'); setF((x) => ({ ...x, reason: '' })); await load(); }
    catch (x) { setErr(msg(x)); } finally { setBusy(false); }
  };

  const c = state?.current;
  return (
    <section aria-label="Platform fees" className="mt-5 rounded-2xl border border-[#E7EFEE] p-3">
      <h3 className="text-sm font-extrabold text-[#0A3340]">Platform fees</h3>
      {err && <p role="alert" className="mt-2 text-sm text-rose-800">{err}</p>}
      {ok && <p role="status" className="mt-2 text-sm text-emerald-800">{ok}</p>}
      {!state ? !err && <p role="status" className="mt-2 text-sm text-[#64748B]">Loading…</p> : (<>
        <p className="mt-2 text-sm text-[#0A3340]" data-testid="fee-current">
          {c!.mode === 'per_deal'
            ? `Per deal: ${c!.commissionPercent}%${c!.flatFee ? ` + ${kes(c!.flatFee)}` : ''}${c!.minFee != null ? `, min ${kes(c!.minFee)}` : ''}${c!.maxFee != null ? `, cap ${kes(c!.maxFee)}` : ''}`
            : `Per account: ${kes(c!.accountFeeMonthly)} a month (recorded only, nothing is deducted yet)`}
          {c!.isDefault ? ' · platform default' : ''}
        </p>
        <p className="mt-1 text-xs text-[#64748B]">A fee is fixed when a booking is paid. Changing the terms never changes bookings already paid.</p>
        {state.upcoming.length > 0 && <p className="mt-1 text-xs text-[#64748B]">Scheduled: {state.upcoming.map((u) => `${u.mode === 'per_deal' ? `${u.commissionPercent}%${u.flatFee ? ` + ${kes(u.flatFee)}` : ''}` : kes(u.accountFeeMonthly) + '/month'} from ${new Date(u.effectiveFrom!).toLocaleDateString()}`).join('; ')}</p>}
        {canSet ? (
          <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><label className={lbl} htmlFor={`fm-${providerId}`}>Charge</label>
              <select id={`fm-${providerId}`} className={inp} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as 'per_deal' | 'per_account' })}>
                <option value="per_deal">Per deal (each paid booking)</option><option value="per_account">Per account (monthly, recorded only)</option>
              </select></div>
            {f.mode === 'per_deal' ? (<>
              <div><label className={lbl} htmlFor={`fp-${providerId}`}>Percentage of the booking (0–50)</label><input id={`fp-${providerId}`} className={inp} inputMode="decimal" value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value })} /></div>
              <div><label className={lbl} htmlFor={`ff-${providerId}`}>Flat fee per booking (KES)</label><input id={`ff-${providerId}`} className={inp} inputMode="decimal" value={f.flat} onChange={(e) => setF({ ...f, flat: e.target.value })} /></div>
              <div><label className={lbl} htmlFor={`fn-${providerId}`}>Minimum fee (optional)</label><input id={`fn-${providerId}`} className={inp} inputMode="decimal" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /></div>
              <div><label className={lbl} htmlFor={`fx-${providerId}`}>Cap (optional)</label><input id={`fx-${providerId}`} className={inp} inputMode="decimal" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} /></div>
            </>) : (
              <div className="sm:col-span-2"><label className={lbl} htmlFor={`fa-${providerId}`}>Monthly account fee (KES)</label><input id={`fa-${providerId}`} className={inp} inputMode="decimal" value={f.monthly} onChange={(e) => setF({ ...f, monthly: e.target.value })} /><p className="mt-1 text-xs text-[#64748B]">Recorded and shown to the provider. Nothing is collected until provider billing exists.</p></div>
            )}
            <div><label className={lbl} htmlFor={`fd-${providerId}`}>Effective from (optional, future only)</label><input id={`fd-${providerId}`} type="datetime-local" className={inp} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className={lbl} htmlFor={`fr-${providerId}`}>Reason (shown in the audit log, at least 10 characters)</label><input id={`fr-${providerId}`} className={inp} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></div>
            <div className="sm:col-span-2"><button type="submit" disabled={busy || f.reason.trim().length < 10} className="min-h-[44px] rounded-xl bg-[#12576D] px-4 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save fee terms'}</button></div>
          </form>
        ) : <p className="mt-2 text-xs text-[#64748B]">You can view these terms. Changing them needs the “Set provider platform fees” permission, which the platform owner assigns individually.</p>}
        {state.history.length > 0 && (<details className="mt-3"><summary className="cursor-pointer text-xs font-bold text-[#64748B]">History ({state.history.length})</summary>
          <ol className="mt-1 space-y-1 text-xs">{state.history.map((h) => <li key={h.id} className="rounded-lg border border-[#E7EFEE] p-2">{h.mode === 'per_deal' ? `${h.commissionPercent}%${h.flatFee ? ` + ${kes(h.flatFee)}` : ''}` : `${kes(h.accountFeeMonthly)}/month`} · from {h.effectiveFrom ? new Date(h.effectiveFrom).toLocaleDateString() : '—'} · {h.reason}</li>)}</ol></details>)}
      </>)}
    </section>
  );
}
