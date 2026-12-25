/**
 * Per-screen SEO for the single-page app. Pure decision (`seoForRoute`) + a small DOM applier (`applySeo`).
 * Public discovery screens get a keyword-relevant description and a canonical URL; private/account screens are `noindex`.
 * The server still decides who may see anything: this only tells search engines what to index.
 */
export const SITE_ORIGIN = 'https://www.kayard.co.ke';
export const DEFAULT_DESCRIPTION = "Browse new and used cars for sale in Kenya from trusted sellers, upcoming and live car auctions, and independent pre-purchase vehicle inspections. Find dealerships, garages and auto service providers on KAYARD.KE.";

export interface SeoState { description: string; canonical: string; noindex: boolean }

const PRIVATE_PATH = /^\/(admin|dealer|dashboard|profile|escrow|chat|payments|checkout|seller|inspector|support\/admin|login|register|forgot-password|reset-password|verify-email|owner-invite|force-password-change|notifications|saved|buyer-platform|seller-platform|seller-dashboard)(\/|$)/;
const PRIVATE_NAV = new Set(['dashboard', 'dealer-dashboard', 'dealership-workspace', 'admin', 'chat', 'profile', 'payments', 'saved', 'escrow-operations', 'settings']);
const NAV_DESCRIPTIONS: Record<string, string> = {
  marketplace: 'Browse cars for sale in Kenya: filter by make, model, price and location and contact trusted car dealers and private sellers on KAYARD.KE.',
  discovery: 'Upcoming and live auction cars in Kenya: register for scheduled vehicle auctions, follow live bidding or request a pre-purchase inspection on KAYARD.KE.',
  auctions: 'Upcoming and live auction cars in Kenya: register for scheduled vehicle auctions, follow live bidding or request a pre-purchase inspection on KAYARD.KE.',
  dealers: 'Trusted car dealers and showrooms in Kenya: browse verified dealerships and their cars for sale on KAYARD.KE.',
  inspections: 'Independent vehicle inspection services in Kenya: book a pre-purchase inspection before you buy on KAYARD.KE.',
  'inspection-marketplace': 'Find listed garages, independent pre-purchase car inspection providers and auto services in Kenya. Compare available providers and request a service on KAYARD.KE.',
  financing: 'Explore dealer-configured vehicle financing options in Kenya. Financing is arranged by the seller and its lender, not KAYARD.KE.',
  finance: 'Explore dealer-configured vehicle financing options in Kenya. Financing is arranged by the seller and its lender, not KAYARD.KE.',
  support: 'KAYARD.KE support: get help with buying, selling and your account.',
};
const PUBLIC_NAVS = new Set(Object.keys(NAV_DESCRIPTIONS));

export function seoForRoute(pathname: string, search: string): SeoState {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname || '/';
  const params = new URLSearchParams(search || '');
  const vehicleId = params.get('vehicleId') || params.get('v');
  if (PRIVATE_PATH.test(path)) return { description: DEFAULT_DESCRIPTION, canonical: `${SITE_ORIGIN}/`, noindex: true };
  if (path === '/') {
    const nav = params.get('nav') || 'marketplace';
    if (PRIVATE_NAV.has(nav) || !PUBLIC_NAVS.has(nav)) return { description: DEFAULT_DESCRIPTION, canonical: `${SITE_ORIGIN}/`, noindex: true };
    if (vehicleId && /^[0-9a-f-]{8,}$/i.test(vehicleId)) return { description: 'Vehicle details, photos and price on KAYARD.KE. Contact the seller directly.', canonical: `${SITE_ORIGIN}/cars/${vehicleId}`, noindex: false };
    if (PUBLIC_NAVS.has(nav) && nav !== 'marketplace') return { description: NAV_DESCRIPTIONS[nav], canonical: `${SITE_ORIGIN}/?nav=${nav === 'auctions' ? 'discovery' : nav === 'finance' ? 'financing' : nav}`, noindex: false };
    return { description: DEFAULT_DESCRIPTION, canonical: `${SITE_ORIGIN}/`, noindex: false };
  }
  if (path.startsWith('/auction/')) return { description: NAV_DESCRIPTIONS.discovery, canonical: `${SITE_ORIGIN}${path}`, noindex: false };
  if (path.startsWith('/showroom/') || path.startsWith('/cars/')) return { description: DEFAULT_DESCRIPTION, canonical: `${SITE_ORIGIN}${path}`, noindex: false };
  return { description: DEFAULT_DESCRIPTION, canonical: `${SITE_ORIGIN}${path}`, noindex: ['/terms', '/privacy', '/how-it-works', '/about'].includes(path) ? false : true };
}

function upsert(selector: string, create: () => HTMLElement, set: (el: HTMLElement) => void) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(selector) as HTMLElement | null;
  if (!el) { el = create(); document.head.appendChild(el); }
  set(el);
}
const meta = (attr: 'name' | 'property', key: string, content: string) =>
  upsert(`meta[${attr}="${key}"]`, () => { const m = document.createElement('meta'); m.setAttribute(attr, key); return m; }, (el) => el.setAttribute('content', content));

export function applySeo(state: SeoState, title?: string) {
  if (typeof document === 'undefined') return;
  meta('name', 'description', state.description);
  meta('name', 'robots', state.noindex ? 'noindex,nofollow' : 'index,follow');
  meta('property', 'og:description', state.description);
  meta('property', 'og:url', state.canonical);
  meta('name', 'twitter:description', state.description);
  if (title) { meta('property', 'og:title', title); meta('name', 'twitter:title', title); }
  upsert('link[rel="canonical"]', () => { const l = document.createElement('link'); l.setAttribute('rel', 'canonical'); return l; }, (el) => el.setAttribute('href', state.canonical));
}

/** Storefront structured data (schema.org AutoDealer). Returns a cleanup that removes it. */
export function applyDealerJsonLd(d: { id: string; name: string | null; location: string | null; logoUrl: string | null; description: string | null }): () => void {
  if (typeof document === 'undefined' || !d.name) return () => {};
  const data: Record<string, unknown> = { '@context': 'https://schema.org', '@type': 'AutoDealer', name: d.name, url: `${SITE_ORIGIN}/showroom/${d.id}` };
  if (d.description) data.description = d.description.slice(0, 300);
  if (d.logoUrl) data.image = d.logoUrl;
  if (d.location) data.address = { '@type': 'PostalAddress', addressLocality: d.location, addressCountry: 'KE' };
  const s = document.createElement('script'); s.type = 'application/ld+json'; s.id = 'dealer-jsonld'; s.text = JSON.stringify(data);
  document.getElementById('dealer-jsonld')?.remove(); document.head.appendChild(s);
  return () => { document.getElementById('dealer-jsonld')?.remove(); };
}
