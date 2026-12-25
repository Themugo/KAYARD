import { describe, it, expect, beforeEach } from 'vitest';
import { seoForRoute, applySeo, applyDealerJsonLd, SITE_ORIGIN } from '../../utils/seoMeta';

describe('seoForRoute', () => {
  it('indexes the homepage and the marketplace with the keyword description', () => {
    for (const s of ['', '?nav=marketplace']) {
      const r = seoForRoute('/', s);
      expect(r.noindex).toBe(false);
      expect(r.canonical).toBe(`${SITE_ORIGIN}/`);
      expect(r.description).toMatch(/cars for sale in Kenya/i);
      expect(r.description).toMatch(/trusted/i);
    }
  });
  it('gives auctions, dealers and inspections their own indexable descriptions', () => {
    expect(seoForRoute('/', '?nav=discovery').description).toMatch(/auction cars/i);
    expect(seoForRoute('/', '?nav=dealers').description).toMatch(/trusted car dealers/i);
    expect(seoForRoute('/', '?nav=auctions').canonical).toBe(`${SITE_ORIGIN}/?nav=discovery`);
  });
  it('a vehicle deep link canonicalises to /cars/:id', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
    expect(seoForRoute('/', `?nav=marketplace&vehicleId=${id}`).canonical).toBe(`${SITE_ORIGIN}/cars/${id}`);
  });
  it('keeps every private, account and admin screen out of the index', () => {
    for (const [p, s] of [['/login', ''], ['/register', ''], ['/admin', ''], ['/dealer/onboarding', ''], ['/dashboard', ''], ['/notifications', ''], ['/', '?nav=dealer-dashboard'], ['/', '?nav=dashboard&section=account'], ['/', '?nav=admin']] as const) {
      expect(seoForRoute(p, s).noindex, `${p}${s}`).toBe(true);
    }
  });
  it('public storefront, vehicle and auction paths are indexable; unknown pages are not', () => {
    expect(seoForRoute('/showroom/abc', '').noindex).toBe(false);
    expect(seoForRoute('/auction/abc', '').noindex).toBe(false);
    expect(seoForRoute('/nonsense-page', '').noindex).toBe(true);
  });
});

describe('applySeo / applyDealerJsonLd', () => {
  beforeEach(() => { document.head.innerHTML = ''; });
  it('writes description, robots, canonical and og tags without duplicating them', () => {
    applySeo({ description: 'd1', canonical: `${SITE_ORIGIN}/x`, noindex: true }, 'T');
    applySeo({ description: 'd2', canonical: `${SITE_ORIGIN}/y`, noindex: false }, 'T2');
    expect(document.head.querySelectorAll('meta[name="description"]').length).toBe(1);
    expect(document.head.querySelector('meta[name="description"]')!.getAttribute('content')).toBe('d2');
    expect(document.head.querySelector('meta[name="robots"]')!.getAttribute('content')).toBe('index,follow');
    expect(document.head.querySelector('link[rel="canonical"]')!.getAttribute('href')).toBe(`${SITE_ORIGIN}/y`);
    expect(document.head.querySelector('meta[property="og:title"]')!.getAttribute('content')).toBe('T2');
  });
  it('adds AutoDealer JSON-LD with only public fields, and removes it on cleanup', () => {
    const off = applyDealerJsonLd({ id: 'd1', name: 'Amani Motors', location: 'Nairobi', logoUrl: null, description: 'Family run' });
    const data = JSON.parse(document.getElementById('dealer-jsonld')!.textContent!);
    expect(data['@type']).toBe('AutoDealer');
    expect(data.address.addressLocality).toBe('Nairobi');
    expect(Object.keys(data)).not.toContain('telephone');
    off();
    expect(document.getElementById('dealer-jsonld')).toBeNull();
  });
});

it('indexes the real automotive service directory but not unknown or private navigation', () => {
  expect(seoForRoute('/', '?nav=inspection-marketplace')).toMatchObject({ canonical: `${SITE_ORIGIN}/?nav=inspection-marketplace`, noindex: false });
  expect(seoForRoute('/', '?nav=unknown-private-view').noindex).toBe(true);
});
