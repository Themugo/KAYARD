import fs from 'node:fs';
const file = 'src/features/VehicleMarketplace/components/VehicleMarketplace.tsx';
const cssFile = 'src/features/VehicleMarketplace/components/homepage-redesign.css';
const selection = 'src/features/VehicleMarketplace/utils/heroSelection.ts';
const source = fs.readFileSync(file, 'utf8');
const css = fs.readFileSync(cssFile, 'utf8');
const select = fs.readFileSync(selection, 'utf8');
const presentation = fs.readFileSync('src/components/home/premium-hero-showcase.css', 'utf8');
const checks = [
  ['canonical campaign-first selection remains in place (campaign, then admin-selected, then featured; de-duplicated by id)', source.includes('[...campaignVehicles, ...selected, ...featuredVehicles]') && source.includes('if (!byId.has(vehicle.id))') && source.includes("heroPresentation.vehicleSource === 'selected'") && source.includes('showcaseFallbackEnabled:')],
  ['each selected vehicle is now an individual hero slide', source.includes('heroSourceVehicles.map((vehicle) => [vehicle])')],
  ['single featured vehicle remains data-driven', source.includes('heroLeftVehicle') && source.includes('heroImageForVehicle(heroLeftVehicle)')],
  ['illustrative artwork remains truthfully labelled', source.includes('ILLUSTRATIVE · NOT A LISTING') && source.includes('is illustrative artwork, not a listing')],
  ['desktop composition uses coordinated content columns and a compact fixed stage', presentation.includes('--kk-vpcs-hero-height: 456px') && presentation.includes('grid-template-columns: minmax(0, 40%) minmax(0, 60%)') && presentation.includes('--kk-vpcs-frame-height: 318px')],
  ['mobile composition remains single-column and responsive with all three trust indicators retained', presentation.includes('grid-template-columns: minmax(0, 1fr)') && presentation.includes("grid-template-areas: 'copy' 'trust' 'stage' 'actions'") && !/\.kk-hero__trust\s*\{\s*display:\s*none/.test(presentation)],
  ['photo fills the stage proportionally and unusual dimensions use same-source fill', /\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*cover/s.test(presentation) && /data-image-fit="contain"[^}]*object-fit:\s*contain/s.test(presentation) && fs.readFileSync('src/components/home/heroPhotoFit.ts', 'utf8').includes('cropFraction > HERO_MAX_CROP_FRACTION') && presentation.includes('background-image: var(--kk-photo-mobile)') && /\.kk-hero__img--cutout\s*\{[^}]*object-fit:\s*contain/.test(presentation)],
  ['existing hero CTA and admin slide content remain wired', source.includes('heroPrimaryLabelSafe') && source.includes('activeHeroSlide?.ctaPrimaryLink') && source.includes('activeHeroSlide?.ctaSecondaryLink')],
  ['rotation, pause and reduced-motion contracts remain wired', source.includes('heroAutoplayAllowed') && source.includes('heroUserPaused') && source.includes('prefersReducedMotion')],
  ['campaign and inventory ordering logic remains unchanged', select.includes('if (campaign.length > 0)') && select.includes('if (inventory.length > 0)')],
  ['hero admin editor remains mounted', source.includes('<HomePageAdminPanel')],
  ['existing campaign feed and featured inventory APIs remain wired', source.includes('getCurrentFeaturedCampaignCarIds()') && source.includes("featured: true")],
];
let passed = 0;
for (const [label, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`); if (ok) passed++; }
console.log(`\nStage 4 single-vehicle hero: ${passed}/${checks.length} ${passed === checks.length ? 'PASS' : 'FAIL'}`);
process.exitCode = passed === checks.length ? 0 : 1;
