import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Car,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Gavel,
  Landmark,
  LifeBuoy,
  Loader2,
  LockKeyhole,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Ticket,
  UserRound,
  Headset,
  ArrowLeftRight,
  LayoutGrid,
  ArrowLeft,
} from 'lucide-react';
import { Card, Select, Textarea, Button } from '../components/ui';
import SupportFAQ from './SupportFAQ';
import { SUPPORT_CATEGORIES as CATEGORY_OPTIONS, CASE_FROM_FAQ, type HelpCategory } from './support/supportCategories';
import './support/resolutionCentre.css';
import {
  createSupportCase,
  getSupportConfig,
  type SupportCategory,
  getMySupportCases,
  getSupportCase,
  newIdempotencyKey,
  rateSupportCase,
  replyToSupportCase,
  SupportApiError,
  SupportCase,
  SupportCaseSummary,
  SupportReferenceKind,
} from '../services/supportApi';
import { UserProfile } from '../types';

interface SupportViewProps {
  user?: UserProfile | null;
  onOpenAuth?: () => void;
  onNavigate?: (target: string) => void;
}

const STATUS_META: Record<string, { label: string; tone: string }> = {
  open: { label: 'Open', tone: 'bg-[#F3FAF9] text-[#12576D] border-[#D7E7E4]' },
  in_progress: { label: 'In progress', tone: 'bg-[#EEF7F5] text-[#176B87] border-[#D7E7E4]' },
  waiting_on_user: { label: 'Waiting for you', tone: 'bg-[#F3FAF9] text-[#12576D] border-[#D7E7E4]' },
  waiting_on_internal: { label: 'With KAYARD.KE', tone: 'bg-[#EEF7F5] text-[#176B87] border-[#D7E7E4]' },
  escalated: { label: 'Escalated', tone: 'bg-rose-50 text-rose-700 border-rose-100' },
  resolved: { label: 'Resolved', tone: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
  closed: { label: 'Closed', tone: 'bg-[#EEF7F5] text-[#4B5D6E] border-[#D7E7E4]' },
};

const HELP_PATHS: { id: HelpCategory; icon: typeof Car; title: string; text: string }[] = [
  { id: 'marketplace', icon: Car, title: 'Buying & Selling', text: 'Listings, sellers and transactions' },
  { id: 'auctions', icon: Gavel, title: 'Auctions', text: 'Bidding and auction results' },
  { id: 'inspections', icon: ShieldCheck, title: 'Inspection', text: 'Orders, providers and reports' },
  { id: 'escrow', icon: LockKeyhole, title: 'Escrow & Payments', text: 'Funding, release and disputes' },
  { id: 'financing', icon: Landmark, title: 'Financing', text: 'Application and lender support' },
  { id: 'account', icon: UserRound, title: 'Account & Access', text: 'Sign-in and account help' },
  { id: 'transfer', icon: ArrowLeftRight, title: 'Transfer & Ownership', text: 'Logbook and ownership' },
];
const HELP_OPTIONS = [...HELP_PATHS.map(({ id, title }) => ({ id, title })),
  { id: 'services' as const, title: 'Automotive Services' },
  { id: 'technical' as const, title: 'Technical Issues' },
  { id: 'general' as const, title: 'General Help' },
];
const AUTH_SUPPORT_TOPIC = 'kayard_support_topic';
const AUTH_SUPPORT_ACTION = 'kayard_support_action';

const NEXT_ACTION: Record<string, string> = {
  open: 'Await support review', in_progress: 'Follow your case', waiting_on_user: 'Your reply is needed',
  waiting_on_internal: 'Await support update', escalated: 'Await escalation review',
  resolved: 'Review the resolution', closed: 'Open a new case if needed',
};

const REFERENCE_LABEL: Record<SupportReferenceKind, string> = {
  vehicle: 'Vehicle ID', escrow: 'Escrow ID', payment: 'Payment ID', inspection: 'Inspection or booking ID', auction: 'Auction vehicle ID',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function minutesLabel(minutes: number | null | undefined) {
  if (!minutes) return null;
  if (minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? '' : 's'}`;
  if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? '' : 's'}`;
  return `${minutes} minutes`;
}

function formatDate(value?: string | null, withTime = false) {
  if (!value) return 'Unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unavailable';
  return new Intl.DateTimeFormat('en-KE', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi', ...(withTime ? { hour: '2-digit', minute: '2-digit' } as const : {}) }).format(date);
}

function ticketReference(ticket: Pick<SupportCaseSummary, 'id' | 'ticketNumber'>) {
  return ticket.ticketNumber || 'Case number unavailable';
}

/** Never expose raw 5xx/database messages in a public customer surface. */
function customerSupportError(error: unknown, fallback: string): string {
  if (!(error instanceof SupportApiError)) return fallback;
  switch (error.kind) {
    case 'network': return 'We could not reach KAYARD.KE. Check your connection and try again; this same attempt can be retried without creating a duplicate case.';
    case 'unauthenticated': return 'Your session may have expired. Sign in again to continue.';
    case 'forbidden': return 'You do not have permission to access this support case.';
    case 'not_found': return 'This support case could not be found or is no longer available to this account.';
    case 'conflict': return error.code?.startsWith('SUPPORT_') ? error.message : 'This case changed before your update was saved. Refresh and try again.';
    case 'validation': return error.code?.startsWith('SUPPORT_') ? error.message : fallback;
    case 'rate_limited': return 'Too many attempts. Please wait a moment and try again.';
    case 'server': return 'Support is temporarily unavailable. Please try again shortly.';
    default: return fallback;
  }
}

export const SupportView: React.FC<SupportViewProps> = ({ user, onOpenAuth, onNavigate }) => {
  const formRef = useRef<HTMLElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const [helpCategory, setHelpCategory] = useState<HelpCategory>('all');
  const [helpSearch, setHelpSearch] = useState('');
  const [categories, setCategories] = useState<SupportCategory[]>(CATEGORY_OPTIONS);
  const [configUnavailable, setConfigUnavailable] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [submittedAttempt, setSubmittedAttempt] = useState(false);
  const createBusy = useRef(false);
  const replyBusy = useRef(false);
  const rateBusy = useRef(false);
  const [ticketTotal, setTicketTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [caseFilter, setCaseFilter] = useState('all');
  const pageSize = 50;
  const [category, setCategory] = useState('general');
  const [reference, setReference] = useState('');
  const [subject, setSubject] = useState('');
  const [issue, setIssue] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  // One key per form attempt: a retry after a timeout cannot create a second case.
  const idempotencyKey = useRef(newIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedTicket, setSubmittedTicket] = useState<SupportCase | null>(null);
  const [tickets, setTickets] = useState<SupportCaseSummary[]>([]);
  const [ticketsOwnerId, setTicketsOwnerId] = useState<string | null>(null);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<SupportCase | null>(null);
  const [selectedTicketOwnerId, setSelectedTicketOwnerId] = useState<string | null>(null);
  const [submittedTicketOwnerId, setSubmittedTicketOwnerId] = useState<string | null>(null);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [ticketLoadError, setTicketLoadError] = useState<string | null>(null);
  const [ticketMessage, setTicketMessage] = useState('');
  const [messageSending, setMessageSending] = useState(false);
  const [messageError, setMessageError] = useState<string | null>(null);
  const [rating, setRating] = useState<number | null>(null);
  const [ratingNote, setRatingNote] = useState('');
  const [ratingSending, setRatingSending] = useState(false);
  const userId = user?.id;
  // Support data is account-scoped. These refs prevent late responses from a
  // previous account (or a previously selected case) from repopulating state.
  const identityRef = useRef<string | undefined>(userId);
  identityRef.current = userId;
  const accountGeneration = useRef(0);
  const ticketsRequestId = useRef(0);
  const ticketRequestId = useRef(0);

  const loadTickets = async (requestedPage = page) => {
    const requestedUserId = userId;
    const generation = accountGeneration.current;
    if (!requestedUserId) {
      setTickets([]);
      setTicketsOwnerId(null);
      setTicketsError(null);
      setTicketsLoading(false);
      return;
    }
    const requestId = ++ticketsRequestId.current;
    setTicketsOwnerId(requestedUserId);
    setTicketsLoading(true);
    setTicketsError(null);
    try {
      const result = await getMySupportCases({ limit: pageSize, offset: requestedPage * pageSize });
      if (identityRef.current !== requestedUserId || accountGeneration.current !== generation || ticketsRequestId.current !== requestId) return;
      if (!Array.isArray(result.cases) || !Number.isFinite(result.total)) throw new Error('Invalid case list');
      setTickets(result.cases);
      setTicketTotal(result.total);
      setPage(requestedPage);
      setTicketsOwnerId(requestedUserId);
    } catch (error) {
      if (identityRef.current !== requestedUserId || accountGeneration.current !== generation || ticketsRequestId.current !== requestId) return;
      if (error instanceof SupportApiError && error.kind === 'unauthenticated') onOpenAuth?.();
      setTicketsError(customerSupportError(error, 'Unable to load your support cases.'));
    } finally {
      if (identityRef.current === requestedUserId && accountGeneration.current === generation && ticketsRequestId.current === requestId) {
        setTicketsLoading(false);
      }
    }
  };

  useEffect(() => {
    accountGeneration.current += 1;
    ticketsRequestId.current += 1;
    ticketRequestId.current += 1;
    // Clear all customer-specific state on logout/account switch. The render
    // guards below also hide old state immediately, before this effect runs.
    setTickets([]);
    setTicketTotal(0);
    setPage(0);
    setCaseFilter('all');
    setTicketsOwnerId(null);
    setTicketsError(null);
    setTicketsLoading(false);
    setSelectedTicketId(null);
    setSelectedTicket(null);
    setSelectedTicketOwnerId(null);
    setTicketLoading(false);
    setTicketLoadError(null);
    setTicketMessage('');
    setMessageError(null);
    setRating(null);
    setRatingNote('');
    setSubmittedTicket(null);
    setSubmittedTicketOwnerId(null);
    setNotice(null);
    setSubmitError(null);
    setSubject('');
    setIssue('');
    setReference('');
    setSubmitting(false);
    setReviewing(false);
    setSubmittedAttempt(false);
    createBusy.current = false; replyBusy.current = false; rateBusy.current = false;
    setMessageSending(false);
    setRatingSending(false);
    idempotencyKey.current = newIdempotencyKey();
    if (userId) {
      void loadTickets(0);
      try {
        const pending = sessionStorage.getItem(AUTH_SUPPORT_TOPIC);
        const action = sessionStorage.getItem(AUTH_SUPPORT_ACTION);
        sessionStorage.removeItem(AUTH_SUPPORT_TOPIC);
        sessionStorage.removeItem(AUTH_SUPPORT_ACTION);
        if (pending && CATEGORY_OPTIONS.some(c => c.value === pending)) setCategory(pending);
        if (action === 'create' || action === 'track') requestAnimationFrame(() => {
          document.getElementById(action === 'track' ? 'my-cases' : 'support-cases')?.scrollIntoView?.({block:'start'});
        });
      } catch { /* private browsing: never require browser storage */ }
    }
  }, [userId]);

  useEffect(() => {
    let active = true;
    setCategories(CATEGORY_OPTIONS);
    setConfigUnavailable(false);
    if (userId) void getSupportConfig().then(config => {
      if (!active) return;
      const valid = Array.isArray(config.categories) && config.categories.length > 0 && config.categories.every(c =>
        typeof c.value === 'string' && typeof c.label === 'string' && (c.reference === null || Object.prototype.hasOwnProperty.call(REFERENCE_LABEL, c.reference)));
      if (!valid) { setConfigUnavailable(true); return; }
      setCategories(config.categories);
      setCategory(current => config.categories.some(c => c.value === current) ? current : config.categories[0].value);
    }).catch(() => { if (active) setConfigUnavailable(true); });
    return () => { active = false; };
  }, [userId]);

  const loadTicket = async (ticketId: string) => {
    const requestedUserId = userId;
    if (!requestedUserId) {
      onOpenAuth?.();
      return;
    }
    const generation = accountGeneration.current;
    const requestId = ++ticketRequestId.current;
    setSelectedTicketId(ticketId);
    setSelectedTicketOwnerId(requestedUserId);
    setSelectedTicket(null);
    setTicketMessage(''); setRating(null); setRatingNote('');
    setMessageSending(false); setRatingSending(false); replyBusy.current = false; rateBusy.current = false;
    setTicketLoading(true);
    setTicketLoadError(null);
    setMessageError(null);
    try {
      const result = await getSupportCase(ticketId);
      if (identityRef.current !== requestedUserId || accountGeneration.current !== generation || ticketRequestId.current !== requestId) return;
      if (!result.case || result.case.id !== ticketId) throw new Error('Unexpected case response');
      setSelectedTicket(result.case);
      setSelectedTicketOwnerId(requestedUserId);
      setRating(result.case.rating || null);
      requestAnimationFrame(() => detailRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }));
    } catch (error) {
      if (identityRef.current !== requestedUserId || accountGeneration.current !== generation || ticketRequestId.current !== requestId) return;
      if (error instanceof SupportApiError && error.kind === 'unauthenticated') onOpenAuth?.();
      setTicketLoadError(customerSupportError(error, 'Unable to load this support case.'));
    } finally {
      if (identityRef.current === requestedUserId && accountGeneration.current === generation && ticketRequestId.current === requestId) setTicketLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing || createBusy.current || subject.trim().length < 3 || issue.trim().length < 10 || issue.trim().length > 5000 || !categories.some(c => c.value === category)) return;
    if (!user) {
      onOpenAuth?.();
      return;
    }
    const requestedUserId = userId;
    const generation = accountGeneration.current;
    createBusy.current = true;
    setSubmittedAttempt(true);
    setSubmitting(true);
    setSubmitError(null);
    try {
      const refKind = categories.find(o => o.value === category)?.reference;
      const refId = reference.trim();
      const result = await createSupportCase({
        category,
        subject: subject.trim(),
        description: issue.trim(),
        reference: refKind && refId ? { kind: refKind, id: refId } : undefined,
        idempotencyKey: idempotencyKey.current,
      });
      if (!requestedUserId || identityRef.current !== requestedUserId || accountGeneration.current !== generation) return;
      if (!result.case?.id || !result.case.ticketNumber) throw new Error('The case confirmation was incomplete');
      setSubmittedTicket(result.case);
      setSubmittedTicketOwnerId(requestedUserId);
      setNotice(refId && result.referenceLinked === false
        ? 'Your case was created, but we could not link that reference to your account, so it was left off. Support can still help from your description.'
        : null);
      idempotencyKey.current = newIdempotencyKey();
      setReviewing(false); setSubmittedAttempt(false);
      setSubject('');
      setIssue('');
      setReference('');
      await loadTickets(0);
    } catch (error) {
      if (!requestedUserId || identityRef.current !== requestedUserId || accountGeneration.current !== generation) return;
      if (error instanceof SupportApiError && error.kind === 'unauthenticated') {
        onOpenAuth?.();
      } else {
        setSubmitError(customerSupportError(error, 'Could not confirm your case. Retry the same submission.'));
        if (error instanceof SupportApiError && error.kind === 'validation') { setSubmittedAttempt(false); setReviewing(false); }
      }
    } finally {
      if (requestedUserId && identityRef.current === requestedUserId && accountGeneration.current === generation) { createBusy.current = false; setSubmitting(false); }
    }
  };

  const sendMessage = async () => {
    if (replyBusy.current || !selectedTicket?.canReply || !ticketMessage.trim() || !userId || selectedTicketOwnerId !== userId) return;
    const requestedUserId = userId;
    const generation = accountGeneration.current;
    const requestedTicketId = selectedTicket.id;
    const detailRequestAtStart = ticketRequestId.current;
    replyBusy.current = true;
    setMessageSending(true);
    setMessageError(null);
    try {
      const result = await replyToSupportCase(requestedTicketId, ticketMessage.trim());
      if (identityRef.current !== requestedUserId || accountGeneration.current !== generation || ticketRequestId.current !== detailRequestAtStart || selectedTicketOwnerId !== requestedUserId) return;
      setSelectedTicket(result.case);
      setTicketMessage('');
      await loadTickets();
    } catch (error) {
      if (identityRef.current === requestedUserId && accountGeneration.current === generation && ticketRequestId.current === detailRequestAtStart) {
        if (error instanceof SupportApiError && error.kind === 'unauthenticated') onOpenAuth?.();
        else setMessageError(customerSupportError(error, 'Could not send your message.'));
      }
    } finally {
      if (identityRef.current === requestedUserId && accountGeneration.current === generation && ticketRequestId.current === detailRequestAtStart) { replyBusy.current = false; setMessageSending(false); }
    }
  };

  const submitRating = async () => {
    if (rateBusy.current || !selectedTicket?.canRate || !rating || !userId || selectedTicketOwnerId !== userId) return;
    const requestedUserId = userId;
    const generation = accountGeneration.current;
    const requestedTicketId = selectedTicket.id;
    const detailRequestAtStart = ticketRequestId.current;
    rateBusy.current = true;
    setRatingSending(true);
    setMessageError(null);
    try {
      const result = await rateSupportCase(requestedTicketId, rating, ratingNote.trim() || undefined);
      if (identityRef.current !== requestedUserId || accountGeneration.current !== generation || ticketRequestId.current !== detailRequestAtStart || selectedTicketOwnerId !== requestedUserId) return;
      setSelectedTicket(result.case);
      await loadTickets();
    } catch (error) {
      if (identityRef.current === requestedUserId && accountGeneration.current === generation && ticketRequestId.current === detailRequestAtStart) {
        if (error instanceof SupportApiError && error.kind === 'unauthenticated') onOpenAuth?.();
        else setMessageError(customerSupportError(error, 'Could not save your feedback.'));
      }
    } finally {
      if (identityRef.current === requestedUserId && accountGeneration.current === generation && ticketRequestId.current === detailRequestAtStart) { rateBusy.current = false; setRatingSending(false); }
    }
  };

  const scrollToForm = (preset?: string) => {
    if (preset && !reviewing && !subject.trim() && !issue.trim() && categories.some(c => c.value === preset)) {
      setCategory(preset); setReference('');
    }
    if (!userId) {
      try {
        if (preset) sessionStorage.setItem(AUTH_SUPPORT_TOPIC, preset);
        else sessionStorage.removeItem(AUTH_SUPPORT_TOPIC);
        sessionStorage.setItem(AUTH_SUPPORT_ACTION, 'create');
      } catch { /* no private data persisted */ }
      onOpenAuth?.(); return;
    }
    formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const trackCases = () => {
    if (!userId) {
      try { sessionStorage.removeItem(AUTH_SUPPORT_TOPIC); sessionStorage.setItem(AUTH_SUPPORT_ACTION, 'track'); } catch { /* optional */ }
      onOpenAuth?.(); return;
    }
    document.getElementById('my-cases')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const selectHelp = (value: HelpCategory, scroll = false) => {
    setHelpCategory(value);
    if (!reviewing && !subject.trim() && !issue.trim() && CASE_FROM_FAQ[value] && categories.some(c => c.value === CASE_FROM_FAQ[value])) {
      setCategory(CASE_FROM_FAQ[value]!); setReference('');
    }
    if (scroll) { setHelpSearch(''); document.getElementById('support-faq')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }); }
  };

  const openPath = (target: string) => {
    if (onNavigate) {
      onNavigate(target);
      return;
    }
    window.location.href = `/?nav=${encodeURIComponent(target)}`;
  };

  const referenceKind = categories.find(o => o.value === category)?.reference || null;
  const visibleTickets = userId && ticketsOwnerId === userId ? tickets : [];
  const visibleTicketsError = userId && ticketsOwnerId === userId ? ticketsError : null;
  const visibleSubmittedTicket = userId && submittedTicketOwnerId === userId ? submittedTicket : null;
  const visibleFiltered = visibleTickets.filter(t => caseFilter === 'all' || t.status === caseFilter || (caseFilter === 'active' && !['resolved','closed'].includes(t.status)));
  const activeCases = visibleFiltered.filter(ticket => !['resolved', 'closed'].includes(ticket.status));
  const pastCases = visibleFiltered.filter(ticket => ['resolved', 'closed'].includes(ticket.status));
  const renderTicket = (ticket: SupportCaseSummary) => {
    const status = STATUS_META[ticket.status] || { label: ticket.status, tone: 'bg-[#EEF7F5] text-[#4B5D6E] border-[#D7E7E4]' };
    return (
      <button key={ticket.id} type="button" onClick={() => void loadTicket(ticket.id)} className={`w-full text-left rounded-2xl border p-4 hover:border-[#176B87]/30 hover:shadow-sm transition-all ${selectedTicketId === ticket.id && selectedTicketOwnerId === userId ? 'border-[#176B87]/40 bg-[#F6FAF9]' : 'border-[#D7E7E4] bg-white'}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#176B87]">{ticketReference(ticket)}</p>
            <p className="mt-1 text-sm font-extrabold text-[#0A3340] truncate">{ticket.subject}</p>
            <p className="mt-1 text-[11px] text-[#64748B]">{categories.find(o => o.value === ticket.category)?.label || 'Support'} · {formatDate(ticket.createdAt)}</p>
            <p className="mt-1 text-xs text-[#64748B]">Updated {formatDate(ticket.updatedAt, true)} EAT · {NEXT_ACTION[ticket.status] || 'Check case details'}</p>
            {!!ticket.references?.length && <p className="resolution-reference-mini">{ticket.references.map(r => `${REFERENCE_LABEL[r.kind] || r.kind}: ${r.id}`).join(' · ')}</p>}
          </div>
          <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold ${status.tone}`}>{status.label}</span>
        </div>
      </button>
    );
  };

  return (
    <div className="resolution-centre">
      <section className="resolution-hero">
        <div className="resolution-hero-copy">
          <p className="resolution-eyebrow">KAYARD.KE Resolution Centre</p>
          <h1>One case number, the whole transaction.</h1>
          <p>Get help with your vehicle, auction, inspection, escrow or financing questions. Our support team is here to assist you every step of the way.</p>
          <div className="resolution-hero-actions">
            <button type="button" className="resolution-primary" onClick={() => scrollToForm(CASE_FROM_FAQ[helpCategory])}><Headset size={20}/> Open a support case <ArrowRight size={17}/></button>
            <button type="button" className="resolution-secondary" onClick={trackCases}><Ticket size={19}/>{userId ? 'View my cases' : 'Sign in to track cases'}</button>
          </div>
        </div>
        <div className="resolution-hero-media"><img src="/support/resolution-agent.webp" alt="Illustration of a Kenyan automotive marketplace support professional with a headset" width="1600" height="686" fetchPriority="high"/><p className="resolution-hero-message" aria-hidden="true">We’re here<br/>to help!</p></div>
      </section>

      <div className="resolution-search">
        <Search aria-hidden="true"/>
        <input aria-label="Search KAYARD.KE help" placeholder="Search for help… e.g. escrow, auction, inspection" value={helpSearch} onChange={e => setHelpSearch(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') document.getElementById('support-faq')?.scrollIntoView?.({block:'start'}); }}/>
        <select aria-label="Search help category" value={helpCategory} onChange={e => selectHelp(e.target.value as HelpCategory)}><option value="all">All Help</option>{HELP_OPTIONS.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
      </div>

      <section aria-labelledby="support-paths-heading">
        <div className="resolution-heading"><LayoutGrid/><div><h2 id="support-paths-heading">Where do you need help?</h2><p>Start with the part of KAYARD.KE you are using.</p></div></div>
        <div className="resolution-categories">
          {HELP_PATHS.map(path => <button key={path.id} type="button" aria-pressed={helpCategory === path.id} onClick={() => selectHelp(path.id, true)} className="resolution-category">
            <div><path.icon size={27} aria-hidden="true"/><ChevronRight size={16} aria-hidden="true"/></div><h3>{path.title}</h3><p>{path.text}</p>
          </button>)}
        </div>
      </section>

      <div className="resolution-body-grid">
        <SupportFAQ embedded category={helpCategory} onCategoryChange={selectHelp} search={helpSearch} onSearchChange={setHelpSearch} onContactSupport={scrollToForm} onNavigate={openPath} authenticated={Boolean(userId)} onOpenAuth={onOpenAuth}/>
        <aside className="resolution-desk">
          <div className="resolution-heading"><span className="resolution-desk-icon"><Headset size={28}/></span><div><h2>Resolution Desk</h2><p>Open a support case</p></div></div>
          <p>Tell us what happened and include the vehicle, auction, inspection or escrow reference when one is available.</p>
          <button type="button" className="resolution-primary" onClick={() => scrollToForm(CASE_FROM_FAQ[helpCategory])}><MessageSquare size={17}/> Open a support case <ArrowRight size={16}/></button>
          <div className="resolution-desk-case"><Ticket size={20}/><h3>Your cases</h3><p>Track support to resolution.</p><button type="button" className="resolution-secondary" onClick={trackCases}><UserRound size={16}/>{userId ? 'View your cases' : 'Sign in to view your cases'}</button></div>
        </aside>
      </div>

      {/* Case creation + current cases */}
      {userId && <section id="support-cases" ref={formRef} className="resolution-workspace grid grid-cols-1 xl:grid-cols-[1.05fr_.95fr] gap-5 scroll-mt-24">
        <Card className="p-5 sm:p-6 bg-white border-[#D7E7E4]">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              
              <h2 className="mt-1 text-xl font-black text-[#0A3340]">Open a support case</h2>
              <p className="mt-1 text-xs leading-5 text-[#64748B]">Review your details before creating a case.</p>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-bold text-[#64748B]"><Clock3 className="w-3.5 h-3.5 text-[#176B87]" /> Replies appear in your case</div>
          </div>

          {visibleSubmittedTicket ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <CheckCircle2 className="w-7 h-7 text-emerald-600" />
              <p className="mt-3 text-sm font-extrabold text-emerald-900">Case created</p>
              <p className="mt-1 text-xs">Step 5 — Confirmation · {STATUS_META[visibleSubmittedTicket.status]?.label || visibleSubmittedTicket.status}</p>
              <p className="mt-1 text-xs text-emerald-800">Reference: <strong>{ticketReference(visibleSubmittedTicket)}</strong></p>
              <p className="mt-2 text-xs leading-5 text-emerald-800">Your case is now with KAYARD.KE support. Open your case to see replies and status changes.{minutesLabel(visibleSubmittedTicket.expectations?.firstResponseMinutes) ? ` We aim to reply within ${minutesLabel(visibleSubmittedTicket.expectations.firstResponseMinutes)}.` : ''}</p>
              {notice && <p className="mt-2 text-xs font-semibold text-[#0A3340]">{notice}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => loadTicket(visibleSubmittedTicket.id)}>View case</Button>
                <Button variant="outline" size="sm" onClick={() => { setSubmittedTicket(null); setSubmittedTicketOwnerId(null); setNotice(null); }}>Open another case</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 resolution-case-form">
              {configUnavailable && <p role="status" className="resolution-inline-note">Current support options could not be refreshed. The existing options are shown and the server will validate your selection.</p>}
              {submitError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{submitError}</div>}<div hidden={reviewing} className="space-y-4"><div className="resolution-form-step"><span>1</span><h3>Select the issue</h3></div>
              
              <Select label="What is the issue about?" value={category} onChange={e => { setCategory(e.target.value); setReference(''); }} disabled={reviewing || submitting} options={categories.map(o => ({ value: o.value, label: o.label }))} />
              <div className="resolution-form-step"><span>2</span><h3>Identify the transaction</h3></div>
              {referenceKind && (
                <div>
                  <label htmlFor="support-reference" className="block text-xs font-bold text-[#12576D] mb-1.5">{REFERENCE_LABEL[referenceKind]} (optional)</label>
                  <input id="support-reference" maxLength={64} readOnly={reviewing || submitting} value={reference} onChange={e => setReference(e.target.value)} placeholder="Paste the record ID, if available" className="w-full rounded-xl border border-[#D7E7E4] px-3.5 py-3 text-sm text-[#0A3340] outline-none focus:border-[#176B87] focus:ring-2 focus:ring-[#176B87]/10" />
                  {reference.trim() && !UUID_RE.test(reference.trim()) && <p className="mt-1 text-[11px] text-[#12576D]">That does not look like a supported record ID. It will not be linked; add any human-readable reference in your description.</p>}
                </div>
              )}
              {!referenceKind && <p className="resolution-inline-note">No linked-reference field is supported for this topic. Include relevant case or transaction information in your description.</p>}
              <div className="resolution-form-step"><span>3</span><h3>Describe the problem</h3></div>
              <div>
                <label htmlFor="support-subject" className="block text-xs font-bold text-[#12576D] mb-1.5">Short summary</label>
                <input id="support-subject" value={subject} maxLength={200} readOnly={reviewing || submitting} onChange={e => setSubject(e.target.value)} placeholder="e.g. Escrow payment not showing" className="w-full rounded-xl border border-[#D7E7E4] px-3.5 py-3 text-sm text-[#0A3340] outline-none focus:border-[#176B87] focus:ring-2 focus:ring-[#176B87]/10" />
              </div>
              <Textarea label="What happened?" rows={5} maxLength={5000} readOnly={reviewing || submitting} value={issue} onChange={e => setIssue(e.target.value)} placeholder="Explain the problem, what you expected, and what you need resolved…" />
              <p className="resolution-inline-note">Text only — file attachments are not currently supported. Do not send passwords, OTPs or unnecessary financial credentials in a support description.</p>
              </div>{reviewing && <div className="resolution-review"><div className="resolution-form-step"><span>4</span><h3>Review your case</h3></div><dl><dt>Topic</dt><dd>{categories.find(c => c.value === category)?.label}</dd><dt>Subject</dt><dd>{subject}</dd><dt>Reference</dt><dd>{referenceKind && reference.trim() ? `${reference.trim()} (subject to server verification)` : 'No linked reference requested'}</dd><dt>Description</dt><dd>{issue}</dd></dl>{submittedAttempt && <p className="resolution-inline-note">If the result is uncertain, retry this exact submission to avoid a duplicate case.</p>}</div>}
              <div className="resolution-form-actions">
                {reviewing ? <>
                  {!submittedAttempt && <Button type="button" variant="outline" size="md" onClick={() => setReviewing(false)}><ArrowLeft size={16}/> Edit details</Button>}
                  <Button type="submit" variant="primary" size="md" disabled={submitting}>{submitting ? <span className="inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Creating case…</span> : 'Create support case'}</Button>
                </> : <Button type="button" variant="primary" size="md" disabled={submitting || subject.trim().length < 3 || issue.trim().length < 10 || issue.trim().length > 5000} onClick={() => { setSubmitError(null); setReviewing(true); }}>Review case <ArrowRight size={16}/></Button>}
              </div>
            </form>
          )}
        </Card>

        <Card className="p-5 sm:p-6 bg-white border-[#D7E7E4]" id="my-cases">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <div className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#176B87]"><MessageSquare className="w-3.5 h-3.5" /> Your cases</div>
              <h2 className="mt-1 text-xl font-black text-[#0A3340]">My Support Cases</h2><p className="mt-1 text-xs text-[#64748B]">Track support to resolution</p>
            </div>
            {user && <button type="button" onClick={() => void loadTickets()} className="w-9 h-9 rounded-xl border border-[#D7E7E4] flex items-center justify-center text-[#64748B] hover:text-[#176B87] hover:border-[#176B87]/30" aria-label="Refresh support cases"><RefreshCw className={`w-4 h-4 ${ticketsLoading ? 'animate-spin' : ''}`} /></button>}
          </div>

          {userId && <div className="resolution-case-filter"><label htmlFor="support-case-status">Filter cases on this page</label><select id="support-case-status" value={caseFilter} onChange={e => setCaseFilter(e.target.value)}><option value="all">All cases</option><option value="active">Active</option>{Object.entries(STATUS_META).map(([code,meta]) => <option key={code} value={code}>{meta.label}</option>)}</select></div>}
          {!user ? (
            <div className="rounded-2xl bg-[#F6FAF9] border border-[#D7E7E4] p-5 text-center">
              <Ticket className="w-7 h-7 mx-auto text-[#BDE5DE]" />
              <p className="mt-2 text-xs font-bold text-[#64748B]">Your cases appear here after sign in.</p>
            </div>
          ) : ticketsLoading && visibleTickets.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#64748B]"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />Loading your cases…</div>
          ) : visibleTickets.length === 0 && visibleTicketsError ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">{visibleTicketsError}</div>
          ) : visibleTickets.length === 0 ? (
            <div className="rounded-2xl bg-[#F6FAF9] border border-[#D7E7E4] p-6 text-center">
              <LifeBuoy className="w-7 h-7 mx-auto text-[#176B87]" />
              <p className="mt-2 text-sm font-extrabold text-[#0A3340]">No support cases yet</p>
              <p className="mt-1 text-xs text-[#64748B]">When you open one, its status, messages and resolution history will appear here.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleTicketsError && <div role="status" className="rounded-xl border border-[#D7E7E4] bg-[#F6FAF9] p-3 text-xs text-[#12576D]">{visibleTicketsError} Your previously loaded cases are still shown below.</div>}
              {visibleFiltered.length === 0 && <p className="resolution-inline-note">No cases match this filter on this page.</p>}
              {activeCases.length > 0 && <div className="space-y-2.5"><p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Active</p>{activeCases.map(renderTicket)}</div>}
              {pastCases.length > 0 && <div className="space-y-2.5"><p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Resolved &amp; closed</p>{pastCases.map(renderTicket)}</div>}
            </div>
          )}
          {userId && ticketTotal > pageSize && <div className="resolution-pagination"><span>Page {page + 1} · {ticketTotal} cases</span><Button size="sm" variant="outline" disabled={ticketsLoading || page === 0} onClick={() => void loadTickets(page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={ticketsLoading || (page+1)*pageSize >= ticketTotal} onClick={() => void loadTickets(page+1)}>Next</Button></div>}
        </Card>
      </section>}

      {/* Selected case detail */}
      {selectedTicketId && userId && selectedTicketOwnerId === userId && (
        <section ref={detailRef} className="resolution-detail rounded-[26px] border border-[#D7E7E4] bg-white shadow-sm overflow-hidden scroll-mt-24">
          <div className="px-5 sm:px-6 py-5 bg-[#F6FAF9] border-b border-[#D7E7E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#176B87]">Support case</p>
              <h2 className="mt-1 text-lg font-black text-[#0A3340]">{selectedTicket ? ticketReference(selectedTicket) : 'Support case'}</h2>
              {selectedTicket && <p className="text-sm font-bold">{selectedTicket.subject}</p>}
            </div>
            {selectedTicket && <span className={`self-start sm:self-auto rounded-full border px-3 py-1 text-[10px] font-bold ${(STATUS_META[selectedTicket.status] || STATUS_META.open).tone}`}>{(STATUS_META[selectedTicket.status] || { label: selectedTicket.status }).label}</span>}
          </div>

          {ticketLoading ? (
            <div className="py-12 text-center text-xs text-[#64748B]"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />Loading case history…</div>
          ) : ticketLoadError ? (
            <div className="p-5 sm:p-6">
              <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{ticketLoadError}</div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => void loadTicket(selectedTicketId!)}>Try again</Button>
                <Button variant="outline" size="sm" onClick={() => { setSelectedTicketId(null); setSelectedTicket(null); setSelectedTicketOwnerId(null); setTicketLoadError(null); }}>Back to your cases</Button>
              </div>
            </div>
          ) : !selectedTicket ? (
            <div className="py-10 text-center text-xs text-[#64748B]">This case is not available. Refresh your cases and try again.</div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px]">
              <div className="p-5 sm:p-6 border-b lg:border-b-0 lg:border-r border-[#D7E7E4]">
                {messageError && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{messageError}</div>}
                <div className="rounded-2xl bg-[#F6FAF9] border border-[#D7E7E4] p-4">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Original request</p>
                  <p className="mt-2 text-sm leading-6 text-[#12576D] whitespace-pre-wrap">{selectedTicket.description}</p>
                </div>

                <div className="mt-5 space-y-3">
                  {(selectedTicket.messages || []).map((message, index) => (
                    <div key={message.id || `${message.createdAt || 'message'}-${index}`} className={`resolution-message ${message.from === 'you' ? 'customer' : 'support'} rounded-2xl border border-[#D7E7E4] p-4`}>
                      <div className="flex items-center justify-between gap-3 mb-2"><span className="text-[10px] font-extrabold uppercase tracking-wider text-[#176B87]">{message.from === 'you' ? 'You' : 'KAYARD.KE Support'}</span><span className="text-[10px] text-[#94A3B8]">{formatDate(message.createdAt, true)} EAT</span></div>
                      <p className="text-sm leading-6 text-[#12576D] whitespace-pre-wrap">{message.content}</p>
                    </div>
                  ))}
                </div>

                {selectedTicket.canReply ? (
                  <div className="mt-5">
                    <label htmlFor="support-case-reply" className="block text-xs font-bold text-[#12576D] mb-1.5">{selectedTicket.status === 'resolved' ? 'Not fixed? Reply to reopen this case' : 'Reply to this case'}</label>
                    <textarea id="support-case-reply" aria-label="Reply to support case" value={ticketMessage} maxLength={5000} onChange={e => setTicketMessage(e.target.value)} rows={4} placeholder="Add information or reply to the support team…" className="w-full rounded-2xl border border-[#D7E7E4] px-4 py-3 text-sm outline-none focus:border-[#176B87] focus:ring-2 focus:ring-[#176B87]/10" />
                    <div className="mt-2 flex justify-end"><Button variant="primary" size="sm" disabled={messageSending || !ticketMessage.trim()} onClick={() => void sendMessage()}>{messageSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Send className="w-3.5 h-3.5" /> Send reply</>}</Button></div>
                  </div>
                ) : (
                  <p className="mt-5 rounded-xl bg-[#F6FAF9] border border-[#D7E7E4] p-3 text-xs text-[#64748B]">{selectedTicket.status === 'closed' ? 'This case is closed.' : 'The reply window for this case is no longer available.'} If you still need help, open a new case.</p>
                )}
              </div>

              <aside className="p-5 sm:p-6 space-y-5">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Case information</p>
                  <p className="mt-2 text-sm font-bold">{NEXT_ACTION[selectedTicket.status] || 'Check case details'}</p>
                  <p className="mt-1 text-xs">{categories.find(c => c.value === selectedTicket.category)?.label || selectedTicket.category}</p>
                  {(selectedTicket.references || []).map(r => <div className="resolution-linked-reference" key={`${r.kind}-${r.id}`}><strong>{REFERENCE_LABEL[r.kind] || r.kind}</strong><span>{r.id}</span></div>)}
                  <p className="mt-4 text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Case timing</p>
                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between gap-3"><span className="text-[#64748B]">Created</span><strong className="text-[#12576D]">{formatDate(selectedTicket.createdAt)}</strong></div>
                    <div className="flex justify-between gap-3"><span className="text-[#64748B]">Last update</span><strong className="text-[#12576D]">{formatDate(selectedTicket.updatedAt)}</strong></div>
                    {minutesLabel(selectedTicket.expectations?.firstResponseMinutes) && <div className="flex justify-between gap-3"><span className="text-[#64748B]">We aim to reply within</span><strong className="text-[#12576D]">{minutesLabel(selectedTicket.expectations?.firstResponseMinutes)}</strong></div>}
                    {selectedTicket.resolvedAt && <div className="flex justify-between gap-3"><span className="text-[#64748B]">Resolved</span><strong className="text-[#12576D]">{formatDate(selectedTicket.resolvedAt)}</strong></div>}
                  </div>
                </div>

                {selectedTicket.canRate && (
                  <div className="pt-4 border-t border-[#D7E7E4]">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">How was the resolution?</p>
                    <div className="mt-3 flex gap-2">
                      {[1, 2, 3, 4, 5].map(value => <button key={value} type="button" aria-label={`Rate support resolution ${value} out of 5`} aria-pressed={rating === value} onClick={() => setRating(value)} className={`w-9 h-9 rounded-xl text-xs font-extrabold ${rating === value ? 'bg-[#176B87] text-white' : 'bg-[#EEF7F5] text-[#4B5D6E] hover:bg-[#EEF7F5] hover:text-[#176B87]'}`}>{value}</button>)}
                    </div>
                    <textarea aria-label="Additional feedback about the resolution (optional)" value={ratingNote} maxLength={1000} onChange={e => setRatingNote(e.target.value)} rows={3} placeholder="Optional feedback" className="mt-3 w-full rounded-xl border border-[#D7E7E4] px-3 py-2.5 text-xs outline-none focus:border-[#176B87]" />
                    <Button variant="outline" size="sm" className="mt-2 w-full" disabled={!rating || ratingSending} onClick={() => void submitRating()}>{ratingSending ? 'Saving…' : 'Save feedback'}</Button>
                  </div>
                )}

                {selectedTicket.rating != null && (
                  <div className="pt-4 border-t border-[#D7E7E4] text-xs text-[#64748B]">You rated this case <strong>{selectedTicket.rating}/5</strong>. Thank you.</div>
                )}

                <div className="pt-4 border-t border-[#D7E7E4]">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Need another service?</p>
                  <button type="button" onClick={() => scrollToForm()} className="mt-2 inline-flex items-center gap-2 text-xs font-extrabold text-[#176B87] hover:underline">Open another case <ArrowRight className="w-3.5 h-3.5" /></button>
                </div>
              </aside>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default SupportView;
