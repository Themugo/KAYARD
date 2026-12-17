# Navigation, sign-out and exit audit (2026-12-17)
Local only; nothing committed or deployed. End-to-end harness: `ci/image-visual/nav-e2e.mjs` (Chromium, SYNTHETIC mocked API, personal dashboard at 390 and 1280 px): 20/20 checks pass.

## Verified working (executed)
- Page bar (Back / Forward / Home + breadcrumb) sits above the banner, inside the viewport at 390 and 1280.
- Open a section -> section banner; "Back to overview" returns; browser Back/Forward step through sections; Home goes to the marketplace root.
- Sign out: Cancel = no API call, stays signed in; Confirm = one logout call, leaves the dashboard (lands on login with return path); server failure = stays signed in with a visible "sign-out failed" notice.

## Defects fixed
1. Dealer "application not approved" and "access restricted" screens called the raw `signOut()` and discarded the result: a failed sign-out was silent and nothing told the user. Both now use the dealer sign-out handler and show the error.
2. Dealer header Back/Forward arrows were 32px targets (other header buttons 44px) and Back did nothing with no history. Now 40px, and Back falls back to the dashboard overview when there is no history.
3. Price Alert modal: no Escape key, no dialog semantics, unlabeled 36px close button. Now `role=dialog`, `aria-modal`, labelled title, labelled 44px close, Escape and backdrop click close (3 new tests).

## Observations, not changed
- Sign-out confirmation differs by surface: Personal banner/sidebar and Profile use a browser confirm(); Admin menu and Dealer header sign out immediately. Unifying that is a product decision.
- After sign-out from the personal dashboard the route guard sends the user to /login?next=... (not the marketplace home).
- Overlay audit was a text scan: many admin overlays (e.g. VisualWorkflowBuilder, MediaLibrary, SEOManager) have no Escape handling or dialog semantics; they were not individually tested or changed.
- Admin and dealer dashboards were not driven in a browser (no mocked sessions built).
