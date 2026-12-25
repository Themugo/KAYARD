import { vehicleDisplayName } from '../../../utils/vehicleDisplayName';
import React, { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard, Car, Users, TrendingUp, TrendingDown, DollarSign,
  Eye, MessageSquare, Phone, Calendar, ShoppingCart, Target, Clock,
  AlertCircle, CheckCircle2, Star, Filter, ArrowRight,
  MoreVertical, ChevronDown, ChevronRight, Bot, BarChart3,
  PieChart, Activity, Bell,
  Settings, FileText, Send, RefreshCw, ArrowUpRight, ArrowDownRight,
  UserPlus, Shield, Award, CreditCard, CalendarCheck, ClipboardCheck,
  Gavel, X, Loader2, HelpCircle, Search, BadgeCheck, MapPin, UserCog, Megaphone, ChevronLeft, Plus, Landmark, LogOut, Menu,
} from 'lucide-react';
import * as dealerApi from '../../../services/dealerPlatformApi';
import { useAuth } from '../../../context/AuthContext';
import { useBrandingSafe } from '../../../context/BrandingContext';
import DealerListingForm from './DealerListingForm';
import DealerSettingsPanel from './DealerSettingsPanel';
import DealerBankingPanel from './DealerBankingPanel';
import DealerCollectionAccountPanel from './DealerCollectionAccountPanel';
import AuctionInsightsPanel from './AuctionInsightsPanel';
import DealerAccountStatus from './DealerAccountStatus';
import DealerTeamPanel from './DealerTeamPanel';
import LeadConversation from './LeadConversation';
import VehicleRequestsPanel from './VehicleRequestsPanel';
import { resolveDealerApprovalStatus } from './dealerApprovalResolution';
import CommandCentrePanel, { type CommandCentreData } from './CommandCentrePanel';
import DealerOverview from './overview/DealerOverview';
import { PERIOD_OPTIONS, type PeriodDays } from './overview/overviewModel';
import { useNotificationsSafe } from '../../../context/NotificationContext';
import './overview/dealerCommandCentre.css';
import { getMyListings, deleteCar, markCarSold, setCarVisibility } from '../../../services/vehicleApi';
import { ListingStatusBadge, ListingThumb } from '../../../components/listing/ListingPresentation';
import type { BackendCar } from '../../../services/vehicleApi';
import { ParticipantEscrowDesk } from '../../../features/escrow/ParticipantEscrowDesk';

// A refusal (403) is not a transient failure: say so instead of the generic load-failure copy (existing wording kept for every other failure).
const sectionLoadMessage = (err: unknown, noun: string) => (err as { status?: number })?.status === 403
  ? `You do not have permission to view your ${noun}. Ask the dealership owner for access.`
  : `Could not load your ${noun}. Please try again.`;


// ============================================================
// DESIGN TOKENS
// ============================================================

const colors = {
  navy: '#0A3340',
  beige: '#EEF7F5',
  white: '#FFFFFF',
  emerald: '#10B981',
  terracotta: '#5aafa4',
  softBlue: '#5AAFA4',
  mutedOrange: '#13b8a6',
  mutedCrimson: '#EF4444',
  purple: '#5aafa4',
  amber: '#176b87',
};

// ============================================================
// SUB-COMPONENTS
// ============================================================

/** Stat Card */
type DealerOperationResponse = {
  auctions?: { items?: Array<{ id: string; title: string; bidsCount?: number; views?: number; currentBid?: number; startingBid?: number; status?: string }> };
  inspections?: { items?: Array<{ id: string; vehicle?: string; status?: string }> };
  finance?: { items?: Array<{ id: string; applicantName?: string; vehicle?: string; status?: string }> };
  analytics?: {
    overview?: { totalRevenue?: number; totalSales?: number; totalViews?: number };
    performance?: { avgDealSize?: number };
    topVehicles?: Array<{ id: string; title?: string; views?: number }>;
  };
};

type StatCardProps = { title: string; value: React.ReactNode; caption?: string; change?: number; icon: React.ElementType; color?: string; onOpen?: () => void; openLabel?: string; loading?: boolean };

/** Metric card: equal height, wraps long values safely, and tells "unavailable" (—) apart from a real 0 and from "still loading". */
const StatCard = ({ title, value, caption, change, icon: Icon, onOpen, openLabel, loading }: StatCardProps) => {
  const body = (
    <div className="flex h-full items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B] sm:text-[13px]">{title}</p>
        {loading
          ? <div className="mt-2 h-8 w-24 animate-pulse rounded-md bg-[#E1EDEB]" role="status" aria-label={`Loading ${title}`} />
          : <p className="mt-1 break-words text-xl font-bold leading-tight text-[#0A3340] sm:text-2xl">{value === '—' ? <span aria-label="Unavailable" role="img">—</span> : value}</p>}
        {caption && !loading && <p className="mt-1 text-xs text-[#475569]">{caption}</p>}
        {change !== undefined && (
          <div className={`mt-2 flex items-center gap-1 ${change >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {change >= 0 ? <ArrowUpRight className="h-4 w-4" aria-hidden="true" /> : <ArrowDownRight className="h-4 w-4" aria-hidden="true" />}
            <span className="text-sm font-medium">{Math.abs(change)}%</span>
          </div>
        )}
        {onOpen && <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#176B87]">{openLabel} <ArrowRight className="h-3 w-3" aria-hidden="true" /></p>}
      </div>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#DDF4F0] text-[#176B87]">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
    </div>
  );
  const base = 'h-full min-w-0 rounded-2xl border border-[#D7E7E4] bg-white p-4 transition-shadow hover:shadow-md sm:p-5';
  // Only a card with a real destination becomes a button; the rest stay plain information cards.
  return onOpen ? (
    <button type="button" onClick={onOpen} className={`${base} w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87]`}>{body}</button>
  ) : (
    <div className={base}>{body}</div>
  );
};

/** Lead pipeline stage: a real count, and a real destination (the existing pipeline workspace). */
const PipelineStage = ({ stage, count, color, onOpen, loading }: { stage: string; count: number | string; color: string; onOpen?: () => void; loading?: boolean }) => {
  const inner = (
    <>
      <span className="flex min-w-0 items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" /><span className="truncate text-sm font-semibold text-[#12576D]">{stage}</span></span>
      {loading ? <span className="h-5 w-8 animate-pulse rounded bg-[#E1EDEB]" aria-hidden="true" /> : <span className="text-lg font-bold text-[#0A3340]">{count === '—' ? <span aria-label="Unavailable" role="img">—</span> : count}</span>}
    </>
  );
  const cls = 'flex min-h-[52px] items-center justify-between gap-2 rounded-xl border border-[#D7E7E4] bg-white px-3.5 py-2.5 text-left';
  return onOpen
    ? <button type="button" onClick={onOpen} aria-label={`${stage}: ${count === '—' ? 'unavailable' : count} leads. Open pipeline`} className={`${cls} transition-colors hover:border-[#91CEC5] hover:bg-[#F6FAF9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87]`}>{inner}</button>
    : <div className={cls}>{inner}</div>;
};

/** Quick action: solid design-system card, 44px+ target, labels wrap instead of clipping. */
const QuickAction = ({ icon: Icon, label, onClick }: { icon: React.ElementType; label: string; onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex min-h-[72px] flex-col items-center justify-center gap-1.5 rounded-xl border border-[#D7E7E4] bg-white p-3 text-center transition-colors hover:border-[#91CEC5] hover:bg-[#F6FAF9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87]"
  >
    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#DDF4F0] text-[#176B87]"><Icon className="h-5 w-5" aria-hidden="true" /></span>
    <span className="break-words text-xs font-semibold leading-tight text-[#12576D] sm:text-sm">{label}</span>
  </button>
);

/** "3 hours ago" style label from a real ISO timestamp; returns null when the time is missing or invalid. */
/** What the status means for buyers and what the dealer can do next (only statuses the platform really stores). */
export const dealerStatusHint = (status?: string | null): string => {
  switch (status) {
    case 'available': case 'active': case 'published': return 'Visible to buyers.';
    case 'pending': return 'On hold until your dealership account is approved, then it goes live automatically. KAYARD.KE does not review listings one by one.';
    case 'hidden': case 'paused': return 'Buyers cannot see this. Republish it when you are ready; if you did not pause it, contact KAYARD.KE support.';
    case 'draft': return 'Not published yet. Only you can see this private draft. Finish the details, then publish it yourself once your business is approved.';
    case 'reserved': return 'Reserved for a buyer.';
    case 'sold': return 'Sold. This listing is read-only.';
    default: return '';
  }
};

/** One status vocabulary for the dealer workspace (stored value -> label shown). */
export const dealerStatusLabel = (status?: string | null): string => {
  switch (status) {
    case 'available': case 'active': case 'published': return 'Published';
    case 'hidden': case 'paused': return 'Paused';
    case 'draft': return 'Draft';
    case 'pending': return 'On hold';
    case 'sold': return 'Sold';
    case 'rejected': return 'Rejected';
    case 'reserved': return 'Reserved';
    default: return status ? String(status).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : 'Status unavailable';
  }
};

const relativeTime = (iso?: string | null): string | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return null;
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(t).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Activity row: real event, real time, and a link to where it can be actioned. */
const ActivityItem = ({ message, time, icon: Icon, onOpen }: { message: string; time?: string | null; icon: React.ElementType; onOpen?: () => void }) => {
  const when = relativeTime(time);
  const inner = (
    <>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#DDF4F0] text-[#176B87]"><Icon className="h-4 w-4" aria-hidden="true" /></span>
      <span className="min-w-0 flex-1"><span className="block break-words text-sm text-[#12576D]">{message}</span>{when && <time dateTime={time || undefined} className="mt-0.5 block text-xs text-[#64748B]">{when}</time>}</span>
      {onOpen && <ChevronRight className="h-4 w-4 shrink-0 text-[#94A3B8]" aria-hidden="true" />}
    </>
  );
  const cls = 'flex w-full items-center gap-3 border-b border-[#EEF3F2] py-2.5 text-left last:border-0';
  return onOpen
    ? <button type="button" onClick={onOpen} className={`${cls} rounded-md hover:bg-[#F6FAF9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]`}>{inner}</button>
    : <div className={cls}>{inner}</div>;
};

/** Inventory performance row: the real listing photo (full frame, never cropped), identity, status, price and real counters. */
const TopVehicle = ({ vehicle, rank, onOpen }: { vehicle: any; rank: number; onOpen?: () => void }) => (
  <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-xl border border-[#D7E7E4] bg-white p-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
    <div className="relative">
      <ListingThumb src={vehicle.image} alt={vehicle.title ? `Photo of ${vehicle.title}` : 'Vehicle photo'} className="h-16 w-24 sm:h-[72px] sm:w-28" />
      <span className="absolute left-1 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0A3340] px-1 text-[10px] font-bold text-white" aria-label={`Rank ${rank}`}>{rank}</span>
    </div>
    <div className="min-w-0">
      <p className="line-clamp-2 break-words text-sm font-semibold text-[#0A3340]">{vehicle.title || 'Untitled listing'}</p>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#475569]">
        <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" aria-hidden="true" />{vehicle.views == null ? '—' : Number(vehicle.views).toLocaleString('en-KE')} views</span>
        <span className="inline-flex items-center gap-1"><MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />{vehicle.leads == null ? '—' : Number(vehicle.leads).toLocaleString('en-KE')} {Number(vehicle.leads) === 1 ? 'enquiry' : 'enquiries'}</span>
      </div>
    </div>
    <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-1 sm:flex-col sm:items-end">
      <p className="break-words text-sm font-bold text-[#0A3340]">{vehicle.price == null || !Number.isFinite(Number(vehicle.price)) ? 'Price unavailable' : `Ksh ${Number(vehicle.price).toLocaleString('en-KE')}`}</p>
      <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1">
        {vehicle.status && <ListingStatusBadge status={vehicle.status} label={dealerStatusLabel(vehicle.status)} />}
        {onOpen && <button type="button" onClick={onOpen} className="min-h-[36px] rounded-lg px-2 text-xs font-semibold text-[#176B87] hover:bg-[#F6FAF9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]">Manage</button>}
      </div>
    </div>
  </div>
);

/** AI Copilot */
const AICopilot = () => (
  <div className="bg-white rounded-xl border border-[#D7E7E4] overflow-hidden">
    <div className="p-4 bg-gradient-to-r from-[#176B87] to-[#13B8A6] text-white">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center"><Bot className="w-5 h-5" /></div>
        <div><h3 className="font-bold">AI Dealer Copilot</h3><p className="text-xs text-[#DDF4F0]">KAYARD.KE Intelligence</p></div>
      </div>
    </div>
    <div className="p-6 text-sm text-[#64748B]">
      AI dealer insights are not enabled for this deployment yet. No simulated recommendations, forecasts, leads, or revenue figures are shown here.
    </div>
  </div>
);

/** Navigation Tab */
const NavTab = ({ icon: Icon, label, active, onClick, badge, collapsed = false, badgeLabel = 'new' }: { icon: React.ElementType; label: string; active: boolean; onClick: () => void; badge?: number | string; collapsed?: boolean; badgeLabel?: string }) => (
  <button
    type="button"
    title={collapsed ? label : undefined}
    aria-current={active ? 'page' : undefined}
    onClick={onClick}
    className={`dcc-nav-item dcc-focus ${collapsed ? 'justify-center !px-0' : ''}`}
  >
    <Icon className="h-[19px] w-[19px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
    <span className={collapsed ? 'sr-only' : 'truncate font-medium'}>{label}</span>
    {badge ? (
      <span className={collapsed ? 'dcc-badge absolute right-1 top-0.5 !min-w-0 !px-1.5' : 'dcc-badge'}>
        <span aria-hidden="true">{badge}</span>
        <span className="sr-only">{badge} {badgeLabel}</span>
      </span>
    ) : null}
  </button>
);

// ============================================================
// NAVIGATION MODEL (Phase 14.2)
// Groups only organise sections that already exist; no section is added or removed. Account status, Help & support and Sign out live in the sidebar footer.
// ============================================================

type NavItem = { id: string; label: string; icon: React.ElementType; title: string; description: string };
type NavGroup = { id: string; label: string; items: NavItem[] };

const DEALER_NAV_GROUPS: NavGroup[] = [
  { id: 'overview', label: 'Overview', items: [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard, title: 'Dealer Command Centre', description: 'Your dealership at a glance: activity, listings and what needs attention.' },
  ] },
  { id: 'sell', label: 'Sales & inventory', items: [
    { id: 'inventory', label: 'Inventory', icon: Car, title: 'Inventory', description: 'Vehicles you have listed and their current status. Add vehicles, edit them and request featuring here.' },
    { id: 'auctions', label: 'Auctions', icon: Gavel, title: 'Auctions', description: 'Auctions run by your dealership.' },
    { id: 'marketing', label: 'Marketing', icon: Megaphone, title: 'Marketing', description: 'Campaigns promoting your vehicles.' },
  ] },
  { id: 'buyers', label: 'Customer relationships', items: [
    { id: 'leads', label: 'Leads', icon: MessageSquare, title: 'Leads', description: 'Buyer enquiries on your vehicles. Switch between a list and your sales pipeline.' },
    { id: 'customers', label: 'Customers', icon: Users, title: 'Customers', description: 'Buyers who have dealt with your dealership.' },
    { id: 'reputation', label: 'Reputation', icon: Star, title: 'Reputation', description: 'Ratings and reviews from buyers.' },
  ] },
  { id: 'money', label: 'Financial operations', items: [
    { id: 'escrow', label: 'Escrow', icon: Shield, title: 'Escrow', description: 'Protected transactions on your sales.' },
    { id: 'banking', label: 'Payouts', icon: Landmark, title: 'Payouts & banking', description: 'Where your payouts are sent: bank account and M-Pesa.' },
    { id: 'finance', label: 'Finance', icon: CreditCard, title: 'Finance applications', description: 'Financing applications attached to your vehicles.' },
    { id: 'inspections', label: 'Inspections', icon: ClipboardCheck, title: 'Inspections', description: 'Inspection orders on your vehicles.' },
  ] },
  { id: 'business', label: 'Business', items: [
    { id: 'team', label: 'Team & Permissions', icon: UserCog, title: 'Team & Employment', description: 'Add staff and choose what each person can do. No approval is needed once your dealership is approved.' },
    { id: 'analytics', label: 'Reports & Analytics', icon: BarChart3, title: 'Analytics', description: 'Revenue, sales and viewing performance.' },
    { id: 'settings', label: 'Settings', icon: Settings, title: 'Business profile & settings', description: 'Business profile, notifications and your plan and limits. Team and Payouts have their own pages in the menu.' },
  ] },
];

const PENDING_DEALER_ALLOWED_SECTIONS = new Set(['overview', 'inventory', 'settings']);
const PENDING_DEALER_NAV_GROUPS: NavGroup[] = DEALER_NAV_GROUPS
  .map((group) => ({ ...group, items: group.items.filter((item) => PENDING_DEALER_ALLOWED_SECTIONS.has(item.id)) }))
  .filter((group) => group.items.length > 0);
const DEALER_SECTION_IDS = new Set(DEALER_NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id)));
/** Pipeline is a view of Leads, not a separate page. Old links and shortcuts (`section=pipeline`) land on Leads in the pipeline view. */
const SECTION_ALIASES: Record<string, string> = { pipeline: 'leads' };
const resolveSectionAlias = (section: string) => SECTION_ALIASES[section] || section;

/** Reads the active section from `?section=`; anything unknown falls back to the overview. */
const readDealerSectionFromUrl = (): string => {
  try {
    const value = new URLSearchParams(window.location.search).get('section');
    const resolved = value ? resolveSectionAlias(value) : '';
    return resolved && DEALER_SECTION_IDS.has(resolved) ? resolved : 'overview';
  } catch {
    return 'overview';
  }
};

/** Adds a history entry for a section change, keeping every other URL parameter (e.g. nav). */
const writeDealerSectionToUrl = (section: string) => {
  try {
    const url = new URL(window.location.href);
    if (section === 'overview') url.searchParams.delete('section');
    else url.searchParams.set('section', section);
    if (section !== 'escrow') url.searchParams.delete('escrowId');
    if (section !== 'settings') url.searchParams.delete('tab');
    if (section !== 'inventory') { url.searchParams.delete('mode'); url.searchParams.delete('id'); }
    if (url.search === window.location.search) return;
    window.history.pushState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* history unavailable: the section still changes in memory */
  }
};

type ListingFormState = { mode: 'create' | 'edit'; id?: string } | null;

/** Reads the inventory form state from `?mode=new|edit&id=` (only meaningful on the inventory section). */
const readListingFormFromUrl = (): ListingFormState => {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('section') !== 'inventory') return null;
    const mode = params.get('mode');
    if (mode === 'new') return { mode: 'create' };
    const id = params.get('id');
    if (mode === 'edit' && id) return { mode: 'edit', id };
    return null;
  } catch {
    return null;
  }
};

const writeListingFormToUrl = (state: ListingFormState) => {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('section', 'inventory');
    url.searchParams.delete('mode');
    url.searchParams.delete('id');
    if (state?.mode === 'create') url.searchParams.set('mode', 'new');
    if (state?.mode === 'edit' && state.id) { url.searchParams.set('mode', 'edit'); url.searchParams.set('id', state.id); }
    if (url.search === window.location.search) return;
    window.history.pushState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    /* history unavailable */
  }
};

// ============================================================
// MAIN COMPONENT
// ============================================================

export default function DealerDashboard({ user, onOpenAuth, onNavigate }) {
  const [commandCentre, setCommandCentre] = useState<CommandCentreData | null>(null);
  // The session projection can be missing (older session, partial user object). The command-centre response is server-enforced:
  // the API returns the pending-review shape ONLY for a dealer that is not approved, so a full response is proof of approval.
  // An approved dealer must never be locked, or shown onboarding wording, because a display projection is absent.
  const dealerApprovalStatus = resolveDealerApprovalStatus(user?.dealerApprovalStatus, commandCentre);
  const dealerAccessRestricted = user?.role === 'dealer' && ((user?.accessState || 'active') !== 'active' || ['restricted', 'suspended'].includes(dealerApprovalStatus));
  const dealerApprovalUnavailable = user?.role === 'dealer' && dealerApprovalStatus === 'unavailable';
  const dealerApplicationRejected = user?.role === 'dealer' && dealerApprovalStatus === 'rejected';
  const dealerApprovalGranted = user?.role !== 'dealer' || dealerApprovalStatus === 'approved';
  const dealerApprovalPending = user?.role === 'dealer' && dealerApprovalStatus === 'pending' && !dealerAccessRestricted && !dealerApplicationRejected;
  const dealerAccessBlocked = dealerAccessRestricted || dealerApplicationRejected;
  const visibleDealerNavGroups = dealerApprovalGranted ? DEALER_NAV_GROUPS : PENDING_DEALER_NAV_GROUPS;
  const { signOut, retrySession } = useAuth();
  const branding = useBrandingSafe();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  // Desktop sidebar can collapse to icons; remembered per browser as a convenience only (storage may be unavailable).
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => { try { return window.localStorage.getItem('kayard.dealer.sidebar') === 'collapsed'; } catch { return false; } });
  const toggleSidebar = () => setSidebarCollapsed((v) => { const next = !v; try { window.localStorage.setItem('kayard.dealer.sidebar', next ? 'collapsed' : 'open'); } catch { /* storage unavailable */ } return next; });
  const [searchText, setSearchText] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [period, setPeriod] = useState<PeriodDays>(30);
  const [periodLoading, setPeriodLoading] = useState(false);
  const notif = useNotificationsSafe();
  const unreadCount = Number(notif?.unreadCount) || 0;
  const [openLeadChat, setOpenLeadChat] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  // Desktop sidebar height = the part of the viewport that is below whatever sits above the workspace (site header, banners), so the
  // account status and Sign out block is always inside the viewport instead of 110px below the fold (DA-06).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let raf = 0;
    // Always read the CURRENT root: the element can be replaced after mount (loading state -> workspace), and a captured reference
    // would measure a detached node (top 0) and leave Sign out below the fold on some loads.
    const update = () => {
      raf = 0;
      const root = rootRef.current;
      if (!root) return;
      const top = Math.max(0, Math.round(root.getBoundingClientRect().top));
      if (root.style.getPropertyValue('--dealer-aside-top') !== `${top}px`) root.style.setProperty('--dealer-aside-top', `${top}px`);
    };
    const schedule = () => { if (!raf) raf = window.requestAnimationFrame(update); };
    update();
    // The position of the workspace changes when the site header, banners or fonts settle after mount, without any scroll or resize event:
    // observe layout changes too, and re-measure shortly after mount (measured at 1280x800 / 1024x768 before this: Sign out was below the fold).
    const timers = [60, 300, 1000].map((ms) => window.setTimeout(schedule, ms));
    // The header above the workspace can mount late (lazy chunks) or sit inside an inner scroll container, so no single event is guaranteed
    // to fire when it appears. A cheap low-frequency check (one layout read, style written only when the value changed) closes that gap.
    const poll = window.setInterval(update, 400);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    ro?.observe(document.body); if (rootRef.current) ro?.observe(rootRef.current);
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    window.addEventListener('load', schedule);
    return () => { window.removeEventListener('scroll', schedule, true); window.removeEventListener('resize', schedule); window.removeEventListener('load', schedule); ro?.disconnect(); timers.forEach((t) => window.clearTimeout(t)); window.clearInterval(poll); if (raf) window.cancelAnimationFrame(raf); };
  }, []);
  const [leadView, setLeadView] = useState<'list' | 'pipeline'>(() => { try { return new URLSearchParams(window.location.search).get('section') === 'pipeline' ? 'pipeline' : 'list'; } catch { return 'list'; } });
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const handleDealerLogout = async () => {
    setLogoutError(null);
    try {
      const result = await signOut();
      if (!result.ok) setLogoutError(result.message || "Could not sign out. Please try again.");
      else window.location.assign("/");
    } catch { setLogoutError("Could not sign out. Please try again."); }
  };
  const [insightsFor, setInsightsFor] = useState<string | null>(null);
  const [activeSection, setActiveSectionState] = useState<string>(readDealerSectionFromUrl);
  const [listingForm, setListingFormState] = useState<ListingFormState>(readListingFormFromUrl);
  const [listingNotice, setListingNotice] = useState<string | null>(null);
  const setListingForm = (state: ListingFormState) => setListingFormState(state);
  const openListingForm = (state: ListingFormState) => {
    setListingNotice(null);
    setListingFormState(state);
    setActiveSectionState('inventory');
    writeListingFormToUrl(state);
    if (typeof window !== 'undefined') window.scrollTo?.({ top: 0 });
  };
  const setActiveSection = (section: string) => {
    if (section === 'pipeline') setLeadView('pipeline');
    else if (section === 'leads') setLeadView('list');
    section = resolveSectionAlias(section);
    if (!DEALER_SECTION_IDS.has(section)) return;
    if (!dealerApprovalGranted && !PENDING_DEALER_ALLOWED_SECTIONS.has(section)) section = 'overview';
    setListingFormState(null);
    setActiveSectionState(section);
    writeDealerSectionToUrl(section);
    setMobileNavOpen(false);
    if (typeof window !== 'undefined') window.scrollTo?.({ top: 0 });
  };

  // "Request featuring" lands on the vehicle-request form (collapsed at the foot of Inventory): open it and bring it into view.
  const openFeaturingRequest = () => {
    setActiveSection('inventory');
    window.setTimeout(() => {
      const el = document.querySelector<HTMLDetailsElement>('[data-testid="vehicle-requests"]');
      if (!el) return;
      el.open = true;
      el.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }, 120);
  };

  // Phone drawer: Escape closes it and the page behind it does not scroll while it is open.
  useEffect(() => {
    if (!mobileNavOpen) return;
    const aside = asideRef.current;
    const focusables = () => Array.from(aside?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),[tabindex]:not([tabindex="-1"])') || []).filter((el) => el.offsetParent !== null);
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMobileNavOpen(false); return; }
      if (e.key !== 'Tab') return;
      // Keep keyboard focus inside the open drawer.
      const items = focusables();
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const trigger = menuButtonRef.current;
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; trigger?.focus?.(); };
  }, [mobileNavOpen]);

  // Browser Back/Forward and refreshes resolve to the section named in the URL.
  useEffect(() => {
    const onPop = () => { setActiveSectionState(readDealerSectionFromUrl()); setListingForm(readListingFormFromUrl()); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const [dashboard, setDashboard] = useState(null);
  const [commandCentreFailed, setCommandCentreFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [loadErrorStatus, setLoadErrorStatus] = useState<number | null>(null);

  // Fixed: the Inventory section previously never fetched anything at
  // all - every stat (38 published, 5 draft, etc.) and all 4 listed
  // vehicles were hardcoded directly in the JSX, identical for every
  // dealer regardless of what's actually in the database. Reuses the
  // same real, already-proven getMyListings endpoint built for the
  // private seller dashboards (scoped to req.user.id server-side).
  const [myListings, setMyListings] = useState([]);
  const [listingsLoading, setListingsLoading] = useState(false);
  const [listingsError, setListingsError] = useState(null);
  const [listingsLoaded, setListingsLoaded] = useState(false);
  const [listingsRetry, setListingsRetry] = useState(0);
  const photosChangedRef = React.useRef(false);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [invQuery, setInvQuery] = useState('');
  const [invStatus, setInvStatus] = useState('all');
  const [invPerformance, setInvPerformance] = useState('all');
  const recordedViews = (l: any): number | null => l.views == null || l.views === '' || !Number.isFinite(Number(l.views)) || Number(l.views) < 0 ? null : Number(l.views);
  const [invSort, setInvSort] = useState<'newest' | 'price_desc' | 'price_asc' | 'views'>('newest');
  const visibleListings = React.useMemo(() => {
    const q = invQuery.trim().toLowerCase();
    const matchStatus = (st: unknown) => invStatus === 'sold' ? st === 'sold' : st !== 'sold' && (invStatus === 'all' || (invStatus === 'published' ? st === 'available' || st === 'active' || st === 'published' : invStatus === 'hidden' ? st === 'hidden' || st === 'paused' : st === invStatus));
    const list = (myListings as any[]).filter((l) => matchStatus(l.status) && (invPerformance === 'all' || (invPerformance === 'viewed' ? (recordedViews(l) ?? 0) > 0 : invPerformance === 'unviewed' ? recordedViews(l) === 0 : recordedViews(l) === null)) && (!q || `${l.title || ''} ${l.brand || ''} ${l.model || ''} ${l.year || ''} ${l.city || l.location_city || ''} ${l.listingNumber ?? ''} #${l.listingNumber ?? ''}`.toLowerCase().includes(q)));
    const time = (l: any) => Date.parse(String(l.createdAt || l.created_at || l.updatedAt || l.updated_at || '')) || 0;
    const price = (l: any): number | null => l.price == null || l.price === '' || !Number.isFinite(Number(l.price)) || Number(l.price) < 0 ? null : Number(l.price);
    const comparePrice = (a: any, b: any, direction: number) => { const x = price(a), y = price(b); return x === null ? (y === null ? 0 : 1) : y === null ? -1 : direction * (x - y); };
    const views = (l: any) => recordedViews(l) ?? -1;
    const sorted = [...list];
    if (invSort === 'price_desc') sorted.sort((a, b) => comparePrice(a, b, -1));
    else if (invSort === 'price_asc') sorted.sort((a, b) => comparePrice(a, b, 1));
    else if (invSort === 'views') sorted.sort((a, b) => views(b) - views(a));
    else sorted.sort((a, b) => time(b) - time(a));
    return sorted;
  }, [myListings, invQuery, invStatus, invSort, invPerformance]);
  const [inventoryPage, setInventoryPage] = useState(1);
  const [inventoryPageSize, setInventoryPageSize] = useState(25);
  const inventoryPageCount = Math.max(1, Math.ceil(visibleListings.length / inventoryPageSize));
  const currentInventoryPage = Math.min(inventoryPage, inventoryPageCount);
  const pageListings = visibleListings.slice((currentInventoryPage - 1) * inventoryPageSize, currentInventoryPage * inventoryPageSize);
  useEffect(() => { setInventoryPage(1); }, [invQuery, invStatus, invSort, invPerformance, inventoryPageSize]);
  const activeListings = (myListings as any[]).filter((l) => l.status !== 'sold');
  const soldListings = (myListings as any[]).filter((l) => l.status === 'sold');
  const [soldTargetId, setSoldTargetId] = useState<string | null>(null);
  const [soldBuyer, setSoldBuyer] = useState('');
  const [soldPrice, setSoldPrice] = useState('');
  const [soldBusy, setSoldBusy] = useState(false);
  const [soldError, setSoldError] = useState<string | null>(null);
  const [showSold, setShowSold] = useState(false);
  const [soldPreviewPage, setSoldPreviewPage] = useState(1);
  const soldPreviewPages = Math.max(1, Math.ceil(soldListings.length / 25));
  const soldPreviewCurrent = Math.min(soldPreviewPage, soldPreviewPages);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Bulk selection (the server re-checks every record and the caller's permission; this is only the control surface).
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkReport, setBulkReport] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string; failed: { id: string; message: string }[] } | null>(null);
  const isBulkEligible = (c: any) => {
    const bids = Number(c.bidsCount ?? c.bids_count ?? 0); const a = String(c.auctionStatus ?? c.auction_status ?? '');
    return c.status !== 'sold' && !(c.isAuction || c.hasAuction || c.has_auction || (a && a !== 'none' && a !== 'draft') || bids > 0);
  };
  // A selection never silently reaches vehicles the filter has hidden: drop ids that are no longer visible.
  useEffect(() => {
    const visible = new Set((pageListings as any[]).filter(isBulkEligible).map((c) => String(c.id || c._id)));
    setBulkConfirm(false);
    setSelectedIds((prev) => (prev.every((id) => visible.has(id)) ? prev : prev.filter((id) => visible.has(id))));
  }, [visibleListings, currentInventoryPage, inventoryPageSize]);
  const runBulk = async (kind: 'delete' | 'pause' | 'publish') => {
    if (bulkBusy || selectedIds.length === 0) return;
    const eligiblePageIds = new Set(pageListings.filter(isBulkEligible).map(c => String(c.id || c._id)));
    if (selectedIds.some(id => !eligiblePageIds.has(id))) { setSelectedIds(prev => prev.filter(id => eligiblePageIds.has(id))); setBulkConfirm(false); setBulkReport({ tone: 'warn', text: 'Selection changed. Review the current page before trying again.', failed: [] }); return; }
    setBulkBusy(true); setBulkReport(null);
    const titleOf = (id: string) => { const c: any = (myListings as any[]).find((x) => String(x.id || x._id) === id); return c ? vehicleDisplayName(c) : id; };
    try {
      const data: any = kind === 'delete' ? await dealerApi.bulkInventoryDelete(selectedIds) : await dealerApi.bulkInventoryStatus(selectedIds, kind === 'pause' ? 'hidden' : 'available');
      const done: string[] = (kind === 'delete' ? data.deletedIds : data.updatedIds) || [];
      const skipped: { id: string; message?: string }[] = data.skipped || [];
      if (kind === 'delete') setMyListings((prev) => prev.filter((c) => !done.includes(String(c.id || c._id))));
      else setMyListings((prev) => prev.map((c) => (done.includes(String(c.id || c._id)) ? { ...c, status: kind === 'pause' ? 'hidden' : 'available' } : c)));
      setSelectedIds(skipped.map((k) => k.id));
      setBulkConfirm(false);
      const verb = kind === 'delete' ? 'removed' : kind === 'pause' ? 'paused' : 'made active';
      setBulkReport({ tone: skipped.length ? 'warn' : 'ok', text: `${done.length} listing${done.length === 1 ? '' : 's'} ${verb}${skipped.length ? `; ${skipped.length} could not be changed` : ''}.`, failed: skipped.map((k) => ({ id: k.id, message: `${titleOf(k.id)} — ${k.message || 'not changed'}` })) });
    } catch (err: any) {
      const body = err?.response?.data; const failed: { id: string; message: string }[] = (body?.data?.skipped || []).map((k: any) => ({ id: k.id, message: `${titleOf(k.id)} — ${k.message || 'not changed'}` }));
      setBulkConfirm(false);
      setBulkReport({ tone: 'error', text: err?.response?.status === 403 ? 'You do not have permission to do this. Nothing was changed.' : (body?.message || 'The bulk action failed. Nothing was changed.'), failed });
    } finally { setBulkBusy(false); }
  };

  const confirmMarkSold = async (car: BackendCar) => {
    const id = String(car.id || car._id);
    if (soldBusy) return;
    setSoldBusy(true); setSoldError(null);
    try {
      const price = Number(soldPrice.replace(/[^0-9.]/g, ''));
      const res = await markCarSold(id, { buyerName: soldBuyer.trim() || undefined, salePrice: price > 0 ? price : undefined });
      if (res && res.success === false) throw new Error(res.message || 'Could not mark this vehicle as sold.');
      setMyListings((prev) => prev.map((c) => (String(c.id || c._id) === id ? { ...c, status: 'sold', sold: true } : c)));
      setSoldTargetId(null); setSoldBuyer(''); setSoldPrice('');
      setListingNotice('Marked as sold. It moved to your Sold list. Its listing number stays the same.');
    } catch (err) {
      setSoldError((err as Error)?.message || 'Could not mark this vehicle as sold. Nothing was changed — please try again.');
    } finally { setSoldBusy(false); }
  };

  const [visibilityBusyId, setVisibilityBusyId] = useState<string | null>(null);
  const [visibilityError, setVisibilityError] = useState<{ id: string; message: string } | null>(null);
  const changeVisibility = async (car: BackendCar, action: 'pause' | 'publish') => {
    const id = String(car.id || car._id);
    if (visibilityBusyId) return;
    setVisibilityBusyId(id); setVisibilityError(null);
    try {
      const res = await setCarVisibility(id, action);
      if (res && res.success === false) throw Object.assign(new Error(res.message || 'The listing could not be updated.'), { missing: res.missing });
      const next = action === 'pause' ? 'hidden' : 'available';
      setMyListings((prev) => prev.map((c) => (String(c.id || c._id) === id ? { ...c, status: next } : c)));
      setListingNotice(action === 'pause' ? 'Listing paused. It is hidden from buyers; photos, listing number and enquiries are kept.' : 'Listing is active again on the marketplace.');
    } catch (err) {
      setVisibilityError({ id, message: (err as Error)?.message || 'The listing could not be updated. Nothing was changed.' });
    } finally { setVisibilityBusyId(null); }
  };

  const confirmDeleteListing = async (car: BackendCar) => {
    const id = String(car.id || car._id);
    if (deletingId) return;
    setDeletingId(id); setDeleteError(null);
    try {
      const res = await deleteCar(id);
      if (res && res.success === false) throw new Error(res.message || 'The listing could not be removed.');
      setMyListings((prev) => prev.filter((c) => String(c.id || c._id) !== id));
      setDeleteTargetId(null);
      setListingNotice('Listing removed from your inventory.');
      setListingsLoaded(false);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      setDeleteError(status === 403 ? 'You do not have permission to remove this listing.' : status === 404 ? 'This listing no longer exists. Refresh your inventory.' : ((err as Error)?.message && status ? (err as Error).message : 'The listing could not be removed. Nothing was changed — please try again.'));
    } finally { setDeletingId(null); }
  };

  useEffect(() => {
    if (dealerAccessBlocked) { setLoading(false); return; }
    if (user) loadDashboard();
    else setLoading(false);
  }, [user, dealerAccessBlocked]);

  // Changing the period re-reads only the command centre (the server computes the selected window); first render is loadDashboard.
  const periodFirstRun = useRef(true);
  useEffect(() => {
    if (periodFirstRun.current) { periodFirstRun.current = false; return; }
    if (!user || dealerAccessBlocked) return;
    let cancelled = false;
    setPeriodLoading(true);
    fetchCommandCentre(period).then((cc) => { if (cancelled) return; if (cc.data) { setCommandCentre(cc.data); setCommandCentreFailed(false); } else setCommandCentreFailed(cc.failed); }).finally(() => { if (!cancelled) setPeriodLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, dealerAccessBlocked]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && searchInputRef.current && searchInputRef.current.offsetParent !== null) { e.preventDefault(); searchInputRef.current.focus(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A server-confirmed approval/suspension change changes which inventory rows this user may see. Drop the old projection
  // and refetch against the new authorization state; do not keep a pending-dealer draft-only result after approval.
  useEffect(() => {
    setListingsLoaded(false);
    setMyListings([]);
    setListingsError(null);
  }, [user?.id, user?.status, user?.accessState, dealerApprovalStatus]);

  useEffect(() => {
    if ((activeSection === 'inventory' || activeSection === 'overview') && user && !dealerAccessBlocked && !listingsLoaded) {
      setListingsLoading(true);
      setListingsError(null);
      Promise.resolve(getMyListings())
        .then((data) => { setMyListings(Array.isArray(data) ? data : []); setListingsLoaded(true); })
        .catch((err) => setListingsError(sectionLoadMessage(err, 'inventory')))
        .finally(() => setListingsLoading(false));
    }
  }, [activeSection, user, dealerAccessBlocked, listingsLoaded, listingsRetry]);

  // Fixed: both Leads and Pipeline previously showed entirely
  // hardcoded, invented leads (fake emails, a fake "lead score" with
  // no real scoring system, fake staff assignments with no real team-
  // assignment system) - Pipeline had no content at all behind its
  // own real nav entry. Both now share this one real fetch, against
  // the real leads table (found already fully defined in the schema
  // but never actually queried).
  const [leads, setLeads] = useState([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState(null);
  const [leadsLoaded, setLeadsLoaded] = useState(false);
  const [leadUpdating, setLeadUpdating] = useState(null);
  const [leadActionError, setLeadActionError] = useState<string | null>(null);

  const loadLeads = () => {
    setLeadsLoading(true);
    setLeadsError(null);
    Promise.resolve(dealerApi.getLeads({ limit: 100 }))
      .then((body) => { setLeads(body?.data?.items ?? []); setLeadsLoaded(true); })
      .catch((err) => setLeadsError(sectionLoadMessage(err, 'leads')))
      .finally(() => setLeadsLoading(false));
  };

  useEffect(() => {
    if ((activeSection === 'leads' || (activeSection === 'overview' && !!commandCentre?.leads)) && user && dealerApprovalGranted && !dealerAccessRestricted && !leadsLoaded) {
      loadLeads();
    }
  }, [activeSection, user, leadsLoaded, commandCentre, dealerApprovalGranted, dealerAccessRestricted]);

  const advanceLeadStage = async (leadId, nextStage) => {
    setLeadUpdating(leadId);
    setLeadActionError(null);
    try {
      const body = await dealerApi.updateLead(leadId, { stage: nextStage });
      if (!body?.data) throw new Error('Lead update returned no record');
      setLeads((prev) => prev.map((l) => l.id === leadId ? body.data : l));
    } catch {
      setLeadActionError('Could not update this lead. Please try again.');
    } finally {
      setLeadUpdating(null);
    }
  };

  // Fixed: Customers previously had no real backend equivalent at all.
  // Real customers are honestly derived from this
  // dealer's own real, released escrow deals.
  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState(null);
  const [customersLoaded, setCustomersLoaded] = useState(false);
  const [customersRetry, setCustomersRetry] = useState(0);

  useEffect(() => {
    if (activeSection === 'customers' && user && dealerApprovalGranted && !dealerAccessRestricted && !customersLoaded) {
      setCustomersLoading(true);
      setCustomersError(null);
      dealerApi.getCustomers()
        .then((body) => { setCustomers(body?.data?.items ?? []); setCustomersLoaded(true); })
        .catch((err) => setCustomersError(sectionLoadMessage(err, 'customers')))
        .finally(() => setCustomersLoading(false));
    }
  }, [activeSection, user, customersLoaded, customersRetry, dealerApprovalGranted, dealerAccessRestricted]);

  // Fixed: Marketing previously showed 4 fully invented campaigns with
  // fabricated impressions/clicks/ROI numbers, and its own real
  // "create campaign" action never actually saved anything at all -
  // it just echoed back whatever was submitted. Real campaigns below,
  // genuinely persisted via a new real table - performance metrics
  // (impressions, clicks, ROI) are intentionally not shown, since no
  // real ad-tracking infrastructure exists to back them honestly.
  const [operations, setOperations] = useState<DealerOperationResponse>({});
  const [operationsState, setOperationsState] = useState<Record<string, { loading: boolean; error?: string }>>({});
  const [operationsRetry, setOperationsRetry] = useState(0);
  const operationsLoading = Boolean(operationsState[activeSection]?.loading);
  const operationsError = operationsState[activeSection]?.error;

  useEffect(() => {
    const loaders = {
      auctions: dealerApi.getAuctionInventory,
      inspections: dealerApi.getInspectionOrders,
      analytics: dealerApi.getDealerAnalytics,
      // Phase 12 fix (dealer-platform convergence mission): this endpoint
      // already existed and was already dealer-scoped and safe
      // (backend/controllers/dealerPlatformController.js:getFinanceApplications,
      // reads loan_applications filtered by dealer: req.user.id) - the
      // dashboard's Finance tab just never called it, showing a stale
      // "not backed by a canonical dealer-scoped data contract yet"
      // placeholder instead. See KAYARD_DEALER_CAPABILITY_WIRING_MATRIX.md.
      finance: dealerApi.getFinanceApplications,
    };
    const loader = loaders[activeSection];
    if (!loader || !user || !dealerApprovalGranted || dealerAccessRestricted || operations[activeSection]) return;
    let current = true;
    const section = activeSection;
    setOperationsState((prev) => ({ ...prev, [section]: { loading: true } }));
    Promise.resolve().then(() => loader())
      .then((response) => { if (!response || response.success === false || response.data == null) throw new Error("Missing operation data"); if (current) { setOperations((prev) => ({ ...prev, [section]: response.data })); setOperationsState((prev) => ({ ...prev, [section]: { loading: false } })); } })
      .catch(() => { if (current) setOperationsState((prev) => ({ ...prev, [section]: { loading: false, error: `Could not load ${section}. Please try again.` } })); });
    return () => { current = false; };
  }, [activeSection, user?.id, operations, dealerApprovalGranted, dealerAccessRestricted, operationsRetry]);

  // Phase 12 fix (R4/R5): Team and Reputation both had real, safe,
  // dealer-scoped backend endpoints with zero dashboard entry point.
  // Loaded the same way as customers/leads above - lazily, once per
  // section visit, re-fetchable via the loaded-flag being reset.
  const [team, setTeam] = useState([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState(null);
  const [teamLoaded, setTeamLoaded] = useState(false);
  const [teamRetry, setTeamRetry] = useState(0);
  const [employmentAvailable, setEmploymentAvailable] = useState(true);

  useEffect(() => {
    if (activeSection === 'team' && user && dealerApprovalGranted && !dealerAccessRestricted && !teamLoaded) {
      setTeamLoading(true);
      setTeamError(null);
      dealerApi.getTeamMembers()
        .then((response) => { setTeam(response.members || []); setEmploymentAvailable(response.employmentAvailable !== false); setTeamLoaded(true); })
        .catch((err) => setTeamError(sectionLoadMessage(err, 'team')))
        .finally(() => setTeamLoading(false));
    }
  }, [activeSection, user, teamLoaded, teamRetry, dealerApprovalGranted, dealerAccessRestricted]);

  const [reputation, setReputation] = useState(null);
  const [reputationLoading, setReputationLoading] = useState(false);
  const [reputationError, setReputationError] = useState(null);
  const [reputationLoaded, setReputationLoaded] = useState(false);
  const [reputationRetry, setReputationRetry] = useState(0);

  useEffect(() => {
    if (activeSection === 'reputation' && user && dealerApprovalGranted && !dealerAccessRestricted && !reputationLoaded) {
      setReputationLoading(true);
      setReputationError(null);
      dealerApi.getReputation()
        .then((response) => { setReputation(response.data); setReputationLoaded(true); })
        .catch((err) => setReputationError(sectionLoadMessage(err, 'reputation')))
        .finally(() => setReputationLoading(false));
    }
  }, [activeSection, user, reputationLoaded, reputationRetry, dealerApprovalGranted, dealerAccessRestricted]);

  const [campaigns, setCampaigns] = useState([]);
  const [campaignsLoading, setCampaignsLoading] = useState(false);
  const [campaignsError, setCampaignsError] = useState(null);
  const [campaignsLoaded, setCampaignsLoaded] = useState(false);
  const [newCampaignName, setNewCampaignName] = useState('');
  const [creatingCampaign, setCreatingCampaign] = useState(false);
  const [campaignCreateError, setCampaignCreateError] = useState<string | null>(null);
  const [campaignQuery, setCampaignQuery] = useState('');
  const [campaignStatus, setCampaignStatus] = useState('all');
  const [campaignPage, setCampaignPage] = useState(1);
  const campaignRequest = useRef(0);
  const campaignCreating = useRef(false);
  const filteredCampaigns = campaigns.filter(c => (campaignStatus === 'all' || c.status === campaignStatus) && String(c.name ?? '').toLowerCase().includes(campaignQuery.trim().toLowerCase()));
  const campaignPages = Math.max(1, Math.ceil(filteredCampaigns.length / 20));
  const currentCampaignPage = Math.min(campaignPage, campaignPages);

  // Approval/restriction transitions invalidate every cached operational projection. A later re-approval must fetch fresh
  // leads, customers, team, marketing and analytics rather than reviving data from an earlier session state.
  useEffect(() => {
    setLeads([]); setLeadsLoaded(false); setLeadsError(null);
    setCustomers([]); setCustomersLoaded(false); setCustomersError(null);
    setTeam([]); setTeamLoaded(false); setTeamError(null);
    setReputation(null); setReputationLoaded(false); setReputationError(null);
    campaignRequest.current += 1; setCampaigns([]); setCampaignsLoaded(false); setCampaignsError(null); setCampaignsLoading(false); setCampaignCreateError(null);
    setOperations({}); setOperationsState({});
  }, [user?.status, user?.accessState]);

  const loadCampaigns = () => {
    const request = ++campaignRequest.current;
    setCampaignsLoading(true);
    setCampaignsError(null);
    return dealerApi.getMarketingCampaigns()
      .then((body) => { if (request === campaignRequest.current) { if (!Array.isArray(body?.data?.items)) throw new Error('Invalid campaign response'); setCampaigns(body.data.items); setCampaignsLoaded(true); } })
      .catch((err) => { if (request === campaignRequest.current) setCampaignsError(sectionLoadMessage(err, 'campaigns')); })
      .finally(() => { if (request === campaignRequest.current) setCampaignsLoading(false); });
  };

  useEffect(() => {
    if (activeSection === 'marketing' && user && dealerApprovalGranted && !dealerAccessRestricted && !campaignsLoaded) {
      loadCampaigns();
    }
  }, [activeSection, user, dealerApprovalGranted, dealerAccessRestricted, campaignsLoaded]);

  const handleCreateCampaign = async () => {
    if (campaignCreating.current || !dealerApprovalGranted || dealerAccessRestricted || newCampaignName.trim().length < 2 || newCampaignName.trim().length > 160) return;
    campaignCreating.current = true;
    setCampaignCreateError(null);
    setCreatingCampaign(true);
    try {
      await dealerApi.createCampaign({ name: newCampaignName.trim(), campaignType: 'promotion', budget: 0 });
      setNewCampaignName('');
      await loadCampaigns();
    } catch {
      setCampaignCreateError('Could not create this campaign. Please try again.');
    } finally {
      campaignCreating.current = false;
      setCreatingCampaign(false);
    }
  };

  // The command centre is role-aware on the server (each section only when the member's permissions already allow that data).
  // The legacy /dashboard needs the earnings permission, so a sales or lot agent used to get an error here; both are requested
  // and the overview works if EITHER succeeds. A failure of the command centre never blocks the rest of the overview.
  const fetchCommandCentre = async (days: number = period): Promise<{ data: CommandCentreData | null; failed: boolean }> => {
    try {
      const body = await dealerApi.getCommandCentre(days === 30 ? undefined : days);
      return body?.data ? { data: body.data as CommandCentreData, failed: false } : { data: null, failed: true };
    } catch (err) {
      return { data: null, failed: (err as { status?: number })?.status !== 403 };
    }
  };

  /** Shape the legacy overview needs, built from the command centre when the legacy endpoint is refused for this role. */
  const dashboardFromCommandCentre = (cc: CommandCentreData) => ({
    overview: {
      totalListings: cc.listings?.total,
      listingStatus: cc.listings ? { available: cc.listings.active, pending: cc.listings.pendingApproval, draft: cc.listings.draft, reserved: cc.listings.reserved, sold: cc.listings.sold, hidden: cc.listings.hidden } : undefined,
      totalViews: undefined,
      leads: cc.leads ? { total: cc.leads.totalLeads, ...((cc as any).pipeline || {}), new: cc.leads.newEnquiries } : undefined,
      revenue: { total: cc.financial?.releasedRevenue?.amount },
    },
    topPerformers: { vehicles: (cc as any).topPerformers || [] },
    recentActivity: (cc as any).recentActivity || [],
  });

  const loadDashboard = async () => {
    setLoading(true);
    setLoadError(null);
    setLoadErrorStatus(null);
    try {
      const [legacy, cc] = await Promise.all([
        dealerApi.getDealerDashboard().then((body: any) => ({ body, err: null as unknown }), (err: unknown) => ({ body: null, err })),
        fetchCommandCentre(),
      ]);
      setCommandCentre(cc.data);
      setCommandCentreFailed(cc.failed);
      if (legacy.err && !cc.data) throw legacy.err;
      // dealerPlatformApi resolves the response body: { success, data: <dashboard> }.
      if (!legacy.err && !legacy.body?.data && !cc.data) throw new Error('Dashboard response had no data');
      setDashboard(!legacy.err && legacy.body?.data ? legacy.body.data : dashboardFromCommandCentre(cc.data as CommandCentreData));
    } catch (err) {
      // Keep the failure visible instead of replacing unavailable data
      // with invented or stale business figures. A refusal (403) or an expired
      // session (401) is not a transient failure, so it gets its own message.
      const status = (err as { status?: number })?.status;
      setLoadErrorStatus(status === 403 || status === 401 ? status : null);
      setLoadError(status === 403 ? 'You do not have permission to view this dealership dashboard.' : status === 401 ? 'Your session has expired. Please sign in again.' : 'Could not load your dashboard. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // (Hooks stay above the signed-out early return so the hook order never changes when the user arrives after the first render.)
  // Each group opens and closes on its own. The group holding the active page is always opened when you navigate to it.
  const [closedGroups, setClosedGroups] = useState<string[]>(() => { try { const v = JSON.parse(window.localStorage.getItem('kayard.dealer.navClosed') || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; } });
  const toggleNavGroup = (id: string) => setClosedGroups((prev) => { const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]; try { window.localStorage.setItem('kayard.dealer.navClosed', JSON.stringify(next)); } catch { /* optional convenience */ } return next; });
  useEffect(() => {
    // An unresolved status (projection missing, dashboard still loading) must not bounce an approved dealer off a deep link or refresh.
    const statusStillResolving = dealerApprovalStatus === 'unavailable' && loading;
    if (!dealerApprovalGranted && !statusStillResolving && !PENDING_DEALER_ALLOWED_SECTIONS.has(activeSection)) {
      setActiveSectionState('overview');
      setListingFormState(null);
      writeDealerSectionToUrl('overview');
      return;
    }
    const g = visibleDealerNavGroups.find((x) => x.items.some((i) => i.id === activeSection));
    if (g) setClosedGroups((prev) => (prev.includes(g.id) ? prev.filter((x) => x !== g.id) : prev));
  }, [activeSection, dealerApprovalGranted, dealerApprovalStatus, loading, visibleDealerNavGroups]);
  // The homepage promotion opens the same existing inventory request form.
  // This is a navigation hint only; the existing verified-dealer and server-side
  // permission checks are still authoritative. Consume the hint only after mount.
  useEffect(() => {
    if (user?.role !== 'dealer' || !dealerApprovalGranted || dealerAccessBlocked || activeSection !== 'inventory' || listingForm || loading) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('mode') !== 'feature') return;
    const el = document.querySelector<HTMLDetailsElement>('[data-testid="vehicle-requests"]');
    if (!el) return;
    el.open = true;
    el.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    url.searchParams.delete('mode');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [user?.role, dealerApprovalGranted, dealerAccessBlocked, activeSection, listingForm, loading, listingsLoaded]);
  if (dealerApplicationRejected) {
    return (
      <div className="min-h-screen bg-[#F6FAF9] flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-[#F0D8B8] bg-white p-6 text-center shadow-sm">
          <Shield className="mx-auto mb-3 h-9 w-9 text-[#9A3412]" aria-hidden="true" />
          <h1 className="text-lg font-bold text-[#0A3340]">Dealer application needs attention</h1>
          <p className="mt-2 text-sm text-[#475569]">Your dealership is not approved for customer or publishing operations. Review the application status and any administrator feedback before resubmitting.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <a href="/dealer/onboarding" className="inline-flex min-h-10 items-center rounded-lg bg-[#0A3340] px-4 text-sm font-semibold text-white">Review application</a>
            <button type="button" onClick={retrySession} className="min-h-10 rounded-lg border border-[#D7E7E4] px-4 text-sm font-semibold text-[#0A3340]">Refresh status</button>
            <button type="button" onClick={() => { void handleDealerLogout(); }} className="min-h-10 rounded-lg border border-[#D7E7E4] px-4 text-sm font-semibold text-[#0A3340]">Sign out</button>
          </div>
          {logoutError && <p role="alert" className="mt-3 text-sm text-red-700">{logoutError}</p>}
        </div>
      </div>
    );
  }
  if (dealerAccessRestricted) {
    return (
      <div className="min-h-screen bg-[#F6FAF9] flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-2xl border border-[#D7E7E4] bg-white p-6 text-center shadow-sm">
          <Shield className="mx-auto mb-3 h-9 w-9 text-[#9A3412]" aria-hidden="true" />
          <h1 className="text-lg font-bold text-[#0A3340]">Dealership access is restricted</h1>
          <p className="mt-2 text-sm text-[#475569]">Your dealership cannot access business operations at the moment. Contact KAYARD.KE support if you believe this is a mistake.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={retrySession} className="min-h-10 rounded-lg border border-[#D7E7E4] px-4 text-sm font-semibold text-[#0A3340]">Refresh account status</button>
            <button type="button" onClick={() => { void handleDealerLogout(); }} className="min-h-10 rounded-lg bg-[#0A3340] px-4 text-sm font-semibold text-white">Sign out</button>
          </div>
          {logoutError && <p role="alert" className="mt-3 text-sm text-red-700">{logoutError}</p>}
        </div>
      </div>
    );
  }
  if (!user) {
    return (
      <div className="min-h-screen bg-[#F6FAF9] flex items-center justify-center">
        <div className="text-center">
          <p className="text-sm text-[#64748B] mb-4">Sign in to manage your dealership.</p>
          <button onClick={onOpenAuth} className="bg-[#0A3340] text-white text-xs font-bold rounded-lg px-5 py-2.5">
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const currentGroup = visibleDealerNavGroups.find((g) => g.items.some((i) => i.id === activeSection)) || visibleDealerNavGroups[0];
  const currentItem = currentGroup.items.find((i) => i.id === activeSection) || currentGroup.items[0];
  const leadBadge = dashboard?.overview?.leads?.new;
  const invBadge = commandCentre?.listings?.total;
  const auctionBadge = commandCentre?.auctions?.active;
  const accountState = user?.role === 'dealer' ? (dealerApprovalStatus === 'approved' && !dealerAccessRestricted ? 'Active' : dealerApprovalStatus === 'pending' ? 'In review' : null) : 'Active';
  const compact = sidebarCollapsed && !mobileNavOpen;

  return (
    <div ref={rootRef} className="dcc-shell min-h-screen bg-[var(--dcc-bg)] flex flex-col lg:flex-row lg:items-start">
      {/* Sidebar Navigation */}
      {/* Phone app bar: menu, where you are, notifications. Always reachable while scrolling. */}
      <div className="sticky top-0 z-40 flex items-center gap-2 border-b border-[#D7E7E4] bg-white/95 px-3 py-2 backdrop-blur lg:hidden" data-testid="dealer-mobile-bar">
        <button ref={menuButtonRef} type="button" aria-expanded={mobileNavOpen} aria-controls="dealer-workspace-sidebar" onClick={() => setMobileNavOpen(v => !v)} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-[#D7E7E4] bg-white px-3 text-sm font-semibold text-[#0A3340] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]"><Menu className="h-4 w-4" aria-hidden="true" /><span>{mobileNavOpen ? "Close dealer menu" : "Dealer menu"}</span></button>
        <p className="min-w-0 flex-1 truncate text-center text-sm font-bold text-[#0A3340]" aria-hidden="true">{currentItem.label}</p>
      </div>
      {mobileNavOpen && <button type="button" aria-label="Close dealer menu overlay" tabIndex={-1} onClick={() => setMobileNavOpen(false)} className="fixed inset-0 z-[1090] bg-[#071F2A]/55 lg:hidden" />}
      <aside ref={asideRef} id="dealer-workspace-sidebar" aria-label="Dealer workspace menu" data-testid="dealer-sidebar" className={`${mobileNavOpen ? "flex" : "hidden"} lg:flex fixed inset-y-0 left-0 z-[1100] w-[88%] max-w-sm flex-col overflow-y-auto overscroll-contain shadow-2xl lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:max-w-none lg:shadow-none ${compact ? 'lg:w-[4.75rem] lg:min-w-[4.75rem]' : 'lg:w-[248px] lg:min-w-[248px]'} bg-gradient-to-b from-[#062F3A] via-[#06323D] to-[#08434C] text-white`}>
        {/* One continuous panel: brand, identity, groups and account footer scroll together; nothing is pinned or overlaps. */}
        <div className={`shrink-0 border-b border-white/10 ${compact ? 'p-2' : 'px-4 pb-3 pt-3'}`}>
          <div className={`flex items-center ${compact ? 'flex-col gap-2' : 'justify-between gap-2'}`}>
            <div className={`min-w-0 ${compact ? '' : 'flex-1'}`}>
              {/* The brand mark is the white-wordmark variant, readable on the navy panel regardless of the site's light-theme logo setting. */}
              <img src="/branding/kayard-ke-logo-dark.png" alt="KAYARD.KE" className={`${compact ? 'h-8 w-8 object-cover object-right' : 'h-10 w-auto max-w-[175px]'} object-contain`} />
              <p className={`mt-0.5 text-[12px] font-medium text-white/85 ${compact ? 'hidden' : ''}`}>Dealer Operations Centre</p>
            </div>
            <button type="button" data-testid="dealer-sidebar-toggle" onClick={toggleSidebar} aria-pressed={sidebarCollapsed} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="hidden lg:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/20 text-white/80 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#12D6CB]">{sidebarCollapsed ? <ChevronRight className="h-4 w-4" aria-hidden="true" /> : <ChevronLeft className="h-4 w-4" aria-hidden="true" />}</button>
          </div>
        </div>

        <div className={`shrink-0 border-b border-white/10 ${compact ? 'hidden' : 'px-4 py-3'}`} data-testid="dealer-sidebar-identity">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white text-lg font-black text-[#062F3A]">{String(user?.businessName || user?.name || 'D').trim().charAt(0).toUpperCase()}</span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="break-words text-sm font-bold text-white">{user?.businessName || user?.name || 'Dealer account'}</p>
              {user?.businessName && user?.name && <p className="truncate text-[13px] text-white/75">{user.name}</p>}
              <p className="mt-0.5 flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-[.12em] text-[#12D6CB]">Dealer account{user?.role === 'dealer' && dealerApprovalStatus === 'approved' && !dealerAccessRestricted && <BadgeCheck className="h-3.5 w-3.5" aria-label="Verified" />}</p>
            </div>
          </div>
        </div>

        <div className={`shrink-0 ${compact ? 'px-2 pt-3' : 'px-4 pt-3'}`}><button type="button" aria-label="Add a vehicle" title="Add a vehicle" data-testid="dealer-sidebar-add-vehicle" onClick={() => { setMobileNavOpen(false); setActiveSection('inventory'); openListingForm({ mode: 'create' }); }} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#12D6CB] px-4 text-[15px] font-extrabold text-[#04282F] shadow-sm hover:bg-[#2BE3D8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"><Plus className="h-5 w-5" aria-hidden="true" />{compact ? <span className="sr-only">Add a vehicle</span> : 'Add a vehicle'}</button></div>

        <nav aria-label="Dealer workspace" className={`relative shrink-0 ${compact ? 'p-2' : 'px-4 py-3'}`}>
          {visibleDealerNavGroups.map((group, index) => (
            <div
              key={group.id}
              role="group"
              aria-labelledby={`dealer-nav-${group.id}`}
              className={`space-y-1 ${index > 0 ? 'mt-2 border-t border-white/10 pt-2' : ''}`}
            >
              {compact ? (
                <p id={`dealer-nav-${group.id}`} className="sr-only">{group.label}</p>
              ) : group.id === 'overview' ? (
                <p id={`dealer-nav-${group.id}`} className="sr-only">{group.label}</p>
              ) : (
                <button
                  type="button"
                  id={`dealer-nav-${group.id}`}
                  aria-expanded={!closedGroups.includes(group.id)}
                  aria-controls={`dealer-nav-items-${group.id}`}
                  data-testid={`nav-group-${group.id}`}
                  onClick={() => toggleNavGroup(group.id)}
                  className="flex w-full min-h-10 items-center justify-between rounded-md px-3 text-left text-[12px] font-extrabold uppercase tracking-[.14em] text-white/80 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#12D6CB]"
                >
                  <span>{group.label}</span>
                  <ChevronDown className={`h-4 w-4 transition-transform ${closedGroups.includes(group.id) ? '-rotate-90' : ''}`} aria-hidden="true" />
                </button>
              )}
              <div id={`dealer-nav-items-${group.id}`} hidden={!compact && group.id !== 'overview' && closedGroups.includes(group.id)} className="space-y-0.5">
              {group.items.map((item) => (
                <NavTab
                  key={item.id}
                  icon={item.icon}
                  label={item.label}
                  active={activeSection === item.id}
                  onClick={() => setActiveSection(item.id)}
                  badge={item.id === 'leads' ? leadBadge : item.id === 'inventory' ? (invBadge || undefined) : item.id === 'auctions' ? (auctionBadge || undefined) : undefined}
                  badgeLabel={item.id === 'leads' ? 'new' : item.id === 'inventory' ? 'vehicles' : 'live'}
                  collapsed={compact}
                />
              ))}
              </div>
            </div>
          ))}
        </nav>

        <div className={`mt-auto shrink-0 space-y-2 border-t border-white/10 pb-[max(1rem,env(safe-area-inset-bottom))] ${compact ? 'p-2' : 'px-5 pt-3'}`} data-testid="dealer-sidebar-footer">
          {/* Collapsed by default so the menu keeps its room; the status stays one tap away and Sign out is always reachable by scrolling the one panel. */}
          <details className={`group rounded-xl border border-white/20 bg-white/5 ${compact ? 'hidden' : ''}`} data-testid="dealer-account-status-toggle">
            <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 text-[15px] font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#12D6CB] [&::-webkit-details-marker]:hidden">
              <span>Account status</span>
              <span className="ml-auto inline-flex items-center gap-2">{accountState && <span className="rounded-full bg-[#0A9F78] px-2.5 py-0.5 text-xs font-bold text-white">{accountState}</span>}<ChevronDown aria-hidden="true" className="h-4 w-4 text-white/80 transition group-open:rotate-180" /></span>
            </summary>
            <div className="max-h-[40vh] overflow-y-auto rounded-b-xl bg-white p-1 text-[#0A3340]"><DealerAccountStatus /></div>
          </details>
          <button type="button" onClick={() => onNavigate?.('support')} className="inline-flex min-h-11 w-full items-center justify-start gap-3 rounded-lg px-3 text-[15px] font-semibold text-[#12D6CB] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" data-testid="dealer-help-support" title="Help & support"><HelpCircle className="h-5 w-5" aria-hidden="true" />{compact ? <span className="sr-only">Help &amp; support</span> : 'Help & support'}</button>
          {logoutError && <p role="alert" className="text-sm text-red-200">{logoutError}</p>}
          <button type="button" onClick={handleDealerLogout} title="Sign out" className="inline-flex min-h-11 w-full items-center justify-start gap-3 rounded-lg px-3 text-[15px] font-semibold text-white/90 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"><LogOut className="h-5 w-5" aria-hidden="true" />{compact ? <span className="sr-only">Sign out</span> : 'Sign out'}</button>
        </div>
      </aside>

      {/* Main Content: the page scrolls as one document beside the sticky sidebar. */}
      <div className="min-w-0 flex-1">
        {/* Top bar (desktop): search, help, notifications and who is signed in. Full width, sticky, flush with the top of the workspace. */}
        <div className="sticky top-0 z-30 hidden h-16 items-center gap-3 border-b border-[var(--dcc-border)] bg-white px-6 lg:flex xl:px-8" data-testid="dealer-topbar">
          <form role="search" aria-label="Search your vehicles" className="flex min-w-0 max-w-[640px] flex-1 items-center gap-2 rounded-xl border border-[var(--dcc-border)] bg-white px-3 focus-within:border-[var(--dcc-teal-2)]" onSubmit={(e) => { e.preventDefault(); setInvQuery(searchText); setInvStatus('all'); setActiveSection('inventory'); }}>
            <Search className="h-4 w-4 shrink-0 text-[#44566A]" aria-hidden="true" />
            <input ref={searchInputRef} type="search" value={searchText} onChange={(e) => setSearchText(e.target.value)} aria-label="Search your vehicles" aria-keyshortcuts="Control+K" placeholder="Search your vehicles by make, model, year or city" className="min-h-11 w-full min-w-0 bg-transparent text-sm text-[#0A3340] outline-none placeholder:text-[#5B6B7A]" />
            <kbd aria-hidden="true" className="hidden shrink-0 rounded-md border border-[var(--dcc-border)] bg-[#F1F5F8] px-1.5 py-0.5 text-[11px] font-semibold text-[#334155] xl:inline">Ctrl K</kbd>
          </form>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button type="button" aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'} data-testid="dealer-topbar-bell" onClick={() => { window.location.assign('/notifications'); }} className="dcc-focus relative flex h-11 w-11 items-center justify-center rounded-xl text-[#334155] hover:bg-[#F1F5F8]"><Bell className="h-5 w-5" aria-hidden="true" />{unreadCount > 0 && <span aria-hidden="true" className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-[#E5484D] px-1 text-center text-[11px] font-bold leading-[18px] text-white">{unreadCount > 99 ? '99+' : unreadCount}</span>}</button>
            <button type="button" aria-label="Help and support" title="Help & support" data-testid="dealer-topbar-help" onClick={() => onNavigate?.('support')} className="dcc-focus flex h-11 w-11 items-center justify-center rounded-xl text-[#334155] hover:bg-[#F1F5F8]"><HelpCircle className="h-5 w-5" aria-hidden="true" /></button>
            <details className="relative" data-testid="dealer-identity">
              <summary className="dcc-focus flex min-h-11 cursor-pointer list-none items-center gap-3 rounded-xl border-l border-[var(--dcc-border)] py-1 pl-4 pr-2 [&::-webkit-details-marker]:hidden" aria-label="Account menu">
                <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-[#062F3A] text-sm font-black text-white">{String(user?.name || user?.businessName || 'D').trim().charAt(0).toUpperCase()}</span>
                <span className="min-w-0 text-left leading-tight"><span className="block max-w-[10rem] truncate text-sm font-bold text-[#0A3340]">{user?.name || user?.businessName || 'Dealer account'}</span><span className="block text-xs text-[#44566A]">Dealer Account</span></span>
                <ChevronDown className="h-4 w-4 text-[#44566A]" aria-hidden="true" />
              </summary>
              <div role="menu" className="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-[var(--dcc-border)] bg-white p-1 shadow-lg">
                <button type="button" role="menuitem" onClick={() => setActiveSection('settings')} className="dcc-focus block min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-[#F1F5F8]">Business profile &amp; settings</button>
                <button type="button" role="menuitem" onClick={() => setActiveSection('team')} className="dcc-focus block min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-[#F1F5F8]">Team &amp; Permissions</button>
                <button type="button" role="menuitem" onClick={handleDealerLogout} className="dcc-focus block min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-[#F1F5F8]">Sign out</button>
              </div>
            </details>
          </div>
        </div>
        <div className="dcc-workspace-content p-3 sm:px-6 sm:py-5 lg:px-6 lg:py-4 xl:px-8" data-dealer-section={activeSection}>
      {dealerApprovalUnavailable && (
        <div role="alert" className="mb-4 rounded-xl border border-[#E7C98A] bg-[#FFF8E8] px-4 py-3 text-sm text-[#694B12]">
          <strong>We could not confirm your dealer approval status.</strong> Business operations remain safely locked until the approval record can be verified. Your application and listings have not been changed. Please refresh approval status or contact KAYARD.KE support if this continues.
          <button type="button" onClick={retrySession} className="ml-2 inline-flex min-h-9 items-center rounded-lg border border-[#D6B66F] bg-white px-3 text-xs font-bold">Retry verification</button>
        </div>
      )}
      {dealerApprovalPending && (
        <div role="status" className="mb-4 rounded-xl border border-[#D7E7E4] bg-[#EAF7F4] px-4 py-3 text-sm text-[#0A3340]">
          <strong>{user?.dealerVerificationStatus === 'not_submitted' ? 'Complete your dealer application.' : 'Business verification is in progress.'}</strong>
          <p className="mb-0 mt-1 text-xs text-[#315B63]">
            You can add and edit vehicles now: they are saved as private drafts that only you can see. Publishing opens once KAYARD.KE approves your business, and approval never publishes a draft by itself. Customer enquiries, auctions, payouts and other business operations unlock after approval.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <a href="/dealer/onboarding" className="inline-flex min-h-9 items-center rounded-lg bg-white px-3 text-xs font-bold text-[#0A3340] border border-[#9BCFC5]">{user?.dealerVerificationStatus === 'not_submitted' ? 'Complete application' : 'View application status'}</a>
            <button type="button" onClick={retrySession} className="inline-flex min-h-9 items-center rounded-lg border border-[#9BCFC5] bg-white px-3 text-xs font-bold text-[#0A3340] hover:bg-[#F6FAF9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87]">
              Refresh approval status
            </button>
          </div>
        </div>
      )}

          {/* Header */}
          <div className="dcc-page-heading relative mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div className="min-w-0 pr-12 sm:pr-0">
              <nav aria-label="Breadcrumb" className="mb-0.5 flex flex-wrap items-center gap-1 text-xs text-[#44566A]">
                {activeSection === 'overview' ? (
                  <span aria-current="page" className="text-[11px] font-extrabold uppercase tracking-[.14em] text-[#087E7B]">Dealer Hub</span>
                ) : (
                  <>
                    <button type="button" onClick={() => setActiveSection('overview')} className="inline-flex min-h-6 items-center gap-1 font-medium text-[#176B87] hover:text-[#12576D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87]">
                      <ChevronLeft className="w-3 h-3" aria-hidden="true" />Dealer Hub
                    </button>
                    <ChevronRight className="w-3 h-3" aria-hidden="true" />
                    <span>{currentGroup.label}</span>
                    <ChevronRight className="w-3 h-3" aria-hidden="true" />
                    <span aria-current="page" className="font-medium text-[#0A3340]">{currentItem.label}</span>
                  </>
                )}
              </nav>
              <h2 className="text-2xl font-extrabold leading-tight text-[#0A3340] sm:text-[28px]">{currentItem.title}</h2>
              <p className="text-sm text-[#44566A] sm:text-[15px]">{activeSection === 'overview' ? `Welcome back, ${user?.name || 'dealer'} — ${dealerApprovalGranted ? 'manage your business.' : 'complete onboarding and prepare private vehicle drafts while your application is reviewed.'}` : currentItem.description}</p>
              {activeSection === 'overview' && ((user?.role === 'dealer' && dealerApprovalGranted) || user?.city || user?.location) && (
                <p className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#475569]" data-testid="dealer-header-meta">
                  {user?.role === 'dealer' && dealerApprovalGranted && <span className="inline-flex items-center gap-1 rounded-full bg-[#DDF5F1] px-2.5 py-1 font-bold text-[#0E6F68]" data-testid="dealer-verified-chip"><BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />Verified Dealer</span>}
                  {(user?.city || user?.location) && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden="true" />{user?.city || user?.location}</span>}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {activeSection === 'overview' && (
                <>
                  <span className="hidden items-center gap-1.5 whitespace-nowrap text-sm font-medium text-[#334155] md:inline-flex" data-testid="dealer-header-date"><Calendar className="h-4 w-4" aria-hidden="true" />{new Date().toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  <span aria-hidden="true" className="hidden h-6 w-px bg-[var(--dcc-border)] md:block" />
                  <label className="sr-only" htmlFor="dealer-period">Reporting period</label>
                  <select id="dealer-period" data-testid="dealer-period" value={period} onChange={(e) => setPeriod(Number(e.target.value) as PeriodDays)} className="dcc-focus min-h-11 rounded-xl border border-[var(--dcc-border)] bg-white px-3 text-sm font-semibold text-[var(--dcc-ink)]">
                    {PERIOD_OPTIONS.map((o) => <option key={o.days} value={o.days}>{o.label}</option>)}
                  </select>
                </>
              )}
              <div className={`${activeSection === 'overview' ? 'hidden max-md:inline-flex sm:max-md:inline-flex' : 'inline-flex'} items-center rounded-xl border border-[var(--dcc-border)] bg-white p-1`} aria-label="Page history">
                <button type="button" aria-label="Go to previous page" title="Previous page" onClick={() => { if (window.history.length > 1) window.history.back(); else setActiveSection('overview'); }} className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg p-2 text-[#176B87] hover:bg-[#EEF7F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]"><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
                <button type="button" aria-label="Go to next page" title="Next page" onClick={() => window.history.forward()} className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg p-2 text-[#176B87] hover:bg-[#EEF7F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]"><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
              </div>
              {activeSection !== 'overview' && (
                <button type="button" data-testid="dealer-section-back" onClick={() => setActiveSection('overview')} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--dcc-border)] bg-white px-3 text-sm font-semibold text-[#176B87] hover:bg-[#EEF7F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]"><ChevronLeft className="h-4 w-4" aria-hidden="true" />Back to overview</button>
              )}
              <button type="button" data-testid="dealer-header-sign-out" onClick={handleDealerLogout} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--dcc-border)] bg-white px-3 text-sm font-semibold text-[#334155] hover:bg-[#F1F5F8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87] lg:hidden"><LogOut className="h-4 w-4" aria-hidden="true" />Sign out</button>
              <button type="button" aria-label="Notifications" data-testid="dealer-header-bell" className="lg:hidden absolute right-0 top-0 flex h-11 w-11 items-center justify-center sm:static rounded-xl border border-[var(--dcc-border)] bg-white hover:bg-[#F6FAF9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87]" onClick={() => { window.location.assign('/notifications'); }}>
                <Bell className="w-5 h-5 text-[#44566A]" aria-hidden="true" />
              </button>
              {activeSection !== 'inventory' && activeSection !== 'overview' && (
                <button type="button" onClick={() => setActiveSection('inventory')} className="hidden min-h-11 items-center justify-center gap-2 rounded-xl bg-[#176B87] px-4 py-2 font-medium text-white hover:bg-[#12576D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87] sm:flex">
                  <Car className="w-5 h-5" aria-hidden="true" />
                  Manage Inventory
                </button>
              )}
            </div>
          </div>

          {loadError && activeSection === 'overview' && (
            <div role="alert" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-[#FDA29B] bg-[#FEF3F2] p-4 text-sm text-[#7A271A]">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="flex-1"><span>{loadError}</span>{loadErrorStatus === null ? ' The other sections of your Dealer Hub still work.' : loadErrorStatus === 403 ? ' Ask the dealership owner to grant you access; trying again will not change this.' : ''}</span>
              {loadErrorStatus !== 403 && loadErrorStatus !== 401 && <button type="button" onClick={loadDashboard} className="bg-[#0A3340] text-white text-xs font-bold rounded-lg px-4 py-2">Try Again</button>}
            </div>
          )}

          {activeSection === 'overview' && (() => {
            const ov = dashboard?.overview;
            const leadsOv = ov?.leads;
            const dataReady = !loading && !!dashboard;
            const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
            const totalLeads = num(leadsOv?.total);
            const newLeads = num(leadsOv?.new);
            const sold = num(leadsOv?.sold);
            const st = ov?.listingStatus;
            const listingCaption = st ? [st.available != null ? `${st.available} live` : null, st.pending ? `${st.pending} on hold` : null, st.draft ? `${st.draft} draft` : null].filter(Boolean).join(' · ') : undefined;
            // Conversion is shown only when it can be calculated from real counts (at least one lead, and a real "sold" count).
            const conversion = totalLeads && totalLeads > 0 && sold != null ? Math.round((sold / totalLeads) * 100) : null;
            // A role that cannot read earnings/views is not shown a permanent "—" for them (the command centre already omits what that role may not see).
            const showViews = !(commandCentre && !loading && ov?.totalViews == null);
            const showRevenue = !commandCentre || !!commandCentre.financial || ov?.revenue?.total != null;
            const stages: Array<[string, string, string]> = [
              ['New', 'new', '#13B8A6'], ['Contacted', 'contacted', '#176B87'], ['Negotiating', 'negotiating', '#0A3340'],
              ['Inspection booked', 'inspectionBooked', '#5AAFA4'], ['Reserved', 'reserved', '#0E4655'],
            ];
            const activity = Array.isArray(dashboard?.recentActivity) ? dashboard.recentActivity : [];
            const performers = Array.isArray(dashboard?.topPerformers?.vehicles) ? dashboard.topPerformers.vehicles.map((vehicle) => {
              const listing = myListings.find((car) => String(car.id || car._id) === String(vehicle.id));
              return listing ? { ...vehicle, title: vehicleDisplayName(listing) } : vehicle;
            }) : [];
            return (
            <div data-testid="dealer-overview">
              <DealerOverview
                data={commandCentre as any} loading={loading || periodLoading} days={period}
                verification={user?.role === 'dealer' ? (dealerApprovalStatus === 'approved' && !dealerAccessRestricted ? 'approved' : dealerApprovalStatus === 'pending' ? 'review' : 'unknown') : 'unknown'}
                onOpen={(section) => setActiveSection(section)} canUseApprovedActions={dealerApprovalGranted && !dealerAccessBlocked} onInventoryFilter={(status, performance = 'all') => { setInvQuery(''); setInvStatus(status); setInvPerformance(performance); setInventoryPage(1); setSelectedIds([]); setActiveSection('inventory'); }} onRequestFeature={openFeaturingRequest} onAdd={() => openListingForm({ mode: 'create' })} onEdit={(id) => openListingForm({ mode: 'edit', id })}
                listings={myListings as any} listingsState={listingsError ? 'error' : listingsLoaded ? 'ready' : 'loading'} onRetryListings={() => setListingsRetry((n) => n + 1)}
                leads={leads as any} leadsState={leadsError ? 'error' : leadsLoaded ? 'ready' : 'loading'} onRetryLeads={loadLeads}
                onTab={() => { /* the tab choice is local to the table */ }}
              />
              <div className="mt-4" />
              <CommandCentrePanel hideAttention hideBusiness data={commandCentre} loading={loading} unavailable={commandCentreFailed} onOpen={(section) => setActiveSection(section)} onRetry={loadDashboard} />
              {/* Business summary: real figures only. "—" = unavailable, 0 = a genuine zero, skeleton = still loading. */}
              <div className="dcc-summary-grid mb-5 grid grid-cols-2 gap-3 sm:mb-6 sm:gap-4 xl:grid-cols-4">
                {showViews && (
                <StatCard title="Total Views" loading={loading} value={ov?.totalViews == null ? '—' : Number(ov.totalViews).toLocaleString('en-KE')} caption="All time, across your listings" icon={Eye} />
                )}
                {showRevenue && (
                <StatCard title="Revenue (released escrow, all time)" loading={loading} value={(commandCentre?.financial?.releasedRevenue?.amount ?? ov?.revenue?.total) == null ? '—' : `Ksh ${Number(commandCentre?.financial?.releasedRevenue?.amount ?? ov?.revenue?.total).toLocaleString('en-KE')}`} icon={DollarSign} />
                )}
              </div>

              <div className="mb-5 grid grid-cols-1 gap-4 sm:mb-6 sm:gap-6 xl:grid-cols-3">
                {/* Lead pipeline */}
                <section aria-labelledby="dealer-pipeline-title" className="rounded-xl border border-[#D7E7E4] bg-white p-4 sm:p-5 xl:col-span-2">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 id="dealer-pipeline-title" className="font-bold text-[#0A3340]">Lead pipeline</h3>
                    <button type="button" onClick={() => setActiveSection('pipeline')} className="min-h-[44px] px-2 text-sm font-semibold text-[#176B87] hover:text-[#12576D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]">Open pipeline</button>
                  </div>
                  {loadError && !dashboard ? (
                    <p className="rounded-lg bg-[#F6FAF9] p-4 text-sm text-[#475569]">Pipeline figures are unavailable right now. Use “Try Again” above.</p>
                  ) : dataReady && totalLeads === 0 ? (
                    <div className="rounded-lg bg-[#F6FAF9] p-4 text-sm text-[#475569]" data-testid="pipeline-empty">
                      <p className="font-semibold text-[#12576D]">No enquiries yet</p>
                      <p className="mt-1">When buyers contact you about a vehicle, each lead appears here by stage. Complete, well-photographed listings attract more enquiries.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-2.5 min-[460px]:grid-cols-2 lg:grid-cols-3">
                      {stages.map(([label, key, color]) => <PipelineStage key={key} stage={label} color={color} loading={loading} count={num((leadsOv as any)?.[key]) ?? '—'} onOpen={() => setActiveSection('pipeline')} />)}
                    </div>
                  )}
                  {dataReady && totalLeads != null && totalLeads > 0 && (
                    <dl className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-[#F6FAF9] p-3.5 min-[460px]:grid-cols-2" data-testid="pipeline-outcomes">
                      <div><dt className="text-xs text-[#64748B]">Sold from enquiries</dt><dd className="text-xl font-bold text-[#0A3340]">{sold ?? '—'} <span className="text-sm font-medium text-[#475569]">of {totalLeads}{conversion != null ? ` · ${conversion}%` : ''}</span></dd></div>
                      <div><dt className="text-xs text-[#64748B]">Closed without a sale</dt><dd className="text-xl font-bold text-[#0A3340]">{num((leadsOv as any)?.lost) ?? '—'}</dd></div>
                    </dl>
                  )}
                </section>

                {/* Recent activity */}
                <section aria-labelledby="dealer-activity-title" className="rounded-xl border border-[#D7E7E4] bg-white p-4 sm:p-5">
                  <h3 id="dealer-activity-title" className="mb-2 font-bold text-[#0A3340]">Activity timeline</h3>
                  {loading ? (
                    <div className="space-y-3" role="status" aria-label="Loading recent activity">{[0, 1, 2].map((i) => <div key={i} className="h-9 animate-pulse rounded-md bg-[#E1EDEB]" />)}</div>
                  ) : activity.length ? (
                    <div>{activity.slice(0, 6).map((a: any, i: number) => <ActivityItem key={a.id || i} message={a.message} time={a.time} icon={a.type === 'view' ? Eye : a.type === 'sale' ? CheckCircle2 : a.type === 'listing' ? Car : MessageSquare} onOpen={() => setActiveSection('leads')} />)}</div>
                  ) : (
                    <p className="rounded-lg bg-[#F6FAF9] px-3 py-3 text-sm text-[#475569]" data-testid="activity-empty">{loadError ? 'Activity is unavailable right now.' : 'No activity yet. New enquiries and lead updates will appear here.'}</p>
                  )}
                </section>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-3">
                {/* Inventory performance */}
                <section aria-labelledby="dealer-performance-title" className="rounded-xl border border-[#D7E7E4] bg-white p-4 sm:p-5 xl:col-span-2">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 id="dealer-performance-title" className="font-bold text-[#0A3340]">Inventory performance</h3>
                    <button type="button" onClick={() => setActiveSection('inventory')} className="min-h-[44px] px-2 text-sm font-semibold text-[#176B87] hover:text-[#12576D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]">View inventory</button>
                  </div>
                  {loading ? (
                    <div className="space-y-2.5" role="status" aria-label="Loading inventory performance">{[0, 1].map((i) => <div key={i} className="h-[92px] animate-pulse rounded-xl bg-[#E1EDEB]" />)}</div>
                  ) : performers.length ? (
                    <div className="space-y-2.5">{performers.map((vehicle: any, i: number) => <TopVehicle key={vehicle.id} vehicle={vehicle} rank={i + 1} onOpen={() => setActiveSection('inventory')} />)}</div>
                  ) : (
                    <div className="rounded-lg bg-[#F6FAF9] p-4 text-sm text-[#475569]" data-testid="performance-empty">
                      <p className="font-semibold text-[#12576D]">{loadError ? 'Inventory performance is unavailable right now.' : 'No listings to rank yet'}</p>
                      {!loadError && <p className="mt-1">Add your first vehicle and its views and enquiries will be ranked here.</p>}
                    </div>
                  )}
                </section>

              </div>
            </div>
            );
          })()}

          {activeSection === 'inventory' && (
            <div className="dcc-operation-panel bg-white rounded-xl border border-[#D7E7E4] p-3 sm:p-6">
              {listingForm ? null : (
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-6">
                  <div><h3 className="text-lg font-bold text-[#0A3340] sm:text-xl">Inventory Centre</h3><p className="mt-1 text-sm text-[#475569]">Manage listings and review recorded customer engagement in one place.</p></div>
                  <button type="button" onClick={() => openListingForm({ mode: 'create' })} className="whitespace-nowrap px-4 py-2.5 bg-[#176B87] text-white font-medium rounded-xl hover:bg-[#12576D] flex items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]">
                    <Plus className="w-4 h-4" aria-hidden="true" /> Add vehicle
                  </button>
                </div>
              )}
              {listingNotice && !listingForm && (
                <p role="status" className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">{listingNotice}</p>
              )}
              {/* Fixed: this entire section previously never fetched
                  anything - every stat below and all 4 listed
                  vehicles were hardcoded directly in the JSX (the
                  same "Toyota Land Cruiser 300 GX-R" invented model
                  found earlier in this same file's now-fixed backend
                  call), identical for every dealer regardless of
                  what's actually in the database. Real counts and
                  real listings below, computed from this dealer's own
                  real inventory (getMyListings). The "Filter" button
                  had no onClick handler at all - removed rather than
                  left as dead UI, since no real filtering logic
                  exists here to wire it to. */}
              {listingForm && (listingForm.mode === 'create' || (!listingsLoading && !listingsError && listingsLoaded)) ? (
                listingForm.mode === 'edit' && !myListings.find((c) => String(c.id || c._id) === listingForm.id) ? (
                  <div className="text-center py-12">
                    <p className="text-sm text-[#64748B] mb-3">This listing was not found in your inventory.</p>
                    <button type="button" onClick={() => openListingForm(null)} className="text-xs font-bold text-[#176B87]">Back to inventory</button>
                  </div>
                ) : (
                  <DealerListingForm
                    key={`${listingForm.mode}-${listingForm.id || 'new'}`}
                    mode={listingForm.mode}
                    car={listingForm.mode === 'edit' ? myListings.find((c) => String(c.id || c._id) === listingForm.id) : null}
                    draftOnly={user?.role === 'dealer' && !dealerApprovalGranted}
                    onPhotosChanged={() => { photosChangedRef.current = true; }}
                    onCancel={() => { if (photosChangedRef.current) { photosChangedRef.current = false; setListingsLoaded(false); } openListingForm(null); }}
                    onSaved={(saved) => {
                      photosChangedRef.current = false;
                      setListingsLoaded(false);
                      setListingNotice(listingForm.mode === 'create' ? (saved?.status === 'draft' ? 'Vehicle submitted as a private draft. Only you can see it; it appears in your inventory and can be published once your business is approved.' : 'Vehicle submitted. It now appears in your inventory.') : 'Changes saved.');
                      setListingFormState(null);
                      writeListingFormToUrl(null);
                    }}
                  />
                )
              ) : listingsLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 text-[#176B87] animate-spin" />
                </div>
              ) : listingsError ? (
                <div className="text-center py-12">
                  <p className="text-sm text-[#64748B] mb-3">{listingsError}</p>
                  <button onClick={() => setListingsRetry((attempt) => attempt + 1)} className="text-xs font-bold text-[#176B87]">Try Again</button>
                </div>
              ) : (
                <>
                  <div className="dcc-summary-grid mb-5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-6">
                    <div className="p-3 bg-emerald-50 rounded-xl text-center">
                      <p className="text-2xl font-bold text-emerald-700">{myListings.filter((l) => ['available', 'active', 'published'].includes(l.status)).length}</p>
                      <p className="text-xs text-emerald-800">Published</p>
                    </div>
                    <div className="p-3 bg-teal-50 rounded-xl text-center">
                      <p className="text-2xl font-bold text-teal-700">{myListings.filter((l) => l.status === 'pending').length}</p>
                      <p className="text-xs text-teal-800">On hold</p>
                    </div>
                    <div className="p-3 bg-[#F3FAF9] rounded-xl text-center">
                      <p className="text-2xl font-bold text-[#176B87]">{myListings.filter((l) => l.status === 'draft').length}</p>
                      <p className="text-xs text-[#176B87]">Draft</p>
                    </div>
                    <div className="p-3 bg-[#F3FAF9] rounded-xl text-center" data-testid="tile-paused">
                      <p className="text-2xl font-bold text-[#176B87]">{myListings.filter((l) => l.status === 'hidden' || l.status === 'paused').length}</p>
                      <p className="text-xs text-[#176B87]">Paused</p>
                    </div>
                    <div className="p-3 bg-[#F3FAF9] rounded-xl text-center">
                      <p className="text-2xl font-bold text-[#176B87]">{myListings.filter((l) => l.status === 'reserved').length}</p>
                      <p className="text-xs text-[#176B87]">Reserved</p>
                    </div>
                    <div className="p-3 bg-[#EEF7F5] rounded-xl text-center">
                      <p className="text-2xl font-bold text-[#64748B]">{myListings.filter((l) => l.status === 'sold').length}</p>
                      <p className="text-xs text-[#475569]">Sold</p>
                    </div>
                  </div>
                  {myListings.length > 0 && (
                    <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Published inventory visibility">
                      {([['all', 'Published', activeListings.filter(l => ['available','active','published'].includes(l.status)).length], ['viewed', 'Viewed', activeListings.filter(l => ['available','active','published'].includes(l.status) && (recordedViews(l) ?? 0) > 0).length], ['unviewed', 'No recorded views', activeListings.filter(l => ['available','active','published'].includes(l.status) && recordedViews(l) === 0).length], ['unknown', 'Views unavailable', activeListings.filter(l => ['available','active','published'].includes(l.status) && recordedViews(l) === null).length]] as const).map(([id,label,count]) => (
                        <button key={id} type="button" aria-pressed={invStatus === 'published' && invPerformance === id} onClick={() => { setInvStatus('published'); setInvPerformance(id); }} className="min-w-0 rounded-xl border border-[#D7E7E4] bg-[#F6FAF9] p-3 text-left text-[#0A3340] aria-pressed:border-[#176B87] aria-pressed:bg-[#DDF4F0]"><span className="block text-xl font-bold tabular-nums">{count}</span><span className="text-xs">{label}</span></button>
                      ))}
                    </div>
                  )}
                  {myListings.length > 0 && (
                    <div className="mb-4 grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap" data-testid="inventory-controls">
                      <input type="search" value={invQuery} onChange={(e) => setInvQuery(e.target.value)} placeholder="Search vehicle or stock number…" aria-label="Search your inventory" className="col-span-2 min-h-11 flex-1 sm:min-w-[180px] px-3 py-2 text-base sm:text-sm border border-[#B9D3CF] rounded-lg" />
                      <select value={invStatus} onChange={(e) => { setInvStatus(e.target.value); setInvPerformance('all'); }} aria-label="Filter by status" className="min-h-11 px-3 py-2 text-sm border border-[#B9D3CF] rounded-lg bg-white">
                        <option value="all">All statuses</option>
                        <option value="published">Published</option>
                        <option value="hidden">Paused</option>
                        <option value="pending">On hold</option>
                        <option value="draft">Draft</option>
                        <option value="reserved">Reserved</option>
                        <option value="sold">Sold</option>
                      </select>
                      <select value={invPerformance} onChange={(e) => setInvPerformance(e.target.value)} aria-label="Filter by recorded views" className="min-h-11 min-w-0 px-3 py-2 text-sm border border-[#B9D3CF] rounded-lg bg-white">
                        <option value="all">All performance</option><option value="viewed">Viewed</option><option value="unviewed">No recorded views</option><option value="unknown">Views unavailable</option>
                      </select>
                      <select value={invSort} onChange={(e) => setInvSort(e.target.value as typeof invSort)} aria-label="Sort inventory" className="min-h-11 px-3 py-2 text-sm border border-[#B9D3CF] rounded-lg bg-white">
                        <option value="newest">Newest first</option>
                        <option value="price_desc">Price: high to low</option>
                        <option value="price_asc">Price: low to high</option>
                        <option value="views">Most viewed</option>
                      </select>
                      <p className="col-span-2 text-xs text-[#475569] sm:ml-auto" data-testid="inventory-count">Showing {visibleListings.length ? (currentInventoryPage - 1) * inventoryPageSize + 1 : 0}–{Math.min(currentInventoryPage * inventoryPageSize, visibleListings.length)} of {visibleListings.length} matching · {invStatus === 'sold' ? soldListings.length : activeListings.length} {invStatus === 'sold' ? 'sold' : 'non-sold'}</p>
                    </div>
                  )}
                  {bulkReport && (
                    <div role="status" data-testid="bulk-report" className={`mb-3 rounded-lg border p-3 text-sm ${bulkReport.tone === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : bulkReport.tone === 'warn' ? 'border-[#FEDF89] bg-[#FFFAEB] text-[#7A2E0E]' : 'border-[#FDA29B] bg-[#FEF3F2] text-[#7A271A]'}`}>
                      <p className="font-semibold">{bulkReport.text}</p>
                      {bulkReport.failed.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs">{bulkReport.failed.map((f) => <li key={f.id}>{f.message}</li>)}</ul>}
                      <button type="button" onClick={() => setBulkReport(null)} className="mt-2 text-xs font-bold underline">Dismiss</button>
                    </div>
                  )}
                  {pageListings.some(isBulkEligible) && (
                    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#D7E7E4] bg-[#F7FBFA] px-3 py-2" data-testid="bulk-toolbar">
                      <label className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[#0A3340]">
                        <input type="checkbox" data-testid="bulk-select-all" aria-label="Select all eligible vehicles on this page"
                          checked={pageListings.filter(isBulkEligible).length > 0 && pageListings.filter(isBulkEligible).every((c) => selectedIds.includes(String(c.id || c._id)))}
                          onChange={(e) => setSelectedIds(e.target.checked ? pageListings.filter(isBulkEligible).map((c) => String(c.id || c._id)) : [])} className="h-4 w-4" />
                        Select all
                      </label>
                      <span className="text-xs text-[#475569]" aria-live="polite" data-testid="bulk-count">{selectedIds.length} selected</span>
                      {selectedIds.length > 0 && (
                        <>
                          <button type="button" onClick={() => setSelectedIds([])} className="min-h-10 rounded-lg border border-[#B9D3CF] px-3 text-xs font-bold text-[#0A3340]">Clear selection</button>
                          <button type="button" disabled={bulkBusy} onClick={() => runBulk('pause')} data-testid="bulk-pause" className="min-h-10 rounded-lg border border-[#B9D3CF] px-3 text-xs font-bold text-[#0A3340] disabled:opacity-60">Pause selected</button>
                          <button type="button" disabled={bulkBusy} onClick={() => runBulk('publish')} data-testid="bulk-publish" className="min-h-10 rounded-lg bg-[#176B87] px-3 text-xs font-bold text-white disabled:opacity-60">Make active</button>
                          <button type="button" disabled={bulkBusy} onClick={() => setBulkConfirm(true)} data-testid="bulk-delete" className="min-h-10 rounded-lg border border-[#B9D3CF] px-3 text-xs font-bold text-[#B42318] disabled:opacity-60">Remove selected</button>
                        </>
                      )}
                      {bulkConfirm && (
                        <div role="alertdialog" aria-label="Confirm removing selected vehicles" className="basis-full rounded-lg border border-[#FDA29B] bg-[#FEF3F2] p-3 text-sm text-[#7A271A]">
                          <p>Remove {selectedIds.length} selected vehicle{selectedIds.length === 1 ? '' : 's'} from your inventory? They will no longer appear to buyers. Only vehicles you are allowed to remove will be changed.</p>
                          <div className="mt-2 flex gap-2">
                            <button type="button" autoFocus disabled={bulkBusy} onClick={() => runBulk('delete')} aria-busy={bulkBusy} data-testid="bulk-delete-confirm" className="min-h-10 rounded-lg bg-[#B42318] px-3 text-xs font-bold text-white disabled:opacity-60">{bulkBusy ? 'Removing…' : 'Yes, remove'}</button>
                            <button type="button" disabled={bulkBusy} onClick={() => setBulkConfirm(false)} className="min-h-10 rounded-lg border border-[#B9D3CF] px-3 text-xs font-bold">Cancel</button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="space-y-3">
                    {myListings.length === 0 ? (
                      <div className="text-center py-10">
                        <p className="text-sm text-[#64748B] mb-3">You haven't listed any vehicles yet.</p>
                        <button type="button" onClick={() => openListingForm({ mode: 'create' })} className="px-4 py-2 bg-[#176B87] text-white text-sm font-medium rounded-xl hover:bg-[#12576D]">Add your first vehicle</button>
                      </div>
                    ) : visibleListings.length === 0 ? (
                      <p className="text-sm text-[#64748B] text-center py-8" data-testid="inventory-no-match">{activeListings.length === 0 && invStatus !== 'sold' ? 'No active vehicles. Add a vehicle or open the Sold list below.' : 'No vehicles match your search or filter.'}</p>
                    ) : pageListings.map((car, rowIdx) => {
                      const image = car.images?.[0]?.thumb || car.images?.[0]?.url;
                      const carId = String(car.id || car._id);
                      const label = vehicleDisplayName(car);
                      const updatedRaw = car.updatedAt || car.updated_at;
                      const updated = updatedRaw && !Number.isNaN(Date.parse(String(updatedRaw))) ? new Date(String(updatedRaw)).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : null;
                      const bids = Number(car.bidsCount ?? car.bids_count ?? 0);
                      const aStatus = String(car.auctionStatus ?? car.auction_status ?? '');
                      const isAuctionListing = Boolean(car.isAuction || car.hasAuction || car.has_auction || (aStatus && aStatus !== 'none' && aStatus !== 'draft') || bids > 0);
                      const isSoldListing = car.status === 'sold';
                      const statusText = dealerStatusLabel(car.status);
                      const canPause = ['available', 'active', 'published'].includes(car.status) && !isAuctionListing;
                      const dealerMayPublish = dealerApprovalGranted && !dealerAccessBlocked; // Slice 3: a dealer still pending approval keeps private drafts; publishing opens after approval (the server enforces it too)
                      const canPublish = ['hidden', 'paused', 'draft'].includes(car.status) && !isAuctionListing && dealerMayPublish;
                      const draftAwaitingApproval = car.status === 'draft' && !dealerMayPublish;
                      const visBusy = visibilityBusyId === carId;
                      const confirming = deleteTargetId === carId;
                      const photoCount = Array.isArray(car.images) ? car.images.length : 0;
                      const mileageNum = Number(car.mileage);
                      const detailLine = [
                        car.year ? String(car.year) : '',
                        Number.isFinite(mileageNum) && mileageNum > 0 ? `${mileageNum.toLocaleString('en-KE')} km` : '',
                        car.city || car.location_city || '',
                      ].filter(Boolean).join(' · ');
                      return (
                        <div key={car.id} data-testid="inventory-row" className="dcc-stock-row rounded-xl border border-[#D7E7E4] bg-white p-2 sm:p-3">
                          <div className="dcc-inventory-layout">
                            {isBulkEligible(car) && <input type="checkbox" data-testid="bulk-row-select" aria-label={`Select ${label}`} checked={selectedIds.includes(carId)} onChange={(e) => setSelectedIds((prev) => (e.target.checked ? [...prev, carId] : prev.filter((x) => x !== carId)))} className="h-4 w-4 shrink-0 self-start sm:self-center" />}
                            <span className="hidden sm:inline min-w-9 text-center text-sm font-bold text-[#475569] shrink-0" aria-label={car.listingNumber != null ? `Listing number ${car.listingNumber}` : 'Listing number not assigned'} data-testid="inventory-row-number">{car.listingNumber != null ? `#${car.listingNumber}` : '—'}</span>
                            <ListingThumb src={image} fallback={car.images?.[0]?.url} alt={label} count={photoCount} priority={rowIdx < 3} className="dcc-inventory-photo" />
                            <div className="dcc-inventory-info min-w-0">
                              <p className="break-words text-[15px] font-bold text-[#0A3340]"><span className="sm:hidden mr-1.5 rounded-md bg-[#EEF7F5] px-1.5 py-0.5 text-xs font-bold text-[#475569]" data-testid="inventory-row-number-mobile">{car.listingNumber != null ? `#${car.listingNumber}` : '—'}</span>{label}</p>
                              <p className="text-sm font-semibold text-[#176B87]">{car.price == null || car.price === '' || !Number.isFinite(Number(car.price)) || Number(car.price) < 0 ? 'Price unavailable' : `KES ${Number(car.price).toLocaleString('en-KE')}`} • {recordedViews(car) === null ? 'Views unavailable' : `${recordedViews(car)?.toLocaleString('en-KE')} ${recordedViews(car) === 1 ? 'view' : 'views'}`}</p>
                              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#475569]" data-testid="inventory-engagement"><span>{car.leads == null || car.leads === '' || !Number.isFinite(Number(car.leads)) || Number(car.leads) < 0 ? 'Enquiries unavailable' : Number(car.leads).toLocaleString('en-KE') + (Number(car.leads) === 1 ? ' enquiry' : ' enquiries')}</span></p>
                              {car.paymentReference && <p className="text-xs text-[#475569]">Payment reference: {car.paymentReference}</p>}
                              {detailLine && <p className="text-xs text-[#475569]" data-testid="inventory-details">{detailLine}</p>}
                              {updated && <p className="text-xs text-[#475569]">Updated {updated}</p>}
                              {dealerStatusHint(car.status) && <p className="text-xs text-[#475569]" data-testid="inventory-status-hint">{dealerStatusHint(car.status)}</p>}
                            </div>
                            <ListingStatusBadge status={car.status} label={statusText} className="dcc-inventory-status" />
                            <div className="dcc-inventory-actions">
                              {!isSoldListing && !isAuctionListing && car.status !== 'draft' && (
                                <button type="button" onClick={() => { setSoldError(null); setSoldBuyer(''); setSoldPrice(''); setSoldTargetId(carId); }} className="px-3 py-1 text-xs font-bold text-emerald-800 border border-emerald-300 rounded-lg hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]" aria-label={`Mark ${vehicleDisplayName(car)} as sold`}>Mark sold</button>
                              )}
                              {canPause && <button type="button" disabled={Boolean(visibilityBusyId)} onClick={() => changeVisibility(car, 'pause')} className="px-3 py-1 text-xs font-bold text-[#0A3340] border border-[#B9D3CF] rounded-lg hover:bg-[#EEF7F5] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]" aria-label={`Pause ${vehicleDisplayName(car)}`} data-testid="listing-pause">{visBusy ? 'Pausing…' : 'Pause'}</button>}
                              {draftAwaitingApproval && <span className="px-3 py-1 text-xs text-[#475569]" data-testid="draft-awaiting-approval">Private draft · publishing opens after approval</span>}
                            {canPublish && <button type="button" disabled={Boolean(visibilityBusyId)} onClick={() => changeVisibility(car, 'publish')} className="px-3 py-1 text-xs font-bold text-white bg-[#176B87] rounded-lg hover:bg-[#12576D] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]" aria-label={`${car.status === 'hidden' ? 'Republish' : 'Publish'} ${vehicleDisplayName(car)}`} data-testid="listing-publish">{visBusy ? 'Publishing…' : car.status === 'hidden' ? 'Republish' : 'Publish'}</button>}
                              {isSoldListing && <span className="col-span-3 inline-flex min-h-10 items-center justify-center rounded-lg bg-[#EEF7F5] px-3 text-xs font-semibold text-[#475569]" data-testid="sold-read-only">Sold · read-only</span>}
                              {!isSoldListing && <button type="button" onClick={() => openListingForm({ mode: 'edit', id: carId })} className="px-3 py-1 text-xs font-bold text-[#176B87] border border-[#B9D3CF] rounded-lg hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]" aria-label={`Edit ${vehicleDisplayName(car)}`}>Edit</button>}
                              {!isAuctionListing && !isSoldListing && (
                                <button type="button" disabled={Boolean(deletingId)} onClick={() => { setDeleteError(null); setDeleteTargetId(carId); }} className="px-3 py-1 text-xs font-bold text-[#B42318] border border-[#B9D3CF] rounded-lg hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]" aria-label={`Remove ${vehicleDisplayName(car)}`}>Remove</button>
                              )}
                            </div>
                          </div>
                          {visibilityError?.id === carId && <p role="alert" className="mt-2 text-xs font-medium text-[#7A271A]" data-testid="visibility-error">{visibilityError.message}</p>}
                          {isAuctionListing && <p className="mt-2 text-xs text-[#475569]">Listings with an auction cannot be removed from this screen.</p>}
                          {isSoldListing && !isAuctionListing && <p className="mt-2 text-xs text-[#475569]">Sold listings cannot be removed; completed sales are handled through escrow.</p>}
                          {soldTargetId === carId && (
                            <div role="alertdialog" aria-label={`Confirm marking ${label} as sold`} className="mt-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-950">
                              <p className="font-semibold">Mark “{label}” as sold?</p>
                              <p className="text-xs mt-1">It will leave your active inventory (its stock number is retained) and stop appearing to buyers. You can add the buyer and final price for your records.</p>
                              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input value={soldBuyer} onChange={(e) => setSoldBuyer(e.target.value)} maxLength={200} placeholder="Buyer name (optional)" aria-label="Buyer name" className="px-3 py-2 text-sm border border-emerald-300 rounded-lg bg-white" />
                                <input value={soldPrice} onChange={(e) => setSoldPrice(e.target.value)} inputMode="numeric" placeholder="Final price Ksh (optional)" aria-label="Final sale price" className="px-3 py-2 text-sm border border-emerald-300 rounded-lg bg-white" />
                              </div>
                              {soldError && <p role="alert" className="mt-2 font-medium text-[#7A271A]">{soldError}</p>}
                              <div className="mt-2 flex gap-2">
                                <button type="button" disabled={soldBusy} onClick={() => confirmMarkSold(car)} aria-busy={soldBusy} className="px-3 py-1 text-xs font-bold rounded-lg bg-emerald-700 text-white disabled:opacity-60 flex items-center gap-1">
                                  {soldBusy && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}{soldBusy ? 'Saving…' : soldError ? 'Try again' : 'Yes, mark as sold'}
                                </button>
                                <button type="button" disabled={soldBusy} onClick={() => { setSoldTargetId(null); setSoldError(null); }} className="px-3 py-1 text-xs font-bold rounded-lg border border-emerald-300 text-emerald-900">Cancel</button>
                              </div>
                            </div>
                          )}
                          {confirming && (
                            <div role="alertdialog" aria-label={`Confirm removing ${label}`} className="mt-3 p-3 rounded-lg bg-[#FEF3F2] border border-[#FDA29B] text-sm text-[#7A271A]">
                              <p>Remove “{label}” from your inventory? It will no longer appear to buyers.</p>
                              {deleteError && <p role="alert" className="mt-2 font-medium">{deleteError}</p>}
                              <div className="mt-2 flex gap-2">
                                <button type="button" autoFocus disabled={Boolean(deletingId)} onClick={() => confirmDeleteListing(car)} aria-busy={deletingId === carId} className="px-3 py-1 text-xs font-bold rounded-lg bg-[#B42318] text-white disabled:opacity-60 flex items-center gap-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]">
                                  {deletingId === carId && <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />}{deletingId === carId ? 'Removing…' : deleteError ? 'Try again' : 'Remove listing'}
                                </button>
                                <button type="button" disabled={Boolean(deletingId)} onClick={() => { setDeleteTargetId(null); setDeleteError(null); }} className="px-3 py-1 text-xs font-bold rounded-lg border border-[#B9D3CF] text-[#0A3340] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]">Keep listing</button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {visibleListings.length > 0 && <nav aria-label="Inventory pagination" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-[#0A3340]">
                    <span>Showing {(currentInventoryPage - 1) * inventoryPageSize + 1}–{Math.min(currentInventoryPage * inventoryPageSize, visibleListings.length)} of {visibleListings.length}</span>
                    <label className="ml-auto">Rows <select aria-label="Vehicles per page" value={inventoryPageSize} onChange={e => setInventoryPageSize(Number(e.target.value))} className="rounded-lg border p-2"><option>25</option><option>50</option><option>100</option></select></label>
                    <button type="button" disabled={currentInventoryPage === 1} onClick={() => setInventoryPage(currentInventoryPage - 1)} className="min-h-11 rounded-lg border px-3 disabled:opacity-40">Previous</button>
                    <span>Page {currentInventoryPage} of {inventoryPageCount}</span>
                    <button type="button" disabled={currentInventoryPage === inventoryPageCount} onClick={() => setInventoryPage(currentInventoryPage + 1)} className="min-h-11 rounded-lg border px-3 disabled:opacity-40">Next</button>
                  </nav>}
                  {soldListings.length > 0 && invStatus !== 'sold' && (
                    <div className="mt-6 border-t border-[#D7E7E4] pt-4" data-testid="sold-section">
                      <button type="button" onClick={() => setShowSold((v) => !v)} aria-expanded={showSold} className="w-full min-h-10 flex items-center justify-between text-left text-sm font-bold text-[#0A3340] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340] rounded-lg">
                        <span>Sold vehicles ({soldListings.length})</span>
                        <ChevronDown className={`w-4 h-4 transition-transform ${showSold ? 'rotate-180' : ''}`} aria-hidden="true" />
                      </button>
                      {showSold && (
                        <ul className="mt-3 space-y-2" aria-label="Sold vehicles">
                          {soldListings.slice((soldPreviewCurrent - 1) * 25, soldPreviewCurrent * 25).map((car) => {
                            const img = car.images?.[0]?.thumb || car.images?.[0]?.url;
                            const name = vehicleDisplayName(car);
                            return (
                              <li key={String(car.id || car._id)} className="flex items-center gap-3 p-2 rounded-lg bg-[#EEF7F5]">
                                <div className="w-14 h-10 rounded-md bg-[#DDF4F0] overflow-hidden shrink-0 flex items-center justify-center">{img ? <img src={img} alt="" loading="lazy" className="w-full h-full object-cover grayscale" /> : <Car className="w-5 h-5 text-[#64748B]" aria-hidden="true" />}</div>
                                <div className="min-w-0 flex-1"><p className="text-sm font-medium text-[#0A3340] truncate">{car.listingNumber != null && <span className="mr-1.5 text-xs font-bold text-[#475569]" data-testid="sold-row-number">#{car.listingNumber}</span>}{name}</p><p className="text-xs text-[#475569]">{car.price == null ? '' : `Listed at Ksh ${Number(car.price).toLocaleString('en-KE')}`}</p></div>
                                <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-[#DDE7E5] text-[#475569]">Sold</span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {showSold && soldPreviewPages > 1 && <nav aria-label="Sold vehicles pagination" className="mt-3 flex flex-wrap items-center gap-3 text-sm"><button type="button" disabled={soldPreviewCurrent === 1} onClick={() => setSoldPreviewPage(soldPreviewCurrent - 1)} className="min-h-11 rounded-lg border px-3 disabled:opacity-40">Previous</button><span>Page {soldPreviewCurrent} of {soldPreviewPages}</span><button type="button" disabled={soldPreviewCurrent === soldPreviewPages} onClick={() => setSoldPreviewPage(soldPreviewCurrent + 1)} className="min-h-11 rounded-lg border px-3 disabled:opacity-40">Next</button></nav>}
                    </div>
                  )}
                </>
              )}
              {!listingForm && <VehicleRequestsPanel vehicles={(myListings as any[]).filter((l) => l.status !== 'sold')} onCancel={() => setActiveSection('overview')} />}
            </div>
          )}

          {activeSection === 'leads' && (
            <div role="tablist" aria-label="Leads view" className="mb-4 inline-flex rounded-xl border border-[#D7E7E4] bg-white p-1" data-testid="lead-view-switch">
              {([['list', 'List'], ['pipeline', 'Pipeline']] as const).map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={leadView === id} onClick={() => setLeadView(id)} data-testid={`lead-view-${id}`}
                  className={`min-h-10 rounded-lg px-4 text-sm font-semibold ${leadView === id ? 'bg-[#176B87] text-white' : 'text-[#0A3340] hover:bg-[#F6FAF9]'}`}>{label}</button>
              ))}
            </div>
          )}

          {activeSection === 'leads' && leadView === 'list' && (
            <div className="dcc-operation-panel bg-white rounded-xl border border-[#D7E7E4] p-4 sm:p-6">
              <div className="flex items-center justify-between mb-6">
                <div><h3 className="text-xl font-bold text-[#0A3340]">Lead Management (CRM)</h3><p className="mt-1 text-sm text-[#475569]">Track buyer enquiries and continue conversations.</p></div>
              </div>
              {/* Fixed: this whole table previously showed 5
                  entirely invented leads - fake emails, a fake "lead
                  score" and fake staff assignments with no real
                  scoring or team-assignment system anywhere in this
                  project. Removed those 2 fake columns rather than
                  fake a version of either; the rest (name, email,
                  phone, vehicle, real source, real stage, real
                  timestamp) are all genuinely real now. The dead
                  "Filter"/"Export" buttons (no onClick handler on
                  either) were removed rather than left non-functional. */}
              {leadsLoading || (!leadsLoaded && !leadsError) ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 text-[#176B87] animate-spin" />
                </div>
              ) : leadsError ? (
                <div className="text-center py-12">
                  <p className="text-sm text-[#64748B] mb-3">{leadsError}</p>
                  <button onClick={loadLeads} className="text-xs font-bold text-[#176B87]">Try Again</button>
                </div>
              ) : leads.length === 0 ? (
                <p className="text-sm text-[#64748B] text-center py-12">No leads yet.</p>
              ) : (
                <div className="overflow-x-auto" role="region" aria-label="Leads table" tabIndex={0}>
                  <table className="dcc-responsive-table dcc-leads-table w-full">
                    <thead>
                      <tr className="border-b border-[#D7E7E4]">
                        <th className="text-left py-3 px-4 text-sm font-semibold text-[#64748B]">Lead</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-[#64748B]">Vehicle</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-[#64748B]">Source</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-[#64748B]">Stage</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-[#64748B]">Last Activity</th>
                        <th className="text-left py-3 px-4 text-sm font-semibold text-[#64748B]"><span className="sr-only">Reply</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {leads.map((lead) => (
                        <React.Fragment key={lead.id}>
                        <tr className="border-b border-[#D7E7E4] hover:bg-[#F6FAF9]">
                          <td data-label="Buyer" className="py-3 px-4">
                            <p className="font-medium text-[#0A3340]">{lead.buyer?.name || 'Unknown'}</p>
                            <p className="text-xs text-[#64748B]">{lead.buyer?.email}</p>
                          </td>
                          <td data-label="Vehicle" className="py-3 px-4 text-[#12576D]">{lead.vehicle?.title || 'Vehicle'}</td>
                          <td data-label="Source" className="py-3 px-4 text-[#12576D]">{lead.source || '—'}</td>
                          <td data-label="Stage" className="py-3 px-4">
                            <span className={`px-3 py-1 text-xs font-medium rounded-full ${
                              lead.stage === 'new' ? 'bg-[#DDF4F0] text-[#12576D]' :
                              lead.stage === 'contacted' ? 'bg-[#DDF4F0] text-[#12576D]' :
                              lead.stage === 'negotiating' ? 'bg-[#DDF4F0] text-[#12576D]' :
                              lead.stage === 'sold' ? 'bg-emerald-100 text-emerald-700' :
                              'bg-[#EEF7F5] text-[#475569]'
                            }`}>
                              {(lead.stage || 'new').replace(/_/g, ' ').replace(/([A-Z])/g, ' $1').trim()}
                            </span>
                          </td>
                          <td data-label="Last activity" className="py-3 px-4 text-[#64748B]">{lead.last_activity_at ? new Date(lead.last_activity_at).toLocaleDateString() : 'Never'}</td>
                          <td data-label="Reply" className="py-3 px-4">
                            {lead.source === 'chat' ? (
                              <button type="button" aria-expanded={openLeadChat === lead.id} onClick={() => setOpenLeadChat(openLeadChat === lead.id ? null : lead.id)} className="min-h-11 whitespace-nowrap rounded-lg border border-[#176B87] px-3 text-sm font-semibold text-[#176B87] hover:bg-[#EEF7F5] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87]">{openLeadChat === lead.id ? 'Close' : 'Reply'}<span className="sr-only"> to {lead.buyer?.name || 'buyer'}</span></button>
                            ) : <span className="text-xs text-[#64748B]">No chat</span>}
                          </td>
                        </tr>
                        {openLeadChat === lead.id && (
                          <tr className="dcc-conversation-row border-b border-[#D7E7E4] bg-white"><td colSpan={6} className="p-3"><LeadConversation leadId={lead.id} buyerId={lead.buyer?.id || (typeof lead.buyer === 'string' ? lead.buyer : undefined)} buyerName={lead.buyer?.name} onReplied={loadLeads} /></td></tr>
                        )}
                        </React.Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeSection === 'leads' && leadView === 'pipeline' && (
            <div className="dcc-operation-panel bg-white rounded-xl border border-[#D7E7E4] p-4 sm:p-6">
              <h3 className="text-xl font-bold text-[#0A3340] mb-6">Sales Pipeline</h3>
              {leadActionError && <p role="alert" className="mb-4 p-3 rounded-lg bg-[#FEF3F2] border border-[#FDA29B] text-sm text-[#7A271A]">{leadActionError}</p>}
              {/* Fixed: this section had a real nav entry (Pipeline)
                  but zero content behind it at all - clicking it
                  showed nothing. Real, working kanban-style view now,
                  sharing the same real leads data as the table above.
                  Advancing a lead's stage genuinely persists (the
                  real backend's own updateLead previously just echoed
                  back whatever was sent without writing to the
                  database at all - fixed as part of this same pass). */}
              {leadsLoading || (!leadsLoaded && !leadsError) ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 text-[#176B87] animate-spin" />
                </div>
              ) : leadsError ? (
                <div className="text-center py-12">
                  <p className="text-sm text-[#64748B] mb-3">{leadsError}</p>
                  <button onClick={loadLeads} className="text-xs font-bold text-[#176B87]">Try Again</button>
                </div>
              ) : (
                <>
                {(() => {
                  const shown = ['new', 'contacted', 'negotiating', 'sold'];
                  const other = leads.filter((l) => !shown.includes(l.stage || 'new')).length;
                  return other > 0 ? <p className="mb-3 text-xs text-[#475569]">{other} {other === 1 ? 'lead is' : 'leads are'} in other stages (test drive, escrow started or lost) and appear in the Leads table.</p> : null;
                })()}
                <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                  {['new', 'contacted', 'negotiating', 'sold'].map((stage, stageIdx) => {
                    const nextStage = ['new', 'contacted', 'negotiating', 'sold'][stageIdx + 1];
                    const stageLeads = leads.filter((l) => (l.stage || 'new') === stage);
                    return (
                      <div key={stage} className="bg-[#F6FAF9] rounded-xl p-3">
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <h4 className="text-sm font-bold text-[#0A3340] capitalize">{stage}</h4>
                          <span className="min-w-6 px-2 py-0.5 rounded-full bg-white border border-[#D7E7E4] text-xs font-bold text-[#176B87] text-center" aria-label={`${stageLeads.length} ${stageLeads.length === 1 ? 'lead' : 'leads'}`}>{stageLeads.length}</span>
                        </div>
                        <div className="space-y-2">
                          {stageLeads.length === 0 ? (
                            <p className="text-xs text-[#64748B]">Empty</p>
                          ) : stageLeads.map((lead) => (
                            <div key={lead.id} className="bg-white rounded-lg p-3 border border-[#D7E7E4] shadow-xs">
                              <p className="text-sm font-bold text-[#0A3340] break-words">{lead.buyer?.name || 'Unknown'}</p>
                              <p className="text-xs text-[#475569] mb-2 break-words">{lead.vehicle?.title || 'Vehicle'}</p>
                              {nextStage && (
                                <button
                                  onClick={() => advanceLeadStage(lead.id, nextStage)}
                                  disabled={leadUpdating === lead.id}
                                  aria-label={`Move ${lead.buyer?.name || 'lead'} to ${nextStage}`}
                                  className="text-xs font-bold text-[#176B87] disabled:opacity-50 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]"
                                >
                                  {leadUpdating === lead.id ? 'Moving…' : `Move to ${nextStage} →`}
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                </>
              )}
            </div>
          )}

          {activeSection === 'escrow' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-xl font-bold text-[#0A3340]">Escrow transactions</h2>
                <p className="mt-1 text-sm text-[#64748B]">View and manage only the deals associated with your authenticated account. Available actions are supplied by KAYARD.KE’s backend.</p>
              </div>
              <ParticipantEscrowDesk key={user?.id ?? 'signed-out'} initialEscrowId={new URLSearchParams(window.location.search).get('escrowId')} onNavigate={onNavigate} />
            </div>
          )}

          {activeSection === 'customers' && (
            <div className="dcc-operation-panel bg-white rounded-xl border border-[#D7E7E4] p-4 sm:p-6">
              <div className="mb-6"><h3 className="text-xl font-bold text-[#0A3340]">Customers</h3><p className="mt-1 text-sm text-[#475569]">Buyer relationships from completed transactions.</p></div>
              {/* Fixed: this section had a real nav entry but zero
                  content behind it at all. Real customers below,
                  honestly derived from this dealer's own real,
                  released escrow deals (there is no separate real
                  "customer" entity anywhere in this project's
                  schema). */}
              {customersLoading || (!customersLoaded && !customersError) ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 text-[#176B87] animate-spin" />
                </div>
              ) : customersError ? (
                <div className="text-center py-12">
                  <p className="text-sm text-[#64748B] mb-3">{customersError}</p>
                  <button onClick={() => setCustomersRetry((attempt) => attempt + 1)} className="text-xs font-bold text-[#176B87]">Try Again</button>
                </div>
              ) : customers.length === 0 ? (
                <p className="text-sm text-[#64748B] text-center py-12">No customers yet - customers appear here once a real deal completes.</p>
              ) : (
                <div className="space-y-3">
                  {customers.map((c) => (
                    <div key={c.id} className="dcc-operation-row flex flex-wrap items-center justify-between gap-3 p-4 bg-[#F6FAF9] rounded-xl">
                      <div className="min-w-0 flex-1 break-words">
                        <p className="break-words font-medium text-[#0A3340]">{c.name}</p>
                        <p className="text-xs text-[#64748B]">{c.email}{Array.isArray(c.vehicles) ? ` • ${c.vehicles.length} vehicle${c.vehicles.length === 1 ? '' : 's'}` : ''}</p>
                      </div>
                      <p className="text-sm font-bold text-[#0A3340]">{c.totalSpent == null || !Number.isFinite(Number(c.totalSpent)) ? 'Spend unavailable' : `Ksh ${Number(c.totalSpent).toLocaleString('en-KE')}`}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSection === 'marketing' && (
            <div className="dcc-operation-panel bg-white rounded-xl border border-[#D7E7E4] p-4 sm:p-6">
              <h3 className="text-xl font-bold text-[#0A3340]">Marketing Centre</h3><p className="mt-1 mb-4 text-sm text-[#475569]">Create and review your dealership promotion campaigns. Campaign creation does not confirm advertising delivery or payment.</p>
              {/* Fixed: this section had a real nav entry but zero
                  content behind it at all. Real campaigns below, with
                  a real create form - performance metrics
                  (impressions/clicks/ROI) are intentionally not shown
                  since no real ad-tracking infrastructure exists to
                  back them honestly. */}
              <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Loaded campaign records">{[['Campaign records', campaigns.length], ['Active status', campaigns.filter(c => c.status === 'active').length], ['Drafts', campaigns.filter(c => c.status === 'draft').length]].map(([label,count]) => <div key={label} className="rounded-xl border border-[#D7E7E4] p-3"><p className="text-xs text-[#475569]">{label}</p><p className="text-xl font-bold tabular-nums">{campaignsLoaded && !campaignsError && !campaignsLoading ? count : '—'}</p></div>)}</div>
              <p className="mb-4 text-xs text-[#475569]">Counts reflect retrieved records (up to 100), not advertising delivery.</p>
              <div className="mb-4 rounded-xl border border-[#D7E7E4] p-3"><h4 className="font-semibold">Campaign performance</h4><p className="text-sm text-[#475569]">Advertising impressions, clicks, conversions and return on advertising spend are not available.</p></div>
              <div className="mb-6 flex flex-col gap-2 sm:flex-row">
                <input
                  value={newCampaignName}
                  onChange={(e) => setNewCampaignName(e.target.value)}
                  placeholder="New campaign name"
                  maxLength={160}
                  aria-label="New campaign name"
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleCreateCampaign(); } }}
                  className="min-h-11 min-w-0 flex-1 border border-[#D7E7E4] rounded-xl px-3 py-2 text-base sm:text-sm"
                />
                <button
                  onClick={handleCreateCampaign}
                  disabled={creatingCampaign || newCampaignName.trim().length < 2 || newCampaignName.trim().length > 160}
                  className="min-h-11 whitespace-nowrap px-4 py-2 bg-[#176B87] text-white rounded-xl font-medium hover:bg-[#12576D] disabled:opacity-50"
                >
                  {creatingCampaign ? 'Creating…' : 'Create Campaign'}
                </button>
              </div>
              {campaignCreateError && <p role="alert" className="mb-3 text-sm text-[#B42318]">{campaignCreateError}</p>}
              <div className="mb-3 flex flex-wrap gap-2"><input type="search" aria-label="Search campaigns" placeholder="Search campaigns" value={campaignQuery} onChange={e => { setCampaignQuery(e.target.value); setCampaignPage(1); }} className="min-h-11 min-w-0 flex-1 rounded-lg border px-3"/><select aria-label="Campaign status" value={campaignStatus} onChange={e => { setCampaignStatus(e.target.value); setCampaignPage(1); }} className="min-h-11 rounded-lg border px-3">{['all','draft','scheduled','active','paused','completed','archived'].map(v => <option key={v} value={v}>{v === 'all' ? 'All statuses' : v}</option>)}</select></div>
              {campaignsLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 text-[#176B87] animate-spin" />
                </div>
              ) : campaignsError ? (
                <div className="text-center py-12">
                  <p className="text-sm text-[#64748B] mb-3">{campaignsError}</p>
                  <button onClick={loadCampaigns} className="text-xs font-bold text-[#176B87]">Try Again</button>
                </div>
              ) : campaigns.length === 0 ? (
                <p className="text-sm text-[#64748B] text-center py-8">No campaigns yet. Enter a campaign name above to create your first promotion record.</p>
              ) : (
                <div className="space-y-2" aria-label="Marketing campaigns">
                  {filteredCampaigns.length === 0 && <p role="status" className="p-4 text-sm">No matching campaign records.</p>}
                  {filteredCampaigns.slice((currentCampaignPage - 1) * 20, currentCampaignPage * 20).map((c) => (
                    <div key={c.id} className="dcc-operation-row flex flex-wrap items-center justify-between gap-3 p-4 bg-[#F6FAF9] rounded-xl">
                      <div>
                        <p className="font-medium text-[#0A3340]">{c.name}</p>
                        <p className="text-xs text-[#64748B] capitalize">{c.campaign_type || 'Campaign'} • {c.budget == null || !Number.isFinite(Number(c.budget)) ? 'Budget unavailable' : `Recorded budget KES ${Number(c.budget).toLocaleString('en-KE')}`}</p>
                      </div>
                      <span className={`px-3 py-1 text-xs font-medium rounded-full ${
                        c.status === 'active' ? 'bg-emerald-100 text-emerald-700' :
                        c.status === 'draft' ? 'bg-[#EEF7F5] text-[#475569]' :
                        'bg-[#DDF4F0] text-[#12576D]'
                      }`}>
                        {c.status}
                      </span>
                    </div>
                  ))}
                  <nav aria-label="Campaign pagination" className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs">{filteredCampaigns.length} matching records · Page {currentCampaignPage} of {campaignPages}</span><div className="flex gap-2"><button type="button" disabled={currentCampaignPage === 1} onClick={() => setCampaignPage(currentCampaignPage - 1)} className="min-h-10 rounded border px-3 disabled:opacity-50">Previous</button><button type="button" disabled={currentCampaignPage === campaignPages} onClick={() => setCampaignPage(currentCampaignPage + 1)} className="min-h-10 rounded border px-3 disabled:opacity-50">Next</button></div></nav>
                </div>
              )}
            </div>
          )}

          {['auctions', 'finance', 'inspections', 'settings', 'banking'].includes(activeSection) && (
            <div className="dcc-operation-panel bg-white rounded-xl border border-[#D7E7E4] p-4 sm:p-6">
              <h3 className="sr-only">{currentItem.label}</h3>
              {/* Phase 12 fix: "finance" used to be grouped with "team"/"settings"
                  as a hardcoded "not backed yet" stub, but a real, dealer-scoped,
                  already-safe backend contract for finance already existed
                  (getFinanceApplications) - only the UI binding was missing.
                  "team" was moved to its own section below once it was wired to
                  the real, already-authorized dealer-platform team endpoints.
                  "settings" has no backend contract found in this audit, so it
                  honestly keeps the disclosed-gap placeholder. */}
              {activeSection === 'settings' ? (
                <DealerSettingsPanel userId={String(user?.id || user?._id || '')} onOpenSection={setActiveSection} />
              ) : activeSection === 'banking' ? (
                <><DealerBankingPanel onCancel={() => setActiveSection('overview')} /><DealerCollectionAccountPanel onCancel={() => setActiveSection('overview')} /></>
              ) : operationsLoading || (!operations[activeSection] && !operationsError) ? (
                <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-[#176B87] animate-spin" /></div>
              ) : operationsError ? (
                <div className="py-12 text-center"><p className="text-sm text-[#64748B] mb-3">{operationsError}</p><button onClick={() => setOperationsRetry((n) => n + 1)} className="text-xs font-bold text-[#176B87]">Try Again</button></div>
              ) : activeSection === 'auctions' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    <a href="/dealer/auction-operations" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#176B87] px-4 text-sm font-medium text-white hover:bg-[#12576D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]">Auction operations<ArrowRight className="w-4 h-4" aria-hidden="true" /></a>
                    <a href="/dealer/auction-setup" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#D7E7E4] bg-white px-4 text-sm font-medium text-[#12576D] hover:bg-[#F6FAF9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176B87]">Set up an auction<ArrowRight className="w-4 h-4" aria-hidden="true" /></a>
                  </div>
                  {(operations.auctions?.items || []).length === 0 ? <p className="py-10 text-center text-sm text-[#64748B]">No auctions found for this dealership.</p> : (operations.auctions.items || []).map((auction) => (
                    <div key={auction.id} className="space-y-2">
                    <div className="dcc-operation-row flex flex-wrap items-center justify-between gap-3 p-4 bg-[#F6FAF9] rounded-xl">
                      <div><p className="font-medium text-[#0A3340]">{auction.title}</p><p className="text-xs text-[#64748B]">{auction.bidsCount == null ? 'Bid count unavailable' : `${auction.bidsCount} ${Number(auction.bidsCount) === 1 ? 'bid' : 'bids'}`} • {auction.views == null ? 'Views unavailable' : `${auction.views} ${Number(auction.views) === 1 ? 'view' : 'views'}`}</p></div>
                      <div className="text-right"><p className="font-bold text-[#0A3340]">{auction.currentBid != null ? `Current bid: KES ${Number(auction.currentBid).toLocaleString('en-KE')}` : auction.startingBid != null ? `Starting bid: KES ${Number(auction.startingBid).toLocaleString('en-KE')}` : 'Bid amount unavailable'}</p><span className="text-xs capitalize text-[#64748B]">{auction.status}</span><button type="button" aria-expanded={insightsFor === String(auction.id)} onClick={() => setInsightsFor((cur) => (cur === String(auction.id) ? null : String(auction.id)))} className="mt-1 block min-h-11 rounded-lg border border-[#D7E7E4] bg-white px-3 text-xs font-semibold text-[#12576D]">{insightsFor === String(auction.id) ? 'Hide insights' : 'Audience insights'}</button></div>
                    </div>
                    {insightsFor === String(auction.id) && <AuctionInsightsPanel auctionId={String(auction.id)} />}
                    </div>
                  ))}
                </div>
              ) : activeSection === 'finance' ? (
                <div className="space-y-3">
                  {(operations.finance?.items || []).length === 0 ? <p className="py-10 text-center text-sm text-[#64748B]">No finance applications found for this dealership.</p> : (operations.finance.items || []).map((application) => (
                    <div key={application.id} className="dcc-operation-row flex flex-wrap items-center justify-between gap-3 p-4 bg-[#F6FAF9] rounded-xl">
                      <div><p className="font-medium text-[#0A3340]">{application.vehicle || 'Vehicle'}</p><p className="text-xs text-[#64748B]">Applicant: {application.applicantName || 'Buyer'}</p></div>
                      <span className="px-3 py-1 rounded-full bg-[#EEF7F5] text-[#475569] text-xs capitalize">{application.status}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-[#64748B]">Inspections of your vehicles, requested by buyers and carried out by independent providers. You see that an inspection exists and its stage. The buyer’s details and the report stay with the buyer who requested it.</p>
                  {(operations.inspections?.items || []).length === 0 ? <p className="py-10 text-center text-sm text-[#64748B]">No inspection orders found for this dealership.</p> : (operations.inspections.items || []).map((inspection) => (
                    <div key={inspection.id} className="dcc-operation-row flex flex-wrap items-center justify-between gap-3 p-4 bg-[#F6FAF9] rounded-xl"><div><p className="font-medium text-[#0A3340]">{inspection.vehicle}</p><p className="text-xs text-[#64748B]">{inspection.id}</p></div><span className="px-3 py-1 rounded-full bg-[#EEF7F5] text-[#475569] text-xs capitalize">{inspection.status}</span></div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSection === 'team' && (
            <div className="dcc-operation-panel bg-white rounded-xl border border-[#D7E7E4] p-4 sm:p-6">
              {/* Phase 12 fix: this tab was a hardcoded "not backed yet" stub
                  even though a real, authorized, already-live backend contract
                  existed (dealer-platform's /team endpoints, protected by
                  dealerOrgAccess("canManageTeam") - see
                  KAYARD_DEALER_GAP_AND_RISK_REGISTER.md R4). Bound to the safe
                  dealer-platform team endpoint only - never the separate,
                  legacy dealerRoutes.js duplicate flagged in that same register. */}
              {teamLoading && team.length === 0 ? (
                <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-[#176B87] animate-spin" /></div>
              ) : teamError ? (
                <div className="py-12 text-center"><p className="text-sm text-[#64748B] mb-3">{teamError}</p><button onClick={() => setTeamRetry((attempt) => attempt + 1)} className="text-xs font-bold text-[#176B87]">Try Again</button></div>
              ) : (
                <DealerTeamPanel team={team} employmentAvailable={employmentAvailable} onChanged={() => setTeamLoaded(false)} />
              )}
            </div>
          )}

          {activeSection === 'reputation' && (
            <div className="dcc-operation-panel bg-white rounded-xl border border-[#D7E7E4] p-4 sm:p-6">
              <h3 className="text-xl font-bold text-[#0A3340] mb-6">Reputation</h3>
              {/* Phase 12 fix: getReputation already existed, live and
                  dealer-scoped, with no dashboard entry point anywhere (see
                  KAYARD_DEALER_GAP_AND_RISK_REGISTER.md R5). Added as its own
                  section rather than folding it into Settings/Analytics,
                  since neither of those has a UI built for it either. */}
              {reputationLoading ? (
                <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-[#176B87] animate-spin" /></div>
              ) : reputationError ? (
                <div className="py-12 text-center"><p className="text-sm text-[#64748B] mb-3">{reputationError}</p><button onClick={() => setReputationRetry((attempt) => attempt + 1)} className="text-xs font-bold text-[#176B87]">Try Again</button></div>
              ) : (
                <>
                  <div className="flex items-center gap-4 mb-6">
                    <p className="text-3xl font-bold text-[#0A3340]">{reputation?.overall?.rating ?? '—'}</p>
                    <p className="text-sm text-[#64748B]">{reputation?.overall?.totalReviews == null ? '— reviews' : `${reputation.overall.totalReviews} review${reputation.overall.totalReviews === 1 ? '' : 's'}`}</p>
                  </div>
                  {(reputation?.recentReviews || []).length === 0 ? (
                    <p className="text-sm text-[#64748B] text-center py-8">No reviews yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {reputation.recentReviews.map((review) => (
                        <div key={review.id} className="p-4 bg-[#F6FAF9] rounded-xl">
                          <div className="flex items-center justify-between mb-1">
                            <p className="font-medium text-[#0A3340]">{review.name}</p>
                            <span className="text-sm font-bold text-[#176B87]">{review.rating}★</span>
                          </div>
                          {review.text && <p className="text-sm text-[#64748B]">{review.text}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeSection === 'analytics' && (
            <div className="space-y-6">
              {operationsLoading || (!operations.analytics && !operationsError) ? <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-[#176B87] animate-spin" /></div> : operationsError ? <div className="py-12 text-center"><p className="text-sm text-[#64748B] mb-3">{operationsError}</p><button onClick={() => setOperationsRetry((n) => n + 1)} className="text-xs font-bold text-[#176B87]">Try Again</button></div> : <>
                <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                  <StatCard title="All-time revenue" value={operations.analytics?.overview?.totalRevenue == null ? '—' : `Ksh ${Number(operations.analytics.overview.totalRevenue).toLocaleString('en-KE')}`} icon={DollarSign} color={colors.emerald} />
                  <StatCard title="All-time sales" value={operations.analytics?.overview?.totalSales ?? '—'} icon={ShoppingCart} color={colors.navy} />
                  <StatCard title="Avg Deal Size" value={operations.analytics?.performance?.avgDealSize == null ? '—' : `Ksh ${Number(operations.analytics.performance.avgDealSize).toLocaleString('en-KE')}`} icon={Target} color={colors.purple} />
                  <StatCard title="Total Views" value={operations.analytics?.overview?.totalViews ?? '—'} icon={Eye} color={colors.amber} />
                </div>
                <p className="text-xs text-[#64748B]" data-testid="analytics-scope-note">These are lifetime totals. Sales for a chosen period, the sales trend and recent sales are on <button type="button" className="font-semibold text-[#176B87] underline" onClick={() => setActiveSection('overview')}>Overview</button>.</p>
                <div className="dcc-operation-panel bg-white rounded-xl border border-[#D7E7E4] p-4 sm:p-6"><h3 className="font-bold text-[#0A3340] mb-4">Top Vehicles by Views</h3>{(operations.analytics?.topVehicles || []).length ? (operations.analytics.topVehicles.map((vehicle) => <div key={vehicle.id} className="flex justify-between py-3 border-b last:border-0 border-[#D7E7E4]"><span className="text-sm text-[#12576D]">{vehicle.title}</span><span className="text-sm font-semibold text-[#0A3340]">{vehicle.views} views</span></div>)) : <p className="text-sm text-[#64748B]">No vehicle analytics yet.</p>}</div>
              </>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
