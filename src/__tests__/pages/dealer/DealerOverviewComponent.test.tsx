import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import DealerOverview from '../../../pages/dealer/dashboard/overview/DealerOverview';

const base: any = { loading: false, days: 30, verification: 'approved', onOpen: vi.fn(), onInventoryFilter: vi.fn(), canUseApprovedActions: true, onAdd: vi.fn(), onEdit: vi.fn(), listings: [], listingsState: 'ready', onRetryListings: vi.fn(), leads: [], leadsState: 'ready', onRetryLeads: vi.fn(), onTab: vi.fn() };
const data: any = {
  access: { owner: true, inventory: true, leads: true, revenue: true, team: true, auctions: true, finance: true },
  listings: { total: 10, active: 6, pendingApproval: 2, sold: 2, draft: 0, hidden: 0, reserved: 0 },
  leads: { totalLeads: 5, newEnquiries: 2 }, pipeline: { new: 2, contacted: 1, negotiating: 0, inspectionBooked: 0, reserved: 0 },
  team: { changes: [], activity: [] }, auctions: { live: [], active: 0 }, financial: { pendingPayout: { amount: 0 } },
  period: { days: 30, sales: { count: 2, revenue: 3000000, previousCount: 1, previousRevenue: 1000000, trend: [{ start: '2026-10-25', end: '2026-11-01', sold: 1, revenue: 1000000 }], recent: [] }, payouts: { amount: 2500000, previousAmount: 0, count: 1 }, inventory: { added: 3 } },
  attention: [{ id: 'new-enquiries', label: 'New enquiries', count: 2, severity: 'warning', target: { section: 'leads' } }],
  health: { published: 6, inventoryQuality: { percent: 83, of: 6 }, listingPerformance: { percent: 50, of: 6 }, leadResponse: { percent: null, unavailableReason: 'Lead response times are not recorded yet.' } },
};
afterEach(cleanup);

describe('DealerOverview', () => {
  it('opens the published inventory filter', () => {
    const onInventoryFilter = vi.fn();
    render(<DealerOverview {...base} data={data} onInventoryFilter={onInventoryFilter} />);
    fireEvent.click(screen.getByRole('button', { name: 'Published' }));
    expect(onInventoryFilter).toHaveBeenCalledWith('published');
  });
  it('hides approved-only actions during onboarding', () => {
    render(<DealerOverview {...base} data={data} canUseApprovedActions={false} onRequestFeature={vi.fn()} />);
    for (const id of ['qa-feature','qa-staff','qa-leads']) expect(screen.queryByTestId(id)).toBeNull();
  });
  it('renders KPIs, trend, attention and health from real data only in the approved order', () => {
    render(<DealerOverview {...base} data={data} />);
    expect(screen.queryByText('Dealership overview')).toBeNull();
    const overview = screen.getByTestId('dealer-command-overview');
    const sections = ['kpi-row', 'sales-trend', 'quick-actions', 'business-health', 'recent-activity', 'inventory-overview'];
    for (let i = 1; i < sections.length; i++) {
      expect(within(overview).getByTestId(sections[i - 1]).compareDocumentPosition(within(overview).getByTestId(sections[i])) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getByTestId('kpi-inventory-value').textContent).toBe('10');
    expect(screen.getByTestId('kpi-leads-value').textContent).toBe('3');
    expect(screen.getByTestId('kpi-sales-value').textContent).toBe('2');
    expect(screen.getByTestId('kpi-payouts-value').textContent).toContain('2,500,000');
    expect(screen.getByText('Published')).toBeTruthy();
    expect(screen.getByTestId('attention-new-enquiries')).toBeTruthy();
    expect(within(screen.getByTestId('health-lead-response')).getByText('—')).toBeTruthy();
    expect(within(screen.getByTestId('health-inventory-quality')).getByText('83%')).toBeTruthy();
  });
  it('hides what the role cannot see instead of showing fake values', () => {
    const agent = { ...data, access: { ...data.access, finance: false, leads: false }, leads: undefined, auctions: undefined, financial: undefined, period: { ...data.period, payouts: undefined } };
    render(<DealerOverview {...base} data={agent} />);
    expect(screen.queryByTestId('kpi-leads')).toBeNull();
    expect(screen.queryByTestId('kpi-payouts')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reply to enquiries' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Payouts' })).toBeNull();
  });
  it('shows empty states, not zeros dressed up as charts', () => {
    const empty = { ...data, listings: { total: 0, active: 0, pendingApproval: 0, sold: 0, draft: 0, hidden: 0, reserved: 0 }, period: { ...data.period, sales: { count: 0, revenue: 0, previousCount: 0, previousRevenue: 0, trend: [], recent: [] } }, attention: [] };
    render(<DealerOverview {...base} data={empty} />);
    expect(screen.getByTestId('inventory-empty')).toBeTruthy();
    expect(screen.getByTestId('sales-empty')).toBeTruthy();
    expect(screen.getByTestId('attention-empty')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'All caught up' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Needs your attention' })).toBeNull();
  });
  it('does not claim all clear when the backend reports unavailable sources', () => {
    render(<DealerOverview {...base} data={{ ...data, attention: [], unavailable: ['team_activity'] }} />);
    expect(screen.queryByTestId('attention-empty')).toBeNull();
    expect(screen.getByText('Actions are temporarily unavailable.')).toBeTruthy();
  });
  it('quick actions let an approved dealer list and add staff directly, and request reviewed featuring', () => {
    const onOpen = vi.fn(); const onAdd = vi.fn(); const onRequestFeature = vi.fn();
    render(<DealerOverview {...base} data={data} onOpen={onOpen} onAdd={onAdd} onRequestFeature={onRequestFeature} />);
    const qa = screen.getByTestId('quick-actions');
    fireEvent.click(within(qa).getByRole('button', { name: 'List a new vehicle' })); expect(onAdd).toHaveBeenCalled();
    fireEvent.click(within(qa).getByRole('button', { name: 'Request featuring' })); expect(onRequestFeature).toHaveBeenCalled();
    fireEvent.click(within(qa).getByRole('button', { name: 'Add staff' })); expect(onOpen).toHaveBeenCalledWith('team');
    expect(qa.textContent).toContain('Quick actions');
  });
  it('hero and attention actions call the real navigation handlers', () => {
    const onOpen = vi.fn(); const onAdd = vi.fn();
    render(<DealerOverview {...base} data={data} onOpen={onOpen} onAdd={onAdd} />);
    expect(screen.queryByTestId('hero-actions')).toBeNull(); // one set of actions only: the quick-actions strip
    fireEvent.click(screen.getByRole('button', { name: 'List a new vehicle' })); expect(onAdd).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('attention-new-enquiries')); expect(onOpen).toHaveBeenCalledWith('leads');
  });
  it('uses the authoritative open-lead count and canonical activity timestamps', () => {
    render(<DealerOverview {...base} data={{ ...data, leads: { ...data.leads, activeLeads: 7 } }} leads={[
      { id: 'a', stage: 'test_drive', buyer: { name: 'Earlier buyer' }, last_activity_at: '2026-12-01T09:00:00Z' },
      { id: 'b', stage: 'escrow_started', buyer: { name: 'Latest buyer' }, last_activity_at: '2026-12-15T09:00:00Z' },
      { id: 'c', stage: 'lost', buyer: { name: 'Closed buyer' }, last_activity_at: '2026-12-20T09:00:00Z' },
    ]} />);
    expect(screen.getByTestId('kpi-leads-value').textContent).toBe('7');
    fireEvent.click(screen.getByRole('tab', { name: 'Open leads' }));
    const rows = within(screen.getByRole('tabpanel')).getAllByRole('row');
    expect(rows[1].textContent).toContain('Latest buyer');
    expect(within(rows[1]).getByText('Escrow started')).toBeTruthy();
    expect(within(rows[2]).getByText('Test drive')).toBeTruthy();
    expect(screen.queryByText('Closed buyer')).toBeNull();
  });
  it('loading shows skeletons with status roles', () => {
    render(<DealerOverview {...base} data={null} loading />);
    expect(screen.getAllByRole('status').length).toBeGreaterThan(2);
  });
});
