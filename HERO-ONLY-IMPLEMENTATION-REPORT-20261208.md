# KAYARD KE — Hero-only implementation report

## Scope
Applied the homepage hero visual corrections only. The following source files were changed:

1. `src/components/home/vehicle-presentation-compliance.css`
   - Replaced conflicting accumulated compliance overrides with one final responsive presentation authority.
   - Desktop vehicle frame capped at 286px.
   - Mobile vehicle frame constrained to 158–202px.
   - Tablet frame fixed at 210px (600–899px) and 240px (900–1199px).
   - Vehicle photographs and cutout artwork fit proportionally with `object-fit: contain`, centered, without transforms, filters or source-image masks.
   - Independent environmental feather layer; original image pixels are not masked or filtered.
   - Fixed-height featured information rail with bounded/truncated text.
   - Four-column desktop action cards and two-column mobile action cards, with explicit icon/title/description/arrow grid areas to prevent overlap.
   - Carousel controls remain absolutely positioned relative to the reserved frame and do not participate in sizing.

2. `scripts/validate-vehicle-presentation-compliance.mjs`
   - Added checks for the 286px desktop cap, 158–202px mobile range, responsive action-card columns and preservation of marketplace-owned featured selection/admin/carousel integration.

## Explicitly untouched
- `src/features/VehicleMarketplace/components/VehicleMarketplace.tsx`
- Featured inventory selection and data feeds
- Admin hero configuration and campaign controls
- Carousel state, timing, slide ordering and callbacks
- Navigation, catalogues, inventory search, filters and listing cards
- Database, API and backend files

## Verification
- `npm run validate:vehicle-presentation-compliance`: **19/19 PASS**.
- CSS structural checks: **5/5 PASS** (balanced braces, target frame limits, contain fitting, stable rows).
- `npm ci --ignore-scripts --no-audit --no-fund`: blocked by the source project's engine requirement (`node >=22.22.2`; available runtime `22.16.0`). Therefore TypeScript, Vitest and production build were not run in this environment.
- Browser screenshots were not captured. Visual browser QA remains required in the user's supported Node environment.

## Asset note
The supplied `kayard-red-mazda-cx5-landscaped-reference.png` contains both the landscaped environment and the Mazda itself. It was not blindly installed as a persistent background behind the live featured listing, because that would duplicate the Mazda or show an unrelated static car when the real featured vehicle changes. The live hero continues to use the selected listing image and existing administrator-controlled background setting.
