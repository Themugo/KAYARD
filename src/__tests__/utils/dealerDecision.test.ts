import { describe, test, it, expect } from 'vitest';
import { approvalEligibility, describeDealerDecisionError, isReasonValid, DEALER_REASON_MIN } from '../../utils/dealerDecision';

describe('dealer decision helpers', () => {
  test('the reason rule matches the server (trimmed, at least 8 characters)', () => {
    expect(DEALER_REASON_MIN).toBe(8);
    expect(isReasonValid('')).toBe(false);
    expect(isReasonValid('   short ')).toBe(false);
    expect(isReasonValid('Documents verified')).toBe(true);
  });
  test('the server message and code are shown, never a generic failure', () => {
    const err = { response: { status: 403, data: { code: 'ADMIN_ACCOUNT_REQUIRED', message: 'Your login is not an active administrator account.' } } };
    expect(describeDealerDecisionError(err, 'fallback')).toBe('Your login is not an active administrator account. [HTTP 403 · ADMIN_ACCOUNT_REQUIRED]');
  });
  test('without a server answer the fallback is used and no code is invented', () => {
    expect(describeDealerDecisionError(new Error('Network Error'), 'The server did not approve this dealer.')).toBe('The server did not approve this dealer.');
    expect(describeDealerDecisionError({ response: { status: 500, data: {} } }, 'x')).toBe('x [HTTP 500]');
  });
  test('eligibility: blockers withhold Approve, an unreadable application is "unknown" (the server decides), a clean one is ready', () => {
    expect(approvalEligibility({ blockers: [{ code: 'A', message: 'Docs missing.' }] })).toEqual({ state: 'blocked', reasons: ['Docs missing.'] });
    expect(approvalEligibility({ blockers: [] })).toEqual({ state: 'ready', reasons: [] });
    expect(approvalEligibility(null).state).toBe('unknown');
    expect(approvalEligibility(undefined).state).toBe('unknown');
  });
});

import { explainDealerDecisionError, dealerStage } from '../../utils/dealerDecision';
describe('explainDealerDecisionError / dealerStage', () => {
  it('turns a blocker code into plain language and never leads with the raw code', () => {
    const msg = explainDealerDecisionError({ response: { status: 409, data: { code: 'DEALER_VERIFICATION_NOT_SUBMITTED', requestId: 'r-1' } } }, 'x');
    expect(msg).toMatch(/has not submitted/);
    expect(msg).not.toMatch(/DEALER_VERIFICATION_NOT_SUBMITTED/);
    expect(msg).toContain('Reference r-1');
  });
  it('uses the specific blocker when the server wraps it in DEALER_APPLICATION_INCOMPLETE', () => {
    const msg = explainDealerDecisionError({ response: { status: 409, data: { code: 'DEALER_APPLICATION_INCOMPLETE', blockers: [{ code: 'DEALER_VERIFICATION_NOT_SUBMITTED' }] } } }, 'x');
    expect(msg).toMatch(/Verification not submitted/);
  });
  it('falls back to the server message, then to the fallback', () => {
    expect(explainDealerDecisionError({ response: { data: { message: 'Nope' } } }, 'x')).toBe('Nope');
    expect(explainDealerDecisionError(new Error('net'), 'fallback')).toBe('fallback');
  });
  it('classifies stages', () => {
    expect(dealerStage({ blockers: [{ code: 'DEALER_VERIFICATION_NOT_SUBMITTED', message: '' }], warnings: [] } as never)).toBe('draft');
    expect(dealerStage({ blockers: [{ code: 'DEALER_REQUIRED_DOCUMENTS_MISSING', message: '' }], warnings: [] } as never)).toBe('incomplete');
    expect(dealerStage({ blockers: [], warnings: [] } as never)).toBe('in_review');
    expect(dealerStage(null)).toBe('unknown');
  });
});
