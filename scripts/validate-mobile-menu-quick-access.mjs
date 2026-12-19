// R18: the Quick Access section was removed from the mobile menu (owner decision, no documented functional requirement).
// This validator keeps its original purpose: Price Alerts and Compare Vehicles must not be lost, and must not be duplicated.
import fs from 'node:fs';
import assert from 'node:assert/strict';

const navbar = fs.readFileSync('src/components/Navbar.tsx', 'utf8');
const bottom = fs.readFileSync('src/components/MobileBottomNav.tsx', 'utf8');
const tests = fs.readFileSync('src/__tests__/components/Navbar.test.jsx', 'utf8');
const detail = fs.readFileSync('src/components/detail/VehicleDetailPage.tsx', 'utf8');
const dashboard = fs.readFileSync('src/components/dashboard/DashboardPage.tsx', 'utf8');

assert.doesNotMatch(navbar, /kayard-drawer-quick-access/, 'Quick Access section must stay removed from the drawer');
assert.doesNotMatch(navbar, />Price Alerts</, 'Drawer must not carry a Price Alerts shortcut');
assert.doesNotMatch(navbar, />Compare Vehicles</, 'Drawer must not carry a Compare Vehicles shortcut');
// Capabilities remain reachable elsewhere.
assert.match(detail, /PriceAlert/, 'Price alerts can still be created from the vehicle page');
assert.match(dashboard, /removePriceAlert/, 'Price alerts can still be reviewed and removed from the dashboard');
assert.match(bottom, /onOpenCompare/, 'Compare remains wired through the bottom navigation');
assert.match(tests, /does not render Price Alerts or Compare Vehicles shortcuts in the drawer/, 'Regression test must cover the removal');
console.log('PASS: Quick Access removed; Price Alerts and Compare remain reachable from their canonical surfaces; regression coverage present.');
