import fs from 'node:fs';
const checks = [];
const pass = (name, ok) => checks.push({ name, ok });
const hero = fs.readFileSync('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx', 'utf8');
const admin = fs.readFileSync('src/features/VehicleMarketplace/components/HomePageAdminPanel.tsx', 'utf8');
const types = fs.readFileSync('src/features/VehicleMarketplace/types/heroPresentation.ts', 'utf8');
const migration = fs.readFileSync('supabase/migrations/20261012103000_home_hero_showcase_pair_and_mobile_composition.sql', 'utf8');
const tests = fs.readFileSync('src/__tests__/components/VehicleMarketplace.test.tsx', 'utf8');
const presentation = fs.readFileSync('src/components/home/premium-hero-showcase.css', 'utf8');
pass('hero renders one featured vehicle per slide through the single PremiumHero stage', hero.includes('heroSourceVehicles.map((vehicle) => [vehicle])') && hero.includes('<PremiumHero'));
pass('photos fill the fixed stage proportionally; unusual ratios use same-photo fill', /\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*cover/s.test(presentation) && /data-image-fit="contain"[^}]*object-fit:\s*contain/s.test(presentation) && fs.readFileSync('src/components/home/heroPhotoFit.ts', 'utf8').includes('cropFraction > HERO_MAX_CROP_FRACTION') && presentation.includes('background-image: var(--kk-photo-mobile)') && !/getImageData\(|analy[sz]eEdge|--kk-photo-fit/.test(fs.readFileSync('src/components/home/PremiumHero.tsx', 'utf8')));
pass('vehicle image has an accessible label distinguishing illustrative artwork', hero.includes('Illustrative KAYARD.KE showroom artwork:') && hero.includes('ariaLabel: showcase'));
pass('hero uses coordinated desktop columns and a bounded mobile stage', presentation.includes('--kk-vpcs-hero-height: 456px') && presentation.includes('grid-template-columns: minmax(0, 40%) minmax(0, 60%)') && presentation.includes('--kk-vpcs-frame-height: 318px') && presentation.includes('clamp(158px, 43vw, 202px)'));
pass('showcase art is not priced or opened as a listing', hero.includes('ILLUSTRATIVE · NOT A LISTING') && hero.includes('if (isShowcaseHeroVehicle(vehicle))'));
pass('real featured inventory takes precedence over showcase artwork (any count of real vehicles)', fs.readFileSync('src/features/VehicleMarketplace/utils/heroSelection.ts','utf8').includes('if (inventory.length > 0) return { vehicles: inventory, kind: \'inventory\', illustrative: false };'));
pass('showcase fallback is admin-configurable', admin.includes('showcaseFallbackEnabled') && types.includes('showcaseFallbackEnabled: boolean'));
pass('showcase vehicle identity and image paths are editable by admin', admin.includes('Curated Showcase Pair') && admin.includes('updateShowcaseVehicle(index') && admin.includes('mobileImage'));
pass('showcase configuration is persisted via existing platform config endpoint', hero.includes('adminAPI.updateConfig({ ...current, heroPresentation: nextPresentation, heroCardContent: nextCardContent })'));
pass('database migration seeds/repairs existing JSONB showcase config without creating fake cars', migration.includes('platform_config') && migration.includes('hero_presentation') && migration.includes('showcaseFallbackEnabled') && !/INSERT\s+INTO\s+public\.cars/i.test(migration));
pass('approved Land Cruiser and Mercedes mobile transparent assets are referenced', migration.includes('/hero/kayad-land-cruiser-mobile.webp') && migration.includes('/hero/kayad-mercedes-gle-mobile.webp'));
pass('tests cover single-car rotation and honest empty state instead of illustrative listings', tests.includes('shows one featured vehicle per slide') && tests.includes('shows the honest empty state even when legacy artwork was configured') && tests.includes('never lets showcase artwork replace real inventory'));
let failed = 0;
for (const c of checks) {
  console.log((c.ok ? 'PASS ' : 'FAIL ') + c.name);
  if (!c.ok) failed++;
}
console.log('\nStage 35 Home Hero Pair: ' + (checks.length - failed) + '/' + checks.length + (failed ? ' FAIL' : ' PASS'));
process.exitCode = failed ? 1 : 0;
