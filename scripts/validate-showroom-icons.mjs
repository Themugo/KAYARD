import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const menuCss = (await import('node:fs')).readFileSync('src/styles/kayard-mobile-menu.css', 'utf8');
const dockSrc = (await import('node:fs')).readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const navbarSrc = (await import('node:fs')).readFileSync('src/components/Navbar.tsx', 'utf8');
const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const nav = read('src/components/MobileBottomNav.tsx');
const tests = read('src/__tests__/components/MobileBottomNav.test.tsx');
const app = read('src/App.tsx');
const config = read('src/components/navigation/navConfig.ts');
// Stage 34 originally pinned the Home/Showroom/Auction/Services/Saved dock. That dock was retired by the unified personal
// navigation (Home, Search, Sell, Messages, Account); the same intent (real-meaning icons, canonical destinations, protected routes) is pinned here.
assert.match(nav, /label: 'Home'.*icon: House/s, 'Home uses a house icon');
assert.match(nav, /label: 'Buy\/Sell'.*icon: CarFront/s, 'Buy/Sell uses a car icon');
assert.match(nav, /label: 'Auctions'.*icon: Gavel/s, 'Auctions uses a gavel icon');
assert.match(nav, /label: 'Services'.*icon: ShieldCheck/s, 'Services uses a shield icon');
assert.match(nav, /label: 'Account'.*icon: UserRound/s, 'Account uses a person icon');
assert.match(nav, /onNavigate\('marketplace'\).*scrollToResults/s, 'Search stays on the canonical marketplace surface');
assert.match(nav, /onNavigate\('discovery'\)/, 'Auctions opens auction discovery');
assert.match(nav, /onNavigate\('inspections'\)/, 'Services opens the Auto Services hub');
assert.match(nav, /onNavigate\('dashboard:account'\)/, 'Account uses the unified account section');
assert.match(config, /label: 'Marketplace'/, 'Canonical desktop nav remains Marketplace; no global route rename');
assert.match(app, /protectedNavs\s*=\s*new Set/s, 'Protected navigation set remains');
assert.match(tests, /'Home', 'Buy\/Sell', 'Auctions', 'Services', 'Account'/, 'component test covers the five dock labels');
console.log('Stage 34 dock icons and destinations (unified personal navigation): 12/12 PASS');
