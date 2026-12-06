import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import { getGovernanceOverview, listPrivilegedAccounts, getGovernanceAudit, getSecuritySignals, type GovernanceOverview, type PrivilegedAccount, type GovernanceAuditPage, type SecuritySignals } from '../../services/adminApplicationsApi';

const fmt = (v?: string | null) => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(); };
const Stat = ({ label, value, note }: { label: string; value: React.ReactNode; note?: string | null }) => (
  <div className="rounded-xl border border-[#D7E7E4] bg-white p-4"><p className="text-xs font-bold text-[#64748B]">{label}</p><p className="mt-1 text-2xl font-black text-[#0A3340]">{value}</p>{note && <p className="mt-1 text-xs text-[#64748B]">{note}</p>}</div>
);

export default function AdminGovernance() {
  const [o, setO] = useState<GovernanceOverview | null>(null);
  const [error, setError] = useState(''); const [loading, setLoading] = useState(true);
  const load = useCallback(async () => { setLoading(true); try { setO(await getGovernanceOverview()); setError(''); } catch (e) { setError(e instanceof Error && e.message ? e.message : 'The request could not be completed.'); } finally { setLoading(false); } }, []);
  useEffect(() => { void load(); }, [load]);
  const [tab, setTab] = useState<'overview' | 'roster' | 'audit' | 'security'>('overview');
  const [roster, setRoster] = useState<PrivilegedAccount[] | null>(null);
  const [audit, setAudit] = useState<GovernanceAuditPage | null>(null);
  const [auditQ, setAuditQ] = useState(''); const [auditCat, setAuditCat] = useState<'governance' | 'all'>('governance'); const [auditPage, setAuditPage] = useState(1);
  const [signals, setSignals] = useState<SecuritySignals | null>(null); const [days, setDays] = useState(7);
  const [tabErr, setTabErr] = useState('');
  const em = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Could not load this section.');
  useEffect(() => { if (tab !== 'roster') return; setTabErr(''); listPrivilegedAccounts().then(setRoster).catch((e) => setTabErr(em(e))); }, [tab]);
  useEffect(() => { if (tab !== 'audit') return; setTabErr(''); getGovernanceAudit({ q: auditQ.trim() || undefined, category: auditCat, page: auditPage, limit: 20 }).then(setAudit).catch((e) => setTabErr(em(e))); }, [tab, auditQ, auditCat, auditPage]);
  useEffect(() => { if (tab !== 'security') return; setTabErr(''); getSecuritySignals(days).then(setSignals).catch((e) => setTabErr(em(e))); }, [tab, days]);
  const tabs: [typeof tab, string][] = [['overview', 'Overview'], ['roster', 'Privileged accounts'], ['audit', 'Audit history'], ['security', 'Security signals']];
  return (
    <section className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8" aria-labelledby="gov-title">
      <header className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-[#176B87]">Superadmin</p>
          <h1 id="gov-title" className="mt-1 text-2xl font-black text-[#0A3340]">Platform governance</h1>
          <p className="mt-2 max-w-3xl text-sm text-[#64748B]">Who holds privileged access, who may decide dealer applications, what enforcement is active, and what changed recently. Every figure is counted from live records. Routine dealer and business operations never need your approval.</p></div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D7E7E4] bg-white px-4 py-2 text-sm font-bold text-[#0A3340] disabled:opacity-60"><RefreshCw size={16} aria-hidden="true" />Refresh</button>
      </header>
      {error && <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><div><p className="font-bold">Governance data could not be loaded</p><p>{error}</p></div></div>}
      <div role="tablist" aria-label="Governance sections" className="mb-4 flex gap-1 overflow-x-auto rounded-xl border border-[#D7E7E4] bg-white p-1">
        {tabs.map(([k, label]) => <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-11 shrink-0 rounded-lg px-3 text-sm font-bold ${tab === k ? 'bg-[#0A3340] text-white' : 'text-[#176B87] hover:bg-[#F1F7F6]'}`}>{label}</button>)}
      </div>
      {tabErr && tab !== 'overview' && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{tabErr}</div>}
      {tab === 'roster' && (roster === null ? <p role="status" className="p-10 text-center text-sm text-[#64748B]">Loading…</p> : (
        <div className="overflow-x-auto rounded-xl border border-[#D7E7E4] bg-white"><table className="w-full min-w-[560px] text-left text-sm"><caption className="sr-only">Administrators and superadmins</caption>
          <thead className="bg-[#F1F7F6] text-xs font-bold uppercase text-[#37616A]"><tr><th scope="col" className="p-3">Name</th><th scope="col" className="p-3">Role</th><th scope="col" className="p-3">Status</th><th scope="col" className="p-3">Last active</th></tr></thead>
          <tbody>{roster.map((a) => <tr key={a.id} className="border-t border-[#E7EFEE]"><td className="p-3"><p className="font-bold text-[#0A3340]">{a.name}</p><p className="text-xs text-[#64748B]">{a.email}</p></td><td className="p-3 font-semibold">{a.role === 'superadmin' ? 'Superadmin' : 'Admin'}</td><td className="p-3">{a.status}</td><td className="p-3 text-[#64748B]">{fmt(a.lastActive)}</td></tr>)}</tbody></table>
          <p className="border-t border-[#E7EFEE] p-3 text-xs text-[#64748B]">Granting, changing or removing privileged roles is reserved to the platform owner (Staff page). This list is read-only so superadmins can verify who holds access.</p></div>))}
      {tab === 'audit' && (<div>
        <div className="mb-3 flex flex-col gap-2 sm:flex-row"><label className="sr-only" htmlFor="gaq">Filter by action</label><input id="gaq" value={auditQ} onChange={(e) => { setAuditQ(e.target.value); setAuditPage(1); }} placeholder="Filter by action, e.g. ownership_transfer" className="min-h-11 flex-1 rounded-xl border border-[#D7E7E4] px-3 text-sm" />
          <label className="sr-only" htmlFor="gac">Category</label><select id="gac" value={auditCat} onChange={(e) => { setAuditCat(e.target.value as 'governance' | 'all'); setAuditPage(1); }} className="min-h-11 rounded-xl border border-[#D7E7E4] px-3 text-sm"><option value="governance">Governance actions</option><option value="all">All recorded actions</option></select></div>
        {audit === null ? <p role="status" className="p-10 text-center text-sm text-[#64748B]">Loading…</p> : audit.items.length === 0 ? <p className="rounded-xl border border-[#D7E7E4] bg-white p-4 text-sm text-[#64748B]">No matching records.</p> : (
          <ol aria-label="Audit history" className="divide-y divide-[#E7EFEE] overflow-hidden rounded-xl border border-[#D7E7E4] bg-white">{audit.items.map((a) => <li key={a.id} className="p-3 text-sm"><p className="font-bold text-[#0A3340]">{a.action}</p><p className="text-xs text-[#64748B]">{fmt(a.at)} · {a.actorName || 'System'}{a.actorRole ? ` (${a.actorRole})` : ''}{a.entityType ? ` · ${a.entityType}` : ''}</p>{Object.keys(a.details).length > 0 && <p className="mt-1 break-words text-xs text-[#37616A]">{Object.entries(a.details).map(([k, v]) => `${k}: ${String(v)}`).join(' · ')}</p>}</li>)}</ol>)}
        {audit && audit.total > audit.limit && <div className="mt-3 flex items-center justify-between text-sm"><button type="button" disabled={auditPage <= 1} onClick={() => setAuditPage((p) => p - 1)} className="min-h-11 rounded-xl border border-[#D7E7E4] bg-white px-4 font-bold disabled:opacity-50">Previous</button><span className="text-[#64748B]">Page {audit.page} of {Math.max(1, Math.ceil(audit.total / audit.limit))} · {audit.total} records</span><button type="button" disabled={auditPage * audit.limit >= audit.total} onClick={() => setAuditPage((p) => p + 1)} className="min-h-11 rounded-xl border border-[#D7E7E4] bg-white px-4 font-bold disabled:opacity-50">Next</button></div>}
      </div>)}
      {tab === 'security' && (signals === null ? <p role="status" className="p-10 text-center text-sm text-[#64748B]">Loading…</p> : (<div>
        <div className="mb-3 flex items-center gap-2"><label htmlFor="sgd" className="text-sm font-bold text-[#37616A]">Window</label><select id="sgd" value={days} onChange={(e) => setDays(Number(e.target.value))} className="min-h-11 rounded-xl border border-[#D7E7E4] px-3 text-sm">{[1, 7, 30, 90].map((d) => <option key={d} value={d}>{d === 1 ? 'Last 24 hours' : `Last ${d} days`}</option>)}</select></div>
        <div className="grid gap-3 sm:grid-cols-3"><Stat label="Banned accounts now" value={signals.bannedAccounts} /><Stat label="Bans in window" value={signals.bansInWindow} /><Stat label="Suspended dealers" value={signals.suspendedDealers} /></div>
        <h2 className="mb-2 mt-5 text-sm font-extrabold text-[#0A3340]">Refused or failed actions in the window</h2>
        {signals.refusedActions.length === 0 ? <p className="rounded-xl border border-[#D7E7E4] bg-white p-4 text-sm text-[#64748B]">None recorded.</p> : <ul className="divide-y divide-[#E7EFEE] overflow-hidden rounded-xl border border-[#D7E7E4] bg-white">{signals.refusedActions.map((r) => <li key={r.action} className="flex justify-between gap-3 p-3 text-sm"><span className="break-words font-semibold text-[#0A3340]">{r.action}</span><span className="font-black">{r.count}</span></li>)}</ul>}
      </div>))}
      {tab === 'overview' && (loading && !o ? <p role="status" className="p-10 text-center text-sm text-[#64748B]">Loading…</p> : o && (<>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Active superadmins" value={o.privilegedAccess.activeSuperadmins} note={o.privilegedAccess.note} />
          <Stat label="Active admins" value={o.privilegedAccess.activeAdmins} />
          <Stat label="Suspended accounts" value={o.enforcement.suspendedAccounts} />
          <Stat label="Dealer applications waiting" value={o.onboardingAuthority.pendingDealerApplications} />
          <Stat label="Open ownership transfers" value={o.ownershipTransfers.open} />
          <Stat label="Transfers completed (30 days)" value={o.ownershipTransfers.completedLast30Days} />
          <Stat label="Dealer decision authority" value={o.onboardingAuthority.dealerDecisionAuthority === 'owner_only' ? 'Platform owner only' : 'Admins'} note={`Source: ${o.onboardingAuthority.policySource}`} />
          <div className="rounded-xl border border-[#D7E7E4] bg-white p-4"><p className="flex items-center gap-1.5 text-xs font-bold text-[#64748B]"><ShieldCheck size={14} aria-hidden="true" />Related tools</p>
            <ul className="mt-2 space-y-1 text-sm font-semibold text-[#176B87]"><li><Link to="/admin/applications">Registration applications</Link></li><li><Link to="/admin/businesses">Businesses &amp; ownership</Link></li><li><Link to="/admin/staff">Staff</Link></li><li><Link to="/admin/governance">Governance studio</Link></li><li><Link to="/admin/security-log">Security log</Link></li></ul></div>
        </div>
        <h2 className="mb-2 mt-6 text-sm font-extrabold text-[#0A3340]">Recent administrative activity</h2>
        {o.recentActivity.length === 0 ? <p className="rounded-xl border border-[#D7E7E4] bg-white p-4 text-sm text-[#64748B]">Nothing recorded yet.</p>
          : <ol className="divide-y divide-[#E7EFEE] overflow-hidden rounded-xl border border-[#D7E7E4] bg-white" aria-label="Recent activity">{o.recentActivity.map((a, i) => <li key={i} className="p-3 text-sm"><strong className="text-[#0A3340]">{a.action}</strong><span className="text-[#64748B]"> · {a.actor || 'system'}{a.actorRole ? ` (${a.actorRole})` : ''}{a.target ? ` · ${a.target}` : ''} · {fmt(a.at)}</span></li>)}</ol>}
        <p className="mt-3 text-xs text-[#64748B]">Generated {fmt(o.generatedAt)}</p>
      </>))}
    </section>
  );
}
