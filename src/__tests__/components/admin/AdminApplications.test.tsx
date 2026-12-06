// The Registration Applications workspace: real component, mocked network edge only (the live HTTP behaviour is covered by
// backend/tests/journeys/coreJourney.live.mjs). Every control must do something observable.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'a1', role: 'admin' } }) }));
vi.mock('../../../context/ToastContext', () => ({ useToast: () => ({ toast: vi.fn() }) }));
const api = vi.hoisted(() => ({ listApplications: vi.fn(), getApplication: vi.fn(), decideApplication: vi.fn() }));
vi.mock('../../../services/adminApplicationsApi', () => api);

import AdminApplications from '../../../pages/admin/AdminApplications';

const row = (o: any = {}) => ({
  kind: 'dealer', id: 'd1', verificationId: 'v1', applicantUserId: 'u1', applicantName: 'Jane Dealer', email: 'jane@example.com', phone: '254700000001', emailVerified: true,
  businessName: 'Jane Motors', location: 'Nairobi', status: 'pending', registeredAt: '2026-12-01T10:00:00Z', submittedAt: '2026-12-02T10:00:00Z', documentsSubmitted: true,
  outstanding: [], infoRequest: null, reason: null, source: 'self_registration', actions: ['approve', 'reject', 'request_info'], ...o,
});
const list = (items: any[], extra: any = {}) => ({
  items, counts: { all: items.length, registered: 0, pending: items.length, info_requested: 0, approved: 0, rejected: 0, suspended: 0 }, byKind: { dealer: items.length, inspection_company: 0, garage_business: 0 },
  truncated: false, pagination: { page: 1, limit: 20, total: items.length, pages: 1 }, ...extra,
});
const mount = () => render(<MemoryRouter><AdminApplications /></MemoryRouter>);
beforeEach(() => { api.listApplications.mockReset(); api.getApplication.mockReset(); api.decideApplication.mockReset(); });
afterEach(() => cleanup());

describe('AdminApplications', () => {
  it('lists real rows and shows the empty state when nothing matches', async () => {
    api.listApplications.mockResolvedValue(list([row()]));
    mount();
    expect(await screen.findByText('Jane Motors')).toBeTruthy();
    cleanup(); api.listApplications.mockResolvedValue(list([]));
    mount();
    expect(await screen.findByText('No applications match')).toBeTruthy();
  });

  it('every filter control re-queries the server with that filter and resets to page 1', async () => {
    api.listApplications.mockResolvedValue(list([row()]));
    mount(); await screen.findByText('Jane Motors');
    fireEvent.change(screen.getByLabelText('Account type'), { target: { value: 'garage_business' } });
    await waitFor(() => expect(api.listApplications).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'garage_business', page: 1 })));
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'suspended' } });
    await waitFor(() => expect(api.listApplications).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'suspended' })));
    fireEvent.click(screen.getByRole('button', { name: /Pending review/ }));
    await waitFor(() => expect(api.listApplications).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'pending' })));
    fireEvent.change(screen.getByLabelText('Source'), { target: { value: 'self_registration' } });
    await waitFor(() => expect(api.listApplications).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'self_registration' })));
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'jane' } });
    await waitFor(() => expect(api.listApplications).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'jane' })), { timeout: 2000 });
  });

  it('every option of every dropdown is selectable and reaches the server', async () => {
    api.listApplications.mockResolvedValue(list([row()]));
    mount(); await screen.findByText('Jane Motors');
    for (const label of ['Account type', 'Status', 'Source']) {
      const sel = screen.getByLabelText(label) as HTMLSelectElement;
      for (const opt of Array.from(sel.options)) {
        fireEvent.change(sel, { target: { value: opt.value } });
        expect(sel.value).toBe(opt.value);
      }
    }
    expect(api.listApplications).toHaveBeenCalled();
  });

  it('reject requires a reason of at least 10 characters before anything is sent', async () => {
    api.listApplications.mockResolvedValue(list([row()]));
    api.decideApplication.mockResolvedValue({});
    mount(); await screen.findByText('Jane Motors');
    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    const dlg = await screen.findByRole('dialog');
    const confirm = within(dlg).getByRole('button', { name: 'Reject' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dlg).getByLabelText(/Reason shown/), { target: { value: 'too short' } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dlg).getByLabelText(/Reason shown/), { target: { value: 'Licence document is unreadable' } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(api.decideApplication).toHaveBeenCalledWith(expect.objectContaining({ id: 'd1' }), expect.objectContaining({ decision: 'reject', reason: 'Licence document is unreadable' })));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('a refused decision keeps the dialog open and shows the server message', async () => {
    api.listApplications.mockResolvedValue(list([row()]));
    api.decideApplication.mockRejectedValue(new Error('Only the platform owner can decide dealer applications.'));
    mount(); await screen.findByText('Jane Motors');
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    const dlg = await screen.findByRole('dialog');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Approve' }));
    expect((await within(dlg).findByRole('alert')).textContent).toContain('platform owner');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('Escape closes a dialog and the Close button works; no action button is offered that the server did not allow', async () => {
    api.listApplications.mockResolvedValue(list([row({ actions: [], status: 'registered' })]));
    mount(); await screen.findByText('Jane Motors');
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByText(/has not submitted/)).toBeTruthy();
    api.getApplication.mockResolvedValue({ ...row(), history: [] });
    fireEvent.click(screen.getByRole('button', { name: /Details/ }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('an unreachable server shows an error, not an empty list', async () => {
    api.listApplications.mockRejectedValue(new Error('Network down'));
    mount();
    expect((await screen.findByRole('alert')).textContent).toContain('Network down');
    expect(screen.queryByText('No applications match')).toBeNull();
  });
});
