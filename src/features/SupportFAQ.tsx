import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Car,
  Wrench,
  MonitorCog,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Gavel,
  HelpCircle,
  Landmark,
  LockKeyhole,
  Search,
  UserRound,
} from 'lucide-react';
import { Button, Input } from '../components/ui';
import { CASE_FROM_FAQ, type HelpCategory } from './support/supportCategories';
import './support/resolutionCentre.css';
import { getCMSFaqs, trackFaqOpened, CMSFaqItem } from '../services/cmsFaqApi';

export type FAQCategory = HelpCategory;

export interface FAQItem {
  id: string;
  category: FAQCategory;
  categoryLabel: string;
  categoryIcon: React.ReactNode;
  question: string;
  answer: string;
  nextStep?: string;
  popular?: boolean;
  relatedQuestions?: string[];
  live?: boolean;
}

const iconClass = 'w-3.5 h-3.5';

// Presentation (icon, filter-chip label, where "nextStep" sends a
// visitor who isn't routed to a support case) for a backend FAQ row,
// keyed by the same category values the rows are seeded with
// (supabase/migrations/20261011210000_support_faq_content_and_seed.sql).
// The backend owns the question/answer/nextStep *content*; this map
// only owns how a category looks and navigates, so it stays small and
// never needs a migration of its own to change an icon or a label.
const CATEGORY_META: Record<string, { label: string; icon: React.ReactNode; nav: string | null }> = {
  marketplace: { label: 'Marketplace', icon: <Car className={iconClass} />, nav: 'marketplace' },
  auctions: { label: 'Auctions', icon: <Gavel className={iconClass} />, nav: 'discovery' },
  inspections: { label: 'Pre-Purchase Inspection', icon: <ClipboardCheck className={iconClass} />, nav: 'inspections' },
  escrow: { label: 'Escrow', icon: <LockKeyhole className={iconClass} />, nav: 'escrow' },
  financing: { label: 'Financing', icon: <Landmark className={iconClass} />, nav: 'financing' },
  transfer: { label: 'Transfer & Ownership', icon: <FileText className={iconClass} />, nav: null },
  account: { label: 'Account & Access', icon: <UserRound className={iconClass} />, nav: 'profile' },
  services: { label: 'Automotive Services', icon: <Wrench className={iconClass} />, nav: 'inspections' },
  technical: { label: 'Technical Issues', icon: <MonitorCog className={iconClass} />, nav: null },
  general: { label: 'General help', icon: <HelpCircle className={iconClass} />, nav: null },
};

/** A row fetched live is treated as "popular" past the same threshold the
 * seed used to mark the originally-curated highlights (100) - and, unlike
 * the old static boolean, this one genuinely moves: every expand reports
 * back to the same popularity column the backend already sorts by. */
const POPULAR_THRESHOLD = 50;

function normalizeCategory(value: string): FAQCategory {
  const key = String(value || '').trim().toLowerCase().replace(/[\s&-]+/g, '_');
  if (['marketplace', 'auctions', 'auction', 'inspections', 'inspection', 'escrow', 'financing', 'transfer', 'transfer_ownership', 'account', 'account_access'].includes(key)) {
    if (key === 'auction') return 'auctions';
    if (key === 'inspection') return 'inspections';
    if (key === 'transfer_ownership') return 'transfer';
    if (key === 'account_access') return 'account';
    return key as FAQCategory;
  }
  if (['service_provider','automotive_services','services'].includes(key)) return 'services';
  if (['technical','technical_issues'].includes(key)) return 'technical';
  if (key === 'seller') return 'marketplace';
  return 'general';
}

function fromCMS(item: CMSFaqItem): FAQItem {
  const category = normalizeCategory(item.category);
  const meta = CATEGORY_META[category] || { label: 'General help', icon: <HelpCircle className={iconClass} />, nav: null };
  return {
    id: item.id,
    category,
    categoryLabel: meta.label,
    categoryIcon: meta.icon,
    question: item.question,
    answer: item.answer,
    nextStep: item.nextStep || undefined,
    popular: item.popularity >= POPULAR_THRESHOLD,
    relatedQuestions: Array.isArray(item.relatedQuestions) ? item.relatedQuestions : [],
    live: true,
  };
}

export const FAQ_DATA: FAQItem[] = [
  {
    id: 'faq-market-1',
    category: 'marketplace',
    categoryLabel: 'Marketplace',
    categoryIcon: <Car className={iconClass} />,
    question: 'How do I buy a vehicle through KAYARD.KE?',
    answer: 'Start with Marketplace discovery, review the listing information, contact the seller and use an independent inspection when appropriate. Follow the purchase steps shown for that vehicle. Escrow protection applies only when the programme and transaction are eligible. If you already have a deal reference, include it when contacting Support so the team can work from the correct case.',
    nextStep: 'Open Marketplace',
    popular: true,
  },
  {
    id: 'faq-market-2',
    category: 'marketplace',
    categoryLabel: 'Marketplace',
    categoryIcon: <Car className={iconClass} />,
    question: 'How do I report a problem with a vehicle listing or seller?',
    answer: 'Do not rely on a public listing message for a formal resolution. Open a Support case and include the vehicle, seller or listing reference plus a clear description of the issue. The support case becomes the traceable route for follow-up.',
    nextStep: 'Open a support case',
  },
  {
    id: 'faq-auctions-1',
    category: 'auctions',
    categoryLabel: 'Auctions',
    categoryIcon: <Gavel className={iconClass} />,
    question: 'What happens after I win a KAYARD.KE auction?',
    answer: 'The winner is notified and can open a winner certificate from the auction page. The winner then arranges payment and handover with the dealer or seller within the payment period shown on the auction, using the contact details released once the commitment is paid. The auction screen and certificate are not proof of payment or ownership transfer, so follow the payment instructions on the auction and keep your own record.',
    nextStep: 'Open Auction',
    popular: true,
  },
  {
    id: 'faq-auctions-2',
    category: 'auctions',
    categoryLabel: 'Auctions',
    categoryIcon: <Gavel className={iconClass} />,
    question: 'I have a problem with a bid or auction result. What should I do?',
    answer: 'Keep the auction or vehicle reference and open a Support case. Describe what you saw, when it happened, and what outcome you expected. This gives the resolution team a traceable case instead of an untracked message.',
    nextStep: 'Open a support case',
  },
  {
    id: 'faq-auctions-3',
    category: 'auctions',
    categoryLabel: 'Auctions',
    categoryIcon: <Gavel className={iconClass} />,
    question: 'How does the bid commitment work, and who gets the money?',
    answer: 'To bid you register and pay the commitment shown on that auction through the M-Pesa prompt or payment details inside KAYARD.KE. For dealer auctions it goes to the dealer\u2019s verified collection account when one is set up; otherwise, and always for private-seller auctions, KAYARD.KE collects and holds it. Never pay a commitment to someone who contacts you directly. After payment you get access to the bidding room and an anonymous bidder ID, so other bidders never see your real name.',
    nextStep: 'Open Auction',
    popular: true,
  },
  {
    id: 'faq-auctions-4',
    category: 'auctions',
    categoryLabel: 'Auctions',
    categoryIcon: <Gavel className={iconClass} />,
    question: 'I did not win. How do I get my commitment back?',
    answer: 'Check the commitment terms and actual refund status for that auction. If the payment was made into a dealer’s collection account, contact the dealer under the auction terms. Where a platform-held refund is available, review the supported actions in Payments. If the status is unclear or a refund has not arrived, open a support case with the auction reference.',
    nextStep: 'Open Payments',
  },
  {
    id: 'faq-ins-1',
    category: 'inspections',
    categoryLabel: 'Pre-Purchase Inspection',
    categoryIcon: <ClipboardCheck className={iconClass} />,
    question: 'What is included in a KAYARD.KE pre-purchase inspection?',
    answer: 'Inspections are performed by independent inspection providers. Checklist depth and pricing are provider-specific, so KAYARD.KE does not present one fixed inspection point count as a universal standard. The inspection record and report shown for your order are the authoritative source for that inspection.',
    nextStep: 'Open Inspection',
    popular: true,
  },
  {
    id: 'faq-ins-2',
    category: 'inspections',
    categoryLabel: 'Pre-Purchase Inspection',
    categoryIcon: <ClipboardCheck className={iconClass} />,
    question: 'What if the inspection finds a serious problem?',
    answer: 'Keep the inspection order and report reference. If the finding affects an active purchase or escrow case, open a Support case with the inspection reference and explain the issue. Refund, dispute and settlement outcomes are governed by the applicable transaction state and review process; the Support page does not promise an automatic refund.',
    nextStep: 'Open a support case',
  },
  {
    id: 'faq-ins-3',
    category: 'inspections',
    categoryLabel: 'Pre-Purchase Inspection',
    categoryIcon: <ClipboardCheck className={iconClass} />,
    question: 'Can I use my own mechanic?',
    answer: 'You can raise the request with the seller and KAYARD.KE Support. If the inspection needs to be part of a KAYARD.KE inspection order, use the inspection workflow so the applicable provider, scheduling and report records remain attached to the transaction.',
    nextStep: 'Open Inspection',
  },
  {
    id: 'faq-esc-1',
    category: 'escrow',
    categoryLabel: 'Escrow',
    categoryIcon: <LockKeyhole className={iconClass} />,
    question: 'How does KAYARD.KE Escrow protect a transaction?',
    answer: 'KAYARD.KE Escrow is built around a controlled transaction lifecycle. Check the Escrow page for the current programme status; new purchases are not protected while paused. For an eligible existing funded escrow, the transaction records the protected funds as held under the applicable custody process; buyer confirmation, delivery, release, dispute and refund states are recorded by the backend. Funds are released or refunded only through the authorized transaction state and financial controls, not simply because a page says they should be.',
    nextStep: 'Open Escrow',
    popular: true,
  },
  {
    id: 'faq-esc-2',
    category: 'escrow',
    categoryLabel: 'Escrow',
    categoryIcon: <LockKeyhole className={iconClass} />,
    question: 'How do I know where to send an escrow payment?',
    answer: 'Use the funding instructions returned for your actual escrow case. Do not use bank or payment details copied from a general FAQ or from another transaction. If the instructions are missing, unclear or appear inconsistent with your case, stop and open Support before sending funds.',
    nextStep: 'Open Escrow',
  },
  {
    id: 'faq-esc-3',
    category: 'escrow',
    categoryLabel: 'Escrow',
    categoryIcon: <LockKeyhole className={iconClass} />,
    question: 'What happens if an escrow transaction is disputed?',
    answer: 'A dispute becomes a controlled transaction state. Resolution can lead to the applicable release or refund path, with financial records and settlement controls kept separate. Open a Support case for a human-readable case trail, and include the escrow reference.',
    nextStep: 'Open a support case',
  },
  {
    id: 'faq-fin-1',
    category: 'financing',
    categoryLabel: 'Financing',
    categoryIcon: <Landmark className={iconClass} />,
    question: 'How does vehicle financing work through KAYARD.KE?',
    answer: 'Financing is partner- and underwriting-dependent. Requirements, rates, approval decisions and final terms come from the applicable financing workflow and partner. Support can help explain where your application sits, but cannot substitute for the lender’s underwriting decision.',
    nextStep: 'Open Financing',
  },
  {
    id: 'faq-fin-2',
    category: 'financing',
    categoryLabel: 'Financing',
    categoryIcon: <Landmark className={iconClass} />,
    question: 'My financing application is delayed or unclear. What should I send Support?',
    answer: 'Include the application or vehicle reference, the stage you reached, and the specific information you need. Do not place bank statements, ID documents or other sensitive financial documents into a general support description unless the authenticated workflow explicitly requests them.',
    nextStep: 'Open a support case',
  },
  {
    id: 'faq-transfer-1',
    category: 'transfer',
    categoryLabel: 'Transfer & Ownership',
    categoryIcon: <FileText className={iconClass} />,
    question: 'How do I get help with logbook or ownership transfer?',
    answer: 'Ownership transfer is a governed post-transaction fulfilment step. KAYARD.KE Support can help you identify the correct transaction and current case state. The support page does not claim a live direct government-registry integration or automatic title clearance.',
    nextStep: 'Open a support case',
    popular: true,
  },
  {
    id: 'faq-account-1',
    category: 'account',
    categoryLabel: 'Account & Access',
    categoryIcon: <UserRound className={iconClass} />,
    question: 'I cannot access my account or a transaction.',
    answer: 'Use the sign-in flow first. If you can sign in but cannot see a transaction, inspection, escrow case or support case that should belong to you, open a Support case and provide the relevant reference. Support access is owner-scoped by the authenticated account.',
    nextStep: 'Sign in',
  },
  {
    id: 'faq-account-2',
    category: 'account',
    categoryLabel: 'Account & Access',
    categoryIcon: <UserRound className={iconClass} />,
    question: 'Can I reopen a case after it is marked resolved?',
    answer: 'If the case is resolved and its reply window is still open, reply to the existing case to request that it be reopened. If the case is closed or the reply window has passed, open a new case and mention the earlier case number. If a submission times out, retry the same form attempt rather than starting a second one.',
  },
  {
    id: 'faq-services-1', category: 'services', categoryLabel: 'Automotive Services', categoryIcon: <Wrench className={iconClass} />,
    question: 'How do I get help with a garage or automotive service provider?',
    answer: 'Automotive providers are independent businesses. Contact the provider about its services and arrangements. Open a support case for a KAYARD account, listing or booking issue; include the supported booking ID if available. KAYARD does not operate a workshop or dispatch roadside assistance.',
    nextStep: 'Open a support case',
  },
  {
    id: 'faq-tech-1', category: 'technical', categoryLabel: 'Technical Issues', categoryIcon: <MonitorCog className={iconClass} />,
    question: 'What should I include when reporting a technical problem?',
    answer: 'Describe the page, the action you tried, the error message and when you saw it. Include your device or browser if relevant. Avoid passwords, verification codes or private payment credentials. Retry the same case submission if the connection fails.',
    nextStep: 'Open a support case',
  },
];

interface SupportFAQProps {
  onContactSupport?: (category?: string) => void;
  onNavigate?: (target: string) => void;
  onOpenAuth?: () => void;
  category?: FAQCategory;
  onCategoryChange?: (category: FAQCategory) => void;
  search?: string;
  onSearchChange?: (search: string) => void;
  embedded?: boolean;
  authenticated?: boolean;
}

export const SupportFAQ: React.FC<SupportFAQProps> = ({ onContactSupport, onNavigate, onOpenAuth, category, onCategoryChange, search, onSearchChange, embedded, authenticated }) => {
  const [localCategory, setLocalCategory] = useState<FAQCategory>('all');
  const [localSearch, setLocalSearch] = useState('');
  const selectedCategory = category ?? localCategory;
  const searchQuery = search ?? localSearch;
  const setSelectedCategory = onCategoryChange ?? setLocalCategory;
  const setSearchQuery = onSearchChange ?? setLocalSearch;
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [items, setItems] = useState<FAQItem[]>(FAQ_DATA);

  useEffect(() => {
    let cancelled = false;
    void getCMSFaqs().then(rows => {
      if (cancelled || rows.length === 0) return;
      const seen = new Set<string>();
      const live = rows.map(fromCMS).filter(row => {
        const key = row.category + ':' + row.question.trim().toLocaleLowerCase();
        if (seen.has(key)) return false;
        seen.add(key); return true;
      });
      // Keep CMS authoritative. Supplemental local guidance only fills absent topics;
      // it is never passed to the CMS popularity write endpoint.
      const missingTopicGuidance = FAQ_DATA.filter(item => ['services','technical'].includes(item.category) && !live.some(f => f.category === item.category));
      setItems([...live, ...missingTopicGuidance]);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const filteredFaqs = useMemo(() => items.filter(item => {
    if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
    const q = searchQuery.trim().toLowerCase();
    return !q || [item.question, item.answer, item.categoryLabel, item.nextStep].filter(Boolean).some(value => value!.toLowerCase().includes(q));
  }), [items, selectedCategory, searchQuery]);

  const allCategories: { id: FAQCategory; label: string }[] = [
    { id: 'all', label: 'All' }, { id: 'marketplace', label: 'Marketplace' }, { id: 'auctions', label: 'Auctions' },
    { id: 'inspections', label: 'Inspection' }, { id: 'escrow', label: 'Escrow' }, { id: 'financing', label: 'Financing' },
    { id: 'transfer', label: 'Transfer' }, { id: 'account', label: 'Account & access' },
    { id: 'services', label: 'Auto services' }, { id: 'technical', label: 'Technical' }, { id: 'general', label: 'General' },
  ];
  const categories = allCategories.filter(c => c.id !== 'general' || items.some(item => item.category === 'general'));

  const toggleItem = (faq: FAQItem) => {
    if (!expandedIds.includes(faq.id) && faq.live) trackFaqOpened(faq.id);
    setExpandedIds(prev => prev.includes(faq.id) ? prev.filter(value => value !== faq.id) : [...prev, faq.id]);
  };
  const contact = (faq?: FAQItem) => onContactSupport?.(faq ? CASE_FROM_FAQ[faq.category] : CASE_FROM_FAQ[selectedCategory]);
  const handleNextStep = (faq: FAQItem) => {
    if (faq.nextStep === 'Open a support case') return contact(faq);
    if (faq.nextStep === 'Sign in') { if (authenticated) return contact(faq); return onOpenAuth?.(); }
    if (faq.nextStep === 'Open Payments' && !authenticated) return onOpenAuth?.();
    const nav = faq.nextStep === 'Open Marketplace' ? 'marketplace'
      : faq.nextStep === 'Open Auction' ? 'discovery'
      : faq.nextStep === 'Open Inspection' ? 'inspections'
      : faq.nextStep === 'Open Escrow' ? 'escrow'
      : faq.nextStep === 'Open Financing' ? 'financing'
      : faq.nextStep === 'Open Payments' ? 'payments'
      : CATEGORY_META[faq.category]?.nav;
    if (nav && onNavigate) onNavigate(nav);
    else contact(faq);
  };

  const grouped = categories.filter(c => c.id !== 'all').map(c => ({
    ...c, items: filteredFaqs.filter(f => f.category === c.id),
  })).filter(c => c.items.length);
  // Six preview groups in the approved reference. Every other question
  // and topic remains reachable through search, filter or View all.
  const preview = embedded && selectedCategory === 'all' && !searchQuery.trim() && !showAll;
  const previewOrder: FAQCategory[] = ['marketplace','inspections','financing','auctions','escrow','account'];
  const shownGroups = preview ? previewOrder.map(id => grouped.find(g => g.id === id)).filter((g): g is typeof grouped[number] => Boolean(g)) : grouped;
  const visibleGroups = shownGroups.length ? shownGroups : grouped;
  const visibleTabs = embedded && !showAll && !['services','technical','general'].includes(selectedCategory)
    ? categories.filter(c => !['services','technical','general'].includes(c.id)) : categories;

  return (
    <section className="resolution-faq" id="support-faq" aria-labelledby="support-knowledge-heading">
      <div className="resolution-faq-heading">
        <div className="resolution-heading"><HelpCircle aria-hidden="true" /><div><h2 id="support-knowledge-heading">Frequently Asked Questions</h2><p>Find the answer before you open a case.</p></div></div>
        {embedded && <button type="button" className="resolution-text-action" onClick={() => { setShowAll(v => !v); setSelectedCategory('all'); setSearchQuery(''); }}>{showAll ? 'Show overview' : 'View all FAQs'} <ArrowRight size={16}/></button>}
      </div>
      {!embedded && <Input aria-label="Search KAYARD.KE help" placeholder="Search by problem, transaction or service…" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} icon={<Search className="w-4 h-4" />} />}
      <div className="resolution-filters" role="tablist" aria-label="Filter FAQs by category">
        {visibleTabs.map(c => <button key={c.id} type="button" role="tab" aria-selected={selectedCategory === c.id} onClick={() => setSelectedCategory(c.id)}>{c.label} ({c.id === 'all' ? items.length : items.filter(i => i.category === c.id).length})</button>)}
      </div>
      {filteredFaqs.length === 0 ? <div className="resolution-empty"><HelpCircle size={26}/><h3>No matching answer</h3><p>Try a different search, or open a case about this topic.</p><Button variant="outline" size="sm" onClick={() => { setSearchQuery(''); setSelectedCategory('all'); }}>Reset search</Button>{onContactSupport && <Button size="sm" onClick={() => contact()}>Still need help?</Button>}</div>
      : <div className="resolution-faq-grid">
        {visibleGroups.map(group => <div key={group.id} className="resolution-faq-group">
          <h3>{CATEGORY_META[group.id]?.icon}{CATEGORY_META[group.id]?.label || group.label}</h3>
          {(preview ? group.items.slice(0,2) : group.items).map(faq => {
            const expanded = expandedIds.includes(faq.id);
            const related = (faq.relatedQuestions || []).map(id => items.find(i => i.id === id || i.question === id)).filter((item): item is FAQItem => Boolean(item) && item!.id !== faq.id);
            return <div className="resolution-question" key={faq.id} id={`support-faq-${faq.id}`}>
              <button type="button" className="resolution-question-toggle" onClick={() => toggleItem(faq)} aria-expanded={expanded}><ChevronDown size={15}/><span>{faq.question}{faq.live && faq.popular && <small>Popular</small>}</span><ChevronRight size={15}/></button>
              {expanded && <div className="resolution-answer"><p>{faq.answer}</p>{faq.category === "escrow" && <p className="resolution-faq-context">Programme availability varies. <button type="button" onClick={() => onNavigate?.("escrow")} disabled={!onNavigate}>Check Escrow status</button>.</p>}
                {related.length > 0 && <div className="resolution-related"><strong>Related questions</strong>{related.map(item => <button key={item.id} type="button" onClick={() => { setSelectedCategory(item.category); setSearchQuery(''); setShowAll(true); if (!expandedIds.includes(item.id)) toggleItem(item); requestAnimationFrame(() => document.getElementById(`support-faq-${item.id}`)?.scrollIntoView?.({block:'nearest'})); }}>{item.question}</button>)}</div>}
                <div className="resolution-answer-actions">{faq.nextStep && <button type="button" className="resolution-text-action" onClick={() => handleNextStep(faq)}>{faq.nextStep} <ArrowRight size={14}/></button>}
                {onContactSupport && faq.nextStep !== 'Open a support case' && <button type="button" className="resolution-text-action" onClick={() => contact(faq)}>Still need help?</button>}</div>
              </div>}
            </div>;
          })}
        </div>)}
      </div>}
      {onContactSupport && !embedded && <div className="resolution-faq-footer"><span>Can't find what you're looking for?</span><button type="button" className="resolution-text-action" onClick={() => contact()}>Open a support case <ArrowRight size={15}/></button></div>}
    </section>
  );
};

export default SupportFAQ;
