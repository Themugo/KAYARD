import React, { useEffect, useMemo, useRef, useState } from 'react';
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
} from 'lucide-react';
import { PageHeader, Card, Select, Textarea, Button } from '../components/ui';
import SupportFAQ, { type FAQCategory } from './SupportFAQ';
import {
  createSupportCase,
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

const HELP_PATHS = [
  { id: 'marketplace', icon: Car, title: 'Buying & selling', text: 'Listing, seller, vehicle or transaction questions.', nav: 'gallery' },
  { id: 'auction', icon: Gavel, title: 'Auctions', text: 'Bidding, auction outcomes and bidder access.', nav: 'auctions' },
  { id: 'inspection', icon: ClipboardCheck, title: 'Inspection', text: 'Orders, providers, reports and inspection findings.', nav: 'inspections' },
  { id: 'escrow', icon: LockKeyhole, title: 'Escrow & payments', text: 'Funding, release, disputes, refunds and payout questions.', nav: 'escrow' },
  { id: 'financing', icon: Landmark, title: 'Financing', text: 'Application guidance and lender-process questions.', nav: 'financing' },
  { id: 'service_provider', icon: ShieldCheck, title: 'Automotive services', text: 'Service providers and bookings.', nav: 'inspections' },
  { id: 'transfer', icon: RefreshCw, title: 'Transfer & ownership', text: 'Logbook and ownership questions.', nav: 'gallery' },
  { id: 'technical', icon: LifeBuoy, title: 'Technical issues', text: 'Website and application problems.', nav: 'support' },
  { id: 'account', icon: UserRound, title: 'Account & access', text: 'Sign-in, missing transactions and account access.', nav: 'profile' },
];

// Mirrors backend/services/support/supportPolicy.js (the server validates; this only drives the form).
const CATEGORY_OPTIONS: { value: string; label: string; reference: SupportReferenceKind | null }[] = [
  { value: 'marketplace', label: 'Buying or listing a vehicle', reference: 'vehicle' },
  { value: 'seller', label: 'Selling or my listings', reference: 'vehicle' },
  { value: 'auction', label: 'Auctions and bidding', reference: 'auction' },
  { value: 'inspection', label: 'Inspections', reference: 'inspection' },
  { value: 'service_provider', label: 'Automotive service providers', reference: 'inspection' },
  { value: 'escrow', label: 'Escrow and payment protection', reference: 'escrow' },
  { value: 'financing', label: 'Financing', reference: null },
  { value: 'transfer', label: 'Ownership transfer', reference: 'vehicle' },
  { value: 'account', label: 'My account and verification', reference: null },
  { value: 'technical', label: 'Something is not working', reference: null },
  { value: 'general', label: 'Something else', reference: null },
];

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

function formatDate(value?: string) {
  if (!value) return 'Recently';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return new Intl.DateTimeFormat('en-KE', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

function ticketReference(ticket: Pick<SupportCaseSummary, 'id' | 'ticketNumber'>) {
  return ticket.ticketNumber || `Case ${ticket.id.slice(0, 8).toUpperCase()}`;
}

/** Never expose raw 5xx/database messages in a public customer surface. */
function customerSupportError(error: unknown, fallback: string): string {
  if (!(error instanceof SupportApiError)) return fallback;
  switch (error.kind) {
    case 'network': return 'We could not reach KAYARD.KE. Check your connection and try again; this same attempt can be retried without creating a duplicate case.';
    case 'unauthenticated': return 'Your session may have expired. Sign in again to continue.';
    case 'forbidden': return 'You do not have permission to access this support case.';
    case 'not_found': return 'This support case could not be found or is no longer available to this account.';
    case 'conflict': return error.message || 'This case changed before your update was saved. Refresh and try again.';
    case 'validation': return error.message || fallback;
    case 'rate_limited': return 'Too many attempts. Please wait a moment and try again.';
    case 'server': return 'Support is temporarily unavailable. Please try again shortly.';
    default: return fallback;
  }
}

export const SupportView: React.FC<SupportViewProps> = ({ user, onOpenAuth, onNavigate }) => {
  const formRef = useRef<HTMLDivElement>(null);
  const [faqCategory, setFaqCategory] = useState<FAQCategory>('all');
  const [review, setReview] = useState(false);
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

  const loadTickets = async () => {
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
      const result = await getMySupportCases();
      if (identityRef.current !== requestedUserId || accountGeneration.current !== generation || ticketsRequestId.current !== requestId) return;
      setTickets(result.cases || []);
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
    setReview(false);
    setSubject('');
    setIssue('');
    setReference('');
    setSubmitting(false);
    setMessageSending(false);
    setRatingSending(false);
    idempotencyKey.current = newIdempotencyKey();
    if (userId) void loadTickets();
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
    setTicketLoading(true);
    setTicketLoadError(null);
    setMessageError(null);
    try {
      const result = await getSupportCase(ticketId);
      if (identityRef.current !== requestedUserId || accountGeneration.current !== generation || ticketRequestId.current !== requestId) return;
      setSelectedTicket(result.case);
      setSelectedTicketOwnerId(requestedUserId);
      setRating(result.case.rating || null);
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
    if (issue.trim().length < 10 || subject.trim().length < 3) return;
    if (!review) { setReview(true); return; }
    if (!user) {
      onOpenAuth?.();
      return;
    }
    const requestedUserId = userId;
    const generation = accountGeneration.current;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const refKind = CATEGORY_OPTIONS.find(o => o.value === category)?.reference;
      const refId = reference.trim();
      const result = await createSupportCase({
        category,
        subject: subject.trim(),
        description: issue.trim(),
        reference: refKind && refId ? { kind: refKind, id: refId } : undefined,
        idempotencyKey: idempotencyKey.current,
      });
      if (!requestedUserId || identityRef.current !== requestedUserId || accountGeneration.current !== generation) return;
      setSubmittedTicket(result.case);
      setSubmittedTicketOwnerId(requestedUserId);
      setNotice(refId && result.referenceLinked === false
        ? 'Your case was created, but we could not link that reference to your account, so it was left off. Support can still help from your description.'
        : null);
      idempotencyKey.current = newIdempotencyKey();
      setReview(false);
      setSubject('');
      setIssue('');
      setReference('');
      await loadTickets();
    } catch (error) {
      if (!requestedUserId || identityRef.current !== requestedUserId || accountGeneration.current !== generation) return;
      if (error instanceof SupportApiError && error.kind === 'unauthenticated') {
        onOpenAuth?.();
      } else {
        setSubmitError(customerSupportError(error, 'Could not submit your case. Please try again.'));
      }
    } finally {
      if (requestedUserId && identityRef.current === requestedUserId && accountGeneration.current === generation) setSubmitting(false);
    }
  };

  const sendMessage = async () => {
    if (!selectedTicket || !ticketMessage.trim() || !userId || selectedTicketOwnerId !== userId) return;
    const requestedUserId = userId;
    const generation = accountGeneration.current;
    const requestedTicketId = selectedTicket.id;
    const detailRequestAtStart = ticketRequestId.current;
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
      if (identityRef.current === requestedUserId && accountGeneration.current === generation && ticketRequestId.current === detailRequestAtStart) setMessageSending(false);
    }
  };

  const submitRating = async () => {
    if (!selectedTicket || !rating || !userId || selectedTicketOwnerId !== userId) return;
    const requestedUserId = userId;
    const generation = accountGeneration.current;
    const requestedTicketId = selectedTicket.id;
    const detailRequestAtStart = ticketRequestId.current;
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
      if (identityRef.current === requestedUserId && accountGeneration.current === generation && ticketRequestId.current === detailRequestAtStart) setRatingSending(false);
    }
  };

  const scrollToForm = () => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const openPath = (target: string) => {
    if (onNavigate) {
      onNavigate(target);
      return;
    }
    window.location.href = `/?nav=${encodeURIComponent(target)}`;
  };

  const referenceKind = CATEGORY_OPTIONS.find(o => o.value === category)?.reference || null;
  const visibleTickets = userId && ticketsOwnerId === userId ? tickets : [];
  const visibleTicketsError = userId && ticketsOwnerId === userId ? ticketsError : null;
  const visibleSubmittedTicket = userId && submittedTicketOwnerId === userId ? submittedTicket : null;
  const activeCases = useMemo(() => visibleTickets.filter(ticket => !['resolved', 'closed'].includes(ticket.status)), [visibleTickets]);
  const pastCases = useMemo(() => visibleTickets.filter(ticket => ['resolved', 'closed'].includes(ticket.status)), [visibleTickets]);
  const renderTicket = (ticket: SupportCaseSummary) => {
    const status = STATUS_META[ticket.status] || { label: ticket.status, tone: 'bg-[#EEF7F5] text-[#4B5D6E] border-[#D7E7E4]' };
    return (
      <button key={ticket.id} type="button" onClick={() => void loadTicket(ticket.id)} className={`w-full text-left rounded-2xl border p-4 hover:border-[#176B87]/30 hover:shadow-sm transition-all ${selectedTicketId === ticket.id && selectedTicketOwnerId === userId ? 'border-[#176B87]/40 bg-[#F6FAF9]' : 'border-[#D7E7E4] bg-white'}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#176B87]">{ticketReference(ticket)}</p>
            <p className="mt-1 text-sm font-extrabold text-[#0A3340] truncate">{ticket.subject}</p>
            <p className="mt-1 text-[11px] text-[#64748B]">{CATEGORY_OPTIONS.find(o => o.value === ticket.category)?.label || 'Support'} · {formatDate(ticket.createdAt)}</p>
          </div>
          <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold ${status.tone}`}>{status.label}</span>
        </div>
      </button>
    );
  };

  return (
    <div className="support-resolution space-y-6 pb-12">
      {/* Premium support command header */}
      <section className="rounded-[30px] overflow-hidden border border-[#D7E7E4] bg-white shadow-sm">
        <div className="relative overflow-hidden bg-[#E5F7F8] text-[#0A3340] dark:bg-[#103A48] dark:text-white grid lg:grid-cols-[1.1fr_.9fr]">
          <div className="absolute -right-24 -top-24 w-72 h-72 rounded-full border border-white/5" />
          <div className="absolute right-8 bottom-[-100px] w-56 h-56 rounded-full bg-[#13B8A6]/10 blur-3xl" />
          <div className="relative z-10 px-5 py-8 sm:px-8 lg:py-10">
            <div className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#176B87] dark:text-[#9BE5D9]">
              <LifeBuoy className="w-4 h-4" /> KAYARD.KE Resolution Center
            </div>
            <h1 className="mt-3 text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.02]">One case number, the whole transaction.</h1>
            <p className="mt-4 max-w-2xl text-sm sm:text-base leading-6 text-[#12576D] dark:text-[#BDE5DE]">Get help with your vehicle, auction, inspection, escrow or financing questions. Our support team is here to assist you every step of the way.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={scrollToForm} className="inline-flex items-center gap-2 rounded-xl bg-[#006B79] text-white px-4 py-3 text-xs font-extrabold hover:bg-[#12576D] transition-colors">
                Open a support case <ArrowRight className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => user ? document.getElementById('my-cases')?.scrollIntoView({ behavior: 'smooth' }) : onOpenAuth?.()} className="inline-flex items-center gap-2 rounded-xl border border-[#176B87] text-[#12576D] dark:text-white px-4 py-3 text-xs font-extrabold hover:bg-white/10 transition-colors">
                {user ? 'View my cases' : 'Sign in to track cases'} <Ticket className="w-4 h-4" />
              </button>
            </div>
          </div>
          <div className="hidden lg:flex relative overflow-hidden items-center justify-center bg-gradient-to-br from-[#13B8A6] to-[#06465A] text-white p-8" aria-hidden="true">
            <div className="absolute w-80 h-80 rounded-full border border-white/20" />
            <div className="relative text-center"><LifeBuoy className="w-24 h-24 mx-auto mb-4" strokeWidth={1.2} /><p className="text-3xl font-black">We're here to help!</p><p className="mt-2 text-sm text-white/80">KAYARD.KE Resolution Centre</p></div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-[#D7E7E4]">
          {[
            { icon: Search, title: 'Find an answer', text: 'Checked against how KAYARD.KE works' },
            { icon: Ticket, title: 'Open a case', text: 'A case number the moment you submit' },
            { icon: MessageSquare, title: 'Continue the case', text: 'Reply from your account — nothing restarts' },
            { icon: ShieldCheck, title: 'Reach resolution', text: 'Status stays visible until it is closed' },
          ].map(item => (
            <div key={item.title} className="px-4 py-4 sm:px-5">
              <item.icon className="w-4 h-4 text-[#176B87]" />
              <p className="mt-2 text-xs font-extrabold text-[#0A3340]">{item.title}</p>
              <p className="mt-0.5 text-[11px] text-[#64748B]">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Whole-business entry points */}
      <section aria-labelledby="support-paths-heading">
        <div className="flex items-end justify-between gap-4 mb-3">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#176B87]">Where do you need help?</p>
            <h2 id="support-paths-heading" className="mt-1 text-xl sm:text-2xl font-black tracking-tight text-[#0A3340]">Start with the part of KAYARD.KE you are using.</h2>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {HELP_PATHS.map(path => (
            <button key={path.id} type="button" onClick={() => { setCategory(path.id); setReference(''); setReview(false); setFaqCategory(({ auction: 'auctions', inspection: 'inspections', service_provider: 'inspections', technical: 'all' } as Record<string, FAQCategory>)[path.id] || path.id as FAQCategory); document.getElementById('support-knowledge-heading')?.scrollIntoView({ behavior: 'smooth' }); }} className="group text-left rounded-2xl border border-[#D7E7E4] bg-white p-4 hover:border-[#176B87]/30 hover:shadow-sm transition-all">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#EEF7F5] text-[#176B87] flex items-center justify-center shrink-0"><path.icon className="w-5 h-5" /></div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-[#0A3340]">{path.title}</p>
                  <p className="mt-1 text-xs leading-5 text-[#64748B]">{path.text}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-[#BDE5DE] group-hover:text-[#176B87] mt-1" />
              </div>
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-4 xl:grid-cols-[1fr_300px] items-start"><SupportFAQ selectedHelpCategory={faqCategory} onContactSupport={scrollToForm} onNavigate={openPath} onOpenAuth={onOpenAuth} /><aside className="rounded-2xl border border-[#D7E7E4] bg-[#E5F7F8] dark:bg-[#103A48] p-5"><LifeBuoy className="w-9 h-9 text-[#176B87]"/><h2 className="mt-3 text-xl font-black">Resolution desk</h2><p className="my-3 text-sm">Tell us what happened and include a relevant transaction reference when available.</p><Button variant="primary" onClick={scrollToForm}>Open a support case</Button><div className="mt-4"><Button variant="outline" onClick={() => user ? document.getElementById('my-cases')?.scrollIntoView({behavior:'smooth'}) : onOpenAuth?.()}>{user ? 'View your cases' : 'Sign in to view your cases'}</Button></div></aside></div>

      {/* Case creation + current cases */}
      <section id="support-cases" ref={formRef} className="grid grid-cols-1 xl:grid-cols-[1.05fr_.95fr] gap-5 scroll-mt-24">
        <Card className="p-5 sm:p-6 bg-white border-[#D7E7E4]">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div>
              <div className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#176B87]"><Ticket className="w-3.5 h-3.5" /> Resolution desk</div>
              <h2 className="mt-1 text-xl font-black text-[#0A3340]">Open a support case</h2>
              <p className="mt-1 text-xs leading-5 text-[#64748B]">Tell us what happened and include the vehicle, auction, inspection or escrow reference when one is available.</p>
            </div>
            <div className="hidden sm:flex items-center gap-1.5 text-[10px] font-bold text-[#64748B]"><Clock3 className="w-3.5 h-3.5 text-[#176B87]" /> Replies appear in your case</div>
          </div>

          {!user ? (
            <div className="rounded-2xl border border-[#D7E7E4] bg-[#F6FAF9] p-5">
              <UserRound className="w-6 h-6 text-[#176B87]" />
              <h3 className="mt-3 text-sm font-extrabold text-[#0A3340]">Sign in to create and track a case</h3>
              <p className="mt-1 text-xs leading-5 text-[#64748B]">Support cases are tied to your authenticated account so replies and transaction references stay with the right customer.</p>
              <Button variant="primary" size="md" className="mt-4" onClick={() => onOpenAuth?.()}>Sign in</Button>
            </div>
          ) : visibleSubmittedTicket ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <CheckCircle2 className="w-7 h-7 text-emerald-600" />
              <p className="mt-3 text-sm font-extrabold text-emerald-900">Case created</p>
              <p className="mt-1 text-xs text-emerald-800">Reference: <strong>{ticketReference(visibleSubmittedTicket)}</strong></p>
              <p className="mt-2 text-xs leading-5 text-emerald-800">Your case is now with KAYARD.KE support. Replies and status changes appear in this page and in your notifications.{minutesLabel(visibleSubmittedTicket.expectations?.firstResponseMinutes) ? ` We aim to reply within ${minutesLabel(visibleSubmittedTicket.expectations.firstResponseMinutes)}.` : ''}</p>
              {notice && <p className="mt-2 text-xs font-semibold text-[#0A3340]">{notice}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="primary" size="sm" onClick={() => loadTicket(visibleSubmittedTicket.id)}>View case</Button>
                <Button variant="outline" size="sm" onClick={() => { setSubmittedTicket(null); setSubmittedTicketOwnerId(null); }}>Open another case</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {submitError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">{submitError}</div>}
              {!review ? <><Select label="What is the issue about?" value={category} onChange={e => { setCategory(e.target.value); setReference(''); }} options={CATEGORY_OPTIONS.map(o => ({ value: o.value, label: o.label }))} />
              <div>
                <label htmlFor="support-subject" className="block text-xs font-bold text-[#12576D] mb-1.5">Short summary</label>
                <input id="support-subject" value={subject} maxLength={200} onChange={e => setSubject(e.target.value)} placeholder="e.g. Escrow payment not showing" className="w-full rounded-xl border border-[#D7E7E4] px-3.5 py-3 text-sm text-[#0A3340] outline-none focus:border-[#176B87] focus:ring-2 focus:ring-[#176B87]/10" />
              </div>
              {referenceKind && (
                <div>
                  <label htmlFor="support-reference" className="block text-xs font-bold text-[#12576D] mb-1.5">{REFERENCE_LABEL[referenceKind]} (optional)</label>
                  <input id="support-reference" value={reference} onChange={e => setReference(e.target.value)} placeholder="Paste the ID from the page or email" className="w-full rounded-xl border border-[#D7E7E4] px-3.5 py-3 text-sm text-[#0A3340] outline-none focus:border-[#176B87] focus:ring-2 focus:ring-[#176B87]/10" />
                  {reference.trim() && !UUID_RE.test(reference.trim()) && <p className="mt-1 text-[11px] text-[#12576D]">That does not look like a valid ID, so it will not be linked.</p>}
                </div>
              )}
              <Textarea label="What happened?" rows={6} value={issue} onChange={e => setIssue(e.target.value)} placeholder="Explain the problem, what you expected, and what you need resolved…" />
              </> : <div className="rounded-xl border border-[#D7E7E4] p-4 space-y-3"><h3 className="font-bold">Review your support case</h3><p>{CATEGORY_OPTIONS.find(o => o.value === category)?.label}</p><p className="font-semibold">{subject}</p><p className="whitespace-pre-wrap break-words">{issue}</p>{reference && <p className="break-all">Reference: {reference} (subject to verification)</p>}<Button type="button" variant="outline" onClick={() => setReview(false)} disabled={submitting}>Edit details</Button></div>}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <p className="text-[11px] text-[#64748B]">Do not send passwords, OTPs or unnecessary financial credentials in a support description.</p>
                <Button type="submit" variant="primary" size="md" disabled={submitting || subject.trim().length < 3 || issue.trim().length < 10}>{submitting ? <span className="inline-flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Creating case…</span> : review ? 'Create support case' : 'Review case'}</Button>
              </div>
            </form>
          )}
        </Card>

        <Card className="p-5 sm:p-6 bg-white border-[#D7E7E4]" id="my-cases">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <div className="inline-flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#176B87]"><MessageSquare className="w-3.5 h-3.5" /> Your cases</div>
              <h2 className="mt-1 text-xl font-black text-[#0A3340]">Track support to resolution</h2>
            </div>
            {user && <button type="button" onClick={() => void loadTickets()} className="w-9 h-9 rounded-xl border border-[#D7E7E4] flex items-center justify-center text-[#64748B] hover:text-[#176B87] hover:border-[#176B87]/30" aria-label="Refresh support cases"><RefreshCw className={`w-4 h-4 ${ticketsLoading ? 'animate-spin' : ''}`} /></button>}
          </div>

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
              {activeCases.length > 0 && <div className="space-y-2.5"><p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Active</p>{activeCases.map(renderTicket)}</div>}
              {pastCases.length > 0 && <div className="space-y-2.5"><p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Resolved &amp; closed</p>{pastCases.map(renderTicket)}</div>}
            </div>
          )}
        </Card>
      </section>

      {/* Selected case detail */}
      {selectedTicketId && userId && selectedTicketOwnerId === userId && (
        <section className="rounded-[26px] border border-[#D7E7E4] bg-white shadow-sm overflow-hidden scroll-mt-24">
          <div className="px-5 sm:px-6 py-5 bg-[#F6FAF9] border-b border-[#D7E7E4] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#176B87]">Support case</p>
              <h2 className="mt-1 text-lg font-black text-[#0A3340]">{selectedTicket ? ticketReference(selectedTicket) : 'Loading case…'}</h2>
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
                    <div key={message.id || `${message.createdAt || 'message'}-${index}`} className="rounded-2xl border border-[#D7E7E4] p-4">
                      <div className="flex items-center justify-between gap-3 mb-2"><span className="text-[10px] font-extrabold uppercase tracking-wider text-[#176B87]">{message.from === 'you' ? 'You' : 'KAYARD.KE Support'}</span><span className="text-[10px] text-[#94A3B8]">{formatDate(message.createdAt)}</span></div>
                      <p className="text-sm leading-6 text-[#12576D] whitespace-pre-wrap">{message.content}</p>
                    </div>
                  ))}
                </div>

                {selectedTicket.canReply ? (
                  <div className="mt-5">
                    <label htmlFor="support-case-reply" className="block text-xs font-bold text-[#12576D] mb-1.5">{selectedTicket.status === 'resolved' ? 'Not fixed? Reply to reopen this case' : 'Reply to this case'}</label>
                    <textarea id="support-case-reply" aria-label="Reply to support case" value={ticketMessage} onChange={e => setTicketMessage(e.target.value)} rows={4} placeholder="Add information or reply to the support team…" className="w-full rounded-2xl border border-[#D7E7E4] px-4 py-3 text-sm outline-none focus:border-[#176B87] focus:ring-2 focus:ring-[#176B87]/10" />
                    <div className="mt-2 flex justify-end"><Button variant="primary" size="sm" disabled={messageSending || !ticketMessage.trim()} onClick={() => void sendMessage()}>{messageSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Send className="w-3.5 h-3.5" /> Send reply</>}</Button></div>
                  </div>
                ) : (
                  <p className="mt-5 rounded-xl bg-[#F6FAF9] border border-[#D7E7E4] p-3 text-xs text-[#64748B]">This case is closed. If you still need help, open a new case.</p>
                )}
              </div>

              <aside className="p-5 sm:p-6 space-y-5">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Case timing</p>
                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex justify-between gap-3"><span className="text-[#64748B]">Created</span><strong className="text-[#12576D]">{formatDate(selectedTicket.createdAt)}</strong></div>
                    <div className="flex justify-between gap-3"><span className="text-[#64748B]">Last update</span><strong className="text-[#12576D]">{formatDate(selectedTicket.updatedAt)}</strong></div>
                    {minutesLabel(selectedTicket.expectations.firstResponseMinutes) && <div className="flex justify-between gap-3"><span className="text-[#64748B]">We aim to reply within</span><strong className="text-[#12576D]">{minutesLabel(selectedTicket.expectations.firstResponseMinutes)}</strong></div>}
                    {selectedTicket.resolvedAt && <div className="flex justify-between gap-3"><span className="text-[#64748B]">Resolved</span><strong className="text-[#12576D]">{formatDate(selectedTicket.resolvedAt)}</strong></div>}
                  </div>
                </div>

                {selectedTicket.canRate && (
                  <div className="pt-4 border-t border-[#D7E7E4]">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">How was the resolution?</p>
                    <div className="mt-3 flex gap-2">
                      {[1, 2, 3, 4, 5].map(value => <button key={value} type="button" aria-label={`Rate support resolution ${value} out of 5`} aria-pressed={rating === value} onClick={() => setRating(value)} className={`w-9 h-9 rounded-xl text-xs font-extrabold ${rating === value ? 'bg-[#176B87] text-white' : 'bg-[#EEF7F5] text-[#4B5D6E] hover:bg-[#EEF7F5] hover:text-[#176B87]'}`}>{value}</button>)}
                    </div>
                    <textarea aria-label="Additional feedback about the resolution (optional)" value={ratingNote} onChange={e => setRatingNote(e.target.value)} rows={3} placeholder="Optional feedback" className="mt-3 w-full rounded-xl border border-[#D7E7E4] px-3 py-2.5 text-xs outline-none focus:border-[#176B87]" />
                    <Button variant="outline" size="sm" className="mt-2 w-full" disabled={!rating || ratingSending} onClick={() => void submitRating()}>{ratingSending ? 'Saving…' : 'Save feedback'}</Button>
                  </div>
                )}

                {selectedTicket.rating != null && (
                  <div className="pt-4 border-t border-[#D7E7E4] text-xs text-[#64748B]">You rated this case <strong>{selectedTicket.rating}/5</strong>. Thank you.</div>
                )}

                <div className="pt-4 border-t border-[#D7E7E4]">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#94A3B8]">Need another service?</p>
                  <button type="button" onClick={scrollToForm} className="mt-2 inline-flex items-center gap-2 text-xs font-extrabold text-[#176B87] hover:underline">Open another case <ArrowRight className="w-3.5 h-3.5" /></button>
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
