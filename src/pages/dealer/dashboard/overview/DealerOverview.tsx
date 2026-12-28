import React from 'react';
import { AlertTriangle, BarChart3, Sparkles, UserPlus, Building2, Car, CheckCircle2, ChevronRight, Gavel, Info, Landmark, Minus, MessageSquare, Plus, ShieldCheck, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import type { BackendCar } from '../../../../services/vehicleApi';
import { DonutChart, SalesTrendChart } from './charts';
import RecentActivityTabs, { type LoadState, type TabId } from './RecentActivityTabs';
import { delta, fmtKes, healthRows, inventorySegments, isNum, type Delta, type OverviewData } from './overviewModel';
import './dealerCommandCentre.css';

type Props = {
  data: OverviewData | null; loading: boolean; days: number;
  verification: 'approved' | 'review' | 'unknown';
  onOpen: (section: string) => void; onInventoryFilter: (status: string, performance?: string) => void; canUseApprovedActions: boolean; onRequestFeature?: () => void; onAdd: () => void; onEdit: (id: string) => void;
  listings: BackendCar[]; listingsState: LoadState; onRetryListings: () => void;
  leads: Array<Record<string, any>>; leadsState: LoadState; onRetryLeads: () => void; onTab: (t: TabId) => void;
  /** Hero photo (an existing site asset). */
  heroImage?: string;
  financialPanel?: React.ReactNode;
  supportPanels?: React.ReactNode;
};

const Trend: React.FC<{ d: Delta | null; testId?: string }> = ({ d, testId }) => {
  if (!d) return null;
  const Icon = d.direction === 'up' ? TrendingUp : d.direction === 'down' ? TrendingDown : Minus;
  const tone = d.direction === 'up' ? 'border-[#BFE8D2] bg-[#EAF8F0] text-[#0F7A4A]' : d.direction === 'down' ? 'border-[#F6C8C3] bg-[#FEF0EE] text-[#B42318]' : 'border-[#DDE5EA] bg-[#F1F5F8] text-[var(--dcc-muted)]';
  return <span data-testid={testId} title={d.label} aria-label={d.label} className={`ml-auto inline-flex shrink-0 items-center gap-1 self-end rounded-lg border px-2 py-0.5 text-xs font-bold ${tone}`}><Icon className="h-3.5 w-3.5" aria-hidden="true" />{d.text}</span>;
};

const Kpi: React.FC<{ id: string; icon: React.ElementType; label: string; value: React.ReactNode; trend: Delta | null; loading: boolean; onOpen?: () => void; openLabel?: string }> = ({ id, icon: Icon, label, value, trend, loading, onOpen, openLabel }) => {
  const body = (
    <>
      <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E4F7F4] text-[var(--dcc-teal-2)]"><Icon className="h-6 w-6" /></span>
      <span className="min-w-0 flex-1 text-left">{loading ? <span role="status" aria-label={`Loading ${label}`} className="mt-1 block h-7 w-20 animate-pulse rounded bg-[#EEF3F6]" /> : <span className="block break-words text-2xl tabular-nums font-extrabold leading-tight text-[var(--dcc-ink)]" data-testid={`kpi-${id}-value`}>{value}</span>}<span className="dcc-kpi-label block text-[13px] font-medium text-[var(--dcc-muted)]">{label}</span></span>
      {!loading && <Trend d={trend} testId={`kpi-${id}-trend`} />}
    </>
  );
  const cls = 'dcc-card dcc-kpi flex min-h-[78px] items-center gap-3 px-4 py-3';
  return onOpen
    ? <button type="button" onClick={onOpen} aria-label={`${openLabel}: ${label}`} data-testid={`kpi-${id}`} className={`${cls} dcc-focus w-full text-left hover:border-[#B9D3CF]`}>{body}</button>
    : <div data-testid={`kpi-${id}`} className={cls}>{body}</div>;
};

const ATT_ICON: Record<string, React.ElementType> = { inventory: Car, leads: MessageSquare, auctions: Gavel, banking: Landmark, escrow: ShieldCheck, team: Building2 };
const SEV_DOT: Record<string, string> = { critical: 'text-[#D92D20]', warning: 'text-[#A25B12]', info: 'text-[#087E7B]' };

const DealerOverview: React.FC<Props> = (p) => {
  const d = p.data; const known = !!d;
  const canLeads = p.canUseApprovedActions && !!d?.leads; const canAuctions = p.canUseApprovedActions && (!known || !!d?.auctions); const canFinance = p.canUseApprovedActions && (!known || !!d?.period?.payouts);
  const inv = inventorySegments(d?.listings);
  const sales = d?.period?.sales; const days = p.days;
  const stageKeys = ['new', 'contacted', 'negotiating', 'inspectionBooked', 'reserved'];
  const activeStages = isNum(d?.leads?.activeLeads) ? d!.leads!.activeLeads : d?.pipeline && stageKeys.every(k => isNum(d.pipeline?.[k])) ? stageKeys.reduce((s, k) => s + d.pipeline![k], 0) : null;
  const added = d?.period?.inventory?.added; const total = d?.listings?.total;
  const invTrend: Delta | null = isNum(added) && isNum(total)
    ? (added > 0 ? { direction: 'up', text: `+${added}`, label: `${added} ${added === 1 ? 'vehicle' : 'vehicles'} added in the last ${days} days` } : { direction: 'flat', text: '0', label: `No vehicles added in the last ${days} days` }) : null;
  const inventoryMismatch = p.listingsState === 'ready' && isNum(total) && total !== p.listings.length;
  const inventoryUnavailable = p.listingsState === 'error' || inventoryMismatch;
  // A stale/missing aggregate must not show zero when the verified owner list has records.
  const displayedTotal = p.listingsState === 'ready' && p.listings.length > 0 && (!isNum(total) || total === 0) ? p.listings.length : total;
  const health = healthRows(d?.health, p.verification);
  const attention = (d?.attention || []).slice(0, 6);
  const hasWarning = attention.some((item) => item.severity === 'critical' || item.severity === 'warning');
  const allClear = !p.loading && !inventoryUnavailable && !!d && Array.isArray(d.attention) && attention.length === 0 && !d.unavailable?.length;
  const summary = (l: NonNullable<OverviewData['listings']>) => `${l.active} published, ${l.pendingApproval} on hold, ${l.sold} sold, ${l.draft} draft`;
  return (
    <div className="dcc dcc-overview-layout" data-testid="dealer-command-overview">
      {/* KPI ROW */}
      <section aria-label="Key figures" className="dcc-kpi-grid grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="kpi-row">
        <Kpi id="inventory" icon={Car} label="Total Inventory" loading={p.loading} value={isNum(displayedTotal) ? displayedTotal : '—'} trend={invTrend} onOpen={() => p.onInventoryFilter('all')} openLabel="Open inventory" />
        {canLeads && <Kpi id="leads" icon={MessageSquare} label="Active Leads" loading={p.loading} value={activeStages ?? '—'} trend={null} onOpen={() => p.onOpen('leads')} openLabel="Open leads" />}
        {p.canUseApprovedActions && (!known || !!sales) && <Kpi id="sales" icon={BarChart3} label={`Completed sales (${days} days)`} loading={p.loading} value={sales ? sales.count : '—'} trend={delta(sales?.count, sales?.previousCount)} />}
        {canFinance && <Kpi id="payouts" icon={Wallet} label={`Payouts (${days} days)`} loading={p.loading} value={d?.period?.payouts ? fmtKes(d.period.payouts.amount) : '—'} trend={delta(d?.period?.payouts?.amount, d?.period?.payouts?.previousAmount, { money: true })} onOpen={() => p.onOpen('banking')} openLabel="Open payouts" />}
      </section>

      <div className="dcc-analytics-grid">
        {p.canUseApprovedActions && <section aria-labelledby="dcc-sales-title" className="dcc-card dcc-sales-panel p-4" data-testid="sales-trend">
          <h3 id="dcc-sales-title" className="dcc-section-title text-[17px] font-bold leading-tight"><BarChart3 aria-hidden="true" className="h-5 w-5" />Sales Performance</h3><p className="text-xs text-[var(--dcc-muted)]">Vehicles sold and revenue · last {days} days</p>
          {p.loading ? <div role="status" aria-label="Loading sales trend" className="mt-4 h-40 animate-pulse rounded-xl bg-[#EEF3F6]" />
            : !sales ? <p className="mt-6 text-sm text-[var(--dcc-muted)]" data-testid="sales-unavailable">Sales figures are unavailable.</p>
            : sales.count === 0 ? <div className="mt-6 text-center text-sm text-[var(--dcc-muted)]" data-testid="sales-empty"><BarChart3 aria-hidden="true" className="mx-auto mb-1 h-6 w-6 text-[var(--dcc-teal-2)]" /><p className="font-semibold text-[var(--dcc-ink)]">No completed sales in this period</p><p className="mt-1">A sale is counted when the buyer's payment has been released to you.</p></div>
            : <div className="mt-2"><SalesTrendChart trend={sales.trend} /></div>}
        </section>}

      {/* QUICK ACTIONS: the everyday jobs, in plain words. Approved dealers can list and add staff directly; featuring requests still receive platform review. */}
      <section aria-label="Quick actions" data-testid="quick-actions" className="dcc-card dcc-quick-panel p-4">
        <h3 className="dcc-section-title text-[15px] font-bold leading-tight"><Sparkles className="h-5 w-5" aria-hidden="true" />Quick actions</h3>
        <div className="mt-3 dcc-quick grid grid-cols-2 gap-2">
          <button type="button" onClick={p.onAdd} data-testid="qa-add" className="dcc-btn dcc-action dcc-action-add justify-start whitespace-normal text-left"><Plus className="h-4 w-4 shrink-0" aria-hidden="true" /><span>List a new vehicle</span><ChevronRight aria-hidden="true" className="dcc-action-arrow" /></button>
          {p.canUseApprovedActions && p.onRequestFeature && (!known || !!d?.listings) && <button type="button" onClick={p.onRequestFeature} data-testid="qa-feature" className="dcc-btn dcc-action justify-start whitespace-normal text-left"><Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" /><span>Request featuring</span><ChevronRight aria-hidden="true" className="dcc-action-arrow" /></button>}
          {p.canUseApprovedActions && d?.team && <button type="button" onClick={() => p.onOpen('team')} data-testid="qa-staff" className="dcc-btn dcc-action justify-start whitespace-normal text-left"><UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" /><span>Add staff</span><ChevronRight aria-hidden="true" className="dcc-action-arrow" /></button>}
          {canLeads && <button type="button" onClick={() => p.onOpen('leads')} data-testid="qa-leads" className="dcc-btn dcc-action justify-start whitespace-normal text-left"><MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" /><span>Reply to enquiries</span><ChevronRight aria-hidden="true" className="dcc-action-arrow" /></button>}
        </div>
      </section>

      </div>
      <div className="dcc-health-finance-grid">
        <section aria-labelledby="dcc-health-title" className="dcc-card dcc-health-panel p-4" data-testid="business-health">
          <h3 id="dcc-health-title" className="dcc-section-title flex items-center gap-2 text-[17px] font-bold"><ShieldCheck className="h-5 w-5" aria-hidden="true" />Business health
            <span tabIndex={0} role="img" aria-label="How each indicator is calculated: inventory quality is the share of published listings with a price and a photo; listing performance is the share of published listings viewed at least once; lead response is not recorded yet; account verification reflects dealership approval." title="Inventory quality: published listings with a price and a photo. Listing performance: published listings viewed at least once. Lead response: not recorded yet. Account verification: dealership approval." className="dcc-focus inline-flex rounded-full text-[var(--dcc-muted)]"><Info className="h-4 w-4" aria-hidden="true" /></span></h3>
          {p.loading ? <div role="status" aria-label="Loading business health" className="mt-4 space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-6 animate-pulse rounded bg-[#EEF3F6]" />)}</div> : (
            <ul className="dcc-health-grid mt-3">{health.map((h) => (
              <li key={h.id} data-testid={`health-${h.id}`}>
                <span className="dcc-health-label font-semibold">{h.label}</span>
                <div role={h.id === "account-compliance" ? "img" : "progressbar"} aria-label={h.label} aria-valuemin={0} aria-valuemax={100} {...(h.percent != null ? { 'aria-valuenow': h.percent } : {})} aria-valuetext={h.percent != null ? `${h.percent}%` : h.display === '—' ? 'Unavailable' : h.display} className={`dcc-health-ring ${h.id === "account-compliance" ? "dcc-health-verification" : ""}`} style={{ "--health-progress": h.percent != null ? `${h.percent}%` : "0%" } as React.CSSProperties}>
                  <span className="dcc-health-number font-bold tabular-nums">{h.id === "account-compliance" && p.verification === "approved" && <ShieldCheck aria-hidden="true" className="mx-auto mb-0.5 h-5 w-5 text-[#159777]" />}{h.display}</span>
                </div>
                <p className="mt-1 text-xs text-[var(--dcc-muted)]">{h.detail}</p>
              </li>))}</ul>)}
        </section>
        {p.financialPanel}
      </div>
      <div className="dcc-operational-grid">
        <RecentActivityTabs canInventory={!known || !!d?.listings || p.listings.length > 0} canLeads={canLeads} canAuctions={canAuctions} canSales={p.canUseApprovedActions && (!known || !!sales)} summaryLoading={p.loading}
          listings={p.listings} listingsState={inventoryMismatch && p.listings.length === 0 ? 'error' : p.listingsState} onRetryListings={p.onRetryListings} leads={p.leads as any} leadsState={p.leadsState} onRetryLeads={p.onRetryLeads}
          auctions={d?.auctions} sales={sales} leadCounts={d?.leadCounts} onTab={p.onTab} onEdit={p.onEdit} onOpen={p.onOpen} />
        {p.supportPanels}
      </div>
      <div className="dcc-secondary-grid">
        <section aria-labelledby="dcc-inv-title" className="dcc-card p-4" data-testid="inventory-overview">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 id="dcc-inv-title" className="text-[17px] font-bold leading-tight">Inventory overview</h3>{d?.listings && <button type="button" onClick={() => p.onOpen('inventory')} className="dcc-focus min-h-10 text-sm font-semibold text-[var(--dcc-teal-2)]">View inventory <span aria-hidden="true">›</span></button>}</div><p className="text-xs text-[var(--dcc-muted)]">By status</p>
          {inventoryUnavailable && !p.loading && <div role="status" className="mt-4 rounded-lg bg-[#FEF3F2] p-3 text-sm text-[#7A271A]"><p>Inventory records and summary could not be reconciled. Refresh to verify the current totals.</p><button type="button" className="mt-2 font-semibold underline" onClick={p.onRetryListings}>Refresh inventory</button></div>}
          {p.loading ? <div role="status" aria-label="Loading inventory overview" className="mt-4 h-36 animate-pulse rounded-xl bg-[#EEF3F6]" />
            : !d?.listings ? <p className="mt-6 text-sm text-[var(--dcc-muted)]">Inventory figures are unavailable.</p>
            : inv.total === 0 && inventoryUnavailable ? null
            : inv.total === 0 ? <div className="mt-6 text-center text-sm text-[var(--dcc-muted)]" data-testid="inventory-empty"><p className="font-semibold text-[var(--dcc-ink)]">No vehicles yet</p><p className="mt-1">Add a vehicle to see your inventory mix.</p></div>
            : (
              <div className="mt-3 flex flex-wrap items-center gap-5">
                <DonutChart total={inv.total} segments={inv.segments} />
                <ul className="min-w-[150px] flex-1 space-y-2.5 text-sm" aria-label={`Inventory by status: ${summary(d.listings)}`}>
                  {inv.segments.map((s) => <li key={s.key} className="flex items-center justify-between gap-3"><button type="button" onClick={() => p.onInventoryFilter(s.key === 'paused' ? 'hidden' : s.key)} className="dcc-focus inline-flex min-h-10 items-center gap-2 text-left hover:underline"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.label}</button><span className="tabular-nums"><strong>{s.count}</strong> <span className="text-[var(--dcc-muted)]">({s.percent}%)</span></span></li>)}
                </ul>
              </div>
            )}
        </section>

        <section aria-labelledby="dcc-att-title" className={`dcc-card dcc-attention p-4 ${!p.loading && hasWarning ? 'dcc-attention-warning' : allClear ? 'dcc-attention-clear' : ''}`} data-testid="dealer-needs-attention">
          <h3 id="dcc-att-title" className="flex items-center gap-2 text-[16px] font-bold">{allClear ? <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" /> : !p.loading && hasWarning ? <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" /> : <Info className="h-5 w-5 shrink-0" aria-hidden="true" />}{allClear ? 'All caught up' : !p.loading && hasWarning ? 'Needs your attention' : 'Action centre'}</h3>
          {p.loading ? <div role="status" aria-label="Loading actions" className="mt-4 space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-white/70" />)}</div>
            : !d || !Array.isArray(d.attention) || (!attention.length && !!d.unavailable?.length) ? <p className="mt-2 text-sm text-[var(--dcc-muted)]">Actions are temporarily unavailable.</p>
            : inventoryUnavailable && !attention.length ? <p className="mt-2 text-sm text-[var(--dcc-muted)]">Inventory needs verification before all actions can be confirmed.</p>
            : allClear ? <p role="status" className="mt-2 text-sm" data-testid="attention-empty">No outstanding actions.</p>
            : <ul className="mt-3 space-y-1.5" data-testid="attention-queue">{attention.map((it) => { const Icon = ATT_ICON[it.target.section] || Info; return (
                <li key={it.id}><button type="button" onClick={() => p.onOpen(it.target.section)} className="dcc-focus flex min-h-[44px] w-full items-center gap-3 rounded-xl bg-white px-3 py-2 text-left text-sm hover:shadow-sm" data-testid={`attention-${it.id}`}>
                  <Icon className={`h-5 w-5 shrink-0 ${SEV_DOT[it.severity] || ''}`} aria-hidden="true" /><span className="min-w-0 flex-1"><strong className="font-bold">{it.count}</strong> {it.label}</span><ChevronRight className="h-4 w-4 shrink-0 text-[var(--dcc-muted)]" aria-hidden="true" /></button></li>
              ); })}</ul>}
        </section>
      </div>
    </div>
  );
};
export default DealerOverview;
