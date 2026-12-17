import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HowItWorksPage, AboutPage } from '../../pages/InfoPages';
import { isKnownPath } from '../../utils/knownRoutes';
import { titleForRoute } from '../../utils/pageTitle';

const renderPage = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('informational pages', () => {
  it('registers both routes as known paths with real titles', () => {
    expect(isKnownPath('/how-it-works')).toBe(true);
    expect(isKnownPath('/about')).toBe(true);
    expect(titleForRoute('/how-it-works', '')).toBe('How it works | KAYARD.KE');
    expect(titleForRoute('/about', '')).toBe('About | KAYARD.KE');
  });

  it('How It Works covers the nine required journey stages in order, with one h1 and one main landmark', () => {
    renderPage(<HowItWorksPage />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole('main')).toHaveLength(1);
    const h3 = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(h3).toEqual([
      '1. Browse vehicles', '2. Search and compare', '3. Contact sellers', '4. Buy and sell', '5. Vehicle financing',
      '6. Auctions and bidding', '7. Escrow and transaction protection', '8. Inspections and automotive services', '9. Account registration and safety',
    ]);
  });

  it('How It Works does not promise unimplemented protections', () => {
    renderPage(<HowItWorksPage />);
    const text = document.body.textContent || '';
    expect(text).toMatch(/KAYARD.KE is not a lender/);
    expect(text).toMatch(/not escrow-protected/);
    expect(text).toMatch(/does not dispatch help/);
    expect(text).toMatch(/not presented as a bank, insurer or licensed trust-account provider/);
    expect(text).not.toMatch(/guarantee(d)? (approval|refund|delivery|condition)|100%|insured|instant (approval|loan)|\b\d+[,\d]*\+? (customers|users|dealers|vehicles sold)/i);
  });

  it('How It Works links only to existing destinations', () => {
    renderPage(<HowItWorksPage />);
    const hrefs = Array.from(document.querySelectorAll('main a[href^="/"]')).map((a) => a.getAttribute('href'));
    const allowed = new Set(['/', '/?nav=marketplace', '/?nav=financing', '/?nav=auctions', '/?nav=escrow', '/?nav=inspection-marketplace', '/?nav=support', '/register', '/terms', '/privacy', '/about', '/how-it-works']);
    for (const h of hrefs) expect(allowed.has(h as string), `unexpected link ${h}`).toBe(true);
  });

  it('About covers the brand, Kenyan focus, mission, the four ecosystem groups and trust, without invented facts', () => {
    renderPage(<AboutPage />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    for (const name of ['The brand', 'Our Kenyan focus', 'Our mission', 'The marketplace ecosystem', 'Trust, transparency and safer transactions']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
    for (const name of ['Buyers and private sellers', 'Dealers and their businesses', 'Inspection businesses', 'Garages and automotive services']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy();
    }
    const text = document.body.textContent || '';
    expect(text).toMatch(/Kayard Motor Hub/);
    expect(text).not.toMatch(/award|partner(ship|ed)? with|registration number|founded in|\b\d{2,}[,\d]*\+? (customers|users|dealers|vehicles)|licensed|certified by/i);
  });

  it('every page exposes the same legal/help footer navigation', () => {
    renderPage(<AboutPage />);
    const nav = screen.getByRole('navigation', { name: 'Legal and help' });
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/how-it-works', '/about', '/terms', '/privacy', '/?nav=support']);
  });
});
