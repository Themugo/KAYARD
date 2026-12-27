# KAYARD.KE — Escrow page redesign
**Local design checkpoint — 27 December 2026 (Africa/Nairobi)**

**Verdict: implemented and locally verified; not production-certified.**
No GitHub push, production deployment, hosted database operation or programme activation was performed during this redesign.

## Baseline and scope
The source is the user's existing AS-01–AS-24 consolidated partial checkpoint, previously pushed to `dev/auto-services-as01-as24-claude-handoff-20261227` at `caf4d3046c43991fcc221e4b38bbf3b83a77b223`. This is an unpushed overlay on that source, not a replacement application. The earlier Auto Services work and its handoff documents are retained. The actual programme status remains server-owned. No payment, financial custody, fund release, refund, payout, transaction creation, database schema or RLS change has been made.

## Design and functionality
- Existing KAYARD navigation, footer, theme and typography are retained; the new page is scoped to Escrow.
- Two-column responsive hero with the exact requested headline and original illustrative Nairobi skyline, silver SUV and shield visual; optimized local WebP, not a marketplace listing or real vehicle record.
- Programme notice is driven by the existing public `GET /api/escrow/program`. The amber paused state says new purchases are not protected and existing transactions continue to be handled. Enabled state uses existing configured terms; loading/invalid/error states do not imply activation or protection. Retry is available.
- A connected six-stage journey and the Eligibility, Transaction Safeguards and Important Limitations cards retain existing programme rules without promising insurance, automatic refunds, ownership transfer or guaranteed condition.
- The personal-only `My Escrow Deals` action routes to `dashboard:deals`; signed-out users see a separate sign-in prompt, dealer and authorized staff see their existing workspace entry, and other roles are not offered personal access. Desktop and mobile Escrow navigation are consistent.
- Public page makes no participant-record request. The existing authenticated participant workspace uses `GET /api/escrow/my` with backend protection, buyer/seller identity scope and public-safe projection; individual records retain existing authorization checks. No dashboard duplication. No private records shown in the screenshots.
- Existing global footer remains rather than inventing the mockup's social destinations. The hero illustration is original reference-inspired artwork. Mobile timeline stacks and connects vertically.

## Changed files
Modified (9):
- `src/App.tsx` — authenticated role handoff and audited dark surface.
- `src/components/Navbar.tsx` — role-restricted Escrow submenu in both navigation variants.
- `src/features/EscrowView.tsx` — authoritative programme state and scoped routing.
- `src/features/escrow/PublicEscrowExplainer.tsx` — design, status, timeline, panels and account access.
- `src/styles/dark-theme.generated.css` — regenerated inventory header only.
- `src/__tests__/components/EscrowView.test.tsx` and `src/__tests__/features/escrowDeepLink.test.tsx` — behavioral coverage for status, roles, navigation and privacy.
- `scripts/validate-public-escrow-boundary.mjs` and `scripts/validate-master-polish-regression.mjs` — retained and strengthened public/participant separation and updated role-aware CTA contract.

Added:
- `src/features/escrow/publicEscrow.css`
- `public/escrow/transaction-protection.webp`
- `docs/escrow-redesign/IMPLEMENTATION-REPORT.md`, `browser-audit.py` and local evidence.

Comparison against the original full checkpoint found no deleted files and only the nine modified pre-existing files listed above.

## Verification
Node 22.22.2; lockfile dependencies. Evidence logs are under `docs/escrow-redesign/evidence/`.

| Check | Observed result |
| --- | --- |
| Focused frontend escrow and routing suite | 7 files; 92 passed |
| Full frontend regression | 278/279 files passed; 2,452 passed, 1 failed, 1 skipped |
| Escrow backend Jest suite | 15 suites; 414 passed |
| Public Escrow boundary | 17/17 |
| Master polish regression guard | 8/8 |
| Public-facing convergence | 36/36 |
| Admin Escrow operations polish | Passed |
| Local built-SPA browser checks | 18 passed, zero failures |
| Production-format Vite build (loopback API) | Passed; existing bundle size warning |
| Typecheck | Blocked by inherited TS2740 |
| Lint (project script runs TypeScript) | Blocked by same inherited TS2740 |
| Escrow custody domain static gate | 13/14; inherited failure |
| Escrow business integrity static gate | 18/20; two inherited failures |

Browser checks covered 320, 390, 768, 1280 and 1536 px; light/dark themes; actual rendered header/footer, hero asset and six-stage journey; legacy direct URL resolution; browse/auction/support navigation; signed-out authentication return path; authenticated participant workspace and its read-only fixture data; dealer and staff routing; noneligible roles; desktop/mobile role visibility; paused/active and unavailable/retry status. All pass in the built app against isolated read-only API fixtures. No page JavaScript exceptions occurred. Expected unauthenticated 401 and intentional retry 503 were seen. Local fixture socket script 404 and blocked external fonts were logged; these are limitations of this isolated setup, not live-service verification. Screenshot account and status fixtures are for QA only, not genuine deals or proof of live programme status.

### Inherited defects (confirmed on unmodified baseline)
1. High: `src/features/InspectionMarketplace/pages/BookingConfirmation.tsx:22:46` TS2740 — `{}` missing Booking properties. Both lint and typecheck fail.
2. Medium: `InspectionsView.test.tsx` (“routes private inspection history to the account workspace from the public page”) fails on the original checkpoint as well (12 passed, 1 failed in that file).
3. High: custody static validator reports missing atomic bank funding verification.
4. High: financial integrity static validator reports release/refund writes not occurring inside atomic transition SQL and missing refund completion RPC. These are inherited static findings, not independently confirmed runtime financial failures. Do not activate or certify the escrow financial programme until reconciled and verified in an isolated database.

None of these unrelated files or financial operations were altered. No live Supabase, real user, production status, deployment, or database RLS enforcement was tested by this redesign. Backend tests and source authorization checks provide evidence only for the tested paths. A final integration and financial certification remains necessary before production release.

## Reproduce locally
Install the project's declared Node version and lockfile dependencies; use no production credentials. From source root (POSIX shell):

```sh
npm ci
VITE_API_URL=http://127.0.0.1:4178 VITE_SOCKET_URL=http://127.0.0.1:4178 npm run build
npm run preview -- --host 127.0.0.1 --port 4178
```

In a second terminal with Python Playwright and Chromium installed:
```sh
python docs/escrow-redesign/browser-audit.py --url http://127.0.0.1:4178 --chromium /usr/bin/chromium --out escrow-evidence
```

Adjust the Chromium path for the local installation. The harness rejects non-loopback URLs and intercepts API calls with explicit fixtures. To repeat the relevant tests, use the root `npm test`, `npm run typecheck`, `npm run lint`, and from `backend/` with its lockfile dependencies, `npm run test:jest -- --runInBand tests/escrow`. Static validator logs retain individual results.

## Screenshot evidence
See `evidence/escrow-1536-light.png` (desktop), `escrow-1536-dark.png`, `escrow-390-light.png` (full mobile), `escrow-390-light-viewport.png`, `escrow-390-dark.png`, and `escrow-personal-1536-light.png` (authenticated test fixture, no deals). Additional sizes and scroll states are included.

**Acceptance:** visual redesign implemented; responsive and status/role/navigation checks passed locally; actual financial and hosted runtime certification remains blocked or unverified. Stop here for user design review and subsequent corrective handoff. Preserve the no-push/no-deploy boundary.
