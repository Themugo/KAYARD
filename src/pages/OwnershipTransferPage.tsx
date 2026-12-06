import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { acceptTransfer, cancelTransfer, declineTransfer, loadTransfers, startTransfer, type OwnedBusiness, type TransferRow } from '../services/ownershipTransferApi';

const fmt = (v?: string | null) => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(); };
const msg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'The request could not be completed.');

export default function OwnershipTransferPage() {
  const { isAuth, loading: authLoading } = useAuth();
  const [rows, setRows] = useState<TransferRow[]>([]); const [mine, setMine] = useState<OwnedBusiness[]>([]);
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [ok, setOk] = useState('');
  const [businessId, setBusinessId] = useState(''); const [toEmail, setToEmail] = useState(''); const [password, setPassword] = useState(''); const [reason, setReason] = useState('');
  const [acceptPw, setAcceptPw] = useState<Record<string, string>>({}); const [busy, setBusy] = useState('');
  const load = useCallback(async () => { setLoading(true); try { const r = await loadTransfers(); setRows(r.transfers); setMine(r.businesses); setError(''); if (!businessId && r.businesses[0]) setBusinessId(r.businesses[0].id); } catch (e) { setError(msg(e)); } finally { setLoading(false); } }, [businessId]);
  useEffect(() => { if (isAuth) void load(); else if (!authLoading) setLoading(false); }, [isAuth, authLoading]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (key: string, fn: () => Promise<unknown>, done: string) => { setBusy(key); setError(''); setOk(''); try { await fn(); setOk(done); setPassword(''); await load(); } catch (e) { setError(msg(e)); } finally { setBusy(''); } };
  if (!authLoading && !isAuth) return <main className="mx-auto max-w-2xl p-6"><h1 className="text-xl font-black text-[#0A3340]">Business ownership</h1><p className="mt-2 text-sm text-[#526B72]">Sign in to manage ownership of your business.</p><a className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-[#0A3340] px-4 text-sm font-bold text-white" href="/login">Sign in</a></main>;
  return (
    <main className="mx-auto w-full max-w-3xl p-4 sm:p-6" aria-labelledby="own-title">
      <div className="flex items-start justify-between gap-3"><div><h1 id="own-title" className="text-2xl font-black text-[#0A3340]">Business ownership</h1>
        <p className="mt-2 text-sm text-[#526B72]">Hand your garage or inspection business to another KAYARD KE member, or accept a business someone is handing to you. You stay the owner until the other person accepts, and both steps need your password. Requests expire after 7 days.</p></div>
        <button type="button" onClick={() => void load()} disabled={loading} aria-label="Refresh" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#D7E7E4] bg-white"><RefreshCw size={16} aria-hidden="true" /></button></div>
      {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {ok && <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{ok}</p>}
      <section className="mt-6 rounded-2xl border border-[#D7E7E4] bg-white p-4" aria-labelledby="start-title">
        <h2 id="start-title" className="text-base font-extrabold text-[#0A3340]">Transfer a business you own</h2>
        {loading && mine.length === 0 ? <p role="status" className="mt-2 text-sm text-[#64748B]">Loading…</p> : mine.length === 0 ? <p className="mt-2 text-sm text-[#64748B]">You do not own a garage or inspection business.</p> : (
          <form className="mt-3 grid gap-3" onSubmit={(e) => { e.preventDefault(); void run('start', () => startTransfer({ businessId, toEmail, password, reason: reason || undefined }), 'Request sent. You remain the owner until it is accepted.'); }}>
            <div><label htmlFor="own-business" className="mb-1 block text-xs font-bold text-[#37616A]">Business</label><select id="own-business" value={businessId} onChange={(e) => setBusinessId(e.target.value)} className="min-h-11 w-full rounded-xl border border-[#D7E7E4] px-3 text-sm">{mine.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.status || 'registered'})</option>)}</select></div>
            <div><label htmlFor="own-email" className="mb-1 block text-xs font-bold text-[#37616A]">New owner's email (must be an active personal account)</label><input id="own-email" type="email" required value={toEmail} onChange={(e) => setToEmail(e.target.value)} className="min-h-11 w-full rounded-xl border border-[#D7E7E4] px-3 text-sm" autoComplete="off" /></div>
            <div><label htmlFor="own-reason" className="mb-1 block text-xs font-bold text-[#37616A]">Reason (optional)</label><input id="own-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-11 w-full rounded-xl border border-[#D7E7E4] px-3 text-sm" /></div>
            <div><label htmlFor="own-pw" className="mb-1 block text-xs font-bold text-[#37616A]">Your password</label><input id="own-pw" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-11 w-full rounded-xl border border-[#D7E7E4] px-3 text-sm" autoComplete="current-password" /></div>
            <button type="submit" disabled={busy === 'start' || !businessId || !toEmail || !password} className="min-h-11 rounded-xl bg-[#0A3340] px-4 text-sm font-bold text-white disabled:opacity-50">{busy === 'start' ? 'Sending…' : 'Send transfer request'}</button>
          </form>)}
      </section>
      <section className="mt-6" aria-labelledby="list-title"><h2 id="list-title" className="text-base font-extrabold text-[#0A3340]">Requests</h2>
        {rows.length === 0 ? <p className="mt-2 rounded-xl border border-[#D7E7E4] bg-white p-4 text-sm text-[#64748B]">No ownership requests.</p> : <ul className="mt-2 space-y-3" aria-label="Ownership requests">{rows.map((t) => (
          <li key={t.id} className="rounded-xl border border-[#D7E7E4] bg-white p-4">
            <p className="font-bold text-[#0A3340]">{t.businessName || 'Business'} <span className="ml-1 rounded-full bg-[#F1F7F6] px-2 py-0.5 text-[11px] font-bold">{t.direction === 'incoming' ? 'Offered to you' : 'You offered'} · {t.status}</span></p>
            <p className="mt-1 text-xs text-[#64748B]">Requested {fmt(t.initiated_at)} · {t.status === 'pending' ? `expires ${fmt(t.expires_at)}` : `closed ${fmt(t.completed_at || t.expires_at)}`}</p>
            {t.status === 'pending' && t.direction === 'incoming' && (
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]"><div><label htmlFor={`pw-${t.id}`} className="sr-only">Your password</label><input id={`pw-${t.id}`} type="password" placeholder="Your password" value={acceptPw[t.id] || ''} onChange={(e) => setAcceptPw({ ...acceptPw, [t.id]: e.target.value })} className="min-h-11 w-full rounded-xl border border-[#D7E7E4] px-3 text-sm" autoComplete="current-password" /></div>
                <button type="button" disabled={busy === t.id || !acceptPw[t.id]} onClick={() => void run(t.id, () => acceptTransfer(t.id, acceptPw[t.id]), 'You are now the owner of this business.')} className="min-h-11 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50">Accept ownership</button>
                <button type="button" disabled={busy === t.id} onClick={() => void run(t.id, () => declineTransfer(t.id), 'Request declined.')} className="min-h-11 rounded-xl border border-[#D7E7E4] px-4 text-sm font-bold text-[#0A3340]">Decline</button></div>)}
            {t.status === 'pending' && t.direction === 'outgoing' && <button type="button" disabled={busy === t.id} onClick={() => void run(t.id, () => cancelTransfer(t.id), 'Request cancelled.')} className="mt-3 min-h-11 rounded-xl border border-[#D7E7E4] px-4 text-sm font-bold text-[#0A3340]">Cancel request</button>}
          </li>))}</ul>}
      </section>
    </main>
  );
}
