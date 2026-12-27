# KAYARD.KE — MASTER HOMEPAGE DESIGN UPGRADE, BRAND IDENTITY & FULL-PAGE POLISH

## OBJECTIVE

Audit and professionally upgrade the existing KAYARD.KE homepage to match the supplied desktop and mobile design reference.

This is an enhancement of the existing live marketplace, not a new homepage or a replacement of the existing business logic.

Preserve the existing marketplace structure, real vehicle catalogue, listing functionality, navigation, search, filters, seller interactions, auctions and account flows.

The goal is a premium, internationally competitive automotive marketplace with a consistent **Classic Teal KAYARD identity** across the entire platform.

Do not stop at producing a visual mockup. Implement the improvements in the existing project.

---

## 1. FIRST: FULL PROJECT AUDIT

Before modifying anything:

1. Inspect the complete project structure and identify the actual homepage entry point.
2. Audit the existing navbar, logo assets, typography, design tokens, hero carousel, vehicle catalogue, filters, vehicle cards, partner section, footer and responsive layouts.
3. Identify existing light and dark themes and how theme settings are applied.
4. Inspect the public-page editor and administrative permissions.
5. Identify existing partner management capabilities, if any.
6. Identify all shared components and pages that depend on the current design tokens.
7. Check existing routes, APIs, data sources, image handling and tests.

Produce an audit identifying:
- What already works and must be preserved.
- Existing visual inconsistencies.
- Duplicate components or styles.
- Missing responsive behaviour.
- Incorrect image treatments.
- Design elements that do not match the reference.
- Existing functionality that could be broken by the redesign.

Do not replace functioning components simply because a new implementation looks easier.

## 2. GLOBAL KAYARD CLASSIC TEAL IDENTITY

Establish Classic Teal as the official global KAYARD design identity.

Use a sophisticated combination of:

- Deep ocean teal for primary navigation, footer and important surfaces.
- Classic teal for primary actions, active navigation and identity elements.
- Refined turquoise for highlights and interactive accents.
- Soft aqua and pale teal for secondary surfaces.
- Clean white and warm off-white for content backgrounds.
- Deep navy-charcoal for headings and high-contrast text.
- Restrained neutral greys for secondary information and borders.

Avoid excessive bright cyan, generic blue SaaS styling, overly saturated gradients and unnecessary colour combinations.

Create centralised design tokens for:
- Primary and secondary colours.
- Backgrounds and surfaces.
- Text and muted text.
- Borders and dividers.
- Buttons and interactive states.
- Focus and accessibility states.
- Shadows and elevation.
- Border radii.
- Typography and spacing.

Apply these tokens consistently across the homepage and shared marketplace components.

### Light and dark modes

Both themes must look deliberately designed.

Light mode:
- Premium bright surfaces.
- Pale teal backgrounds.
- Clear cards and refined borders.
- Deep teal navigation and accents.

Dark mode:
- Deep ocean and charcoal surfaces.
- Readable white and muted text.
- Teal highlights without excessive glow.
- Properly differentiated cards and interactive elements.

Theme switching must work across the existing application and persist using the current theme mechanism.

Do not introduce a separate, disconnected homepage theme.

## 3. NAVBAR AND GLOBAL BRAND PRESENTATION

Upgrade the navbar to give KAYARD a recognisable identity.

The current plain white navbar feels too flat.

Implement:
- A refined deep-teal or carefully balanced teal-tinted navigation surface.
- Clear active navigation states.
- Better spacing and alignment.
- Premium icon treatment.
- Refined dropdowns and hover states.
- Consistent buttons for Sell Vehicle and Sign In / Sign Up.
- A properly integrated light/dark mode control.
- Improved mobile navigation and menu behaviour.

Preserve the existing navigation destinations and functionality.

### KAYARD logo

Audit the existing official logo assets before making changes.

Improve presentation by:
- Using the correct original logo.
- Preserving its proportions and branding.
- Ensuring transparent backgrounds render cleanly.
- Removing unwanted white boxes, rough image boundaries or visible rectangular backgrounds where the asset permits.
- Using subtle background blending where necessary.
- Ensuring the logo remains crisp on light and dark surfaces.

Do not redraw, distort, recolour or invent a different logo.

The logo's edges should blend naturally with the navigation background without damaging the actual logo artwork.

## 4. HERO CAROUSEL — HIGHEST PRIORITY

Reproduce the supplied reference's premium hero presentation while retaining the existing real catalogue integration.

### Real vehicle catalogue requirement

The hero vehicles are actual featured vehicles from the KAYARD catalogue.

This must remain true.

- Use real featured vehicle records.
- Use each vehicle's own original listing photographs.
- Preserve its actual title, price, seller and listing link.
- Keep the existing carousel data source.
- Each featured vehicle must retain its own image and visual background treatment.
- Do not use generated cars or stock imagery as replacements.
- Do not invent vehicle specifications, sellers or prices.

### Hero visual improvement

Create a premium cinematic presentation.

Desktop:
- Retain a wide, compact hero proportion.
- Place the headline and actions on the left.
- Give the featured vehicle image generous space.
- Use a sophisticated feathered gradient transition between the text and image.
- Blend the deep teal text region naturally into the vehicle photograph.
- Avoid hard vertical dividing lines.
- Use subtle image overlays only where necessary for text contrast.
- Improve image positioning and cropping without hiding important vehicle details.
- Retain navigation controls and carousel indicators.
- Present vehicle name, seller, actual price and View Listing in a refined information panel.

Mobile:
- Use a clean stacked or carefully layered hero.
- Keep the headline compact and readable.
- Avoid excessive gaps between words and sections.
- Preserve sufficient vehicle image space.
- Position the vehicle information in a clear, separate card or integrated lower panel.
- Ensure carousel controls do not cover important vehicle details.
- Avoid excessively tall hero sections.

### Feathered edges

This is a specific requirement.

The hero must not look like two rectangular panels pushed together.

Use carefully layered CSS gradients, masks or overlays to create soft transitions between:
- The deep teal text area.
- The vehicle photography.
- The surrounding hero background.

Apply subtle corner rounding and consistent clipping.

The feathering must remain elegant, not become a heavy blur or obscure the vehicle.

## 5. QUICK ACTIONS

Retain the existing four primary actions:

- Find a Car.
- Sell a Car.
- Auctions.
- Verified.

Improve their presentation with:
- Consistent card dimensions.
- Better icon alignment.
- Clear typography.
- Subtle teal interaction states.
- Softer edges and restrained shadows.
- Responsive layouts.

Keep their existing destinations and functionality.

## 6. VEHICLE SEARCH AND LEFT FILTER PANEL

Improve the existing filter panel without duplicating features.

The left panel must have better proportions and presentation:
- More balanced width on desktop.
- Better internal spacing.
- Clear section headings.
- Refined form controls.
- Consistent dropdowns.
- Improved location and price selection.
- Clear Apply Filters and Reset Filters actions.

Do not repeat vehicle types in the left panel when they already appear in the horizontal vehicle category selector.

Keep the category selector as the primary vehicle-type navigation.

The filter panel should concentrate on actual refinements such as:
- Make and model.
- Price range.
- Year.
- Mileage.
- Fuel.
- Transmission.
- Location.
- Other existing supported filters.

Only display filters supported by the existing catalogue and backend.

On mobile, convert the panel into a compact expandable filter drawer or bottom sheet using the existing application architecture.

Do not make the filter panel dominate the vehicle inventory.

## 7. VEHICLE INVENTORY AND CARDS

Polish the actual vehicle grid to match the reference.

Desktop:
- Use a balanced four-column grid where the available screen width permits.
- Keep consistent card heights.
- Improve image presentation and image ratios.
- Use clean, soft card edges.
- Improve price hierarchy.
- Align vehicle metadata.
- Make the main actions obvious.
- Use subtle borders and shadows.

Mobile:
- Use a suitable responsive one-column or two-column layout depending on available width.
- Prevent cramped vehicle titles and prices.
- Preserve image quality.
- Keep buttons accessible.
- Avoid horizontal overflow.

Each vehicle card must continue to use real catalogue data.

Preserve:
- Actual vehicle photographs.
- Actual prices.
- Actual vehicle specifications.
- Seller information.
- Listing links.
- Favourites and existing interactions.
- Existing pagination and grid/list controls.

Do not introduce fake ratings, badges or seller verification claims.

## 8. PARTNERS STRIP — ADMIN-MANAGED AND INITIALLY BLANK

Create a refined partners strip in the homepage, positioned between the vehicle inventory and footer as shown in the supplied reference.

The strip must be visually complete but must not display invented partners.

### Initial state

- Show a subtle heading such as "Our Partners".
- Keep the partner logo area empty until approved partners are configured.
- Do not insert sample companies, fake logos or placeholder brand names.
- Do not scrape or assume permission to publish external logos.

The strip must not look broken when empty. Use a restrained, premium empty state that can accommodate future partners.

### Admin public-page editor integration

Audit the existing admin public-page editor and extend it rather than creating an unrelated administration system.

Authorised administrators must be able to:

- Enable or disable the partners strip.
- Edit its heading.
- Add a partner.
- Upload or select a partner logo.
- Enter the official partner name.
- Configure an optional destination URL.
- Set display order.
- Publish or unpublish individual partners.
- Preview changes before publishing.
- Remove or archive entries.
- Control visibility on desktop and mobile.

Each partner record should support:
- Partner name.
- Logo asset.
- Optional website URL.
- Display order.
- Publication status.
- Created and updated timestamps.

Use the existing database, storage and public-page editor architecture wherever possible.

### Security and publishing

- Only authorised administrators may manage partner entries.
- Public users must only see published entries.
- Validate uploaded file types and sizes.
- Do not permit arbitrary unsafe URLs.
- Do not expose administrative controls publicly.
- Preserve existing admin permissions and RLS.
- Do not publish partner information automatically after upload.

A partner must only appear publicly after an authorised administrator explicitly publishes it.

This is important for future commercial and legal relationships.

## 9. FOOTER AND GLOBAL PAGE CONSISTENCY

Upgrade the footer using the new Classic Teal identity.

Retain existing navigation destinations, legal links and social links.

Improve:
- Column spacing.
- Logo presentation.
- Link hierarchy.
- Mobile stacking.
- Contrast.
- Borders and background transitions.

Do not remove existing legal pages or important links.

## 10. LOGO, IMAGES AND EDGE POLISH

Audit the visual assets used across the homepage.

Improve:
- Image cropping.
- Object positioning.
- Image containers.
- Rounded corners.
- Soft transitions.
- Card boundaries.
- Consistent spacing.
- Subtle elevation.
- Background blending.

Avoid:
- Hard rectangular visual breaks.
- Excessive shadows.
- Excessive blur.
- Overly rounded cartoon-style cards.
- Unnecessary gradients.
- Inconsistent border radii.
- Decorative effects that reduce performance.

Use the existing image delivery and optimisation approach.

## 11. RESPONSIVE DESIGN AND ACCESSIBILITY

Test the full homepage at:
- Large desktop.
- Standard desktop.
- Laptop.
- Tablet.
- Common Android mobile widths.
- Common iPhone mobile widths.

Check:
- Navbar wrapping and mobile menu.
- Hero image and text alignment.
- Carousel behaviour.
- Filter drawer.
- Vehicle grid.
- Partner strip.
- Footer.
- Dark and light modes.
- Touch target sizes.
- Keyboard navigation.
- Visible focus states.
- Text contrast.
- Screen-reader labels.

No horizontal overflow or broken layouts.

## 12. IMPLEMENTATION SAFEGUARDS

This is an existing operational marketplace.

Do not:
- Rebuild the application from scratch.
- Replace real vehicle catalogue data.
- Replace real vehicle photographs with generated images.
- Break existing routes.
- Remove existing filters.
- Break seller contact or listing navigation.
- Change authentication architecture.
- Change account types.
- Change payment or auction business rules.
- Change escrow behaviour.
- Weaken RLS or security policies.
- Introduce duplicate components unnecessarily.
- Remove existing functionality to simplify the design.
- Make unrelated changes to other business modules.

Reuse existing components and design tokens where practical.

If a required feature is already implemented, improve it rather than duplicating it.

If a backend change is necessary for partner management, explain why and implement only the minimum necessary migration.

Do not deploy, modify hosted production data or push to GitHub.

## 13. TESTING AND FINAL AUDIT

After implementation, run the available:
- TypeScript checks.
- Lint.
- Unit tests.
- Integration tests.
- Build.
- Route validation.
- Responsive checks.
- Theme checks.
- Admin permission checks.
- Partner publishing checks.

Specifically verify:

1. Real featured vehicles still populate the hero.
2. Each hero slide uses its own original listing image.
3. Hero links open the correct listing.
4. Search and filters still work.
5. Four-column desktop grid works where appropriate.
6. Mobile inventory remains readable.
7. No vehicle categories are unnecessarily duplicated.
8. Partners strip renders gracefully when empty.
9. Admin can add, edit, reorder and publish partners.
10. Unpublished partners never appear publicly.
11. Unauthorised users cannot manage partners.
12. Light and dark modes work throughout the page.
13. Logo edges and image transitions render cleanly.
14. Existing navigation and marketplace functionality remain intact.

Do not report tests as passing unless they were actually executed.

## 14. REQUIRED DELIVERABLES

Provide:

**A. Initial audit report**
- Existing design and architecture.
- Issues discovered.
- Components to preserve.
- Proposed improvements.

**B. Implementation report**
- Files changed.
- Components improved.
- Design tokens introduced or updated.
- Partner editor integration.
- Any database changes and justification.

**C. Verification report**
- Tests executed and results.
- Build status.
- Responsive testing results.
- Remaining issues.
- Features not verified.

**D. Final acceptance matrix**

Mark each requirement as:
- PASS — verified.
- PARTIAL — implemented but not fully verified.
- FAIL — not implemented or broken.
- BLOCKED — requires an external dependency or decision.

## FINAL DESIGN DIRECTION

The supplied screenshot is the primary visual reference.

The result should feel like a premium Kenyan automotive marketplace with a confident, internationally competitive identity.

Keep the existing KAYARD business structure and marketplace functionality.

Make the design more cohesive, sophisticated, responsive and polished.

**Do not create a different KAYARD. Upgrade the KAYARD that already exists.**