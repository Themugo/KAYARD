// Closed option lists offered by the editor. The server schema (backend/schemas/publicContent.schema.js) is the authority;
// a contract test keeps these identical to it.
export const ICON_OPTIONS = ['car', 'search', 'message', 'plus', 'landmark', 'gavel', 'shield', 'clipboard', 'user', 'store', 'wrench', 'lock', 'eye', 'lifebuoy'];
export const TARGET_OPTIONS = ['/?nav=marketplace', '/?nav=dealers', '/?nav=auctions', '/?nav=inspection-marketplace', '/?nav=kayardlive', '/?nav=escrow', '/?nav=financing', '/?nav=support', '/register', '/how-it-works', '/about', '/terms', '/privacy'];
export const LEGAL_TARGET_OPTIONS = ['/terms', '/privacy', '/?nav=support'];
export const SOCIAL_PLATFORMS = ['facebook', 'instagram', 'x', 'tiktok', 'youtube', 'linkedin', 'whatsapp'];
export const CONTENT_LABEL: Record<string, string> = { about: 'About page', how_it_works: 'How it works page', footer: 'Footer', partners: 'Homepage partners', auto_services: 'Auto Services page' };
