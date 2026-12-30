import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const app = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
const faq = fs.readFileSync(path.join(root, 'src/features/SupportFAQ.tsx'), 'utf8');
const mobileNav = fs.readFileSync(path.join(root, 'src/components/MobileBottomNav.tsx'), 'utf8');
const navbar = fs.readFileSync(path.join(root, 'src/components/Navbar.tsx'), 'utf8');

const checks = [
  ['App uses authoritative AuthProvider user/session', app.includes('useAuth()') && app.includes('AuthProvider')],
  ['Admin surface is role-gated', app.includes("activeNav === 'admin' && isAdmin") && app.includes("path === '/admin'") && app.includes('<RequireAdmin>')],
  ['Dealer workspace is role-gated', fs.readFileSync(path.join(root, 'src/pages/dealer/dashboard/DealerDashboard.tsx'), 'utf8').includes("user.role !== 'dealer') return <DealerAccountRequired") && app.includes("path === '/dealer'") && app.includes("<RequireDealer>") && app.includes("protectedNavs = new Set([") && /protectedNavs = new Set\([^)]*'dealer-dashboard'/.test(app)],
  // Stage 21 deliberately added 'escrow-operations' to the protected set
  // (documented in KAYARD_STAGE21_SELL_AUTH_PUBLIC_SWEEP_AUDIT_20261012.md:
  // "Updated the navigation validator to assert the actual protected-navigation
  // set, including the existing escrow-operations route") — a strictly more
  // restrictive change, not a weakening. This check's literal string was never
  // updated to match; fixed here rather than reverting the source.
  ['Private buyer surfaces are auth-gated', app.includes("protectedNavs = new Set(['admin', 'dashboard', 'payments', 'profile', 'saved', 'chat', 'dealer-dashboard', 'dealership-workspace', 'escrow-operations'])") && app.includes("path === '/buyer-platform') return <RequireAuth><Navigate to=\"/?nav=dashboard&section=buying\"")], // buyer-platform is now an authenticated redirect into the unified personal dashboard
  ['Legacy direct routes canonicalize instead of falling through to Marketplace', ['/admin/login','/gallery','/marketplace','/auctions','/escrow','/support','/inspections','/financing','/saved','/profile','/payments','/chat','/dashboard','/buyer-platform','/dealer','/admin'].every(p => app.includes(`path === '${p}'`))],
  ['Support FAQ marketplace navigation uses canonical nav', faq.includes("faq.nextStep === 'Open Marketplace' ? 'marketplace'") && !faq.includes("faq.nextStep === 'Marketplace' ? 'gallery'")],
  ['Support FAQ auction navigation uses canonical discovery nav', faq.includes("faq.nextStep === 'Open Auction' ? 'discovery'")],
  ['Private workspaces suppress the public mobile dock', mobileNav.includes('Personal account navigation') && /showPublicMobileDock = \(!privateWorkspaceNavs\.has\(activeNav\) \|\| activeNav === 'dashboard'\)/.test(app)],  // only the personal dashboard keeps its own dock; admin and dealer workspaces suppress it
  ['Private workspaces suppress the public notice strip', app.includes('{!privateWorkspaceNavs.has(activeNav) && ((activeNav === "support" || activeNav === "inspections") ? <TopNoticeStrip supportCompact /> : <TopNoticeStrip />)}')],
  ['Support FAQ case CTA uses its actual data label', faq.includes("if (faq.nextStep === 'Open a support case')")],
  // Stage 32 (validate-mobile-menu-polish.mjs, documented in
  // KAYARD_STAGE36_SHOWROOM_CANONICAL_SEARCH_MOBILE_POLISH_20261012.md's
  // lineage) deliberately removed the dock's duplicate 'menu' tab in favor
  // of 'saved', because the Navbar header's own hamburger already opens the
  // one shared drawer ("existing header hamburger remains the menu opener").
  // This check predates that change and was asserting the dock keep exactly
  // the 'menu' key Stage 32 intentionally dropped. Updated to assert the
  // actual no-duplicate-menu-tab contract instead of reverting Stage 32.
  ['Mobile bottom navigation has no duplicate menu tab (header hamburger is the sole opener)', !mobileNav.includes("key: 'menu'") && navbar.includes('openMobileMenu()')],
  ['Desktop navigation exposes one canonical Marketplace entry', (navbar.match(/handleNavSelect\('marketplace'\)/g) || []).length >= 1],
  ['Global horizontal overflow is clipped at document level', fs.readFileSync(path.join(root,'src/index.css'),'utf8').includes('overflow-x: clip')],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}`);
  if (!ok) failed++;
}
console.log(`FINAL SYSTEM SURFACE GUARD: ${checks.length - failed}/${checks.length} PASS`);
if (failed) process.exit(1);
