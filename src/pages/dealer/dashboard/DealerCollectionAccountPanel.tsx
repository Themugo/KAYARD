import React, { useEffect, useState } from 'react';
import { walletAPI } from '../../../api/api';
import FormCancelButton from './FormCancelButton';

/** Dealer's own paybill/till used for auction bid commitments. Pending until KAYARD verifies it; credentials are write-only. */
export default function DealerCollectionAccountPanel({ onCancel }: { onCancel?: () => void } = {}) {
  const [account, setAccount] = useState<any>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [form, setForm] = useState({ kind: 'paybill', collectionMode: 'automated', accountLabel: '', shortcode: '', tillNumber: '', consumerKey: '', consumerSecret: '', passkey: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    setLoaded(false); setLoadError(false);
    walletAPI.dealerAccount()
      .then((d: any) => {
        if (active) {
          if (!d || d.success === false || !Object.prototype.hasOwnProperty.call(d, 'account')) throw new Error('Account response unavailable');
          setAccount(d.account);
        }
      })
      .catch(() => { if (active) setLoadError(true); })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [retry]);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (saving || !loaded || loadError) return; setSaving(true); setMsg(null);
    try { const d: any = await walletAPI.saveDealerAccount(form); if (d?.success === false || !d?.account) throw new Error('Account save was not confirmed'); setAccount(d.account); setForm((f) => ({ ...f, consumerKey: '', consumerSecret: '', passkey: '' })); setMsg('Saved. KAYARD.KE will verify it before bidders can pay into it.'); }
    catch (err: any) { setMsg(err?.response?.data?.message || 'Could not save.'); } finally { setSaving(false); }
  };
  const cls = 'mt-1 block min-h-11 w-full rounded-lg border border-[#B9D3CF] px-3 text-sm';
  return (
    <section aria-label="Auction commitment account" className="mt-6 min-w-0 space-y-4 rounded-2xl border border-[#D7E7E4] bg-white p-4 sm:p-5">
      <h3 className="text-base font-semibold text-[#0A3340]">Auction commitment account</h3>
      <p className="text-sm text-[#64748B]">Use your verified Paybill or Till for auction deposits. Manual collection needs no Daraja credentials; you confirm actual receipts in Auction money. Automated collection remains available when certified. Verification is required before use.</p>
      {!loaded && <p role="status" className="text-sm">Loading collection account…</p>}
      {loaded && loadError && <div className="text-sm"><p role="alert">Could not load your collection account. Retry before making changes.</p><button type="button" className="mt-2 min-h-11 font-semibold text-[#176B87]" onClick={() => setRetry(n => n + 1)}>Try again</button></div>}
      {loaded && !loadError && !account && <p className="text-sm">No collection account configured.</p>}
      {loaded && !loadError && account && <p className="text-sm" data-testid="dealer-account-status">Current: {account.kind} {account.shortcode} · {account.collectionMode === "manual" ? "Manual verification" : "Automated"} — <strong>{account.status}</strong></p>}
      {loaded && !loadError && <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Collection method<select className={cls} value={form.collectionMode} onChange={set('collectionMode')}><option value="manual">Manual receipt verification (no API credentials)</option><option value="automated">Automated Daraja collection</option></select></label>
        <label className="text-sm">Registered account name<input className={cls} value={form.accountLabel} onChange={set('accountLabel')} required={form.collectionMode === 'manual'} /></label>
        <label className="text-sm">Type<select className={cls} value={form.kind} onChange={set('kind')}><option value="paybill">Paybill</option><option value="till">Till (Buy Goods)</option></select></label>
        <label className="text-sm">{form.kind === 'till' ? 'Head-office shortcode' : 'Paybill number'}<input className={cls} inputMode="numeric" value={form.shortcode} onChange={set('shortcode')} required /></label>
        {form.kind === 'till' && <label className="text-sm">Till number<input className={cls} inputMode="numeric" value={form.tillNumber} onChange={set('tillNumber')} required /></label>}
        {form.collectionMode === "automated" && <><label className="text-sm">Daraja consumer key<input className={cls} type="password" autoComplete="off" value={form.consumerKey} onChange={set('consumerKey')} required /></label>
        <label className="text-sm">Daraja consumer secret<input className={cls} type="password" autoComplete="off" value={form.consumerSecret} onChange={set('consumerSecret')} required /></label>
        <label className="text-sm">Daraja passkey<input className={cls} type="password" autoComplete="off" value={form.passkey} onChange={set('passkey')} required /></label></>}
        <div className="sm:col-span-2 flex flex-wrap items-center gap-3"><button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-[#176B87] px-4 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save for verification'}</button>{onCancel && <FormCancelButton onClick={onCancel} disabled={saving} />}</div>
      </form>}
      {msg && <p role="status" className="text-sm">{msg}</p>}
    </section>
  );
}
