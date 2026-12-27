import React from 'react';
import {
  ArrowRight, CarFront, CheckCircle2, ChevronRight, CircleAlert, Flag,
  Handshake, Info, Loader2, LockKeyhole, Pause, RefreshCw, Scale,
  Search, ShieldCheck, UserRound, Wallet,
} from 'lucide-react';
import type { EscrowProgram } from '../../services/escrowApi';
import { formatKes } from './escrowModel';
import './publicEscrow.css';

export type ProgramState = { status: 'loading' } | { status: 'unavailable' } | { status: 'ready'; program: EscrowProgram };
export type EscrowAccountKind = 'visitor' | 'personal' | 'dealer' | 'staff' | 'other';

interface Props {
  program: ProgramState;
  onRetryProgram: () => void;
  onNavigate?: (nav: string) => void;
}

const STEPS = [
  { title: 'Eligible Vehicle and Seller', icon: CarFront, body: 'The programme, vehicle and seller must all be eligible before escrow applies.' },
  { title: 'Escrow Funding', icon: Wallet, body: 'Use the instructions for your deal. Funds count as received only after confirmation.' },
  { title: 'Buyer Inspection and Acceptance', icon: Search, body: 'Check the vehicle against the listing before accepting. Acceptance alone is not payout.' },
  { title: 'Seller Confirms Delivery', icon: Handshake, body: 'After buyer acceptance, the seller confirms the vehicle handover.' },
  { title: 'Authorized Release', icon: ShieldCheck, body: 'Release follows the deal rules and authorized process. A recorded dispute pauses release.' },
  { title: 'Payout and Closure', icon: Flag, body: 'Seller payout is separate from release. Closure records that the deal is finished.' },
];

const PANELS = [
  {
    title: 'Eligibility', icon: ShieldCheck, illustration: CarFront,
    items: [
      'Programme availability and eligible purchases',
      'Approved vehicle listings',
      'Eligible personal sellers with approved escrow capability',
    ],
    note: 'A listing badge alone does not establish eligibility. Deals begin through an approved purchase or auction-settlement workflow, not on this page.',
  },
  {
    title: 'Transaction Safeguards', icon: LockKeyhole, illustration: LockKeyhole,
    items: [
      'Funding confirmed against transaction records',
      'Recorded acceptance and delivery milestones',
      'Dispute review and authorized release',
    ],
    note: 'Keep agreed terms and handover details in KAYARD.KE messages. If a recorded payment is missing, contact Support with its reference; do not pay twice.',
  },
  {
    title: 'Important Limitations', icon: Info, illustration: Scale,
    items: [
      'Escrow is not insurance.',
      'Not an automatic refund guarantee; refunds require approval through the dispute process.',
      'Does not transfer vehicle ownership or certify vehicle condition.',
    ],
    note: 'Independent inspections must be arranged separately. This page does not represent KAYARD.KE as a bank, insurer or licensed trust-account provider. Ask Support about the custody arrangement before paying.',
    warning: true,
  },
];

function ProgrammeNotice({ program, onRetry }: { program: ProgramState; onRetry: () => void }) {
  if (program.status === 'loading') return (
    <div className="escrow-program escrow-program--neutral" role="status">
      <span className="escrow-program__icon"><Loader2 className="escrow-program__spinner" aria-hidden="true" /></span>
      <div><h2>Checking escrow availability</h2><p>Retrieving the current programme status…</p></div>
    </div>
  );
  if (program.status === 'unavailable') return (
    <div className="escrow-program escrow-program--neutral" role="status">
      <span className="escrow-program__icon"><CircleAlert aria-hidden="true" /></span>
      <div><h2>Programme status unavailable</h2><p>We couldn’t check whether escrow is switched on right now. Do not assume a new purchase is protected.</p>
        <button type="button" className="escrow-retry" onClick={onRetry}><RefreshCw size={15} aria-hidden="true" /> Try again</button>
      </div>
    </div>
  );
  if (!program.program.enabled) return (
    <div className="escrow-program escrow-program--paused" role="status">
      <span className="escrow-program__icon"><Pause aria-hidden="true" fill="currentColor" /></span>
      <div><h2>Escrow is currently paused.</h2><p>New purchases are not escrow-protected while the programme is paused, but existing escrow transactions continue to be handled.</p></div>
    </div>
  );
  const rules = program.program;
  return (
    <div className="escrow-program escrow-program--enabled" role="status">
      <span className="escrow-program__icon"><CheckCircle2 aria-hidden="true" /></span>
      <div><h2>Escrow is switched on.</h2><p>It still applies only to approved vehicles and eligible sellers.</p>
        <dl className="escrow-program__terms">
          <div><dt>Funding method</dt><dd>{rules.fundingMethods.map((method) => method.replaceAll('_', ' ')).join(', ') || 'Shown for the deal'}</dd></div>
          <div><dt>Minimum</dt><dd>{rules.minimumAmount > 0 ? formatKes(rules.minimumAmount) : 'No minimum set'}</dd></div>
          <div><dt>Maximum</dt><dd>{rules.maximumAmount != null ? formatKes(rules.maximumAmount) : 'No maximum set'}</dd></div>
        </dl>
      </div>
    </div>
  );
}

export const PublicEscrowExplainer: React.FC<Props> = ({ program, onRetryProgram, onNavigate }) => (
  <>
    <section className="escrow-hero" aria-labelledby="escrow-heading">
      <div className="escrow-hero__copy">
        <h1 id="escrow-heading"><span>A more considered way</span>{' '}<span>to complete a vehicle transaction.</span></h1>
        <p className="escrow-hero__intro">KAYARD.KE’s escrow service helps protect both buyer and seller for eligible transactions, subject to programme availability.</p>
        <ProgrammeNotice program={program} onRetry={onRetryProgram} />
      </div>
      <div className="escrow-hero__visual">
        <img src="/escrow/transaction-protection.webp" width="1600" height="731" alt="Illustrative silver SUV in Nairobi with a teal protection shield" fetchPriority="high" />
        <div className="escrow-hero__label"><ShieldCheck size={26} aria-hidden="true" /><span>KAYARD.KE <strong>ESCROW</strong></span></div>
      </div>
    </section>

    <section className="escrow-journey" aria-labelledby="escrow-how-heading">
      <div className="escrow-section-heading"><span className="escrow-section-heading__icon"><ShieldCheck aria-hidden="true" /></span><h2 id="escrow-how-heading">How a protected transaction works</h2></div>
      <ol className="escrow-steps">
        {STEPS.map(({ title, body, icon: Icon }, i) => (
          <li key={title} className="escrow-step">
            <span className="escrow-step__number" aria-hidden="true">{i + 1}</span>
            <Icon className="escrow-step__icon" aria-hidden="true" />
            <div className="escrow-step__copy"><h3>{title}</h3><p>{body}</p></div>
            {i < STEPS.length - 1 && <ChevronRight className="escrow-step__connector" aria-hidden="true" />}
          </li>
        ))}
      </ol>
    </section>

    <div className="escrow-panels">
      {PANELS.map(({ title, icon: Icon, illustration: Illustration, items, note, warning }) => (
        <section key={title} className={`escrow-panel${warning ? ' escrow-panel--warning' : ''}`} aria-label={title}>
          <h2 className="escrow-panel__heading"><Icon aria-hidden="true" />{title}</h2>
          <div className="escrow-panel__body">
            <Illustration className="escrow-panel__illustration" aria-hidden="true" />
            <ul>
              {items.map((item) => <li key={item}>{warning ? <CircleAlert aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />}<span>{item}</span></li>)}
            </ul>
            <p>{note}</p>
          </div>
        </section>
      ))}
    </div>

    <div className="escrow-discovery" aria-label="Other useful destinations">
      <span>Explore KAYARD.KE</span>
      {onNavigate && <><button type="button" onClick={() => onNavigate('marketplace')}>Browse vehicles <ArrowRight size={14} aria-hidden="true" /></button><button type="button" onClick={() => onNavigate('auctions')}>See auctions <ArrowRight size={14} aria-hidden="true" /></button><button type="button" onClick={() => onNavigate('support')}>Contact Support <ArrowRight size={14} aria-hidden="true" /></button></>}
    </div>
  </>
);

/** The public page never loads deals. Each account goes to its existing workspace. */
export const HowDealsStart: React.FC<{
  account: EscrowAccountKind;
  onOpenDashboard?: () => void;
  onOpenAuth?: () => void;
}> = ({ account, onOpenDashboard, onOpenAuth }) => {
  if (account === 'other') return null;
  const content = {
    personal: { title: 'Access Your Escrow Deals', description: 'If you have an escrow transaction, view its status and take the next steps in your personal account.', action: 'My Escrow Deals' },
    visitor: { title: 'Already have an escrow transaction?', description: 'Sign in to your account to follow existing deals. This page does not create a new transaction.', action: 'Sign in to follow your deals' },
    dealer: { title: 'Your dealer workspace', description: 'Follow existing dealership transactions in your authorized business workspace.', action: 'Open dealer workspace' },
    staff: { title: 'Your authorized workspace', description: 'Manage existing escrow cases through your restricted staff workspace.', action: 'Open staff workspace' },
  }[account];
  const action = account === 'visitor' ? onOpenAuth : onOpenDashboard;
  return (
    <section className="escrow-access" aria-labelledby="escrow-access-heading">
      <span className="escrow-access__icon"><UserRound aria-hidden="true" /></span>
      <div className="escrow-access__copy"><h2 id="escrow-access-heading">{content.title}</h2><p>{content.description}</p></div>
      {action && <button className="escrow-access__button" type="button" onClick={action}>{content.action}<ArrowRight size={18} aria-hidden="true" /></button>}
    </section>
  );
};
