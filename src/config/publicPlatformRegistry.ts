/**
 * Public Platform Management registry (Admin > Public Platform).
 *
 * This is the single, typed map of every public-facing management domain: where an administrator manages it (the ONE canonical screen),
 * what stores it, how it reaches the public site, and whether that path is verified end to end. It deliberately links to the existing
 * specialist screens instead of cloning them, so there is never a second control for the same setting.
 *
 * Statuses are evidence-based (docs/public-platform-management/*). `inert` means an admin control saves data that no public page reads.
 * A visibility switch is never access control: authorization stays on the server for every endpoint listed here.
 */
export type ManagementStatus = 'live' | 'partial' | 'inert' | 'code-only';

export interface ManagementEntry {
  id: string;
  label: string;
  /** Canonical admin destination, or null when no admin screen exists (content is code-controlled today). */
  path: string | null;
  /** Short hint for where inside that screen the control lives. */
  where?: string;
  status: ManagementStatus;
  /** Authoritative store. */
  source: string;
  /** What the public site actually reads. */
  consumer: string;
  note?: string;
}

export interface ManagementGroup {
  id: string;
  number: number;
  label: string;
  summary: string;
  entries: ManagementEntry[];
}

export const STATUS_LABEL: Record<ManagementStatus, string> = {
  live: 'Live: managed and used by the public site',
  partial: 'Partly managed',
  inert: 'Saved but not used by the public site',
  'code-only': 'Code-controlled (no admin screen)',
};

export const PUBLIC_PLATFORM_GROUPS: ManagementGroup[] = [
  {
    id: 'overview', number: 1, label: 'Website Overview', summary: 'Status, health and a way to see the public experience.',
    entries: [
      { id: 'command-centre', label: 'Command Centre', path: '/admin', status: 'live', source: 'live platform data', consumer: 'Admin only' },
      { id: 'traffic', label: 'Public traffic', path: '/admin/traffic-analytics', status: 'live', source: 'analytics_* tables', consumer: 'Admin only', note: 'Superadmin only.' },
      { id: 'design-preview', label: 'Preview a design before it goes live', path: '/admin/site-designs', status: 'live', source: 'site design versions', consumer: 'Preview banner, then public site' },
    ],
  },
  {
    id: 'homepage', number: 2, label: 'Homepage Management', summary: 'Hero, featured vehicles and promotional placements.',
    entries: [
      { id: 'homepage-partners', label: 'Homepage partner strip', path: '/admin/public-platform?edit=partners', where: 'Draft, preview, publish', status: 'partial', source: 'public_content_documents (kind partners)', consumer: 'Homepage and Auto Services', note: 'Requires the partner asset migration and release certification; publish only approved partners.' },
      { id: 'hero-slides', label: 'Hero slides and presentation', path: '/', where: 'Hero editor (admin sees it on the homepage)', status: 'live', source: 'hero slides, platform_config.heroPresentation', consumer: 'Homepage hero' },
      { id: 'featured', label: 'Featured vehicles and campaigns', path: '/admin/featured-vehicles', status: 'live', source: 'featured_vehicle_campaigns', consumer: 'Homepage hero and featured rail' },
      { id: 'home-sections', label: 'Homepage section order and visibility', path: null, status: 'code-only', source: 'VehicleMarketplace component', consumer: 'Homepage', note: 'No admin control exists. Candidate for a typed section registry.' },
    ],
  },
  {
    id: 'navigation', number: 3, label: 'Navigation and Footer', summary: 'Header destinations, footer links and public contact details.',
    entries: [
      { id: 'nav', label: 'Header navigation (show, hide, reorder)', path: '/admin', where: 'Command Centre > Navigation', status: 'live', source: 'platform_config.navigation', consumer: 'Public navbar', note: 'Presentation state only; cannot add destinations.' },
      { id: 'footer', label: 'Footer: description, copyright, contact, social, links, legal links, theme', path: '/admin/public-platform?edit=footer', where: 'Draft, preview, publish', status: 'live', source: 'public_content_documents (kind footer)', consumer: 'Public footer and the About/How it works mini-footer', note: 'The single footer source. Needs the local migration applied before it can be saved.' },
      { id: 'footer-branding', label: 'Legacy footer fields (Settings > Branding)', path: '/admin/settings', where: 'Settings > Branding', status: 'inert', source: 'platform_config.branding', consumer: 'Only two unmounted footer components', note: 'Legacy. Superseded by the footer above; kept until dependency review.' },
      { id: 'support-contact', label: 'Legacy support email and phone (Settings > General)', path: '/admin/settings', where: 'Settings > General', status: 'inert', source: 'platform_config.support_email / support_phone', consumer: 'No public page (removed from the public config)', note: 'Legacy. Public contact is set in the footer above. Hosted value uses the old domain; owner must confirm the public address.' },
    ],
  },
  {
    id: 'marketplace', number: 4, label: 'Marketplace Configuration', summary: 'Categories, listing rules and public listing behaviour.',
    entries: [
      { id: 'listing-policy', label: 'Dealer listing policy', path: '/admin/settings', where: 'Settings > Listing', status: 'live', source: 'system_settings.dealer_listing_policy', consumer: 'Listing flow' },
      { id: 'moderation', label: 'Listing moderation', path: '/admin/moderation', status: 'live', source: 'cars', consumer: 'Public listings' },
      { id: 'reference-data', label: 'Reference and vehicle master data', path: '/admin/config', where: 'Configuration Center', status: 'partial', source: 'configuration entries', consumer: 'Not verified for the public filters', note: 'Reachable by URL only; not in the sidebar.' },
    ],
  },
  {
    id: 'services', number: 5, label: 'Services and Features', summary: 'Presentation of implemented modules only.',
    entries: [
      { id: 'onboarding', label: 'Dealer onboarding policy', path: '/admin/settings?tab=onboarding', where: 'Settings > Onboarding', status: 'live', source: 'system_settings.onboarding_policy', consumer: 'Registration flow', note: 'The single control location. The Command Centre tab now only points here.' },
      { id: 'paperwork', label: 'Dealer paperwork policy', path: '/admin/settings', where: 'Settings > Dealer paperwork', status: 'live', source: 'system_settings.dealer_paperwork_policy', consumer: 'Dealer onboarding' },
      { id: 'auto-services-content', label: 'Auto Services public page', path: '/admin/public-platform?edit=auto_services', where: 'Draft, preview, publish', status: 'partial', source: 'public_content_documents (kind auto_services)', consumer: 'Auto Services landing page', note: 'Requires the additive content-kind migration. Actions and business rules remain fixed.' },
      { id: 'inspections', label: 'Inspections', path: '/admin/inspections', status: 'live', source: 'inspection_* tables', consumer: 'Inspection marketplace' },
      { id: 'auctions', label: 'Auctions', path: '/admin/auctions', status: 'live', source: 'auction_* tables', consumer: 'Auction pages' },
      { id: 'support', label: 'Customer support', path: '/admin/support-tickets', status: 'live', source: 'support_tickets', consumer: 'Support page' },
    ],
  },
  {
    id: 'content', number: 6, label: 'Content and Information Pages', summary: 'About, how it works, legal pages, FAQs.',
    entries: [
      { id: 'faqs', label: 'FAQs', path: '/admin/cms', where: 'Content Studio > FAQs', status: 'live', source: 'cms_faqs', consumer: 'Support page', note: 'Reachable by URL only; hosted table is empty.' },
      { id: 'pages', label: 'Content Studio pages', path: '/admin/cms', status: 'inert', source: 'cms_pages', consumer: 'No public route reads published pages', note: 'Publishing a page changes nothing on the public site today.' },
      { id: 'about', label: 'About page', path: '/admin/public-platform?edit=about', where: 'Draft, preview, publish', status: 'live', source: 'public_content_documents (kind about)', consumer: '/about', note: 'Built-in default is the original approved copy.' },
      { id: 'how-it-works', label: 'How it works page', path: '/admin/public-platform?edit=how_it_works', where: 'Draft, preview, publish', status: 'live', source: 'public_content_documents (kind how_it_works)', consumer: '/how-it-works', note: 'Built-in default is the original approved copy.' },
      { id: 'legal', label: 'Terms and Privacy', path: null, status: 'code-only', source: 'pages/LegalPage.tsx', consumer: '/terms, /privacy', note: 'Intentionally code-reviewed until a reviewed legal publish workflow exists.' },
    ],
  },
  {
    id: 'marketing', number: 7, label: 'Marketing and Promotions', summary: 'Ads, campaigns, announcements and broadcast.',
    entries: [
      { id: 'ad-slots', label: 'Notice ticker and ad slots', path: '/admin/ads', status: 'live', source: 'ad_slots', consumer: 'Top notice strip' },
      { id: 'broadcast', label: 'Broadcast announcements', path: '/admin/broadcast', status: 'live', source: 'announcements', consumer: 'Notifications' },
      { id: 'cms-banners', label: 'Content Studio banners and campaigns', path: '/admin/cms', status: 'inert', source: 'cms_banners, cms_campaigns', consumer: 'No public consumer found', note: 'Overlaps Ad Manager and Featured Vehicles.' },
    ],
  },
  {
    id: 'seo', number: 8, label: 'SEO and Public Metadata', summary: 'Titles, descriptions, canonical URLs, sitemaps.',
    entries: [
      { id: 'seo-static', label: 'Page titles, descriptions, canonical, structured data', path: null, status: 'code-only', source: 'index.html, utils/seoMeta.ts, utils/pageTitle.ts', consumer: 'All public pages', note: 'Protected on purpose: canonical and structured-data integrity.' },
      { id: 'sitemaps', label: 'Sitemaps and vehicle social previews', path: null, status: 'live', source: 'generated from listings', consumer: 'Search engines', note: 'System-generated.' },
    ],
  },
  {
    id: 'forms', number: 9, label: 'Public Forms and Communication', summary: 'Contact channels, email templates and notification wording.',
    entries: [
      { id: 'communications', label: 'Communications', path: '/admin/communications', status: 'live', source: 'communication_* tables', consumer: 'Customer emails and notifications', note: 'Provider credentials are never editable here.' },
    ],
  },
  {
    id: 'branding', number: 10, label: 'Appearance and Branding', summary: 'Approved logo, colours and fonts.',
    entries: [
      { id: 'branding', label: 'Logo, colours, fonts', path: '/admin/settings', where: 'Settings > Branding', status: 'live', source: 'platform_config.branding, system_settings logo asset', consumer: 'Navbar, ticker, theme', note: 'Brand KAYARD.KE; registered business Kayard Motor Hub.' },
      { id: 'designs', label: 'Site designs (draft, preview, publish)', path: '/admin/site-designs', status: 'live', source: 'site design versions', consumer: 'Whole public theme' },
    ],
  },
  {
    id: 'availability', number: 11, label: 'Public Feature Availability', summary: 'Maintenance and temporarily unavailable services. Visibility is not authorization.',
    entries: [
      { id: 'maintenance', label: 'Maintenance mode', path: '/admin/platform-recovery', status: 'live', source: 'system_settings.system_status', consumer: 'Public maintenance gate', note: 'Owner controls are in Panic Room.' },
      { id: 'control-plane', label: 'Marketplace pause flags', path: '/admin/platform-governance', status: 'live', source: 'admin_control_state and governance settings', consumer: 'Server-enforced pauses', note: 'Superadmin only.' },
    ],
  },
  {
    id: 'publishing', number: 12, label: 'Publishing and Change History', summary: 'Draft, preview, publish, history.',
    entries: [
      { id: 'design-publishing', label: 'Design draft, preview and publish', path: '/admin/site-designs', status: 'live', source: 'site design versions', consumer: 'Public theme' },
      { id: 'cms-versions', label: 'Content Studio revisions and rollback', path: '/admin/cms', status: 'partial', source: 'cms_revisions', consumer: 'None for public pages', note: 'Works for Content Studio content only.' },
      { id: 'audit', label: 'Audit and security log', path: '/admin/security-log', status: 'live', source: 'audit_logs (append-only)', consumer: 'Admin only' },
    ],
  },
];

export function allEntries(): ManagementEntry[] {
  return PUBLIC_PLATFORM_GROUPS.flatMap((g) => g.entries);
}

export function searchGroups(query: string): ManagementGroup[] {
  const q = query.trim().toLowerCase();
  if (!q) return PUBLIC_PLATFORM_GROUPS;
  return PUBLIC_PLATFORM_GROUPS
    .map((g) => ({ ...g, entries: g.entries.filter((e) => `${g.label} ${e.label} ${e.source} ${e.consumer} ${e.where ?? ''} ${e.note ?? ''}`.toLowerCase().includes(q)) }))
    .filter((g) => g.entries.length > 0);
}
