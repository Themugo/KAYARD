import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RefreshCw, Send, Lock, Headset, ArrowUpRight, UserCheck, Inbox } from 'lucide-react';
import { Badge, Button, Card } from '../components/ui';
import { useOptionalAuth } from '../context/AuthContext';
import { SUPPORT_CATEGORIES, categoryTitle } from './support/supportCategories';
import './support/resolutionCentre.css';
import {
  getStaffCase, getStaffMetrics, getStaffQueue, getStaffTeam, staffReplyToCase, staffUpdateCase,
  SupportApiError, StaffCase, StaffCaseSummary, StaffPerson, SupportMetrics,
} from '../services/supportApi';

// Mirrors backend supportPolicy transitions; the server is authoritative and re-validates every change.
const NEXT: Record<string, string[]> = {
  open: ['in_progress', 'waiting_on_user', 'waiting_on_internal', 'escalated', 'resolved'],
  in_progress: ['waiting_on_user', 'waiting_on_internal', 'escalated', 'resolved'],
  waiting_on_user: ['in_progress', 'waiting_on_internal', 'escalated', 'resolved'],
  waiting_on_internal: ['in_progress', 'waiting_on_user', 'escalated', 'resolved'],
  escalated: ['in_progress', 'waiting_on_user', 'waiting_on_internal', 'resolved'],
  resolved: ['in_progress', 'closed'],
  closed: [],
};
const STATUS_LABEL: Record<string, string> = {
  open: 'Open', in_progress: 'In progress', waiting_on_user: 'Waiting on customer', waiting_on_internal: 'Waiting on internal',
  escalated: 'Escalated', resolved: 'Resolved', closed: 'Closed',
};
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const when = (v?: string | null) => (v ? new Date(v).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }) : '—');
const mins = (m: number | null | undefined) => (m == null ? 'No data' : m >= 120 ? `${(m / 60).toFixed(1)} h` : `${m} min`);

const errText = (e: unknown, fallback: string) => {
  if (!(e instanceof SupportApiError)) return fallback;
  if (e.kind === 'forbidden') return 'This support action is not permitted for your account or assignment.';
  if (e.kind === 'unauthenticated') return 'Your session has expired. Sign in again.';
  if (e.kind === 'conflict') return 'This case changed while you were working. Reload the case before retrying.';
  if (e.kind === 'validation' && e.code?.startsWith('SUPPORT_')) return e.message;
  return fallback;
};

export const AdminSupportWorkspace: React.FC = () => {
  const auth = useOptionalAuth();
  const actorId = auth?.user?.id;
  return <SupportStaffDesk key={auth ? `${actorId || 'signed-out'}:${auth.user?.role || ''}` : 'isolated'} actorId={actorId} />;
};
const SupportStaffDesk: React.FC<{ actorId?: string }> = ({ actorId }) => {
  const [metrics, setMetrics] = useState<SupportMetrics | null>(null);
  const [rows, setRows] = useState<StaffCaseSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const pageSize = 50;
  const queueRequestSeq = useRef(0);
  const detailRequestSeq = useRef(0);
  const mutationBusy = useRef(false);
  const mounted = useRef(true);
  const capabilityRef = useRef<'agent' | 'oversight' | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const [team, setTeam] = useState<StaffPerson[]>([]);
  const [teamError, setTeamError] = useState<string | null>(null);
  const [metricsError, setMetricsError] = useState<string | null>(null);
  const [filters, setFilters] = useState({ status: 'active', priority: '', category: '', assignedTo: '', q: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [selected, setSelected] = useState<StaffCase | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [reply, setReply] = useState('');
  const [internal, setInternal] = useState(false);
  const [nextStatus, setNextStatus] = useState('');
  const [resolution, setResolution] = useState('');
  const [capability, setCapability] = useState<'agent' | 'oversight' | null>(null);
  const [escalationTarget, setEscalationTarget] = useState('');
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    const requestId = ++queueRequestSeq.current;
    setLoading(true);
    setError(null);
    setMetricsError(null);
    const [queueResult, metricsResult] = await Promise.allSettled([
      getStaffQueue({ ...filters, limit: pageSize, offset: page * pageSize }),
      getStaffMetrics(30),
    ]);
    if (!mounted.current || requestId !== queueRequestSeq.current) return;

    if (queueResult.status === 'fulfilled') {
      const q = queueResult.value;
      if (q && Array.isArray(q.cases) && Number.isFinite(q.total) && q.total >= 0 && (q.capability === 'agent' || q.capability === 'oversight')) {
        setRows(q.cases);
        setTotal(q.total);
        if (capabilityRef.current !== q.capability) {
          detailRequestSeq.current += 1; mutationBusy.current = false;
          setSelected(null); setOpenedId(null); setPendingId(null); setDetailBusy(false); setReply(''); setResolution('');
        }
        capabilityRef.current = q.capability; setCapability(q.capability);
        setForbidden(false);
      } else {
        setError('The support queue returned an unexpected response. Retry loading the queue.');
      }
    } else {
      const e = queueResult.reason;
      if (e instanceof SupportApiError && ['forbidden','unauthenticated'].includes(e.kind)) {
        setForbidden(true); setRows([]); setSelected(null); setPendingId(null); setReply('');
        capabilityRef.current = null; setCapability(null); detailRequestSeq.current += 1; mutationBusy.current = false;
      }
      setError(errText(e, 'Unable to load the support queue. Existing records have been retained; retry when service is available.'));
    }

    if (metricsResult.status === 'fulfilled' && metricsResult.value?.metrics && typeof metricsResult.value.metrics === 'object') {
      setMetrics(metricsResult.value.metrics);
    } else {
      setMetrics(null);
      setMetricsError('Support metrics are temporarily unavailable. Queue operations can still be used.');
    }
    setLoading(false);
  }, [filters, page]);

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; queueRequestSeq.current += 1; detailRequestSeq.current += 1; }; }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let active = true;
    getStaffTeam().then((r) => {
      if (!active) return;
      if (r && Array.isArray(r.staff)) { setTeam(r.staff); setTeamError(null); }
      else setTeamError('The support team directory returned an unexpected response.');
    }).catch(() => { if (active) setTeamError('The support team directory is unavailable; assignment controls may be limited.'); });
    return () => { active = false; };
  }, []);

  const updateFilter = (key: keyof typeof filters, value: string) => {
    setPage(0);
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const open = async (id: string, why?: string) => {
    if (!capabilityRef.current || mutationBusy.current) return;
    const seq = ++detailRequestSeq.current;
    setOpenedId(id); setSelected(null);
    setReply(''); setInternal(false); setNextStatus(''); setResolution(''); setEscalationTarget(''); setDetailError(null);
    if (capabilityRef.current === 'oversight' && !why) {
      setPendingId(id); setReason(''); setDetailBusy(false);
      requestAnimationFrame(() => detailRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
      return;
    }
    const expectedCapability = capabilityRef.current;
    setDetailBusy(true); setPendingId(expectedCapability === 'oversight' ? id : null);
    try {
      const result = await getStaffCase(id, why);
      if (!mounted.current || seq !== detailRequestSeq.current || capabilityRef.current !== expectedCapability) return;
      if (!result.case || result.case.id !== id || (result.capability && result.capability !== expectedCapability)) throw new Error('Unexpected case response');
      // The server is the privacy boundary; fail safe in the UI too.
      if (expectedCapability === 'oversight' && result.case.readOnly !== true) throw new Error('Unexpected oversight response');
      setSelected(result.case); setPendingId(null);
      requestAnimationFrame(() => detailRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
    } catch (e) {
      if (mounted.current && seq === detailRequestSeq.current) setDetailError(errText(e, 'Unable to load this case.'));
    } finally {
      if (mounted.current && seq === detailRequestSeq.current) setDetailBusy(false);
    }
  };

  const apply = async (fn: () => Promise<{ case: StaffCase }>, ok?: () => void) => {
    if (mutationBusy.current || !selected || capabilityRef.current !== 'agent' || selected.readOnly) return;
    const seq = detailRequestSeq.current;
    const id = selected.id;
    mutationBusy.current = true; setDetailBusy(true); setDetailError(null);
    try {
      const result = await fn();
      if (!mounted.current || seq !== detailRequestSeq.current || capabilityRef.current !== 'agent') return;
      if (!result.case || result.case.id !== id || result.case.readOnly) throw new Error('Unexpected case response');
      setSelected(result.case); ok?.(); void load();
    } catch (e) {
      if (mounted.current && seq === detailRequestSeq.current) setDetailError(errText(e, 'The change could not be saved. Reload before retrying if the outcome is uncertain.'));
    } finally {
      mutationBusy.current = false;
      if (mounted.current && seq === detailRequestSeq.current) setDetailBusy(false);
    }
  };

  const options = useMemo(() => (selected ? NEXT[selected.status] || [] : []), [selected]);

  const canWork = capability === 'agent' && selected && !selected.readOnly;
  const assignedElsewhere = Boolean(actorId && selected?.assignedTo?.id && selected.assignedTo.id !== actorId);

  if (forbidden) return <Card className="p-6 text-sm text-[#64748B]"><Lock className="w-4 h-4 inline mr-2" />Your role does not include customer support access.</Card>;

  return (
    <div className="resolution-staff space-y-4">
      <header className="resolution-staff-header"><div className="flex gap-3 items-center"><Headset size={32} className="text-[#176B87]"/><div><h2>Resolution Centre</h2><p>Review, assign and resolve customer cases through the existing support workflow.</p></div></div><span className="resolution-staff-capability">{capability === 'agent' ? 'Support agent' : capability === 'oversight' ? 'Read-only oversight' : 'Checking access'}</span></header>
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        {[
          ['Open backlog', metrics?.openBacklog],
          ['Unassigned', metrics?.unassignedOpen],
          ['Awaiting first reply', metrics?.awaitingFirstResponse],
          ['Median first reply', metrics ? mins(metrics.medianFirstResponseMinutes) : undefined],
          ['Median resolution', metrics ? mins(metrics.medianResolutionMinutes) : undefined],
          ['Avg rating', metrics ? (metrics.averageRating ?? 'No ratings') : undefined],
        ].map(([label, value]) => (
          <Card key={String(label)} className="p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">{label}</p><p className="mt-1 text-lg font-black text-[#0A3340]">{value ?? (metricsError ? 'Unavailable' : '…')}</p></Card>
        ))}
      </div>
      {metrics && <p className="text-[11px] text-[#64748B]">Last {metrics.windowDays} days · {metrics.total} cases · {metrics.slaConfigured ? `Within first-reply target: ${metrics.firstResponseWithinTarget ?? 'n/a'}` : 'No response targets are configured, so no target compliance is reported.'}</p>}
      {metricsError && <p className="text-xs text-teal-800" role="status">{metricsError}</p>}
      {teamError && <p className="text-xs text-teal-800" role="status">{teamError}</p>}

      <Card className="p-4">
        <div className="flex flex-wrap gap-2 items-end">
          <label className="text-xs font-bold text-[#64748B]">Status
            <select className="mt-1 block rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" value={filters.status} onChange={(e) => updateFilter('status', e.target.value)}>
              <option value="active">Active</option><option value="">All</option>
              {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></label>
          <label className="text-xs font-bold text-[#64748B]">Priority
            <select className="mt-1 block rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" value={filters.priority} onChange={(e) => updateFilter('priority', e.target.value)}>
              <option value="">Any</option>{PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select></label>
          <label className="text-xs font-bold text-[#64748B]">Category
            <select className="mt-1 block rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" value={filters.category} onChange={e => updateFilter('category',e.target.value)}><option value="">All categories</option>{SUPPORT_CATEGORIES.map(c => <option value={c.value} key={c.value}>{c.label}</option>)}</select>
          </label>
          <label className="text-xs font-bold text-[#64748B]">Assignee
            <select className="mt-1 block rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" value={filters.assignedTo} onChange={(e) => updateFilter('assignedTo', e.target.value)}>
              <option value="">Anyone</option><option value="unassigned">Unassigned</option>
              {team.map((t) => <option key={t.id} value={t.id}>{t.name || t.id.slice(0, 8)}</option>)}
            </select></label>
          <label className="text-xs font-bold text-[#64748B]">Case number
            <input className="mt-1 block rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" value={filters.q} onChange={(e) => updateFilter('q', e.target.value)} placeholder="SUP-2026…" /></label>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> {error ? 'Retry loading cases' : 'Refresh'}</Button>
        </div>
        {error && <p className="mt-3 text-xs font-semibold text-rose-700" role="alert">{error}</p>}
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_1.1fr] gap-4">
        <Card className="resolution-staff-queue p-0 overflow-hidden">
          <div className="px-4 py-3 border-b border-[#D7E7E4] text-xs font-bold text-[#64748B]"><Inbox size={16} className="inline mr-2"/> Incoming cases · {total} case{total === 1 ? '' : 's'}</div>
          <ul>
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => void open(r.id)} disabled={detailBusy && mutationBusy.current} aria-pressed={openedId === r.id} className={`w-full text-left px-4 py-3 border-b border-[#D7E7E4] hover:bg-[#F6FAF9] ${selected?.id === r.id ? 'bg-[#F6FAF9]' : ''}`}>
                  <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-extrabold tracking-wider text-[#176B87]">{r.ticketNumber}</span>
                    <span className="flex gap-1">{r.awaitingStaff && <Badge variant="warning">Needs reply</Badge>}<Badge variant="neutral">{STATUS_LABEL[r.status] || r.status}</Badge></span></div>
                  <p className="mt-1 text-sm font-bold text-[#0A3340] truncate">{r.subject}</p>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">{r.customer?.name || 'Customer'} · {categoryTitle(r.category)} · {r.priority} · {r.assignedTo?.name || 'Unassigned'} · {when(r.createdAt)} EAT</p>
                </button>
              </li>
            ))}
            {!rows.length && !loading && !error && <li className="px-4 py-8 text-center text-xs text-[#64748B]">{total === 0 ? 'No cases match these filters.' : 'No cases are available on this page.'}</li>}
            {error && !rows.length && !loading && <li className="px-4 py-8 text-center text-xs text-[#64748B]">Queue unavailable. Use Retry to load cases.</li>}
            {loading && <li className="px-4 py-8 text-center text-xs text-[#64748B]"><Loader2 className="w-4 h-4 animate-spin inline" /> Loading…</li>}
          </ul>
          <div className="flex items-center justify-between gap-3 border-t border-[#D7E7E4] px-4 py-3">
            <span className="text-[11px] text-[#64748B]">{total === 0 ? '0 cases' : `Showing ${page * pageSize + 1}–${Math.min((page + 1) * pageSize, total)} of ${total}`}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={loading || page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>Previous</Button>
              <Button size="sm" variant="outline" disabled={loading || (page + 1) * pageSize >= total} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        </Card>

        <Card className="p-4"><div ref={detailRef}/><div className="resolution-heading"><Headset/><div><h2>Case workspace</h2><p>Conversation and case actions</p></div></div>
          {capability === 'oversight' && <p className="mb-3 rounded-lg border border-[#D7E7E4] bg-[#F6FAF9] p-2 text-[11px] text-[#64748B]"><Lock className="w-3 h-3 inline mr-1" />Oversight access is read-only. Internal notes are hidden, and each case you open is recorded with your stated reason.</p>}
          {pendingId && !selected && (
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void open(pendingId, reason.trim()); }}>
              <label htmlFor="support-oversight-reason" className="text-xs font-bold text-[#64748B]">Reason for opening this case (10–300 characters, recorded)</label>
              <textarea id="support-oversight-reason" rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" />
              <Button size="sm" variant="primary" type="submit" disabled={detailBusy || reason.trim().length < 10}>Open case read-only</Button>
            </form>
          )}
          {!selected && !pendingId && !detailBusy && <p className="text-sm text-[#64748B]">Select a case to read the thread, reply, or change its status.</p>}
          {detailBusy && !selected && <p className="text-xs text-[#64748B]"><Loader2 className="w-4 h-4 animate-spin inline" /> Loading…</p>}
          {detailError && <div role="alert" className="mb-3 rounded-lg border border-rose-200 p-3 text-xs text-rose-700">{detailError}{openedId && <Button className="mt-2" size="sm" variant="outline" disabled={detailBusy} onClick={() => void open(openedId)}>Reload case</Button>}</div>}
          {selected && (
            <div className="space-y-4">
              <div>
                <p className="text-[10px] font-extrabold tracking-wider text-[#176B87]">{selected.ticketNumber} · {categoryTitle(selected.category)}</p>
                <h3 className="text-lg font-black text-[#0A3340] break-words">{selected.subject}</h3>
                <div className="flex flex-wrap gap-2 my-2"><Badge variant="neutral">{STATUS_LABEL[selected.status] || selected.status}</Badge><Badge variant="neutral">{selected.priority}</Badge><Badge variant={selected.awaitingStaff ? 'warning' : 'neutral'}>{selected.awaitingStaff ? 'Needs reply' : 'No reply pending'}</Badge></div>
                <p className="text-xs text-[#64748B]">Assigned: {selected.assignedTo?.name || 'Unassigned'}{selected.escalatedTo ? ` · Escalated to ${selected.escalatedTo.name || selected.escalatedTo.id}` : ''} · Updated {when(selected.updatedAt)} EAT</p>
                <p className="text-[11px] text-[#64748B]">Customer: {selected.customer?.name || 'Unknown'} · Opened {when(selected.createdAt)} EAT{selected.reopenCount ? ` · reopened ${selected.reopenCount}×` : ''}</p>
                {(selected.references?.length ?? 0) > 0 && <p className="mt-1 text-[11px] text-[#64748B]">Linked: {(selected.references ?? []).map((r) => `${r.kind} ${r.id}`).join(', ')}</p>}
                <p className="mt-2 whitespace-pre-wrap rounded-xl bg-[#F6FAF9] border border-[#D7E7E4] p-3 text-sm text-[#12576D]">{selected.description}</p>
              </div>

              <ul className="space-y-2 max-h-72 overflow-auto">
                {(selected.messages ?? []).filter(m => capability !== 'oversight' || !m.internal).map((m, i) => (
                  <li key={m.id || i} className={`resolution-staff-message rounded-xl border p-3 text-sm ${m.internal ? 'internal' : m.kind === 'staff' ? 'public' : 'customer'}`}>
                    <div className="flex justify-between text-[10px] font-extrabold uppercase tracking-wider text-[#64748B]"><span>{m.internal ? 'Internal note' : m.kind === 'staff' ? `Staff${m.senderName ? ` · ${m.senderName}` : ''}` : 'Customer'}</span><span>{when(m.createdAt)} EAT</span></div>
                    <p className="mt-1 whitespace-pre-wrap text-[#12576D]">{m.content}</p>
                  </li>
                ))}
              </ul>

              {canWork && assignedElsewhere && <p className="resolution-inline-note">This case is assigned to another agent. Reassign it to yourself before working on it.</p>}
              {selected.status !== 'closed' && canWork && !assignedElsewhere && (
                <div>
                  <textarea aria-label="Reply" maxLength={5000} rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={internal ? 'Internal note (never shown to the customer)…' : 'Reply to the customer…'} className={`w-full rounded-xl border px-3 py-2 text-sm ${internal ? 'border-[#BDE5DE] bg-[#F3FAF9]' : 'border-[#D7E7E4]'}`} />
                  <div className="mt-2 flex items-center justify-between">
                    <label className="text-xs font-bold text-[#64748B]"><input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Internal note only</label>
                    <Button size="sm" variant="primary" disabled={detailBusy || !reply.trim()} onClick={() => void apply(() => staffReplyToCase(selected.id, reply.trim(), internal), () => setReply(''))}><Send className="w-3.5 h-3.5" /> {internal ? 'Add note' : 'Send reply'}</Button>
                  </div>
                </div>
              )}

              {canWork && <div className="resolution-staff-controls grid grid-cols-1 sm:grid-cols-2 gap-3">
                {actorId && selected.status !== 'closed' && selected.assignedTo?.id !== actorId && team.some(t => t.id === actorId) && <Button className="sm:col-span-2" size="sm" variant="outline" disabled={detailBusy} onClick={() => void apply(() => staffUpdateCase(selected.id, { assignedTo: actorId, expectedVersion: selected.rowVersion }))}><UserCheck size={16}/> Assign to me</Button>}
                <label className="text-xs font-bold text-[#64748B]">Assign to
                  <select className="mt-1 block w-full rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" value={selected.assignedTo?.id || ''} disabled={detailBusy || selected.status === 'closed'}
                    onChange={(e) => void apply(() => staffUpdateCase(selected.id, { assignedTo: e.target.value || null, expectedVersion: selected.rowVersion }))}>
                    <option value="">Unassigned</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name || t.id.slice(0, 8)} ({t.role})</option>)}
                  </select></label>
                <label className="text-xs font-bold text-[#64748B]">Priority
                  <select className="mt-1 block w-full rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" value={selected.priority} disabled={detailBusy || assignedElsewhere || selected.status === 'closed'}
                    onChange={(e) => void apply(() => staffUpdateCase(selected.id, { priority: e.target.value, expectedVersion: selected.rowVersion }))}>
                    {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}</select></label>
                <label className="text-xs font-bold text-[#64748B]">Change status
                  <select className="mt-1 block w-full rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" value={nextStatus} disabled={detailBusy || assignedElsewhere || !options.length} onChange={(e) => setNextStatus(e.target.value)}>
                    <option value="">{STATUS_LABEL[selected.status]} (current)</option>{options.map((o) => <option key={o} value={o}>{STATUS_LABEL[o]}</option>)}</select></label>
                {nextStatus === 'resolved' && (
                  <label className="text-xs font-bold text-[#64748B] sm:col-span-2">Resolution note (internal, required)
                    <textarea maxLength={2000} rows={2} value={resolution} onChange={(e) => setResolution(e.target.value)} className="mt-1 block w-full rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" /></label>
                )}
                {nextStatus && (
                  <div className="sm:col-span-2"><Button size="sm" variant="primary" disabled={detailBusy || assignedElsewhere || (nextStatus === 'resolved' && !resolution.trim())}
                    onClick={() => void apply(() => staffUpdateCase(selected.id, { status: nextStatus, resolutionNote: resolution.trim() || undefined, expectedVersion: selected.rowVersion }), () => { setNextStatus(''); setResolution(''); })}>Apply status change</Button></div>
                )}
                {(options.includes('escalated') || selected.status === 'escalated') && !assignedElsewhere && <div className="sm:col-span-2 resolution-staff-controls space-y-2">
                  <label className="text-xs font-bold text-[#64748B]">Escalate to authorized support agent
                    <select className="mt-1 block w-full rounded-lg border border-[#D7E7E4] px-2 py-2 text-sm" value={escalationTarget} onChange={e => setEscalationTarget(e.target.value)} disabled={detailBusy}><option value="">Select an agent</option>{team.map(t => <option value={t.id} key={t.id}>{t.name || t.id.slice(0,8)}</option>)}</select>
                  </label>
                  <Button size="sm" variant="outline" disabled={detailBusy || !escalationTarget} onClick={() => void apply(() => staffUpdateCase(selected.id,{ status:'escalated', escalatedTo:escalationTarget, expectedVersion:selected.rowVersion }),()=> setEscalationTarget(''))}><ArrowUpRight size={16}/> Escalate case</Button>
                </div>}
              </div>}
              {canWork && selected.resolutionNote && <div className="resolution-staff-message internal rounded-lg border p-3 text-sm"><strong>Resolution note (internal)</strong><p className="whitespace-pre-wrap mt-1">{selected.resolutionNote}</p></div>}
              {selected.status === 'closed' && <p className="resolution-inline-note"><Lock size={15} className="inline mr-1"/>Case closed — read-only history.</p>}
              {selected.rating != null && <p className="text-xs text-[#64748B]">Customer rating: <strong>{selected.rating}/5</strong>{selected.ratingComment ? ` — “${selected.ratingComment}”` : ''}</p>}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
};

export default AdminSupportWorkspace;
