import fs from 'node:fs';
import assert from 'node:assert/strict';
const menuCss = (await import('node:fs')).readFileSync('src/styles/kayard-mobile-menu.css', 'utf8');
const dockSrc = (await import('node:fs')).readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const navbarSrc = (await import('node:fs')).readFileSync('src/components/Navbar.tsx', 'utf8');
const navbar = fs.readFileSync('src/components/Navbar.tsx', 'utf8');
const css = fs.readFileSync('src/styles/kayard-navigation.css', 'utf8');
const checks = [
  ['drawer is portalled to the body (a header backdrop-filter must not re-anchor it)', navbar.includes('createPortal(') && navbar.includes('document.body')],
  ['drawer ends at the top of the dock when a dock is present', menuCss.includes('body:has(.kayard-mobile-bottom-nav) .kmm-drawer { bottom: calc(var(--kmm-dock-h)')],
  ['drawer is a full-viewport surface with one scroll region', menuCss.includes('.kmm-drawer {') && menuCss.includes('inset: 0') && menuCss.includes('.kmm-scroll')],
  ['dock stays visible under the open menu (dark variant) and closes the menu when used', menuCss.includes('body.kayard-mobile-menu-is-open .kayard-mobile-bottom-nav {') && dockSrc.includes('CLOSE_MOBILE_MENU_EVENT')],
  ['no legacy dock rules remain: one dock definition, in the single menu stylesheet', !css.includes('.kayard-mobile-bottom-nav') && !css.includes('.mobile-bottom-nav') && menuCss.includes('.kayard-mobile-bottom-nav {')],
  ['all mobile destination groups are single-column rows', menuCss.includes('.kmm-sub {') && menuCss.includes('display: block') && menuCss.includes('.kmm-sub__link')],
  ['destination child links use full-width single-column rows', /\.kmm-sub__link\s*\{[^}]*display:\s*flex/.test(menuCss) && navbar.includes('kmm-sub__link')],
  ['very narrow phones keep single-column rows with tighter spacing', menuCss.includes('@media (max-width: 359px)')],
  ['existing canonical nav config remains in use', navbar.includes('navItems.map((item) =>') && navbar.includes('visibleChildren(item, signedIn, isRestrictedWorkspace)')],
  ['role-aware action handlers preserved (personal sell opens the unified dashboard create-listing section; no separate seller platform)', navbar.includes("handleNavSelect('dashboard')") && navbar.includes("handleNavSelect(isDealerUser ? 'dealer:inventory:new' : 'dashboard:create-listing')") && !navbar.includes("handleNavSelect('seller-platform')")],
  ['reduced-motion support preserved', css.includes('prefers-reduced-motion: reduce')],
  ['keyboard focus treatment preserved', menuCss.includes('.kmm-row:focus-visible') && menuCss.includes('.kmm-sub__link:focus-visible') && menuCss.includes('outline: 2px solid var(--kmm-accent)')],
];
let failures=0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failures++; }
console.log(`Stage 34 mobile menu checks: ${checks.length-failures}/${checks.length} PASS`);
if (failures) process.exit(1);
