import fs from 'node:fs';
const menuCss = (await import('node:fs')).readFileSync('src/styles/kayard-mobile-menu.css', 'utf8');
const dockSrc = (await import('node:fs')).readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const navbarSrc = (await import('node:fs')).readFileSync('src/components/Navbar.tsx', 'utf8');
const nav = fs.readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const app = fs.readFileSync('src/App.tsx', 'utf8');
const checks = [
  ['One shared mobile dock component is exported', /export default function MobileBottomNav/.test(nav)],
  ['Dock has Home, Buy/Sell, Auctions, Services and Account', ['home','buysell','auctions','services','account'].every((key) => nav.includes(`key: '${key}'`))],
  ['No buyer/dealer dock split remains', !/BuyerBottomNav|DealerBottomNav/.test(nav)],
  ['Personal dock is withheld from independent dealer workspaces', /String\(authUser\?\.role \|\| ''\)\.toLowerCase\(\) === 'dealer'/.test(nav)],
  ['Selling (menu Sell Vehicle) opens Create Listing inside the unified personal dashboard', /dashboard:create-listing/.test(navbarSrc)],
  ['Dealer accounts keep their own workspace navigation (no personal dock)', /=== 'dealer'\) return null/.test(nav)],
  ['Account destination opens the unified dashboard account section', /onNavigate\('dashboard:account'\)/.test(nav) && /nav\.startsWith\('dashboard:'\)/.test(app)],
  ['Messages (menu) uses the existing chat route', /handleNavSelect\('chat'\)/.test(navbarSrc)],
  ['Mobile safe-area clearance remains enabled', /calc\(72px \+ env\(safe-area-inset-bottom\)\)/.test(nav)],
];
for (const [label, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
console.log(`\n${checks.filter(([,ok]) => ok).length}/${checks.length} passed`);
if (checks.some(([,ok]) => !ok)) process.exit(1);
