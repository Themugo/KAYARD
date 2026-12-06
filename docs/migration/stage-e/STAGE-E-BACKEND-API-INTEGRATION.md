# Backend and API integration
Changed: `middleware/auth.js` (ACCOUNT_SUSPENDED, allowlist for session read and logout), `authController.js` (login and refresh refuse suspended non-owners), `dealerVerificationService.js`, `verificationController.js`, `verificationRoutes.js`, new `adminApplications.service.js` and `adminApplicationsRoutes.js` mounted at `/api/admin/applications`, frontend `adminApplicationsApi.ts`.
Disposable stack: PostgreSQL 16 -> PostgREST 12.2.3 -> path-stripping proxy -> Express; Vite proxies /api so httpOnly cookies and CSRF work unchanged.
