# Dealer Command Centre UI redesign — draft candidate
Date: 2026-12-26 (Africa/Nairobi)

## Baseline and scope
- Read-only inspection of Themugo/KAYARD: draft PR #337 head b00c85999625400d0613e8228fd08f2c0602a65d was already externally squash-merged; main observed at 7cce13bf4502e5af27ac39db9f367486d9093168.
- Separate branch design/dealer-command-centre-20261226, based on the observed main SHA. Every edited pre-existing file was matched to its main blob before editing. The source archive is derived from the earlier consolidated source archive; targeted blob comparison, not a complete recursive remote-tree verification.
- Existing production-consolidation/EXECUTION-CHECKPOINT.md remains unchanged. Its Phase 3 release, deployment, production verification and invalid-request gates are not waived or certified here.
- UI only: dashboard layout, sidebar, top bar, existing KPIs, analytics, Quick Actions, health, financial, recent tabs, listing actions and supporting panels. Existing permissions, API services, Supabase queries and business calculations are not modified. No backend, migration, RLS, hosted database, payment, infrastructure or unrelated module edits.

## Design decisions
- Reference sequence: compact header and welcome; KPI row; sales and actions; health and financial; recent inventory/tabs plus auctions/team. Existing inventory donut, attention, total views, released revenue, lead pipeline, activity timeline and performance ranking remain below.
- Uses existing KAYARD wordmark, small brand mark, turquoise action and existing vehicle photography. Reference sample figures are not production data. Inventory additions show actual count only, not an inferred growth percentage; comparison percentages elsewhere use actual previous-period figures. Unavailable lead-response time remains unavailable. Escrow remains excluded from revenue. Additional refunds/fees and definitions expand on demand.
- Public View only for published/available/active listing statuses, via established /cars/:id; Manage invokes the existing edit form. No new data writes are introduced.
- Actual CSS has breakpoint adaptations and preserves explicit dark theme; reference is the light mode.

## Test approach and gating
- Node 22.22.2. Repository lint is tsc --noEmit. Production Vite build passed with existing bundle-size warning.
- Initial entire frontend regression: 276/278 files passed, 2431 passed, 2 failed, 1 skipped. Failures: stale generated dark CSS and obsolete duplicate-banner text expectation. Fixed both, focused rerun 4/4 files and 42/42 tests passed. A complete final rerun was launched; consult accompanying execution evidence for its final outcome.
- Real Chromium testing uses intercepted local fixture API, sample dealership/inventory, and existing actual app assets; the fixture is not production code or a live authenticated journey. Seven responsive checks passed (1536,1280,1024,768,390,320 light; 1536 dark), no document horizontal overflow or uncaught page errors. Browser checks covered dashboard navigation, all 13 operational sidebar destinations, report selector, desktop collapse, mobile drawer, tabs, Ctrl+K, profile menu, four quick actions including existing form and featuring requests, and Manage/View link. No mutation submitted.
- Reproduce browser fixture with a disposable adjacent directory: install node@22.22.2, playwright-core, @sparticuz/chromium there; copy browser-fixture.mjs into that directory; create ../ui-evidence; serve built application via vite preview at 127.0.0.1:4173, run script in same local network namespace. The fixtures are explicitly synthetic and not a substitute for DB Journeys or browser journey 79.
- Source only; no merge, ready-for-review transition, deployment, hosted migration, production changes or Phase 4 work authorized. Remote workflows, live dealer session, real data/actions, deployment/production and invalid request audit remain independent gates. UI draft is not production approval.
