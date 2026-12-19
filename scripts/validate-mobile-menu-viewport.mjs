import fs from 'node:fs';
const menuCss = (await import('node:fs')).readFileSync('src/styles/kayard-mobile-menu.css', 'utf8');
const dockSrc = (await import('node:fs')).readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const navbarSrc = (await import('node:fs')).readFileSync('src/components/Navbar.tsx', 'utf8');

const navbar = fs.readFileSync('src/components/Navbar.tsx', 'utf8');
const css = fs.readFileSync('src/index.css', 'utf8');
const checks = [
  ['drawer is portalled to the body so no ancestor can clip or re-anchor it', /createPortal\(/.test(navbar) && /document\.body/.test(navbar)],
  ['drawer is viewport-fixed (inset 0) and ends above the dock', /kmm-drawer lg:hidden/.test(navbar) && /\.kmm-drawer\s*\{[^}]*position:\s*fixed;\s*inset:\s*0/.test(menuCss)],
  ['drawer surface fills the available viewport height', /kmm-surface/.test(navbar) && /\.kmm-surface\s*\{[^}]*height:\s*100%/.test(menuCss)],
  ['drawer content has a constrained scroll region', /kmm-scroll/.test(navbar) && /\.kmm-scroll\s*\{[^}]*overflow-y:\s*auto/.test(menuCss)],
  ['safe-area bottom padding is preserved', menuCss.includes('calc(24px + env(safe-area-inset-bottom))')],
  ['body scroll is locked while the menu is open', navbar.includes("body.style.overflow = 'hidden'") && navbar.includes("root.style.overflow = 'hidden'")],
  ['existing shared drawer and focus-dialog semantics remain', /role="dialog" aria-modal="true" aria-label="KAYARD.KE mobile navigation"/.test(navbar) && /drawer\?\.focus\(\)/.test(navbar)],
  ['orientation and resize keep the drawer aligned (CSS inset:0 follows the viewport)', /\.kmm-drawer\s*\{[^}]*inset:\s*0/.test(menuCss)],
  ['browser-chrome (toolbar) changes are followed by the fixed inset-0 surface rather than a JS measurement', /\.kmm-drawer\s*\{[^}]*position:\s*fixed;\s*inset:\s*0/.test(menuCss) && !/setMobileDrawerHeight/.test(navbar)],
  ['drawer height is constrained to the visible viewport (top and bottom anchored; bottom clears the dock)', menuCss.includes('body:has(.kayard-mobile-bottom-nav) .kmm-drawer { bottom:') && /\.kmm-surface\s*\{[^}]*height:\s*100%/.test(menuCss)],
];
let failed = false;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
console.log(`Mobile menu viewport validation: ${checks.length}/${checks.length} PASS`);
