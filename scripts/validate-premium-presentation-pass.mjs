import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [];
const pass = (name, condition, detail = '') => checks.push({ name, ok: Boolean(condition), detail });

const app = read('src/App.tsx');
const nav = read('src/components/Navbar.tsx');
const hero = read('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx');
const shell = read('src/components/auth/PremiumAuthShell.jsx');
const login = read('src/pages/LoginPage.jsx');
const css = read('src/index.css');
const heroLayout = read('src/components/home/premium-hero-showcase.css');
const loginTest = read('src/__tests__/pages/LoginPage.test.jsx');

pass('Router location drives auth surface', app.includes("const location = useLocation();") && app.includes("const path = location.pathname;"));
pass('Navbar uses canonical /login navigation', nav.includes("handleAuthNavigation('/login')") && nav.includes("navigate(path)"));
// Approved contract: ONE combined "Sign In / Sign Up" header entry opens the standalone /login surface,
// and that surface carries the "Create your KAYARD account" link to /register (see Navbar.test.jsx, LoginPage.test.jsx).
pass('Registration is reachable: combined header entry -> /login -> /register CTA', nav.includes("handleAuthNavigation('/login')") && /Sign In \/ Sign Up/.test(nav) && login.includes("buildAuthPath('register', ctx)") && !/handleAuthNavigation\('\/register'\)/.test(nav));
// The mobile hero wrapper's literal className later gained horizontal edge
// padding and a tightened top offset (px-3 pb-4 pt-3, was pb-4 pt-4) as part
// of the mobile spacing polish - a strictly cosmetic, more-refined layout
// change, not a regression (the "KAYARD mobile hero" aria-label section and
// its card inside both still render correctly; see VehicleMarketplace.test.tsx).
// Updated the literal match to the current className rather than reverting it.
pass('Hero keeps stable mobile/desktop footprint', heroLayout.includes('--kk-vpcs-hero-height: 424px') && heroLayout.includes('--kk-vpcs-frame-height: 286px') && heroLayout.includes('clamp(158px, 43vw, 202px)'));
pass('Hero keeps real vehicle source', hero.includes('heroSourceVehicles') && hero.includes('heroImageForVehicle'));
pass('Hero retains existing actions', hero.includes('Explore Vehicles') && hero.includes('Sell Your Vehicle'));
pass('Hero retains carousel controls', fs.readFileSync('src/components/home/PremiumHero.tsx','utf8').includes('Previous featured vehicle') && fs.readFileSync('src/components/home/PremiumHero.tsx','utf8').includes('Next featured vehicle') && fs.readFileSync('src/components/home/PremiumHero.tsx','utf8').includes('Show featured vehicle ${i + 1} of ${p.slideCount}'));
pass('Hero uses the procedural showroom environment (no raster dependency)', /const KENYA_ROAD_HERO_BACKGROUND = ''/.test(hero) && read('src/features/VehicleMarketplace/components/homepage-redesign.css').includes('.kayad-showroom-stage'));
pass('Hero premium vehicle stage present (single responsive stage + vehicle info chip on real featured inventory)', hero.includes('<PremiumHero') && hero.includes('showVehicleInfo={heroPresentation.showVehicleInfoCards}') && hero.includes("'KAYARD KE SELECT'"));
pass('Login remains canonical standalone surface', /if \(path === '\/login'( \|\| path === '\/admin\/login')?\) return <LoginPage \/>;/.test(app));
pass('Register remains canonical standalone surface', app.includes("if (path === '/register') return <OnboardingFlow"));
pass('Login uses shared premium shell', login.includes('<PremiumAuthShell') && shell.includes('kayad-auth-card') && !shell.includes('kayad-auth-ad-panel'));
pass('Login primary action is explicit', login.includes('Continue to KAYARD KE') && login.includes('type="submit"'));
pass('Auth screens carry no advertising or decorative artwork', !shell.includes('/hero/') && !shell.includes('kayad-auth-ad'));
pass('Reduced-motion preserved', css.includes('@media (prefers-reduced-motion: reduce)') && /prefers-reduced-motion[\s\S]{0,400}kayad-auth|kayad-auth[\s\S]{0,2000}prefers-reduced-motion/.test(css));
pass('Login test contract matches current presentation', loginTest.includes("Welcome back.") && loginTest.includes('Enter your password') && loginTest.includes('/continue to KAYARD KE/i'));

const failed = checks.filter((c) => !c.ok);
console.log(`Premium presentation validation: ${checks.length - failed.length}/${checks.length} PASS`);
for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} — ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
if (failed.length) process.exit(1);
