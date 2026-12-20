# 02 — Registration and onboarding map

| Choice | Route / action | Result |
|---|---|---|
| Personal | normal sign-up | `users.role=user` |
| Dealer | dealer application flow | separate dealer identity |
| Vehicle Inspection Business | `POST /api/v1/phase22/providers/register` `{businessType:'inspection_company'}` | `inspection_providers` row, pending verification |
| Garage & Automotive Services Business | same endpoint `{businessType:'garage_business'}` | same, garage model |
| Individual inspector / mechanic (legacy values) | accepted and mapped, not offered in UI | mapped per doc 01 |

Rules verified: one business per owner `user_id`; invalid or third model → 400; re-apply as the other model → 409, no mutation; admin governance (`/api/admin/inspection-governance/*`) now admits **only admin/superadmin** (R15 fix, doc 11). The chooser UI hides all legacy individual types (journey 45).

`providerService.createProvider` is **not routed** (dead path); the live path is `phase22Service.registerProvider` → RPC `kayard_create_inspection_provider_application`.
