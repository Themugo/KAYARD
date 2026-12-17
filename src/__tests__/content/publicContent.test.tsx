import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const get = vi.fn();
vi.mock('../../api/api', () => ({ api: { get: (...a: unknown[]) => get(...a), put: vi.fn(), post: vi.fn() } }));

import { AboutPage, HowItWorksPage } from '../../pages/InfoPages';
import PublicFooter, { PublicFooterView, footerYear } from '../../components/layout/PublicFooter';
import { DEFAULT_ABOUT, DEFAULT_HOW_IT_WORKS, DEFAULT_FOOTER } from '../../content/publicContentDefaults';
import { safeTarget, plausible } from '../../content/usePublicContent';
import { ICON_OPTIONS, TARGET_OPTIONS, LEGAL_TARGET_OPTIONS, SOCIAL_PLATFORMS } from '../../content/publicContentOptions';
import { validatePublicContent, ICON_KEYS, LINK_TARGETS, LEGAL_TARGETS, SOCIAL_HOSTS } from '../../../backend/schemas/publicContent.schema.js';

const root = process.cwd();
const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);
beforeEach(() => { get.mockReset(); get.mockRejectedValue({ response: { status: 404 } }); });

describe('built-in defaults', () => {
  it('pass the server schema (the same validation the admin save uses)', () => {
    expect(validatePublicContent('about', DEFAULT_ABOUT).ok).toBe(true);
    expect(validatePublicContent('how_it_works', DEFAULT_HOW_IT_WORKS).ok).toBe(true);
    expect(validatePublicContent('footer', DEFAULT_FOOTER).ok).toBe(true);
  });
  it('preserve the original approved wording exactly', () => {
    const original = fs.readFileSync(path.join(root, 'docs/public-platform-management/baseline/InfoPages.original.tsx.txt'), 'utf8').replaceAll("\\'", "'");
    const strings: string[] = [];
    const walk = (v: unknown, key = '') => {
      if (typeof v === 'string') { if (!['icon', 'target', 'linkTarget'].includes(key)) strings.push(v); }
      else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => walk(x, k));
    };
    walk(DEFAULT_ABOUT); walk(DEFAULT_HOW_IT_WORKS);
    const missing = strings.filter((s) => !original.includes(s));
    expect(missing).toEqual([]);
    expect(strings.length).toBeGreaterThan(40);
  });
  it('do not invent claims', () => {
    const all = JSON.stringify([DEFAULT_ABOUT, DEFAULT_HOW_IT_WORKS]);
    expect(all).not.toMatch(/\bsince (19|20)\d\d|\bfounded|\bawards?\b|partner(ship)?s? with|\d[\d,]*\+?\s*(customers|users|dealers)\b/i);
  });
  it('keep editor option lists identical to the server schema', () => {
    expect([...ICON_OPTIONS]).toEqual([...ICON_KEYS]);
    expect([...TARGET_OPTIONS]).toEqual([...LINK_TARGETS]);
    expect([...LEGAL_TARGET_OPTIONS]).toEqual([...LEGAL_TARGETS]);
    expect([...SOCIAL_PLATFORMS]).toEqual(Object.keys(SOCIAL_HOSTS));
  });
});

describe('server validation (XSS and shape)', () => {
  const bad = (mut: (c: any) => void) => { const c = JSON.parse(JSON.stringify(DEFAULT_ABOUT)); mut(c); return validatePublicContent('about', c); };
  it('rejects markup, script URLs, unknown keys and off-list links', () => {
    expect(bad((c) => { c.title = '<script>alert(1)</script>'; }).ok).toBe(false);
    expect(bad((c) => { c.intro = 'javascript:alert(1)'; }).ok).toBe(false);
    expect(bad((c) => { c.extra = 'x'; }).ok).toBe(false);
    expect(bad((c) => { c.primaryCta.target = 'https://evil.example'; }).ok).toBe(false);
    expect(bad((c) => { c.ecosystem.items[0].icon = 'skull'; }).ok).toBe(false);
  });
  it('validates footer contact and social rules', () => {
    const f = (mut: (c: any) => void) => { const c = JSON.parse(JSON.stringify(DEFAULT_FOOTER)); mut(c); return validatePublicContent('footer', c); };
    expect(f((c) => { c.contact.showEmail = true; }).ok).toBe(false);
    expect(f((c) => { c.contact.email = 'not-an-email'; }).ok).toBe(false);
    expect(f((c) => { c.contact.email = 'help@example.com'; c.contact.showEmail = true; }).ok).toBe(true);
    expect(f((c) => { c.social = [{ platform: 'facebook', url: 'http://facebook.com/x', visible: true }]; }).ok).toBe(false);
    expect(f((c) => { c.social = [{ platform: 'facebook', url: 'https://evil.example/x', visible: true }]; }).ok).toBe(false);
    expect(f((c) => { c.social = [{ platform: 'facebook', url: 'https://facebook.com/kayard', visible: true }]; }).ok).toBe(true);
    expect(f((c) => { c.legal[0].target = '/?nav=marketplace'; }).ok).toBe(false);
    // one destination, one link
    const dup = f((c) => { c.legal.push({ id: 'contact', label: 'Contact support', target: '/?nav=support', visible: true }); });
    expect(dup.ok).toBe(false);
    expect(dup.errors.some((e: { message: string }) => /already linked/.test(e.message))).toBe(true);
    expect(f((c) => { c.groups[0].links[1].target = c.groups[0].links[0].target; }).ok).toBe(false);
  });
});

describe('public pages', () => {
  it('render the default when nothing is published (fallback)', async () => {
    wrap(<AboutPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('About KAYARD.KE');
    expect(screen.getByText(DEFAULT_ABOUT.mission.body)).toBeTruthy();
    wrap(<HowItWorksPage />);
    expect(screen.getByText(DEFAULT_HOW_IT_WORKS.steps[0].title, { selector: 'h3' })).toBeTruthy();
    expect(get).toHaveBeenCalledWith('/public-content/about');
  });
  it('render published content, as plain text only', async () => {
    const published = { ...DEFAULT_ABOUT, title: 'About us <b>x</b>', mission: { heading: 'Mission', body: 'Published mission' } };
    get.mockResolvedValue({ data: { success: true, data: published } });
    wrap(<AboutPage />);
    await waitFor(() => expect(screen.getByText('Published mission')).toBeTruthy());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('About us <b>x</b>');
    expect(document.querySelector('h1 b')).toBeNull();
  });
  it('ignore a malformed payload and keep the default', async () => {
    get.mockResolvedValue({ data: { success: true, data: { title: 5 } } });
    wrap(<AboutPage />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('About KAYARD.KE');
    expect(plausible('about', { title: 5 })).toBe(false);
  });
  it('neutralise unsafe link targets', () => {
    expect(safeTarget('javascript:alert(1)')).toBe('/');
    expect(safeTarget('//evil.example')).toBe('/');
    expect(safeTarget('https://evil.example')).toBe('/');
    expect(safeTarget('/?nav=support')).toBe('/?nav=support');
  });
});

describe('footer', () => {
  it('default reproduces the previous links and legal links, contact hidden', () => {
    wrap(<PublicFooterView content={DEFAULT_FOOTER} />);
    const nav = screen.getByRole('navigation', { name: 'Explore KAYARD.KE' });
    expect(Array.from(nav.querySelectorAll('a')).map((a) => a.textContent)).toEqual(['Browse vehicles', 'Dealers & showrooms', 'Auctions', 'Auto services', 'KAYARD Live', 'Escrow Services', 'Financing', 'Support & disputes', 'How It Works', 'About KAYARD.KE']);
    expect(Array.from(screen.getByRole('navigation', { name: 'Legal' }).querySelectorAll('a')).map((a) => a.textContent)).toEqual(['Terms of Service', 'Privacy Policy']);
    expect(screen.queryByTestId('footer-contact')).toBeNull();
    expect(screen.getByText(/All rights reserved\./).textContent).toBe(`© ${new Date().getFullYear()} KAYARD.KE. All rights reserved.`);
  });
  it('the default footer has no duplicate link destinations', () => {
    const t = [...DEFAULT_FOOTER.groups.flatMap((g) => g.links), ...DEFAULT_FOOTER.legal].map((l) => l.target);
    expect(new Set(t).size).toBe(t.length);
  });
  it('honours visibility, ordering, fixed year and contact flags', () => {
    const c = JSON.parse(JSON.stringify(DEFAULT_FOOTER));
    c.groups[0].links[0].visible = false;
    c.groups[0].links.reverse();
    c.copyright = { text: 'Kayard Motor Hub', yearMode: 'fixed', fixedYear: 2031 };
    c.contact = { email: 'help@example.com', phone: '+254 700 000 000', address: '', showEmail: true, showPhone: false, showAddress: false };
    wrap(<PublicFooterView content={c} />);
    const links = Array.from(screen.getByRole('navigation', { name: 'Explore KAYARD.KE' }).querySelectorAll('a')).map((a) => a.textContent);
    expect(links[0]).toBe('About KAYARD.KE');
    expect(links).not.toContain('Browse vehicles');
    expect(footerYear(c)).toBe(2031);
    expect(screen.getByTestId('footer-support-email').getAttribute('href')).toBe('mailto:help@example.com');
    expect(screen.queryByTestId('footer-support-phone')).toBeNull();
  });
  it('mounted footer falls back to the default and the compact variant is derived from the same config', () => {
    wrap(<PublicFooter variant="compact" />);
    const labels = Array.from(screen.getByRole('navigation', { name: 'Legal and help' }).querySelectorAll('a')).map((a) => a.textContent);
    expect(labels).toEqual(['How It Works', 'About KAYARD.KE', 'Terms of Service', 'Privacy Policy', 'Support & disputes']);
  });
  it('App.tsx no longer carries hardcoded footer content', () => {
    const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
    expect(app).toContain('<PublicFooter');
    expect(app).not.toMatch(/All rights reserved/);
    expect(app).not.toMatch(/Dealers & showrooms/);
  });
});

describe('legal wording is locked', () => {
  it('LegalPage.tsx is byte-identical to the preserved baseline', () => {
    const h = (f: string) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex');
    expect(h('src/pages/LegalPage.tsx')).toBe(h('docs/public-platform-management/baseline/LegalPage.original.tsx.txt'));
  });
});
