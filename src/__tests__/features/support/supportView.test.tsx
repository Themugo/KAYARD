import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

const api = vi.hoisted(() => ({
  createSupportCase: vi.fn(),
  getSupportConfig: vi.fn(),
  getMySupportCases: vi.fn(),
  getSupportCase: vi.fn(),
  replyToSupportCase: vi.fn(),
  rateSupportCase: vi.fn(),
}));

vi.mock('../../../services/supportApi', async () => {
  class SupportApiError extends Error { kind: string; constructor(m: string, k: string) { super(m); this.kind = k; } }
  let n = 0;
  return { ...api, SupportApiError, newIdempotencyKey: () => `key-${++n}` };
});
vi.mock('../../../features/SupportFAQ', () => ({ default: () => null }));

import SupportView from '../../../features/SupportView';
import { SUPPORT_CATEGORIES } from '../../../features/support/supportCategories';

const CASE_ID = '11111111-1111-4111-8111-111111111111';
const base = {
  id: CASE_ID, ticketNumber: 'SUP-20261009-000001', category: 'escrow', subject: 'Escrow stuck', status: 'in_progress',
  createdAt: '2026-10-09T07:00:00Z', updatedAt: '2026-10-09T08:00:00Z', resolvedAt: null, rated: false, messageCount: 2,
  description: 'My escrow has not moved', references: [], rating: null, ratingComment: null, canReply: true, canRate: false,
  expectations: { firstResponseMinutes: null, resolutionMinutes: null },
  messages: [
    { id: 'm1', from: 'you', content: 'hello', createdAt: '2026-10-09T07:05:00Z' },
    { id: 'm2', from: 'support', content: 'We are checking', createdAt: '2026-10-09T07:30:00Z' },
  ],
};
const user = { id: 'u1', name: 'Alice' } as never;

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  api.getSupportConfig.mockResolvedValue({ categories: SUPPORT_CATEGORIES, attachments:false, reopenWindowDays:14 });
  api.getMySupportCases.mockResolvedValue({ cases: [{ ...base }], total: 1 });
  api.getSupportCase.mockResolvedValue({ case: { ...base } });
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});

describe('SupportView', () => {
  it('never promises a response or resolution time that the backend did not configure', async () => {
    const { container } = render(<SupportView user={user} />);
    await screen.findByText('Escrow stuck');
    expect(container.textContent).not.toMatch(/1h first-response|1 hour|24 hours|24-hour|24\/7/i);
    fireEvent.click(screen.getByText('Escrow stuck'));
    await screen.findByText('We are checking');
    expect(container.textContent).not.toMatch(/1 hour|24 hours|first response target|resolution target/i);
  });

  it('states a target only when operations configured one', async () => {
    api.getSupportCase.mockResolvedValue({ case: { ...base, expectations: { firstResponseMinutes: 120, resolutionMinutes: null } } });
    render(<SupportView user={user} />);
    fireEvent.click(await screen.findByText('Escrow stuck'));
    await screen.findByText('We aim to reply within');
    expect(screen.getByText('2 hours')).toBeTruthy();
  });

  it('creates a case with a real linked reference and an idempotency key, and shows the confirmation', async () => {
    api.createSupportCase.mockResolvedValue({ case: { ...base, id: CASE_ID }, referenceLinked: true, deduplicated: false });
    render(<SupportView user={user} />);
    fireEvent.change(screen.getByLabelText('What is the issue about?'), { target: { value: 'escrow' } });
    fireEvent.change(screen.getByLabelText('Short summary'), { target: { value: 'Escrow stuck' } });
    fireEvent.change(screen.getByLabelText(/Escrow ID/), { target: { value: '55555555-5555-4555-8555-555555555555' } });
    fireEvent.change(screen.getByLabelText('What happened?'), { target: { value: 'My escrow has not moved for days' } });
    fireEvent.click(screen.getByRole('button', { name: /review case/i }));
    expect(api.createSupportCase).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /create support case/i }));
    await waitFor(() => expect(api.createSupportCase).toHaveBeenCalledTimes(1));
    const payload = api.createSupportCase.mock.calls[0][0];
    expect(payload).toMatchObject({ category: 'escrow', subject: 'Escrow stuck', reference: { kind: 'escrow', id: '55555555-5555-4555-8555-555555555555' } });
    expect(payload.idempotencyKey).toMatch(/^key-/);
    expect(payload.description).toBe('My escrow has not moved for days');
    expect(payload.description).not.toContain('Reference:');
    await screen.findByText('Case created');
  });

  it('offers the automotive-services topic and no unsupported topics', () => {
    render(<SupportView user={user} />);
    const select = screen.getByLabelText('What is the issue about?') as HTMLSelectElement;
    const values = Array.from(select.options).map(o => o.value);
    expect(values).toContain('service_provider');
    expect(values).toContain('general');
    expect(values).not.toContain('insurance');
    expect(values).not.toContain('broker');
  });

  it('disables submit until subject and description are meaningful', () => {
    render(<SupportView user={user} />);
    expect((screen.getByRole('button', { name: /review case/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows only customer-visible thread and a closed-case notice instead of a reply box', async () => {
    api.getSupportCase.mockResolvedValue({ case: { ...base, status: 'closed', canReply: false } });
    render(<SupportView user={user} />);
    fireEvent.click(await screen.findByText('Escrow stuck'));
    await screen.findByText(/This case is closed/);
    expect(screen.queryByText('Send reply')).toBeNull();
  });

  it('only offers rating when the server says the case can be rated', async () => {
    api.getSupportCase.mockResolvedValue({ case: { ...base, status: 'resolved', canRate: true } });
    api.rateSupportCase.mockResolvedValue({ case: { ...base, status: 'resolved', canRate: false, rating: 5 } });
    render(<SupportView user={user} />);
    fireEvent.click(await screen.findByText('Escrow stuck'));
    await screen.findByText('How was the resolution?');
    fireEvent.click(screen.getByText('5'));
    fireEvent.click(screen.getByText('Save feedback'));
    await waitFor(() => expect(api.rateSupportCase).toHaveBeenCalledWith(CASE_ID, 5, undefined));
    await screen.findByText(/You rated this case/);
  });

  it('hides the previous account case list and selected conversation immediately on account switch', async () => {
    const { rerender } = render(<SupportView user={user} />);
    fireEvent.click(await screen.findByText('Escrow stuck'));
    await screen.findByText('We are checking');

    api.getMySupportCases.mockReturnValueOnce(new Promise(() => {}));
    rerender(<SupportView user={{ id: 'u2', name: 'Bob' } as never} />);

    expect(screen.queryByText('Escrow stuck')).toBeNull();
    expect(screen.queryByText('We are checking')).toBeNull();
    expect(screen.queryByText('My escrow has not moved')).toBeNull();
  });

  it('does not expose raw backend/database errors on the public support page', async () => {
    const { SupportApiError } = await import('../../../services/supportApi');
    api.getMySupportCases.mockRejectedValueOnce(new (SupportApiError as never as new (m: string, k: string) => Error)('relation support_tickets does not exist', 'server'));
    render(<SupportView user={user} />);
    await screen.findByText('Support is temporarily unavailable. Please try again shortly.');
    expect(screen.queryByText(/relation support_tickets does not exist/i)).toBeNull();
  });

  it('ignores a delayed case-list response from the previous account', async () => {
    let resolveOldRequest: ((value: unknown) => void) | undefined;
    api.getMySupportCases
      .mockImplementationOnce(() => new Promise(resolve => { resolveOldRequest = resolve; }))
      .mockResolvedValueOnce({ cases: [{ ...base, id: '22222222-2222-4222-8222-222222222222', subject: 'Bob private case' }], total: 1 });
    const { rerender } = render(<SupportView user={user} />);
    rerender(<SupportView user={{ id: 'u2', name: 'Bob' } as never} />);
    await screen.findByText('Bob private case');
    resolveOldRequest?.({ cases: [{ ...base, subject: 'Alice private case' }], total: 1 });
    await waitFor(() => expect(screen.queryByText('Alice private case')).toBeNull());
    expect(screen.getByText('Bob private case')).toBeTruthy();
  });

  it('surfaces a network failure without losing the draft, and reuses the same idempotency key on retry', async () => {
    const { SupportApiError } = await import('../../../services/supportApi');
    api.createSupportCase.mockRejectedValueOnce(new (SupportApiError as never as new (m: string, k: string) => Error)('x', 'network'));
    api.createSupportCase.mockResolvedValueOnce({ case: base, referenceLinked: null, deduplicated: true });
    render(<SupportView user={user} />);
    fireEvent.change(screen.getByLabelText('Short summary'), { target: { value: 'Escrow stuck' } });
    fireEvent.change(screen.getByLabelText('What happened?'), { target: { value: 'My escrow has not moved' } });
    fireEvent.click(screen.getByRole('button', { name: /review case/i }));
    fireEvent.click(screen.getByRole('button', { name: /create support case/i }));
    await screen.findByText(/same attempt can be retried without creating a duplicate case/i);
    expect((screen.getByLabelText('What happened?') as HTMLTextAreaElement).value).toBe('My escrow has not moved');
    fireEvent.click(screen.getByRole('button', { name: /create support case/i }));
    await waitFor(() => expect(api.createSupportCase).toHaveBeenCalledTimes(2));
    expect(api.createSupportCase.mock.calls[0][0].idempotencyKey).toBe(api.createSupportCase.mock.calls[1][0].idempotencyKey);
  });

  it('routes signed-out support and case tracking to authentication without loading private records', () => {
    const auth = vi.fn();
    render(<SupportView onOpenAuth={auth}/>);
    fireEvent.click(screen.getByRole('button', { name: /sign in to track cases/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /open a support case/i })[0]);
    expect(auth).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('heading',{name:'Open a support case'})).toBeNull();
    expect(screen.getAllByRole('heading',{level:1})).toHaveLength(1);
    expect(screen.getAllByRole('button',{name:/Open a support case/i})).toHaveLength(2);
    expect(screen.queryByRole('region',{name:'How support works'})).toBeNull();
    expect(api.getMySupportCases).not.toHaveBeenCalled();
    expect(api.getSupportConfig).not.toHaveBeenCalled();
  });

  it('retains only the public selected topic across sign-in and restores it on return', async () => {
    const auth=vi.fn();
    const {unmount}=render(<SupportView onOpenAuth={auth}/>);
    fireEvent.click(screen.getByRole('button',{name:/Inspection Orders/i}));
    fireEvent.click(screen.getAllByRole('button',{name:/open a support case/i})[0]);
    expect(sessionStorage.getItem('kayard_support_topic')).toBe('inspection');
    unmount();
    render(<SupportView user={user}/>);
    await waitFor(()=>expect((screen.getByLabelText('What is the issue about?') as HTMLSelectElement).value).toBe('inspection'));
    expect(sessionStorage.getItem('kayard_support_topic')).toBeNull();
  });

  it('sets the case category when selecting a help topic and uses server configuration', async () => {
    render(<SupportView user={user}/>);
    await waitFor(() => expect(api.getSupportConfig).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText('Search help category'), {target:{value:'services'}});
    expect((screen.getByLabelText('What is the issue about?') as HTMLSelectElement).value).toBe('service_provider');
    fireEvent.change(screen.getByLabelText('Search help category'), {target:{value:'technical'}});
    expect((screen.getByLabelText('What is the issue about?') as HTMLSelectElement).value).toBe('technical');
  });

  it('allows editing before review confirmation but does not submit or change fields while an outcome is uncertain', async () => {
    render(<SupportView user={user}/>);
    fireEvent.change(screen.getByLabelText('Short summary'), {target:{value:'My issue'}});
    fireEvent.change(screen.getByLabelText('What happened?'), {target:{value:'This is a detailed description.'}});
    fireEvent.click(screen.getByRole('button',{name:/review case/i}));
    expect(api.createSupportCase).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Short summary').closest('[hidden]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button',{name:/edit details/i}));
    fireEvent.change(screen.getByLabelText('Short summary'), {target:{value:'Corrected issue'}});
    fireEvent.click(screen.getByRole('button',{name:/review case/i}));
    expect(screen.getByText('Corrected issue')).toBeTruthy();
  });

  it('shows linked references and actual reply/reopen capability and sends customer reply', async () => {
    const ref = {kind:'escrow',id:'55555555-5555-4555-8555-555555555555'};
    api.getSupportCase.mockResolvedValue({case:{...base,status:'resolved',references:[ref],canReply:true}});
    api.replyToSupportCase.mockResolvedValue({case:{...base,status:'open',references:[ref]},reopened:true});
    render(<SupportView user={user}/>);
    fireEvent.click(await screen.findByText('Escrow stuck'));
    await screen.findByText(ref.id);
    await screen.findByText(/Reply to reopen this case/);
    fireEvent.change(screen.getByLabelText('Reply to support case'),{target:{value:'The problem remains.'}});
    fireEvent.click(screen.getByRole('button',{name:/send reply/i}));
    await waitFor(()=>expect(api.replyToSupportCase).toHaveBeenCalledWith(CASE_ID,'The problem remains.'));
  });

  it('requests later pages using the actual owned-case total', async () => {
    api.getMySupportCases.mockResolvedValueOnce({cases:[base],total:55}).mockResolvedValueOnce({cases:[{...base,id:'page-2',subject:'Older case'}],total:55});
    render(<SupportView user={user}/>);
    fireEvent.click(await screen.findByRole('button',{name:'Next'}));
    await screen.findByText('Older case');
    expect(api.getMySupportCases).toHaveBeenLastCalledWith({limit:50,offset:50});
  });
});
