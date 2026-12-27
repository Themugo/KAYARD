// Built-in DEFAULT content for the public About and How it works pages, moved unchanged from the original InfoPages.tsx
// (a baseline copy is kept in docs/public-platform-management/baseline/). It is used only when no published version exists
// or the content service is unreachable. Wording changes belong in Admin > Public Platform, not here.
// Claims are limited to what the application does today; no history, awards, partners, numbers or promises are added.
export type IconKey = 'car' | 'search' | 'message' | 'plus' | 'landmark' | 'gavel' | 'shield' | 'clipboard' | 'user' | 'store' | 'wrench' | 'lock' | 'eye' | 'lifebuoy';
export type Card = { icon: IconKey; title: string; body: string };
export type AboutContent = {
  eyebrow: string; title: string; intro: string;
  brand: { heading: string; body: string }; focus: { heading: string; body: string }; mission: { heading: string; body: string };
  ecosystem: { heading: string; intro: string; items: Card[] }; trust: { heading: string; items: Card[] };
  primaryCta: { label: string; target: string }; secondaryCta: { label: string; target: string };
};
export type HowStep = Card & { target?: string; cta?: string };
export type HowItWorksContent = {
  eyebrow: string; title: string; intro: string; steps: HowStep[];
  goodToKnow: { heading: string; before: string; linkLabel: string; linkTarget: string; after: string };
};

export const DEFAULT_ABOUT: AboutContent = {
  "eyebrow": "About",
  "title": "About KAYARD.KE",
  "intro": "KAYARD.KE is a vehicle marketplace built for Kenya, bringing vehicle listings, auctions and trusted automotive services together in one place.",
  "brand": {
    "heading": "The brand",
    "body": "KAYARD.KE is the marketplace brand of Kayard Motor Hub, the legal entity behind the service. The platform provides the place where dealers and private sellers list vehicles and buyers browse, enquire and bid. Unless a listing says otherwise, the sale itself is between the buyer and the seller."
  },
  "focus": {
    "heading": "Our Kenyan focus",
    "body": "Listings, locations and services are for vehicles and people in Kenya, with prices in Kenya shillings and payments through M-Pesa and the other methods shown in the app."
  },
  "mission": {
    "heading": "Our mission",
    "body": "To help people across Kenya find and buy vehicles from trusted sellers with confidence — through clear listings, transparent bidding and services that make a vehicle transaction safer."
  },
  "ecosystem": {
    "heading": "The marketplace ecosystem",
    "intro": "Four groups make up KAYARD.KE.",
    "items": [
      {
        "icon": "user",
        "title": "Buyers and private sellers",
        "body": "People buying a vehicle, and individuals selling theirs, use one personal account to browse, save, message, bid and list."
      },
      {
        "icon": "store",
        "title": "Dealers and their businesses",
        "body": "Dealers are a separate business identity. KAYARD.KE reviews and approves a dealer before they can sell, and approved dealers manage their inventory and leads from a dealer workspace and a public showroom page."
      },
      {
        "icon": "clipboard",
        "title": "Inspection businesses",
        "body": "Independent inspection businesses offer pre-purchase inspections that buyers can request through KAYARD.KE."
      },
      {
        "icon": "wrench",
        "title": "Garages and automotive services",
        "body": "Mechanics, garages and other service businesses can be found through the automotive services directory."
      }
    ]
  },
  "trust": {
    "heading": "Trust, transparency and safer transactions",
    "items": [
      {
        "icon": "eye",
        "title": "Transparency",
        "body": "Verified badges are shown only where KAYARD.KE has actually verified something, fees are shown before you confirm, and auction bids are shown under anonymous bidder IDs."
      },
      {
        "icon": "lock",
        "title": "Safer transactions",
        "body": "Commitments and payments go through the flows inside KAYARD.KE, and eligible vehicle deals can use escrow. These controls reduce risk; they do not replace checking a vehicle yourself."
      },
      {
        "icon": "lifebuoy",
        "title": "Support when something is wrong",
        "body": "Support and disputes are available from the menu, and you can contact Support if a recipient, refund route or listing looks wrong."
      }
    ]
  },
  "primaryCta": {
    "label": "See how it works",
    "target": "/how-it-works"
  },
  "secondaryCta": {
    "label": "Browse vehicles",
    "target": "/?nav=marketplace"
  }
};

export const DEFAULT_HOW_IT_WORKS: HowItWorksContent = {
  "eyebrow": "How it works",
  "title": "How KAYARD.KE works",
  "intro": "From finding a vehicle to getting it home, here is what each part of KAYARD.KE does today — and what it does not.",
  "steps": [
    {
      "icon": "car",
      "title": "1. Browse vehicles",
      "body": "The marketplace lists vehicles from dealers and private sellers across Kenya. Filter by make, model and other details to narrow the list.",
      "target": "/?nav=marketplace",
      "cta": "Browse vehicles"
    },
    {
      "icon": "search",
      "title": "2. Search and compare",
      "body": "Search by make, model or keyword, then add vehicles to compare and view them side by side. You can save vehicles to come back to them once you have an account.",
      "target": "/?nav=marketplace",
      "cta": "Search the marketplace"
    },
    {
      "icon": "message",
      "title": "3. Contact sellers",
      "body": "Message a seller from a vehicle page. Messaging needs a signed-in account, and your conversations are kept in Messages. Keep the conversation and payments inside KAYARD.KE."
    },
    {
      "icon": "plus",
      "title": "4. Buy and sell",
      "body": "One personal account can both buy and sell. Private sellers list a vehicle from their account. Selling as a dealer needs KAYARD.KE to review and approve your business first. Unless a listing says otherwise, a sale is an agreement between buyer and seller.",
      "target": "/register",
      "cta": "Create an account"
    },
    {
      "icon": "landmark",
      "title": "5. Vehicle financing",
      "body": "You can submit a financing request for a vehicle purchase and see the status KAYARD.KE has recorded. KAYARD.KE is not a lender, and a submitted request is not an approval or a lender offer.",
      "target": "/?nav=financing",
      "cta": "Explore financing"
    },
    {
      "icon": "gavel",
      "title": "6. Auctions and bidding",
      "body": "Browse live, upcoming and completed auctions. To bid you register for the auction and pay the bid commitment shown on it, using the payment flow inside KAYARD.KE. Bids appear under an anonymous bidder ID and are binding offers. The winner then arranges payment and handover with the seller within the period shown on the auction.",
      "target": "/?nav=auctions",
      "cta": "See auctions"
    },
    {
      "icon": "shield",
      "title": "7. Escrow and transaction protection",
      "body": "Escrow is available only for vehicles and sellers KAYARD.KE has approved for it. If a listing does not show the Escrow badge, it is not escrow-protected. Escrow does not transfer ownership and does not say anything about a vehicle’s condition. KAYARD.KE is not presented as a bank, insurer or licensed trust-account provider.",
      "target": "/?nav=escrow",
      "cta": "How escrow works"
    },
    {
      "icon": "clipboard",
      "title": "8. Inspections and automotive services",
      "body": "Book an independent pre-purchase inspection, or find mechanics, garages and other service businesses listed on KAYARD.KE. KAYARD.KE does not inspect a vehicle for you unless you book an inspection, and for roadside and recovery it only helps you find providers — it does not dispatch help.",
      "target": "/?nav=inspection-marketplace",
      "cta": "Find automotive services"
    },
    {
      "icon": "user",
      "title": "9. Account registration and safety",
      "body": "Create an account with accurate details and keep your sign-in secure. A verified badge appears only where KAYARD.KE has actually verified the listing or seller; it is not a guarantee of a vehicle’s condition. Never pay a person who contacts you separately, and contact Support if a payment recipient or refund route is unclear.",
      "target": "/?nav=support",
      "cta": "Visit Support"
    }
  ],
  "goodToKnow": {
    "heading": "Good to know",
    "before": "Some services are available only where they have been enabled, and fees that apply are shown before you confirm. See the",
    "linkLabel": "Terms of Service",
    "linkTarget": "/terms",
    "after": "for the full rules."
  }
};

export type FooterLink = { id: string; label: string; target: string; visible: boolean };
export type FooterContent = {
  description: string;
  copyright: { text: string; yearMode: 'current' | 'fixed'; fixedYear?: number };
  contact: { email: string; phone: string; address: string; showEmail: boolean; showPhone: boolean; showAddress: boolean };
  social: Array<{ platform: string; url: string; visible: boolean }>;
  groups: Array<{ id: string; label: string; visible: boolean; links: FooterLink[] }>;
  legal: FooterLink[];
  appearance: { theme: 'default' | 'midnight' };
};

const L = (id: string, label: string, target: string): FooterLink => ({ id, label, target, visible: true });

/**
 * Default footer: reproduces the previously hardcoded public footer (same labels, same destinations, same order).
 * Differences, disclosed for owner review: the duplicated "Escrow Services" link is listed once and the legal-row "Contact support"
 * link (same destination as "Support & disputes") is not repeated; contact details are EMPTY and hidden until the owner confirms the public support email, telephone and address (nothing is assumed).
 */
export const DEFAULT_FOOTER: FooterContent = {
  description: 'Vehicle marketplace · Kenya',
  copyright: { text: 'KAYARD.KE. All rights reserved.', yearMode: 'current' },
  contact: { email: '', phone: '', address: '', showEmail: false, showPhone: false, showAddress: false },
  social: [],
  groups: [{
    id: 'explore', label: 'Explore KAYARD.KE', visible: true,
    links: [
      L('browse', 'Browse vehicles', '/?nav=marketplace'),
      L('dealers', 'Dealers & showrooms', '/?nav=dealers'),
      L('auctions', 'Auctions', '/?nav=auctions'),
      L('services', 'Auto services', '/?nav=inspection-marketplace'),
      L('live', 'KAYARD Live', '/?nav=kayardlive'),
      L('escrow', 'Escrow Services', '/?nav=escrow'),
      L('financing', 'Financing', '/?nav=financing'),
      L('support', 'Support & disputes', '/?nav=support'),
      L('how', 'How It Works', '/how-it-works'),
      L('about', 'About KAYARD.KE', '/about'),
    ],
  }],
  legal: [L('terms', 'Terms of Service', '/terms'), L('privacy', 'Privacy Policy', '/privacy')],
  appearance: { theme: 'default' },
};

export type PartnerEntry = { id: string; name: string; logoUrl: string; websiteUrl: string; order: number; published: boolean; active?: boolean; altText?: string; description?: string; featured?: boolean; createdAt?: string; updatedAt?: string };
export type PartnersContent = { enabled: boolean; heading: string; showDesktop: boolean; showMobile: boolean; partners: PartnerEntry[] };
export const DEFAULT_PARTNERS: PartnersContent = {enabled:true,heading:'Our partners',showDesktop:true,showMobile:true,partners:[]};

// Auto Services uses the same versioned public-content pipeline. Actions and
// responsibility statements remain application-controlled, never arbitrary URLs.
export const AUTO_SERVICE_ASSETS = ['/auto-services/hero-inspection.webp','/auto-services/hero.webp','/auto-services/inspection.webp','/auto-services/garage.webp','/auto-services/provider.webp','/auto-services/roadside.webp'] as const;
export type AutoServiceAsset = typeof AUTO_SERVICE_ASSETS[number];
export type AutoServiceCardContent = { title: string; description: string; image: AutoServiceAsset };
export type AutoServicesContent = {
  headline: string; subheadline: string; intro: string; heroImage: AutoServiceAsset; heroPosition: 'center'|'right';
  inspection: { heading: string; intro: string }; garage: { heading: string; intro: string };
  cards: { match: AutoServiceCardContent; browse: AutoServiceCardContent; garage: AutoServiceCardContent; roadside: AutoServiceCardContent };
  showPartners: boolean; showJourney: boolean;
  journey: { first: string; second: string; third: string; fourth: string; fifth: string };
};
export const DEFAULT_AUTO_SERVICES: AutoServicesContent = {
  headline: 'Drive with Confidence.', subheadline: 'Get Expert Help, Anywhere in Kenya.',
  intro: 'Pre-purchase inspections, garages and roadside assistance — all in one place.',
  heroImage: '/auto-services/hero-inspection.webp', heroPosition: 'right',
  inspection: { heading: 'Know the Car Before You Commit', intro: 'Get an independent inspection for a vehicle on KAYARD, or choose a registered inspection business.' },
  garage: { heading: 'Stranded or Need a Repair?', intro: 'Find local help — from garages to mobile mechanics.' },
  cards: {
    match: { title: 'Match Me with a Provider', description: 'Find verified inspection businesses for your vehicle and location.', image: '/auto-services/hero.webp' },
    browse: { title: 'Choose an Inspection Business', description: 'Browse registered inspection businesses and compare their services.', image: '/auto-services/garage.webp' },
    garage: { title: 'Find a Garage', description: 'Locate workshops for repairs and maintenance.', image: '/auto-services/provider.webp' },
    roadside: { title: 'Roadside Assistance', description: 'Find providers for breakdowns, towing and recovery.', image: '/auto-services/roadside.webp' },
  },
  showPartners: true, showJourney: true,
  journey: { first: 'Select a Service', second: 'Choose Location', third: 'Match or Browse Providers', fourth: 'Book / Get Help', fifth: 'Receive Confirmation' },
};
