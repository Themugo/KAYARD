# Feature hide / do-not-advertise list for launch day

All entries are **staff-only or API-only**; no customer-facing screen calls them (verified by searching `src/` for each endpoint).

| Surface | State | Behaviour | Instruction |
|---|---|---|---|
| Admin → Automation Studio (`/api/automation/*`) | tables not provisioned | 503 `FEATURE_NOT_PROVISIONED` | Do not use; listed PARTIAL on Capabilities page |
| Admin → Configuration Center (`/api/config/*`) | not provisioned | 503 | Do not use; settings live in Platform Settings |
| Admin → Business Object Studio / low-code | not provisioned | 503 (superadmin) | Do not use |
| Admin → Digital Twin | not provisioned | 503 (superadmin) | Do not use |
| AI Platform (`/api/ai/*`) | not provisioned | 503 | Do not advertise |
| Executive Intelligence (`/api/intelligence/*`) | missing `users.country`, `inspections` | 500 for two panels (superadmin) | Do not rely on it |
| Admin queue dashboard | queue service not running | 503/500 | Do not use |
| Reliability dashboard | sample data, `error_budgets` absent | 500 | Do not quote its numbers |
| Dealer health scores | no schema | 503 `HEALTH_SCORES_NOT_AVAILABLE` | Not a launch feature |
| Dealer trade listings | unavailable | 503 `TRADE_LISTINGS_UNAVAILABLE` | Not a launch feature |
| Referral stats, funnel dealer analytics, feature-flags, fraud, duplicates, marketplace-health, notification-analytics, listing-quality platform, organizations platform stats, auction-integrity, suspicious-bid flagging | tables absent | 500/503 | API-only; unused by the UI |

Follow-up (post-launch): remove sidebar entries for the first five rows, or gate them behind a feature flag that defaults off.
