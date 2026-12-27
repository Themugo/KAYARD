import React, { useCallback, useEffect, useState } from 'react';
import type { UserProfile } from '../types';
import { getEscrowProgram, type EscrowProgram } from '../services/escrowApi';
import { PublicEscrowExplainer, HowDealsStart, type ProgramState, type EscrowAccountKind } from './escrow/PublicEscrowExplainer';
import { isStaffRole } from './escrow/escrowModel';

interface EscrowViewProps {
  user?: UserProfile | null;
  onOpenAuth?: () => void;
  onNavigate?: (nav: string) => void;
}

/** An invalid response is not evidence that the programme is either active or paused. */
const validProgram = (program: EscrowProgram | null | undefined): program is EscrowProgram =>
  Boolean(program && typeof program.enabled === 'boolean' && program.currency === 'KES'
    && Array.isArray(program.fundingMethods) && program.fundingMethods.every((method) => typeof method === 'string')
    && Number.isFinite(program.minimumAmount) && program.minimumAmount >= 0
    && (program.maximumAmount === null || (Number.isFinite(program.maximumAmount) && program.maximumAmount >= program.minimumAmount)));

/**
 * Canonical public escrow information page.
 * Never fetch or render participant escrow records or staff operations here.
 * Those belong in authenticated user/staff portals, with backend authorization
 * remaining the actual security boundary.
 */
export const EscrowView: React.FC<EscrowViewProps> = ({ user, onOpenAuth, onNavigate }) => {
  const [program, setProgram] = useState<ProgramState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setProgram({ status: 'loading' });
    void getEscrowProgram().then((value) => {
      if (current) setProgram(validProgram(value) ? { status: 'ready', program: value } : { status: 'unavailable' });
    }).catch(() => {
      if (current) setProgram({ status: 'unavailable' });
    });
    return () => { current = false; };
  }, [attempt]);

  const role = String(user?.role || '').toLowerCase();
  const account: EscrowAccountKind = !user ? 'visitor' : role === 'user' ? 'personal' : role === 'dealer' ? 'dealer' : isStaffRole(role) ? 'staff' : 'other';

  const openCorrectDashboard = useCallback(() => {
    // Only the canonical authenticated Personal Account role can open the
    // participant link from this page. Never route unknown roles into it.
    if (account === 'personal') onNavigate?.('dashboard:deals');
    else if (account === 'dealer') onNavigate?.('dealer-dashboard');
    else if (account === 'staff') onNavigate?.('escrow-operations');
  }, [account, onNavigate]);

  return (
    <div className="escrow-public">
      <PublicEscrowExplainer
        program={program}
        onRetryProgram={() => setAttempt((value) => value + 1)}
        onNavigate={onNavigate}
      />
      <HowDealsStart
        account={account}
        onOpenDashboard={onNavigate ? openCorrectDashboard : undefined}
        onOpenAuth={onOpenAuth}
      />
    </div>
  );
};

export default EscrowView;
