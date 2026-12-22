import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Building2, Eye, RefreshCw, Search } from 'lucide-react';
import { getBusiness, listBusinesses, type BusinessDetail, type BusinessKind, type BusinessList, type BusinessRow } from '../../services/adminApplicationsApi';
import ProviderFeesPanel from './ProviderFeesPanel';
import { Dialog, KIND_LABEL } from './AdminApplications';

const KINDS: Array<{ value: BusinessKind | 'all'; label: string }> = [{ value: 'all', label: 'All business types' }, { value: 'dealer', label: 'Dealers' }, { value: 'inspection_company', label: 'Inspection businesses' }, { value: 'garage_business', label: 'Garage & services' }];
const fmt = (v?: string | null) => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(); };
const describe = (e: unknown) => (e instanceof Error && e.message ? e.message : 'The request could not be completed.');

function Detail({ row, onClose }: { row: BusinessRow; onClose: () => void }) {
  const [d, setD] = useState<BusinessDetail | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { let live = true; getBusiness(row.kind, row.id).then((x) => live && setD(x)).catch((e) => live && setErr(describe(e))); return () => { live = false; }; }, [row.kind, row.id]);
  return (
    <Dialog title={row.businessName || 'Business'} onClose={onClose}>
      <p className="text-sm text-[#526B72]">{KIND_LABEL[row.kind]} · {row.status || '—'} · Registered {fmt(row.createdAt)}</p>
      {err ? <p role="alert" className="mt-3 text-sm text-rose-800">Details could not be loaded: {err}</p> : !d ? <p role="status" className="mt-3 text-sm text-[#64748B]">Loading…</p> : (<>
        <h3 className="mt-4 text-xs font-bold text-[#64748B]">Owner</h3>
        <p className="text-sm text-[#0A3340]">{d.owner ? `${d.owner.name || '—'} · ${d.owner.email || '—'}${d.owner.phone ? ` · ${d.owner.phone}` : ''}` : '—'}</p>
        {d.ownershipNote && <p className="mt-1 text-xs text-[#64748B]">{d.ownershipNote}</p>}
        {row.kind !== 'dealer' && <ProviderFeesPanel providerId={row.id} />}
        <h3 className="mt-4 text-xs font-bold text-[#64748B]">Members ({d.members.length})</h3>
        {d.members.length === 0 ? <p className="text-sm text-[#64748B]">No staff yet.</p> : <ul className="mt-1 space-y-1 text-sm">{d.members.map((m, i) => <li key={i} className="rounded-lg border border-[#E7EFEE] p-2">{m.name || m.email || 'Member'} · <span className="text-[#64748B]">{m.role || '—'} · {m.status || '—'}</span></li>)}</ul>}
        <h3 className="mt-4 text-xs font-bold text-[#64748B]">Ownership transfers</h3>
        {d.transfers.length === 0 ? <p className="text-sm text-[#64748B]">None.</p> : <ul className="mt-1 space-y-1 text-sm">{d.transfers.map((t) => <li key={t.id} className="rounded-lg border border-[#E7EFEE] p-2"><strong>{t.status}</strong> · {t.from || '—'} → {t.to || '—'} · {fmt(t.completedAt || t.initiatedAt)}</li>)}</ul>}
        <h3 className="mt-4 text-xs font-bold text-[#64748B]">Audit history</h3>
        {d.history.length === 0 ? <p className="text-sm text-[#64748B]">No recorded actions.</p> : <ol className="mt-1 space-y-1 text-sm">{d.history.map((h, i) => <li key={i} className="rounded-lg border border-[#E7EFEE] p-2"><strong>{h.action}</strong><span className="text-[#64748B]"> · {fmt(h.at)}{h.actor ? ` · ${h.actor}` : ''}</span></li>)}</ol>}
      </>)}
    </Dialog>
  );
}

export default function AdminBusinesses() {
  const [kind, setKind] = useState<BusinessKind | 'all'>('all');
  const [q, setQ] = useState(''); const [dq, setDq] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<BusinessList | null>(null);
  const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [open, setOpen] = useState<BusinessRow | null>(null);
  const seq = useRef(0);
  useEffect(() => { const t = setTimeout(() => { setDq(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const load = useCallback(async () => {
    const mine = ++seq.current; setLoading(true);
    try { const r = await listBusinesses({ kind, q: dq, page, limit: 20 }); if (mine === seq.current) { setData(r); setError(''); } }
    catch (e) { if (mine === seq.current) setError(describe(e)); } finally { if (mine === seq.current) setLoading(false); }
  }, [kind, dq, page]);
  useEffect(() => { void load(); }, [load]);
  const items = data?.items ?? [];
  return (
    <section className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8" aria-labelledby="biz-title">
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#176B87]">Accounts &amp; onboarding</p>
          <h1 id="biz-title" className="mt-1 text-2xl font-black text-[#0A3340]">Businesses &amp; ownership</h1>
          <p className="mt-2 max-w-3xl text-sm text-[#64748B]">Every dealer, garage and inspection business with its owner, staff and ownership history. This is oversight: businesses run themselves, and owners transfer ownership from their own account.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D7E7E4] bg-white px-4 py-2 text-sm font-bold text-[#0A3340] disabled:opacity-60"><RefreshCw size={16} aria-hidden="true" />Refresh</button>
      </header>
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="biz-search" className="mb-1 block text-xs font-bold text-[#37616A]">Search</label>
          <div className="relative"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" aria-hidden="true" /><input id="biz-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Business, owner name or email" className="min-h-11 w-full rounded-xl border border-[#D7E7E4] bg-white py-2 pl-9 pr-3 text-sm" /></div></div>
        <div><label htmlFor="biz-kind" className="mb-1 block text-xs font-bold text-[#37616A]">Business type</label>
          <select id="biz-kind" value={kind} onChange={(e) => { setKind(e.target.value as BusinessKind | 'all'); setPage(1); }} className="min-h-11 w-full rounded-xl border border-[#D7E7E4] bg-white px-3 py-2 text-sm">{KINDS.map((o) => <option key={o.value} value={o.value}>{o.label}{data && o.value !== 'all' ? ` (${data.byKind[o.value as BusinessKind]})` : ''}</option>)}</select></div>
      </div>
      {error && <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><div><p className="font-bold">Businesses could not be loaded</p><p>{error}</p></div></div>}
      <div className="overflow-hidden rounded-2xl border border-[#D7E7E4] bg-white shadow-sm" aria-busy={loading}>
        {loading && !data ? <p role="status" className="p-10 text-center text-sm text-[#64748B]">Loading businesses…</p>
          : !loading && !error && items.length === 0 ? <div className="p-10 text-center"><Building2 className="mx-auto text-[#64748B]" size={28} aria-hidden="true" /><h2 className="mt-3 font-bold text-[#0A3340]">No businesses match</h2></div>
          : <ul className="divide-y divide-[#E7EFEE]" aria-label="Businesses">{items.map((r) => (
            <li key={`${r.kind}-${r.id}`} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="break-words text-base font-extrabold text-[#0A3340]">{r.businessName || 'Unnamed'}</h2><span className="rounded-full bg-[#F1F7F6] px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#37616A]">{KIND_LABEL[r.kind]}</span><span className="rounded-full border border-[#D7E7E4] px-2 py-1 text-[11px] font-bold">{r.status || '—'}</span>{r.transferPending && <span className="rounded-full bg-[#F1F7F6] px-2 py-1 text-[11px] font-bold text-[#0A3340]">Transfer pending</span>}</div>
                <p className="mt-1 break-words text-sm text-[#526B72]">Owner: {r.ownerName || '—'} · {r.ownerEmail || '—'}</p>
                <p className="text-xs text-[#64748B]">{r.location ? `${r.location} · ` : ''}{r.staffCount} staff · Registered {fmt(r.createdAt)}</p></div>
              <button type="button" onClick={() => setOpen(r)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#D7E7E4] px-3 py-2 text-xs font-bold text-[#0A3340]"><Eye size={14} aria-hidden="true" />Details</button>
            </li>))}</ul>}
      </div>
      {data && data.pagination.pages > 1 && (
        <nav className="mt-4 flex items-center justify-between gap-3" aria-label="Pagination">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))} className="min-h-11 rounded-xl border border-[#D7E7E4] bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">Previous</button>
          <span className="text-sm text-[#526B72]" aria-live="polite">Page {data.pagination.page} of {data.pagination.pages} · {data.pagination.total} businesses</span>
          <button type="button" disabled={page >= data.pagination.pages || loading} onClick={() => setPage((p) => p + 1)} className="min-h-11 rounded-xl border border-[#D7E7E4] bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">Next</button>
        </nav>)}
      {open && <Detail row={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
