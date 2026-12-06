# KAYARD-08 — Domain and email (partial: kayad.co.ke investigation)
No DNS, domain or email configuration was changed or verified.
## kayad.co.ke references (VERIFIED by grep, 2026-12-06)
You mentioned four; there are more. Production-relevant first:
| File | Line(s) | Purpose | Risk | Proposed action |
|---|---|---|---|---|
| `src/components/features/common/ReferralStats.tsx` | 14 | Builds the user-facing referral link `https://kayad.co.ke/ref/<code>` | Wrong domain; no `/ref/` route exists in src or backend; component is imported nowhere (dead code) | Use configured public origin (kayard.co.ke) when the referral feature is wired; owner decision on referral link format |
| `src/pages/admin/cms/components/SEOManager.jsx` | 221,255,281,381-393,432 | Admin SEO preview text and generated sitemap.xml/robots.txt templates | A copied sitemap/robots would point crawlers to the wrong domain | Replace with origin from config |
| `backend/services/queueService.js` | 92 | Commented-out SendGrid example (`noreply@kayad.co.ke`) | None (comment) | Delete/replace in cleanup |
| `backend/dataExchange/services/dataExchangeService.js` | 707 | `documentation` URL in API response (`https://api.kayad.co.ke/docs/data-exchange`) | Returns a dead/unowned docs URL | Use api.kayard.co.ke after domain decision |
| `backend/controllers/platformFactoryController.js` | 327,364-381 | Mock/demo domain strings | Demo data | Replace with neutral placeholders |
| `backend/config/swagger.js` | 12,25,29 | OpenAPI contact email and server URLs `api.kayad.co.ke` | Swagger "Try it out" targets wrong hosts | Point to api.kayard.co.ke / staging |
| tests/scripts | VehicleMarketplace.test.tsx, validate-wave3-convergence.mjs (asserts NOT api.kayad.co.ke), runbook e2e (`ops@kayad.co.ke` used as an owner-impersonation denial email) | Fixtures/guards | None | Update fixtures only with matching code change |
Conclusion: `kayad.co.ke` looks like an earlier production domain superseded by `kayad.space`, then by `kayard.co.ke`. Ownership/expiry of kayad.co.ke is NOT VERIFIED (no WHOIS/DNS lookup run). If it is not owned, referral links and swagger URLs are broken or hijackable; treat as owner decision.
## Email identities in code (from Stage B)
`noreply@kayad.space` ×18, `support@kayad.space` ×6, `security@kayad.space` ×3. SPF/DKIM/DMARC and Brevo sender verification for the new domain: NOT VERIFIED.
