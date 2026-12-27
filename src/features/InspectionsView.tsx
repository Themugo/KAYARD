import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, BriefcaseBusiness, CalendarDays, CheckCircle2, FileCheck, Headphones, Loader2, MapPin, RefreshCw, Search, ShieldCheck, UserRound, Wrench, Car, Truck, ClipboardCheck, Handshake, Home, ChevronRight,
} from 'lucide-react';
import type { UserProfile, Vehicle } from '../types';
import { getMyInspections } from '../services/inspectionApi';
import { inspectionApi } from './InspectionMarketplace/services/api';
import { useSocket } from '../context/SocketContext';
import { Button } from '../components/ui';
import {
  INSPECTION_STAGES, InspectionRecord, kayardOrderToRecord, providerBookingToRecord, sortRecords,
} from './InspectionsView/inspectionJourney';
import { RequestInspectionModal } from './InspectionsView/RequestInspectionModal';
import { InspectionReportModal } from './InspectionsView/InspectionReportModal';
import { CancelBookingModal, PayBookingModal } from './InspectionsView/BookingActions';
import { ProviderApplicationModal } from './InspectionsView/ProviderApplicationModal';
import { ProviderServicesModal } from './InspectionsView/ProviderServicesModal';
import { Modal } from '../components/ui/Modal';
import './InspectionsView/autoServicesHome.css';
import { OrganizationWorkspace } from './InspectionMarketplace/organization/OrganizationWorkspace';

export type InspectionsTab = 'service' | 'mine' | 'reports';
export type InspectionsViewMode = 'public' | 'account';
export type InspectionLaunchAction = 'request' | 'apply-provider' | 'manage-business' | null;

interface InspectionsViewProps {
  vehicles: Vehicle[];
  user?: UserProfile | null;
  onOpenAuth?: (next?: string) => void;
  /** Opens the canonical /register page with a validated return path and intent. */
  onOpenRegister?: (intent: string, next: string) => void;
  /** Vehicle the customer came from (vehicle details). Preselects the request form. */
  initialSelectedVehicle?: Vehicle | null;
  /** Opens a tab on arrival (e.g. "mine" after a booking). */
  initialTab?: InspectionsTab;
  /** Opens a flow on arrival. Re-applied whenever the parent remounts this view with a new key. */
  launchAction?: InspectionLaunchAction;
  onViewVehicleDetails?: (vehicleId: string) => void;
  /** Opens the provider finder, optionally on a canonical service category. */
  onOpenInspectionMarketplace?: (category?: string) => void;
  /** Public pages send private inspection history to the authenticated account workspace. */
  onOpenMyInspections?: (tab: 'mine' | 'reports') => void;
  /** Render public service discovery or the private account-only inspection workspace. */
  viewMode?: InspectionsViewMode;
  onOpenSupport?: () => void;
}

const TONE: Record<string, string> = {
  neutral: 'bg-[#EEF7F5] text-[#12576D] border-[#D7E7E4]',
  active: 'bg-[#E8F5F3] text-[#12576d] border-[#CDE9E5]',
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  danger: 'bg-rose-50 text-rose-700 border-rose-200',
};

const PUBLIC_TABS: Array<{ id: InspectionsTab; label: string }> = [{ id: 'service', label: 'Services' }];
const ACCOUNT_TABS: Array<{ id: InspectionsTab; label: string }> = [
  { id: 'mine', label: 'My inspections' },
  { id: 'reports', label: 'Reports' },
];

interface Loaded {
  ownerKey: string | null;
  records: InspectionRecord[];
  kayardError: string | null;
  providerError: string | null;
}

/** Loads both canonical sources independently: one failing must not hide the other. */
function useInspectionRecords(ownerKey: string | null) {
  const signedIn = Boolean(ownerKey);
  const [state, setState] = useState<Loaded>({ ownerKey: null, records: [], kayardError: null, providerError: null });
  const [loading, setLoading] = useState(signedIn);
  const alive = useRef(true);
  const seq = useRef(0);

  const load = useCallback(async (quiet = false) => {
    if (!ownerKey) {
      seq.current += 1;
      setState({ ownerKey: null, records: [], kayardError: null, providerError: null });
      setLoading(false);
      return;
    }
    const mine = ++seq.current;
    // Immediately bind the visible state to this account; records from a prior account must never linger.
    setState((previous) => previous.ownerKey === ownerKey ? previous : { ownerKey, records: [], kayardError: null, providerError: null });
    if (!quiet) setLoading(true);
    const [kayard, provider] = await Promise.allSettled([getMyInspections(), inspectionApi.getCustomerBookings()]);
    if (!alive.current || mine !== seq.current) return;
    const records: InspectionRecord[] = [];
    let kayardError: string | null = null;
    let providerError: string | null = null;
    if (kayard.status === 'fulfilled') records.push(...(kayard.value?.orders || []).map(kayardOrderToRecord));
    else kayardError = 'Your KAYARD.KE inspection requests could not be loaded.';
    if (provider.status === 'fulfilled') records.push(...(provider.value?.bookings || []).map(providerBookingToRecord));
    else providerError = 'Your provider bookings could not be loaded.';
    setState({ ownerKey, records: sortRecords(records), kayardError, providerError });
    setLoading(false);
  }, [ownerKey]);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => { alive.current = false; };
  }, [load]);

  const visible = state.ownerKey === ownerKey ? state : { ownerKey, records: [] as InspectionRecord[], kayardError: null, providerError: null };
  return { ...visible, loading: ownerKey && state.ownerKey !== ownerKey ? true : loading, reload: () => load(false), refresh: () => load(true) };
}

const StageTrack: React.FC<{ record: InspectionRecord }> = ({ record }) => {
  const stage = record.status.stage;
  if (stage < 0) return null;
  return (
    <ol className="grid grid-cols-4 gap-1.5" aria-label="Inspection progress">
      {INSPECTION_STAGES.map((name, i) => (
        <li key={name} className="min-w-0" aria-current={i === stage ? 'step' : undefined}>
          <span className={`block h-1.5 rounded-full ${i <= stage ? 'bg-[#13B8A6]' : 'bg-[#DDF4F0]'}`} />
          <span className={`block mt-1 text-[10px] sm:text-[11px] truncate ${i === stage ? 'font-bold text-[#12576d]' : 'text-[#64748B]'}`}>
            {name}<span className="sr-only">{i < stage ? ' (done)' : i === stage ? ' (current)' : ' (upcoming)'}</span>
          </span>
        </li>
      ))}
    </ol>
  );
};

export const InspectionsView: React.FC<InspectionsViewProps> = ({
  vehicles,
  user,
  onOpenAuth,
  onOpenRegister,
  initialSelectedVehicle,
  initialTab,
  launchAction,
  onViewVehicleDetails,
  onOpenInspectionMarketplace,
  onOpenMyInspections,
  viewMode = 'public',
  onOpenSupport,
}) => {
  const socket = useSocket();
  const signedIn = Boolean(user?.id);
  const ownerKey = user?.id ? String(user.id) : null;
  const tabs = viewMode === 'account' ? ACCOUNT_TABS : PUBLIC_TABS;
  const [tab, setTab] = useState<InspectionsTab>(viewMode === 'account' ? (initialTab === 'reports' ? 'reports' : 'mine') : 'service');
  const [requestOpen, setRequestOpen] = useState(launchAction === 'request');
  const [providerOpen, setProviderOpen] = useState(launchAction === 'apply-provider');
  const [manageOpen, setManageOpen] = useState(launchAction === 'manage-business' && signedIn);
  const [workspaceOrg, setWorkspaceOrg] = useState<string | null>(null);
  const [reportRecord, setReportRecord] = useState<InspectionRecord | null>(null);
  const [payRecord, setPayRecord] = useState<InspectionRecord | null>(null);
  const [accepting, setAccepting] = useState<string | null>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [cancelRecord, setCancelRecord] = useState<InspectionRecord | null>(null);
  const { records, kayardError, providerError, loading, reload, refresh } = useInspectionRecords(ownerKey);

  const reportRecords = useMemo(() => records.filter((r) => r.hasReport), [records]);
  const shown = tab === 'reports' ? reportRecords : records;

  // Realtime is only a reconcile signal: the API stays the source of truth.
  const kayardIds = records.filter((r) => r.product === 'kayard').map((r) => r.reference).join(',');
  useEffect(() => {
    if (!signedIn || !kayardIds) return;
    const channels = kayardIds.split(',').map((id) => socket.joinInspection(id, { onUpdate: () => { void refresh(); } })).filter(Boolean);
    return () => channels.forEach((c) => c && socket.leaveChannel(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn, kayardIds]);

  // Legacy cross-page event used by older entry points.
  useEffect(() => {
    const open = () => setProviderOpen(true);
    window.addEventListener('kayard:open-inspection-provider-application', open);
    return () => window.removeEventListener('kayard:open-inspection-provider-application', open);
  }, []);

  const startRequest = () => {
    if (!signedIn) { onOpenAuth?.('/?nav=inspections&action=request'); return; }
    setRequestOpen(true);
  };

  const onTabKey = (e: React.KeyboardEvent, index: number) => {
    const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (e.key === 'Home' || e.key === 'End' || move) {
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (index + move + tabs.length) % tabs.length;
      setTab(tabs[next].id);
      document.getElementById(`insp-tab-${tabs[next].id}`)?.focus();
    }
  };

  const openMyInspections = (nextTab: 'mine' | 'reports') => {
    if (onOpenMyInspections) onOpenMyInspections(nextTab);
  };

  return (
    <div className={`space-y-8 pb-16 ${viewMode === 'public' ? 'kayard-auto-services-view' : 'kayard-inspection-account-view'}`} data-kayard-surface="auto-services">
      {viewMode === 'account' && signedIn && <div role="tablist" aria-label="Your inspection records" className="flex gap-1 border-b border-[#D7E7E4] overflow-x-auto">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            id={`insp-tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls="insp-panel"
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => onTabKey(e, i)}
            className={`px-4 py-3 min-h-[44px] text-sm font-bold whitespace-nowrap border-b-2 -mb-px focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87] ${tab === t.id ? 'border-[#13B8A6] text-[#12576d]' : 'border-transparent text-[#64748B] hover:text-[#0A3340]'}`}
          >
            {t.label}
          </button>
        ))}
      </div>}

      <div id="insp-panel" role="tabpanel" aria-labelledby={viewMode === 'public' ? 'insp-title' : `insp-tab-${tab}`} tabIndex={-1}>
        {viewMode === 'public' ? (
          <div className="as01-home">
            <nav aria-label="Breadcrumb" className="as01-breadcrumb"><a href="/"><Home size={15} aria-hidden="true"/> Home</a><ChevronRight size={14} aria-hidden="true"/><span aria-current="page">Auto Services</span></nav>
            <header className="as01-hero" aria-labelledby="insp-title">
              <div className="as01-hero-copy"><p className="as01-kicker">Automotive services · Kenya</p><h1 id="insp-title" aria-label="Car services — Car care, inspections and help on the road.">Car care, inspections <span>and help on the road.</span></h1><p>Find independent inspection businesses, garages and specialists across Kenya. They carry out the work, not KAYARD.KE.</p><div className="as01-hero-trust kayard-services-trust-row" aria-label="How automotive services work"><span><ShieldCheck/> Provider verification</span><span><MapPin/> Local providers</span><span><Handshake/> Direct coordination</span></div></div>
              <div className="as01-hero-scene" aria-hidden="true"><img src="/hero/kayard-land-cruiser-cutout.png" alt="" className="as01-hero-image" fetchPriority="high" /></div>
              <aside className="as01-support"><Headphones aria-hidden="true"/><strong>Need help with your car?</strong>{onOpenSupport ? <button type="button" className="as01-cta" onClick={onOpenSupport}>Get support <ArrowRight/></button> : <a className="as01-cta" href="/?nav=support">Get support <ArrowRight/></a>}</aside>
            </header>
            <div role="group" aria-label="Car services" className="as01-actions">
              <div className="as01-primary">
                <article className="as01-card"><img src="/auto-services/inspection.webp" alt=""/><div><ClipboardCheck className="as01-icon" aria-hidden="true"/><h2>Vehicle Inspection</h2><p>Inspect a car before you buy or sell.</p><button type="button" className="as01-cta" onClick={startRequest} aria-label="Request inspection — Inspect a car before you buy">Request inspection <ArrowRight/></button></div></article>
                <article className="as01-card"><img src="/auto-services/garage.webp" alt=""/><div><Wrench className="as01-icon" aria-hidden="true"/><h2>Find a Garage</h2><p>Find local repair and diagnostic specialists.</p><button type="button" className="as01-cta" onClick={() => onOpenInspectionMarketplace?.()}>Find a garage <ArrowRight/></button></div></article>
                <article className="as01-card"><img src="/auto-services/roadside.webp" alt=""/><div><Truck className="as01-icon" aria-hidden="true"/><h2>Roadside Assistance</h2><p>Find local towing and breakdown providers.</p><button type="button" className="as01-cta" onClick={() => onOpenInspectionMarketplace?.('roadside_recovery')} aria-label="Get help — Roadside and recovery">Get help <ArrowRight/></button></div></article>
              </div>
              <section className="as01-journey" aria-labelledby="insp-next"><h2 id="insp-next">Your service journey</h2><ol>{[{label:'Choose a service',Icon:Search},{label:'Book or contact',Icon:CalendarDays},{label:'Track your request',Icon:CheckCircle2},{label:'Get the service',Icon:Car}].map(({label,Icon},i)=><li key={label}><Icon className="as01-icon" aria-hidden="true"/><span>{i+1}. {label}</span>{i<3 && <ArrowRight className="as01-step-arrow" aria-hidden="true"/>}</li>)}</ol></section>
              <div className="as01-secondary">
                <article className="as01-card"><img src="/auto-services/bookings.webp" alt=""/><div><UserRound className="as01-icon" aria-hidden="true"/><h2>Already requested a service?</h2><p>Check inspection bookings, payments and reports.</p><button type="button" className="as01-cta" onClick={() => signedIn ? openMyInspections('mine') : onOpenAuth?.('/?nav=dashboard&section=buying')} aria-label="View my bookings and reports" title="View my inspections and reports">View my bookings <ArrowRight/></button></div></article>
                <article className="as01-card as01-provider"><img src="/auto-services/provider.webp" alt=""/><div><BriefcaseBusiness className="as01-icon" aria-hidden="true"/><h2>Are you an automotive professional?</h2><p>Join as an inspector, garage or specialist provider.</p><button type="button" className="as01-cta" onClick={() => setProviderOpen(true)}>Apply as a provider <ArrowRight/></button></div></article>
              </div>
            </div>
            <p className="as01-directory">Prefer your own inspector? <button type="button" onClick={() => onOpenInspectionMarketplace?.('pre_purchase_inspection')}>Choose a provider <ArrowRight/></button></p>
            <section className="as01-trust" aria-label="Service responsibility"><ShieldCheck aria-hidden="true"/><p id="insp-trust">Independent providers do the work, not KAYARD.KE. Verified means we reviewed the business’s identity and evidence, not that its work is guaranteed. KAYARD.KE does not perform repairs, take payments for repairs or dispatch roadside help; coordinate directly with providers.</p></section>
          </div>
        ) : !signedIn ? (
          <div className="rounded-2xl border border-[#D7E7E4] bg-white p-8 text-center space-y-3">
            <p className="text-sm text-[#12576D]">Sign in to see your inspection requests, bookings and reports.</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" className="min-h-[44px]" onClick={() => onOpenAuth?.()}>Sign in</Button>
              {onOpenRegister && <Button variant="outline" className="min-h-[44px]" onClick={() => onOpenRegister('buyer', '/?nav=dashboard&section=buying')}>Create an account</Button>}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {(kayardError || providerError) && (
              <div role="alert" className="rounded-xl border border-[#BDE5DE] bg-[#F3FAF9] p-4 text-sm text-[#0A3340] space-y-1">
                {kayardError && <p>{kayardError}</p>}
                {providerError && <p>{providerError}</p>}
                {records.length > 0 && <p className="text-xs">Showing what could be loaded. The list above may be incomplete.</p>}
                <Button size="sm" className="min-h-[44px]" variant="secondary" onClick={() => void reload()}><RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Try again</Button>
              </div>
            )}
            {loading ? (
              <p role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-[#64748B]"><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Loading your inspections…</p>
            ) : shown.length === 0 ? (
              !kayardError && !providerError && (
                <div className="rounded-2xl border border-[#D7E7E4] bg-white p-10 text-center space-y-3">
                  <p className="text-base font-bold text-[#0A3340]">{tab === 'reports' ? 'No reports yet' : 'No inspections yet'}</p>
                  <p className="text-sm text-[#64748B]">{tab === 'reports' ? 'A report appears here once an inspection you requested or booked is complete.' : 'Requests and bookings you make appear here with their progress.'}</p>
                  <Button variant="primary" onClick={() => viewMode === 'account' ? onOpenInspectionMarketplace?.() : setTab('service')}>Browse automotive services</Button>
                </div>
              )
            ) : (
              <ul className="space-y-4">
                {shown.map((r) => (
                  <li key={r.key} className="rounded-2xl border border-[#D7E7E4] bg-white p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-black text-[#12576d] break-words">{r.vehicleTitle}</h3>
                        <p className="text-xs text-[#64748B] mt-0.5">{r.product === 'kayard' ? `Matched inspection${r.providerName ? ` · carried out by ${r.providerName}` : ' · KAYARD.KE is matching a provider'}` : `Provider booking${r.providerName ? ` · ${r.providerName}` : ''}`} · Ref <span className="font-mono break-all">{r.reference}</span></p>
                      </div>
                      <span className={`self-start text-xs font-bold px-3 py-1 rounded-full border ${TONE[r.status.tone]}`}>{r.status.label}</span>
                    </div>
                    <StageTrack record={r} />
                    <p className="text-sm text-[#64748B]">{r.status.detail}</p>
                    <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-[#64748B]">
                      {r.location && <div className="flex gap-2"><dt className="text-[#94A3B8]">Location</dt><dd>{r.location}</dd></div>}
                      {r.inspectorName && <div className="flex gap-2"><dt className="text-[#94A3B8]">Inspector</dt><dd>{r.inspectorName}</dd></div>}
                      {r.packageName && <div className="flex gap-2"><dt className="text-[#94A3B8]">Package</dt><dd>{r.packageName}</dd></div>}
                      {r.schedule && <div className="flex gap-2"><dt className="text-[#94A3B8]">Slot</dt><dd>{r.schedule}</dd></div>}
                      {r.priceText && <div className="flex gap-2"><dt className="text-[#94A3B8]">{r.product === 'provider' ? 'Price' : 'Quoted fee'}</dt><dd>{r.priceText}</dd></div>}
                      {r.paymentText && <div className="flex gap-2"><dt className="text-[#94A3B8]">Payment</dt><dd>{r.paymentText}</dd></div>}
                    </dl>
                    {acceptError && r.canAccept && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{acceptError}</p>}
                    <div className="flex flex-wrap gap-2">
                      {r.hasReport && <Button size="sm" className="min-h-[44px]" variant="primary" onClick={() => setReportRecord(r)}><FileCheck className="w-4 h-4" aria-hidden="true" /> View report</Button>}
                      {r.canPay && <Button size="sm" className="min-h-[44px]" variant="accent" onClick={() => setPayRecord(r)}>Pay now</Button>}
                      {r.canPay && <Button size="sm" className="min-h-[44px]" variant="secondary" onClick={() => setCancelRecord(r)}>Cancel booking</Button>}
                      {r.canAccept && <Button size="sm" className="min-h-[44px]" variant="accent" disabled={accepting === r.bookingId} onClick={async () => { setAccepting(r.bookingId!); setAcceptError(null); try { await inspectionApi.acceptInspection(r.bookingId!); await refresh(); } catch (e) { setAcceptError(e instanceof Error && e.message ? e.message : 'The inspection could not be accepted. Please try again.'); } finally { setAccepting(null); } }}>{accepting === r.bookingId ? 'Accepting…' : 'Accept inspection'}</Button>}
                      {r.vehicleId && onViewVehicleDetails && <Button size="sm" className="min-h-[44px]" variant="ghost" onClick={() => onViewVehicleDetails(r.vehicleId!)}>View vehicle</Button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {requestOpen && signedIn && (
        <RequestInspectionModal
          isOpen
          onClose={() => setRequestOpen(false)}
          vehicles={vehicles}
          initialVehicle={initialSelectedVehicle}
          onSubmitted={() => { void refresh(); }}
          onViewMyInspections={() => { setRequestOpen(false); openMyInspections('mine'); }}
          onSessionExpired={() => { setRequestOpen(false); onOpenAuth?.('/?nav=inspections&action=request'); }}
        />
      )}
      <InspectionReportModal record={reportRecord} onClose={() => setReportRecord(null)} />
      <PayBookingModal record={payRecord} onClose={() => setPayRecord(null)} onPaid={() => { void refresh(); }} />
      <CancelBookingModal record={cancelRecord} onClose={() => setCancelRecord(null)} onCancelled={() => { void refresh(); }} />
      {viewMode === 'public' && signedIn && <ProviderServicesModal isOpen={manageOpen} onClose={() => setManageOpen(false)} onOpenWorkspace={(id) => setWorkspaceOrg(id)} />}
      {viewMode === 'public' && signedIn && workspaceOrg && (
        <Modal isOpen onClose={() => { setWorkspaceOrg(null); setManageOpen(true); }} title="Organization workspace" size="xl">
          <OrganizationWorkspace organizationId={workspaceOrg} />
        </Modal>
      )}
      {viewMode === 'public' && <ProviderApplicationModal isOpen={providerOpen} signedIn={signedIn} onClose={() => setProviderOpen(false)} onOpenAuth={() => onOpenAuth?.('/?nav=inspections&action=apply-provider')} onOpenRegister={onOpenRegister} />}
    </div>
  );
};

export default InspectionsView;
