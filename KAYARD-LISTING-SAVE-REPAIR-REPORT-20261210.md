# KAYARD dealer listing save failure — source audit and repair
Date: 2026-12-10

## Evidence from the supplied project and screenshot

The screenshot shows the dealer listing form receives an HTTP server-side failure and then displays a generic 500 message. The form keeps its values, but the UI does not show the server's underlying reason. The frontend creates the listing through `POST /api/cars` using `FormData`; the route applies authentication, seller authorization, dealer verification, upload parsing, schema validation and `createCar`.

## Source defects corrected

1. **Multipart boundary handling (create listing and add photos).**
   `src/services/vehicleApi.ts` explicitly set `Content-Type: multipart/form-data` on two FormData writes. The shared Axios client also globally set a Content-Type on FormData. Browser uploads must allow the browser/XHR adapter to generate the multipart boundary. The two service calls no longer set a manual multipart header, and `src/api/httpClient.ts` removes the inherited JSON Content-Type for FormData. This prevents malformed multipart requests that can cause the upload middleware to reject the body or fail to see files.

2. **Post-commit false-negative response.**
   `backend/controllers/carController.js` performed cache invalidation and audit writes after the listing had been persisted, but awaited them inside the same catch block as the database write. A transient failure in one of these follow-up systems could therefore return HTTP 500 after a successful database insert. The UI then told the dealer the listing had failed and invited another submission. These post-commit effects are now attempted independently with `Promise.allSettled`; failures are logged with the listing ID and do not turn an already committed listing into a false failure.

3. **Regression guard.**
   Added `scripts/validate-listing-submission-reliability.mjs` to check multipart header handling, idempotency preservation, image requirements, route security middleware and post-commit effect isolation.

## Verification performed

- ZIP integrity of the supplied source archive: passed.
- Listing submission transport and commit-boundary source checks: 8/8 passed.
- Dealer onboarding read/write boundary: 3/3 passed.
- Dealer workspace navigation: 16/16 passed.
- Approved hero-window source checks: 9/9 passed.
- Existing listing self-publication validator: 19/21. Two checks fail because that validator's expected policy strings do not match the current policy implementation; these are recorded as unresolved validator/source-policy alignment, not counted as passed.
- Full frontend build, TypeScript check, Jest/Vitest suites and live API/database upload were not run: the archive has no installed `node_modules`, and no production runtime logs or credentials were supplied.

## Important remaining production diagnosis

These source changes address two concrete request/response reliability defects. They do not prove the exact 500 in the deployed environment has no additional cause. The remaining possible failure points include:
- deployed backend commit differs from this archive;
- missing/incorrect Cloudinary environment variables;
- Supabase schema/RPC drift for the dealer atomic listing path;
- storage permissions or upload limits;
- a server exception before the database commit.

To identify any remaining live failure, capture the failed `POST /api/cars` response status and JSON body from browser DevTools → Network, plus the matching backend `CREATE ERROR` log entry. Do not share cookies, authorization headers, API keys, or `.env` values.

## Security and workflow preserved

No approval status, subscription entitlement, ownership rule, listing moderation state, image requirement, or authorization middleware was bypassed. The existing idempotency key remains in place. A pending dealer's application status is not changed by this patch.
