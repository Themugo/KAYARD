import { describe, it, expect } from 'vitest';
import { resolveDealerApprovalStatus } from '../../../pages/dealer/dashboard/dealerApprovalResolution';

describe('resolveDealerApprovalStatus', () => {
  it('keeps an explicit projection', () => {
    expect(resolveDealerApprovalStatus('approved', null)).toBe('approved');
    expect(resolveDealerApprovalStatus('approved', { approval: 'pending' })).toBe('pending');
    expect(resolveDealerApprovalStatus('pending', { onboarding: { status: 'pending_review' } })).toBe('pending');
    expect(resolveDealerApprovalStatus('suspended', { })).toBe('suspended');
  });
  it('treats a full server command centre as proof of approval when the projection is missing', () => {
    expect(resolveDealerApprovalStatus(undefined, { approval: 'approved' })).toBe('approved');
    expect(resolveDealerApprovalStatus('unavailable', { approval: 'approved' })).toBe('approved');
  });
  it('never unlocks from the pending-review shape or without server data', () => {
    expect(resolveDealerApprovalStatus(undefined, { onboarding: { status: 'pending_review' } })).toBe('unavailable');
    expect(resolveDealerApprovalStatus(undefined, null)).toBe('unavailable');
    expect(resolveDealerApprovalStatus(undefined, {})).toBe('unavailable');
    expect(resolveDealerApprovalStatus(undefined, { approval: 'approved', onboarding: { status: 'pending_review' } })).toBe('unavailable');
  });
});
