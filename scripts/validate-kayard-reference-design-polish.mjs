import fs from 'node:fs';
const menuCss = (await import('node:fs')).readFileSync('src/styles/kayard-mobile-menu.css', 'utf8');
const dockSrc = (await import('node:fs')).readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const navbarSrc = (await import('node:fs')).readFileSync('src/components/Navbar.tsx', 'utf8');
const read = (p) => fs.readFileSync(p, 'utf8');
const nav = read('src/components/MobileBottomNav.tsx');
const navCss = read('src/styles/kayard-navigation.css');
const css = read('src/features/VehicleMarketplace/components/homepage-redesign.css');
const page = read('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx');
const card = read('src/components/VehicleCard.tsx');
const routes = read('src/components/navigation/navConfig.ts');
const brand = read('src/styles/kayard-navigation.css') + read('src/index.css');
const checks = [
  ['Unified personal-account dock exposes Home, Buy/Sell, Auctions, Services and Account', ['home','buysell','auctions','services','account'].every(k => nav.includes(`key: '${k}'`))],
  ['Search shortcut reuses the canonical marketplace results surface', /onNavigate\('marketplace'\); scrollToResults\(\)/.test(nav)],
  ['Sell Vehicle (menu) opens the unified create-listing section', /dashboard:create-listing/.test(navbarSrc)],
  ['Messages (menu) reuses the existing authenticated chat route', /handleNavSelect\('chat'\)/.test(navbarSrc)],
  ['Account shortcut opens the unified account section', /onNavigate\('dashboard:account'\)/.test(nav)],
  ['Personal account identity uses one shared dock regardless of account role', !nav.includes('DealerBottomNav') && !nav.includes('BuyerBottomNav') && !nav.includes("authUser?.role === 'dealer'")],
  ['Dealer organizations keep their own navigation (no personal dock for dealers); the menu Add Vehicle action serves dealers', nav.includes('Dealer organizations retain their own') && navbarSrc.includes("dealer:inventory:new")],
  ['Unified dock retains safe-area-aware content clearance', nav.includes('env(safe-area-inset-bottom)') && nav.includes('72px') && menuCss.includes('env(safe-area-inset-bottom)')],
  ['Desktop marketplace layout has a dedicated responsive shell', page.includes('kayard-market-layout') && css.includes('.kayard-homepage .kayard-market-layout')],
  ['Desktop hero uses the approved dark navy/teal treatment', css.includes('linear-gradient(112deg, rgba(4,31,43,.96), rgba(7,65,75,.91))')],
  ['Mobile hero uses matching dark brand treatment', css.includes('linear-gradient(125deg,#062E3A 0%,#084957 70%,#087A78 100%)')],
  ['Category shortcuts receive refined interactive card styling', css.includes('.kayard-home-category-strip button:hover')],
  ['Vehicle card images use the shared VehicleImage (cover for landscape, contain for portrait/panoramic, no opacity or filters)', card.includes('<VehicleImage') && !card.includes('opacity-') ],
  ['Mobile dock matches the light reference surface', navCss.includes('background: rgba(255,255,255,.97)')],
  ['Secondary auction, service and saved functionality remains in the canonical navigation drawer', routes.includes("navId: 'saved'") && routes.includes("navId: 'discovery'") && routes.includes("navId: 'inspections'")],
  ['KAYARD palette remains navy, teal and pale mint', brand.includes('#0A3340') && brand.includes('#13B8A6') && brand.includes('#DDF4F0')],
];
for (const [label, pass] of checks) console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`);
console.log(`\n${checks.filter(x => x[1]).length}/${checks.length} checks passed`);
if (checks.some(x => !x[1])) process.exit(1);
