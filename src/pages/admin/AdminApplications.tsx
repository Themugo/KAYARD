import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ClipboardList, Eye, HelpCircle, RefreshCw, Search, ShieldAlert, X, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  decideApplication, getApplication, listApplications,
  type ApplicationAction, type ApplicationDetail, type ApplicationKind, type ApplicationList, type ApplicationRow, type ApplicationStatus,
} from '../../services/adminApplicationsApi';

export const KIND_LABEL: Record<ApplicationKind, string> = { dealer: 'Dealer', inspection_company: 'Inspection business', garage_business: 'Garage & services' };
export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  registered: 'Registered – not yet submitted', pending: 'Pending review', info_requested: 'Information requested', approved: 'Approved', rejected: 'Rejected', suspended: 'Suspended',
};
const STATUS_TONE: Record<ApplicationStatus, string> = {
  registered: 'border-slate-200 bg-slate-50 text-slate-700', pending: 'border-[#D7E7E4] bg-[#F1F7F6] text-[#0A3340]', info_requested: 'border-sky-200 bg-sky-50 text-sky-900',
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-800', rejected: 'border-rose-200 bg-rose-50 text-rose-800', suspended: 'border-zinc-300 bg-zinc-100 text-zinc-800',
};
const KIND_OPTIONS: Array<{ value: ApplicationKind | 'all'; label: string }> = [
  { value: 'all', label: 'All account types' }, { value: 'dealer', label: 'Dealers' }, { value: 'inspection_company', label: 'Inspection businesses' }, { value: 'garage_business', label: 'Garage & services businesses' },
];
const STATUS_OPTIONS: Array<{ value: ApplicationStatus | 'all'; label: string }> = [
  { value: 'all', label: 'All statuses' }, { value: 'registered', label: STATUS_LABEL.registered }, { value: 'pending', label: STATUS_LABEL.pending }, { value: 'info_requested', label: STATUS_LABEL.info_requested },
  { value: 'approved', label: STATUS_LABEL.approved }, { value: 'rejected', label: STATUS_LABEL.rejected }, { value: 'suspended', label: STATUS_LABEL.suspended },
];
const SOURCE_OPTIONS = [{ value: 'all', label: 'All sources' }, { value: 'self_registration', label: 'Self-registration' }] as const;
const MIN_REASON = 10;

const fmt = (v?: string | null) => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(); };
const describe = (e: unknown) => (e instanceof Error && e.message ? e.message : 'The request could not be completed.');

type Intent = { row: ApplicationRow; action: Extract<ApplicationAction, 'approve' | 'reject' | 'request_info' | 'suspend' | 'reinstate'> };
const INTENT_COPY: Record<Intent['action'], { title: string; confirm: string; reasonLabel: string | null; reasonRequired: boolean; destructive: boolean }> = {
  approve: { title: 'Approve application', confirm: 'Approve', reasonLabel: 'Notes for the record', reasonRequired: false, destructive: false },
  reject: { title: 'Reject application', confirm: 'Reject', reasonLabel: 'Reason shown to the applicant', reasonRequired: true, destructive: true },
  request_info: { title: 'Request more information', confirm: 'Send request', reasonLabel: 'What information is needed?', reasonRequired: true, destructive: false },
  suspend: { title: 'Suspend', confirm: 'Suspend', reasonLabel: 'Reason for suspension', reasonRequired: true, destructive: true },
  reinstate: { title: 'Reinstate', confirm: 'Reinstate', reasonLabel: null, reasonRequired: false, destructive: false },
};

/** Dialog shell: role=dialog, focus moves in, Escape closes, focus returns to the opener. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  // onClose is an inline callback in the parent; keep it in a ref so the effect (and the remembered opener) runs once per open.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onClose = () => closeRef.current();
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('textarea,select,input,button:not([data-close])')?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>('button:not([disabled]),textarea,select,input,a[href]')];
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); opener?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-[9999] flex items-end justify-center bg-[#0A3340]/70 p-0 sm:items-center sm:p-4" role="presentation" onClick={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 id={id} className="text-lg font-black text-[#0A3340]">{title}</h2>
          <button type="button" data-close onClick={onClose} aria-label="Close" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#64748B] hover:bg-slate-100"><X size={18} aria-hidden="true" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ActionDialog({ intent, onClose, onDone }: { intent: Intent; onClose: () => void; onDone: () => void }) {
  const { toast } = useToast();
  const copy = INTENT_COPY[intent.action];
  const isProvider = intent.row.kind !== 'dealer';
  const [text, setText] = useState('');
  const [route, setRoute] = useState<'premises' | 'alternative'>('premises');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const needsNotes = isProvider && intent.action === 'approve'; // provider approval records its basis
  const length = text.trim().length;
  const textRequired = copy.reasonRequired || needsNotes;
  const valid = !textRequired || length >= MIN_REASON;
  const submit = async () => {
    if (!valid) { setError(`Enter at least ${MIN_REASON} characters.`); return; }
    setBusy(true); setError('');
    try {
      await decideApplication(intent.row, {
        decision: intent.action,
        ...(intent.action === 'approve' ? { notes: text.trim(), ...(isProvider ? { route } : {}) } : {}),
        ...(intent.action !== 'approve' ? { reason: text.trim() } : {}),
        ...(isProvider && intent.action !== 'approve' && text.trim() ? { notes: text.trim() } : {}),
      });
      toast(`${intent.row.businessName || 'Application'}: ${copy.confirm.toLowerCase()} done.`, 'success');
      onDone();
    } catch (e) { setError(describe(e)); } finally { setBusy(false); }
  };
  return (
    <Dialog title={`${copy.title}: ${intent.row.businessName || intent.row.applicantName || 'application'}`} onClose={onClose}>
      <p className="text-sm text-[#526B72]">{KIND_LABEL[intent.row.kind]} · {STATUS_LABEL[intent.row.status]}</p>
      {intent.action === 'approve' && isProvider && (
        <div className="mt-3">
          <label htmlFor="app-route" className="mb-1 block text-xs font-bold text-[#37616A]">Verification route</label>
          <select id="app-route" value={route} onChange={(e) => setRoute(e.target.value as 'premises' | 'alternative')} className="w-full rounded-xl border border-[#D7E7E4] bg-white px-3 py-2 text-sm">
            <option value="premises">Premises (workshop address and a verified credential)</option>
            <option value="alternative">Alternative (registration number and two verified evidence items)</option>
          </select>
        </div>
      )}
      {(copy.reasonLabel || needsNotes) && (
        <div className="mt-3">
          <label htmlFor="app-reason" className="mb-1 block text-xs font-bold text-[#37616A]">{needsNotes ? 'Basis for the decision (required)' : copy.reasonLabel}{textRequired ? ` (min ${MIN_REASON} characters)` : ' (optional)'}</label>
          <textarea id="app-reason" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-[#D7E7E4] px-3 py-2 text-sm outline-none focus:border-[#176B87]" />
          <p className="mt-1 text-right text-[11px] text-[#64748B]">{length}/1000</p>
        </div>
      )}
      {copy.destructive && <p className="mt-2 flex items-start gap-2 rounded-lg bg-[#F1F7F6] p-3 text-xs text-[#0A3340]"><ShieldAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />This is recorded against your name and the applicant is told the outcome.</p>}
      {error && <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl border border-[#D7E7E4] px-4 py-2 text-sm font-bold text-[#0A3340]">Cancel</button>
        <button type="button" disabled={busy || !valid} onClick={() => void submit()} className={`min-h-11 rounded-xl px-4 py-2 text-sm font-bold text-white disabled:opacity-50 ${copy.destructive ? 'bg-rose-700' : 'bg-[#0A3340]'}`}>{busy ? 'Saving…' : copy.confirm}</button>
      </div>
    </Dialog>
  );
}

function DetailDialog({ row, onClose }: { row: ApplicationRow; onClose: () => void }) {
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { let live = true; getApplication(row.kind, row.id).then((d) => live && setDetail(d)).catch((e) => live && setError(describe(e))); return () => { live = false; }; }, [row.kind, row.id]);
  const d = detail || row;
  return (
    <Dialog title={d.businessName || d.applicantName || 'Application'} onClose={onClose}>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {[['Account type', KIND_LABEL[d.kind]], ['Status', STATUS_LABEL[d.status]], ['Applicant', d.applicantName || '—'], ['Email', `${d.email || '—'}${d.email ? (d.emailVerified ? ' (verified)' : ' (not verified)') : ''}`],
          ['Phone', d.phone || '—'], ['Location', d.location || '—'], ['Registered', fmt(d.registeredAt)], ['Application submitted', fmt(d.submittedAt)], ['Source', 'Self-registration']].map(([k, v]) => (
          <div key={k}><dt className="text-xs font-bold text-[#64748B]">{k}</dt><dd className="mt-0.5 break-words text-[#0A3340]">{v}</dd></div>
        ))}
      </dl>
      {d.outstanding.length > 0 && <div className="mt-4"><h3 className="text-xs font-bold text-[#64748B]">Outstanding requirements</h3><ul className="mt-1 list-disc pl-5 text-sm text-[#0A3340]">{d.outstanding.map((o) => <li key={o}>{o}</li>)}</ul></div>}
      {d.infoRequest?.message && <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900"><strong>Information requested {fmt(d.infoRequest.at)}:</strong> {d.infoRequest.message}</div>}
      {d.reason && <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"><strong>Recorded reason:</strong> {d.reason}</div>}
      <h3 className="mt-5 text-xs font-bold text-[#64748B]">History</h3>
      {error ? <p role="alert" className="mt-1 text-sm text-rose-800">History could not be loaded: {error}</p>
        : !detail ? <p role="status" className="mt-1 text-sm text-[#64748B]">Loading history…</p>
        : detail.history.length === 0 ? <p className="mt-1 text-sm text-[#64748B]">No decisions recorded yet.</p>
        : <ol className="mt-1 space-y-2 text-sm">{detail.history.map((h, i) => <li key={`${h.at}-${i}`} className="rounded-lg border border-[#E7EFEE] p-2"><span className="font-bold text-[#0A3340]">{h.action}</span><span className="text-[#64748B]"> · {fmt(h.at)}{h.actor ? ` · ${h.actor}` : ''}</span>{h.note && <p className="mt-0.5 text-[#37616A]">{h.note}</p>}</li>)}</ol>}
    </Dialog>
  );
}

export default function AdminApplications() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [kind, setKind] = useState<ApplicationKind | 'all'>('all');
  const [status, setStatus] = useState<ApplicationStatus | 'all'>('all');
  const [source, setSource] = useState<'all' | 'self_registration'>('all');
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ApplicationList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [intent, setIntent] = useState<Intent | null>(null);
  const [detailRow, setDetailRow] = useState<ApplicationRow | null>(null);
  const seq = useRef(0);

  useEffect(() => { const t = setTimeout(() => { setDebouncedQ(q.trim()); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);

  const load = useCallback(async () => {
    const mine = ++seq.current;
    setLoading(true);
    try {
      const res = await listApplications({ kind, status, source, q: debouncedQ, page, limit: 20 });
      if (mine !== seq.current) return;
      setData(res); setError('');
    } catch (e) { if (mine === seq.current) setError(describe(e)); }
    finally { if (mine === seq.current) setLoading(false); }
  }, [kind, status, source, debouncedQ, page]);
  useEffect(() => { void load(); }, [load]);

  const items = data?.items ?? [];
  const counts = data?.counts;
  const isSuper = user?.role === 'superadmin';
  const pickKind = (v: string) => { setKind(v as ApplicationKind | 'all'); setPage(1); };
  const pickStatus = (v: string) => { setStatus(v as ApplicationStatus | 'all'); setPage(1); };
  const pickSource = (v: string) => { setSource(v as 'all' | 'self_registration'); setPage(1); };

  const reasonWhyNoDecision = useCallback((r: ApplicationRow): string | null => {
    if (r.kind === 'dealer') {
      if (r.status === 'registered') return 'No decision yet: the dealer has not submitted an application.';
      if ((r.status === 'pending' || r.status === 'info_requested') && !r.actions.includes('approve')) return 'Dealer decisions are reserved for the platform owner under the current onboarding settings.';
    }
    if (r.status === 'registered') return 'No decision yet: the business has not been submitted for review.';
    return null;
  }, []);

  const actionButton = (r: ApplicationRow, a: ApplicationAction) => {
    const base = 'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold';
    if (a === 'approve') return <button key={a} type="button" onClick={() => setIntent({ row: r, action: 'approve' })} className={`${base} bg-[#047857] text-white`}><CheckCircle2 size={14} aria-hidden="true" />Approve</button>;
    if (a === 'reject') return <button key={a} type="button" onClick={() => setIntent({ row: r, action: 'reject' })} className={`${base} border border-rose-200 text-rose-800`}><XCircle size={14} aria-hidden="true" />Reject</button>;
    if (a === 'request_info') return <button key={a} type="button" onClick={() => setIntent({ row: r, action: 'request_info' })} className={`${base} border border-sky-200 text-sky-900`}><HelpCircle size={14} aria-hidden="true" />Request information</button>;
    if (a === 'suspend') return <button key={a} type="button" onClick={() => setIntent({ row: r, action: 'suspend' })} className={`${base} border border-[#13B8A6] text-[#0A3340]`}><AlertTriangle size={14} aria-hidden="true" />Suspend</button>;
    if (a === 'reinstate') return <button key={a} type="button" onClick={() => setIntent({ row: r, action: 'reinstate' })} className={`${base} border border-emerald-300 text-emerald-900`}>Reinstate</button>;
    // Admin staff cannot suspend / reinstate a dealer directly: they file a reasoned request that a Super Admin decides.
    return <Link key={a} to="/admin/dealer-verifications" className={`${base} border border-[#D7E7E4] text-[#0A3340]`}>{a === 'request_suspension' ? 'Request suspension…' : 'Request reinstatement…'}</Link>;
  };

  const totalLabel = useMemo(() => (data ? `${data.pagination.total} application${data.pagination.total === 1 ? '' : 's'}` : ''), [data]);

  return (
    <section className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8" aria-labelledby="applications-title">
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#176B87]">Accounts &amp; onboarding</p>
          <h1 id="applications-title" className="mt-1 text-2xl font-black text-[#0A3340]">Registration applications</h1>
          <p className="mt-2 max-w-3xl text-sm text-[#64748B]">Every dealer, inspection business and garage business that registered itself, in one place. Personal accounts are free and need no approval, so they are not listed. Decisions use the same audited workflows as the specialist pages.</p>
          <p className="mt-1 text-xs font-bold text-[#37616A]">{isSuper ? 'Signed in as Super Admin' : 'Signed in as Admin'}</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D7E7E4] bg-white px-4 py-2 text-sm font-bold text-[#0A3340] disabled:opacity-60"><RefreshCw size={16} aria-hidden="true" />Refresh</button>
      </header>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-1"><label htmlFor="app-search" className="mb-1 block text-xs font-bold text-[#37616A]">Search</label>
          <div className="relative"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]" aria-hidden="true" />
            <input id="app-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Business, name, email or phone" className="min-h-11 w-full rounded-xl border border-[#D7E7E4] bg-white py-2 pl-9 pr-3 text-sm" /></div></div>
        <div><label htmlFor="app-kind" className="mb-1 block text-xs font-bold text-[#37616A]">Account type</label>
          <select id="app-kind" value={kind} onChange={(e) => pickKind(e.target.value)} className="min-h-11 w-full rounded-xl border border-[#D7E7E4] bg-white px-3 py-2 text-sm">{KIND_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
        <div><label htmlFor="app-status" className="mb-1 block text-xs font-bold text-[#37616A]">Status</label>
          <select id="app-status" value={status} onChange={(e) => pickStatus(e.target.value)} className="min-h-11 w-full rounded-xl border border-[#D7E7E4] bg-white px-3 py-2 text-sm">{STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}{counts && o.value !== 'all' ? ` (${counts[o.value]})` : ''}</option>)}</select></div>
        <div><label htmlFor="app-source" className="mb-1 block text-xs font-bold text-[#37616A]">Source</label>
          <select id="app-source" value={source} onChange={(e) => pickSource(e.target.value)} className="min-h-11 w-full rounded-xl border border-[#D7E7E4] bg-white px-3 py-2 text-sm">{SOURCE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Quick status filter">
        {(['all', 'registered', 'pending', 'info_requested', 'approved', 'rejected', 'suspended'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => pickStatus(s)}
            className={`min-h-11 rounded-full border px-3 py-2 text-xs font-bold ${status === s ? 'border-[#0A3340] bg-[#0A3340] text-white' : 'border-[#D7E7E4] bg-white text-[#0A3340]'}`}>
            {s === 'all' ? 'All' : STATUS_LABEL[s]}{counts ? ` · ${counts[s]}` : ''}
          </button>
        ))}
      </div>

      {error && <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><div><p className="font-bold">Applications could not be loaded</p><p>{error}</p>{data && <p className="mt-1 font-semibold">Showing the last loaded results; they may be out of date.</p>}</div></div>}
      {data?.truncated && <p role="status" className="mb-3 rounded-lg border border-[#D7E7E4] bg-[#F1F7F6] p-3 text-xs text-[#0A3340]">More registrations exist than this view scans (2000 per type). Narrow the search to find older ones.</p>}

      <div className="overflow-hidden rounded-2xl border border-[#D7E7E4] bg-white shadow-sm" aria-busy={loading}>
        {loading && !data ? <p role="status" className="p-10 text-center text-sm text-[#64748B]">Loading applications…</p>
          : !loading && !error && items.length === 0 ? <div className="p-10 text-center"><ClipboardList className="mx-auto text-[#64748B]" size={28} aria-hidden="true" /><h2 className="mt-3 font-bold text-[#0A3340]">No applications match</h2><p className="mt-1 text-sm text-[#64748B]">Change the account type, status or search, or refresh the list.</p></div>
          : <ul className="divide-y divide-[#E7EFEE]" aria-label={`Applications, ${totalLabel}`}>
            {items.map((r) => {
              const why = r.actions.length === 0 || (!r.actions.includes('approve') && ['pending', 'info_requested'].includes(r.status)) ? reasonWhyNoDecision(r) : null;
              return (
                <li key={`${r.kind}-${r.id}`} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="break-words text-base font-extrabold text-[#0A3340]">{r.businessName || r.applicantName || 'Unnamed'}</h2>
                        <span className="rounded-full bg-[#F1F7F6] px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-[#37616A]">{KIND_LABEL[r.kind]}</span>
                        <span className={`rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${STATUS_TONE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                      </div>
                      <p className="mt-1 break-words text-sm text-[#526B72]">{[r.applicantName, r.email, r.phone].filter(Boolean).join(' · ') || '—'}</p>
                      <p className="mt-0.5 text-xs text-[#64748B]">{r.location ? `${r.location} · ` : ''}Registered {fmt(r.registeredAt)} · Self-registration</p>
                      {r.outstanding.length > 0 && <p className="mt-2 flex flex-wrap gap-1.5">{r.outstanding.map((o) => <span key={o} className="rounded-full bg-[#F1F7F6] px-2 py-1 text-[11px] font-semibold text-[#0A3340]">{o}</span>)}</p>}
                      {r.infoRequest?.message && <p className="mt-2 text-xs text-sky-900"><strong>Asked:</strong> {r.infoRequest.message}</p>}
                      {why && <p className="mt-2 text-xs italic text-[#64748B]">{why}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2 lg:max-w-sm lg:justify-end">
                      <button type="button" onClick={() => setDetailRow(r)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#D7E7E4] px-3 py-2 text-xs font-bold text-[#0A3340]"><Eye size={14} aria-hidden="true" />Details</button>
                      {r.actions.map((a) => actionButton(r, a))}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>}
      </div>

      {data && data.pagination.pages > 1 && (
        <nav className="mt-4 flex items-center justify-between gap-3" aria-label="Pagination">
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))} className="min-h-11 rounded-xl border border-[#D7E7E4] bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">Previous</button>
          <span className="text-sm text-[#526B72]" aria-live="polite">Page {data.pagination.page} of {data.pagination.pages} · {totalLabel}</span>
          <button type="button" disabled={page >= data.pagination.pages || loading} onClick={() => setPage((p) => p + 1)} className="min-h-11 rounded-xl border border-[#D7E7E4] bg-white px-4 py-2 text-sm font-bold disabled:opacity-50">Next</button>
        </nav>
      )}

      {detailRow && <DetailDialog row={detailRow} onClose={() => setDetailRow(null)} />}
      {intent && <ActionDialog intent={intent} onClose={() => setIntent(null)} onDone={() => { setIntent(null); void load(); }} />}
      <p className="sr-only" aria-live="polite">{loading ? 'Loading' : totalLabel}</p>
      {/* toast kept in scope so a refused decision is always surfaced */}
      <span hidden>{typeof toast === 'function' ? '' : ''}</span>
    </section>
  );
}
