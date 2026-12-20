// Resolves a homepage call-to-action target (the hero slide links an admin types in the Hero editor) into something
// the app can actually open. An unknown value used to be written straight into `?nav=` and produced a blank page.
// Public destinations only: private workspaces (admin, escrow operations, dealer workspace) are never reachable from
// free text; the app still enforces access on every destination.
const PUBLIC_NAV_IDS = new Set([
  'marketplace', 'discovery', 'auctions', 'inspections', 'inspection-marketplace', 'financing', 'finance', 'escrow', 'support', 'dealers', 'kayardlive', 'saved', 'chat', 'dashboard',
]);
const DASHBOARD_SECTIONS = new Set(['overview', 'my-vehicles', 'create-listing', 'buying', 'messages', 'auctions', 'deals', 'performance', 'account', 'trust', 'settings', 'help', 'seller-enquiries', 'activity']);

export type HomeLink =
  | { kind: 'nav'; nav: string }
  | { kind: 'path'; path: string }
  | { kind: 'external'; url: string }
  | { kind: 'none' };

export function resolveHomeLink(raw: unknown): HomeLink {
  if (typeof raw !== 'string') return { kind: 'none' };
  const value = raw.trim();
  if (!value) return { kind: 'none' };
  if (/^https:\/\/[^\s]+$/i.test(value)) return { kind: 'external', url: value };
  if (/^\/(?!\/)[\w\-./?=&%:]*$/.test(value) && !/^\/admin(\/|$|\?)/.test(value)) return { kind: 'path', path: value };
  if (value.startsWith('dashboard:')) return DASHBOARD_SECTIONS.has(value.slice('dashboard:'.length)) ? { kind: 'nav', nav: value } : { kind: 'none' };
  return PUBLIC_NAV_IDS.has(value) ? { kind: 'nav', nav: value } : { kind: 'none' };
}
