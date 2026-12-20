import fs from 'node:fs';
const menuCss = (await import('node:fs')).readFileSync('src/styles/kayard-mobile-menu.css', 'utf8');
const dockSrc = (await import('node:fs')).readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const navbarSrc = (await import('node:fs')).readFileSync('src/components/Navbar.tsx', 'utf8');
const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const app = read('src/App.tsx');
const hub = read('src/components/DashboardHub.tsx');
const seller = read('src/features/PrivateSellerPlatform/pages/PersonalSellingModule.tsx');
const buyer = read('src/features/OwnershipPlatform/pages/PersonalBuyingModule.tsx');
const css = read('src/index.css');
const checks = [
  ['DashboardHub suppresses the public navbar and footer for the account workspace', app.includes('{!privateWorkspaceNavs.has(activeNav) && <Navbar') && app.includes('{!privateWorkspaceNavs.has(activeNav) && <PublicFooter')],
  ['Private seller dashboard shell and account chooser are removed', !/seller-dashboard-title|kayard-sell-entry|seller-mobile-navigation|SellerHomeSection/.test(seller)],
  ['Personal selling functions are rendered as a dashboard content module', /data-kayard-personal-selling-module/.test(seller) && /PersonalSellingTools/.test(hub)],
  ['Personal buying functions are rendered as a dashboard content module', /data-kayard-personal-buying-module/.test(buyer) && /PersonalBuyingTools/.test(hub)],
  ['Account profile is supplied by the canonical Profile component', /profileContent=\{<Profile/.test(app) && /personalSection==='account'/.test(hub)],
  ['Single personal mobile dock has the five approved destinations', ['Home','Buy/Sell','Auctions','Services','Account'].every((l) => dockSrc.includes(`label: '${l}'`))],
  ['Sell (menu Sell Vehicle action) opens Create Listing inside the unified dashboard', /dashboard:create-listing/.test(navbarSrc) && app.includes("if (path === '/sell' || path === '/sell-car' || path === '/sell-vehicle') return <Navigate to=\"/?nav=dashboard&section=create-listing\"")],
  ['Listing wizard keeps canonical vehicle create API and draft state', /createCar\(/.test(seller) && /kayard\.privateSeller\.listingDraft\.v1/.test(seller)],
  ['Participant escrow is the single personal deals surface', /ParticipantEscrowDesk/.test(buyer) && !/EscrowCenterSection|getMyEscrows/.test(seller)],
  ['Responsive dock safe-area spacing remains enabled', /safe-area-inset-bottom/.test(dockSrc) && menuCss.includes('kayard-mobile-bottom-nav') && menuCss.includes('env(safe-area-inset-bottom)')],
  ['Dealer business navigation remains independent', /DealerDashboard/.test(app) && /dealership-workspace/.test(hub)],
];
let failed = 0;
for (const [label, passed] of checks) { console.log(`${passed ? 'PASS' : 'FAIL'} ${label}`); if (!passed) failed++; }
console.log(`\nUnified account shell checks: ${checks.length - failed}/${checks.length} passed`);
if (failed) process.exitCode = 1;
