import fs from 'node:fs';
import path from 'node:path';
const menuCss = (await import('node:fs')).readFileSync('src/styles/kayard-mobile-menu.css', 'utf8');
const dockSrc = (await import('node:fs')).readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const navbarSrc = (await import('node:fs')).readFileSync('src/components/Navbar.tsx', 'utf8');

const read = (file) => fs.readFileSync(path.resolve(file), 'utf8');
const navbar = read('src/components/Navbar.tsx');
const navCss = read('src/styles/kayard-navigation.css');
const indexCss = read('src/index.css');
const bottom = read('src/components/MobileBottomNav.tsx');
const navConfig = read('src/components/navigation/navConfig.ts');
// Both desktop and mobile must use the shared selector, including the personal-only escrow guard.
const roleAwareChildren = navbar.split("visibleChildren(item, signedIn, isRestrictedWorkspace || (item.id === 'escrow' && user?.role !== 'user'))").length - 1 === 2;
const savedVehicleDestination = /id: 'saved', label: 'Saved vehicles'[^\n]*navId: 'saved'[^\n]*requiresAuth: true/.test(navConfig);
const checks = [
  ['mobile menu remains the canonical Navbar drawer', navbar.includes('id="kayard-mobile-drawer"') && navbar.includes("kayard:open-mobile-menu")],
  ['drawer is an accessible modal dialog', navbar.includes('role="dialog" aria-modal="true"')],
  ['drawer is a full-viewport fixed surface (follows the visible area)', navbar.includes('kmm-drawer') && menuCss.includes('inset: 0')],
  ['drawer retains safe-area bottom padding', menuCss.includes('calc(24px + env(safe-area-inset-bottom))')],
  ['drawer primary destinations use one continuous vertical list', navbar.includes('kmm-primary') && /\.kmm-primary\s*\{\s*display:\s*block/.test(menuCss)],
  ['drawer row icons are one consistent outline set, falling back to the canonical nav config icon', navbar.includes('DRAWER_ICONS[item.id] || item.icon') && navbar.includes('strokeWidth={1.75}')],
  ['drawer child destinations are plain, minimal text rows (no icon tiles)', navbar.includes('kmm-sub__link') && !/kmm-sub__link[^\n]*<ChildIcon/.test(navbar)],
  ['drawer child active state is exposed', navbar.includes('aria-current={activeNav === child.navId')],
  ['support remains a direct item in the same primary list', navbar.includes('Support & Disputes')],
  ['narrow phone keeps single-column rows and tighter spacing', menuCss.includes('@media (max-width: 359px)') && menuCss.includes('.kmm-row { gap: 14px')],
  ['small tablet drawer keeps the same single-page list hierarchy (max-width 760px, centred)', menuCss.includes('max-width: 760px') && menuCss.includes('.kmm-primary { display: block; }')],
  ['menu sits above the canonical dock and the dock follows the menu\'s dark surface (approved reference)', menuCss.includes('body.kayard-mobile-menu-is-open .kayard-mobile-bottom-nav {') && menuCss.includes('body:has(.kayard-mobile-bottom-nav) .kmm-drawer')],
  ['no legacy dock selectors remain in the navigation stylesheet', !navCss.includes('.kayard-mobile-bottom-nav') && !navCss.includes('kayard-mobile-menu-is-open')],
  ['dock stays interactive under the menu and closes it when a destination is chosen', dockSrc.includes('CLOSE_MOBILE_MENU_EVENT') && navbar.includes("'kayard:close-mobile-menu'")],
  ['drawer links have high-visibility keyboard focus', menuCss.includes('.kmm-row:focus-visible') && menuCss.includes('outline: 2px solid var(--kmm-accent)')],
  ['drawer respects reduced motion', navCss.includes('@media(prefers-reduced-motion:reduce)')],
  ['drawer has an in-panel close control and a logo header', navbar.includes('kmm-header__close') && navbar.includes('kmm-header__logo') && navbar.includes('aria-label="Close navigation menu"')],
  ['drawer child and workspace actions are full-width single-column rows', menuCss.includes('.kmm-surface .kayard-drawer-list { display: block; }') && menuCss.includes('.kmm-surface .kayard-drawer-tile')],
  ['bottom dock retains five canonical actions', ['home','buysell','auctions','services','account'].every((key) => bottom.includes(`key: '${key}'`))],
  ['bottom dock labels retain explicit text', bottom.includes('<span>{label}</span>')],
  ['bottom dock no longer duplicates the header menu', !bottom.includes("key: 'menu'") && bottom.includes("onNavigate('dashboard:account')")],
  ['Account dock item uses a real account icon and route', bottom.includes('icon: UserRound') && bottom.includes("onNavigate('dashboard:account')")],
  ['mobile menu rows are compact, borderless rows rather than cards', /\.kmm-group\s*\{\s*border-bottom/.test(menuCss) && !/\.kmm-row\s*\{[^}]*box-shadow/.test(menuCss)],
  ['bottom dock uses touch-sized targets', menuCss.includes('.kayard-mobile-bottom-nav__item {') && /min-height:\s*48px/.test(menuCss)],
  ['bottom dock icon sizing is normalized', bottom.includes('<Icon size={24}') && menuCss.includes('.kayard-mobile-bottom-nav__icon { display: grid')],
  ['bottom dock uses the KAYARD.KE palette', menuCss.includes('#0B8077') && menuCss.includes('#13B8A6')],
  ['bottom dock uses semantic outline icons for the five destinations (home, car, gavel, shield, user)', ['House','CarFront','Gavel','ShieldCheck','UserRound'].every((i) => bottom.includes(`icon: ${i}`))],
  ['phone header reserves readable brand descriptor beside logo', indexCss.includes('.kayard-brand__tag--reserved { display:block!important;') && indexCss.includes('.kayard-brand > img { width:clamp(64px,19vw,92px);')],
  ['narrow header actions are compacted', navCss.includes('@media(max-width:380px)') && navCss.includes('.kayard-cta { min-height:44px')],
  ['focus ring uses the brand accent', menuCss.includes('outline: 2px solid var(--kmm-accent)') && menuCss.includes('--kmm-accent: #13B8A6')],
  ['navigation still derives child destinations from role-aware visibleChildren', roleAwareChildren],
  ['navigation configuration remains admin-controlled', navbar.includes('applyNavigationConfig(navigation)')],
  ['seller CTA remains existing authenticated navigation action', navbar.includes("'dashboard:create-listing')") && navbar.includes('id="cta-sell-car"')],
  ['saved vehicles remain in canonical Marketplace list and messages remain in workspace list', roleAwareChildren && savedVehicleDestination && navbar.includes("handleNavSelect('chat')") && !/Saved Vehicles<\/button>/.test(navbar)],
  ['notifications remain reachable in the drawer', navbar.includes("navigate('/notifications')")],
  ['role-specific dealer workspace remains role-gated and unified', navbar.includes("user?.role === 'dealer'") && navbar.includes('Dealer workspace')],
  ['role-specific staff workspace remains role-gated and unified', navbar.includes('isStaffAccount &&') && navbar.includes('Admin Console')],
  ['source still contains escape and event-listener cleanup hooks', navbar.includes("e.key !== 'Escape'") && navbar.includes("window.removeEventListener('kayard:close-mobile-menu', close)") && navbar.includes("window.removeEventListener('kayard:open-mobile-menu', openMenu)")],
];
let failed = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  if (!ok) failed++;
}
console.log(`\nMobile navigation polish: ${checks.length - failed}/${checks.length} PASS`);
if (failed) process.exitCode = 1;
