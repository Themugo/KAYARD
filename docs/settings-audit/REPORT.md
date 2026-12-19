# Settings page audit (2026-12-18)

| Setting | Enforced by | Finding | Action |
|---|---|---|---|
| Personal account selling (privateSellerRegistration) | nothing (registration ignores it) | Dead | Removed from the page; static note added. Server still accepts the key for compatibility |
| Personal account packages | privateSellerCapability (free only) | optional/required silently block selling | Shown but not selectable ("available after checkout is built") |
| Dealer onboarding | authController + dealerRoutes (closed blocks) | 2 states only; labels didn't match recorded presets | Relabelled (Open for applications / Paused); Invitation Only shown, not selectable |
| Dealer / listing decision authority | requireDecisionAuthority | Working; 2 values | Unchanged |
| Bid Commitment %, Escrow Release days | nothing (auction rules / ESCROW_AUTO_RELEASE_DAYS env) | Dead | Inputs locked and labelled "Not applied" |
| Allow Guest Browsing | nothing | Dead, contradicts always-open catalogue | Toggle removed |
| Dealer commission, max listing images | escrow.service, carController | Working | Unchanged |
| Platform name / support email / phone | adminRoutes only | Legacy, already labelled | Unchanged |

## Not done (owner decision)
- A separate "Approval Required" vs "Open Registration" preset needs a defined behaviour. Today every dealer application is approved once, which IS approval-required. An auto-approve "Open" mode would contradict one-time approval, so it was not invented.
- A third decision-authority option (e.g. staff holding a dealer-approval permission) needs backend middleware work; not added.
- Payments, Reconciliation, Audit, Branding and Listing tabs were not audited in depth.

## Verified
tsc clean; admin vitest suite passes; validators pass except the 3 env-gated. Not browser-checked at 390/1280px.
