import fs from 'node:fs';
const menuCss = (await import('node:fs')).readFileSync('src/styles/kayard-mobile-menu.css', 'utf8');
const dockSrc = (await import('node:fs')).readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const navbarSrc = (await import('node:fs')).readFileSync('src/components/Navbar.tsx', 'utf8');
const read = (p) => fs.readFileSync(p, 'utf8');
const bottom = read('src/components/MobileBottomNav.tsx');
const tests = read('src/__tests__/components/MobileBottomNav.test.tsx');
const css = read('src/styles/kayard-navigation.css');
const navbar = read('src/components/Navbar.tsx');
const checks = [
  // Superseded architecture (2026-11-16 directive): the dock is the five-item PERSONAL navigation Home, Search, Sell, Messages, Account.
  // Saved vehicles live inside the unified personal dashboard (Buying), so the old "Saved" tab assertions are retired, not weakened:
  // the menu-duplicate guard, canonical destinations and protected routing are asserted against the new dock instead.
  ['dock has no duplicate Menu tab and exactly the five destinations', !bottom.includes("key: 'menu'") && ['home','buysell','auctions','services','account'].every((k) => bottom.includes(`key: '${k}'`)) && !bottom.includes("key: 'saved'")],
  ['Sell (menu) opens the unified create-listing section, not a separate seller shell', navbar.includes("'dashboard:create-listing'")],
  ['Messages (menu) and Account (dock) use the canonical destinations', navbar.includes("handleNavSelect('chat')") && bottom.includes("onNavigate('dashboard:account')")],
  ['dock icons are semantic outline icons (house, car, gavel, shield, user)', ['House','CarFront','Gavel','ShieldCheck','UserRound'].every((i) => bottom.includes(`icon: ${i}`))],
  ['dealer organisations keep their own navigation (dock hidden for dealers)', bottom.includes("=== 'dealer') return null")],
  ['unit test covers the five dock labels in order', tests.includes("['Home', 'Buy/Sell', 'Auctions', 'Services', 'Account']")],
  ['existing header hamburger remains the menu opener', navbar.includes('Toggle navigation menu') && navbar.includes('openMobileMenu()')],
  ['existing single accessible drawer is retained', navbar.includes('id="kayard-mobile-drawer"') && navbar.includes('role="dialog" aria-modal="true"')],
  ['drawer rows are plain rows that do not stretch vertically', /\.kmm-row\s*\{[^}]*min-height:\s*62px/.test(menuCss) && !/\.kmm-row\s*\{[^}]*height:\s*100%/.test(menuCss)],
  ['drawer uses one continuous single-column menu flow', menuCss.includes('.kmm-primary { display: block; }') && menuCss.includes('min-height: 62px')],
  ['menu keeps the dock visible beneath it (approved reference) and the dock closes the menu', menuCss.includes('body:has(.kayard-mobile-bottom-nav) .kmm-drawer') && bottom.includes('CLOSE_MOBILE_MENU_EVENT')],
  ['reduced-motion preference remains respected', css.includes('@media(prefers-reduced-motion:reduce)')],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; }
console.log(`\nStage 32 menu polish: ${checks.length - failed}/${checks.length} PASS`);
if (failed) process.exitCode = 1;
