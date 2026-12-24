import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import PersonalOverview from '../../components/dashboard/personal/PersonalOverview';

const ready = (value: number) => ({ state: 'ready' as const, value });
const base = {
  density: 'comfortable' as const, listings: [], listingsLoading: false, listingsError: '',
  metrics: { listings: ready(0), saved: ready(0), enquiries: ready(0), deals: ready(0) },
  buying: { saved: ready(0), offers: ready(0), escrow: ready(0), purchases: ready(0) },
  recent: { state: 'ready' as const, events: [] },
  trust: { emailVerified: true, phone: 'verified' as const },
  onGo: vi.fn(), onNavigate: vi.fn(),
};

describe('PersonalOverview "Needs your attention"', () => {
  it('shows nothing when there is nothing to act on', () => {
    render(<PersonalOverview {...base} />);
    expect(document.querySelector('[data-kayard-attention]')).toBeNull();
  });
  it('lists only real, confirmed items and routes to the right section', () => {
    const onGo = vi.fn();
    render(<PersonalOverview {...base} onGo={onGo} metrics={{ ...base.metrics, enquiries: ready(2), deals: ready(1) }} trust={{ emailVerified: true, phone: 'unverified' }} />);
    expect(screen.getByText('2 buyer enquiries to answer')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Your next steps' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Needs your attention' })).toBeNull();
    expect(screen.getByText('1 open deal in progress')).toBeTruthy();
    fireEvent.click(screen.getByText('Verify your phone number'));
    expect(onGo).toHaveBeenCalledWith('trust');
  });
  it('never turns an unavailable or loading source into an attention item', () => {
    render(<PersonalOverview {...base} metrics={{ ...base.metrics, enquiries: { state: 'unavailable' }, deals: { state: 'loading' } }} trust={{ emailVerified: undefined, phone: 'unavailable' }} />);
    expect(document.querySelector('[data-kayard-attention]')).toBeNull();
  });
});
