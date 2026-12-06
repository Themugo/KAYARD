# Registration and journey test results (2026-12-06)
- Live journey `backend/tests/journeys/coreJourney.live.mjs` on a freshly rebuilt database: passed=127 failed=0 (plus 2 INFO lines: duplicate phone, publishing policy).
- Jest: auth, onboarding, registrationRemediation (render.yaml present), registration e2e and safety, admin, dealer schema regression, new coreAdminApplications: all pass (208 tests across 12 suites, including 68 in registrationRemediation, plus 7 new).
- Not run: public registration forms in a browser; email delivery; Kenyan SMS/OTP providers.
