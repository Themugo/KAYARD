# Owner vs administrator permission matrix (proposed; current state noted)
| Action | Owner (verified, canonical business owner) | Reviewer admin | Super Admin | Today |
|---|---|---|---|---|
| Submit / save draft | yes | no | no | owner submit exists; draft partial |
| Resubmit corrections (supersedes) | yes | no | no | overwrites in place |
| Withdraw own pending application | yes | no | no | **missing** |
| Reset own application | yes (when state permits) | no | no | admin reset only (governance E1, local) — **to be owner-only** |
| Request corrections (reason + sections + documents) | no | yes | yes | `request-info` free-text only |
| Reject (mandatory reason) / Approve (eligibility enforced) | no | per permission | yes | exists; approve blockers enforced in DB function |
| Suspend / ban | no | separate workflows (dealer suspension = request → Super Admin approval) | yes | exists |
| View history & evidence | own | yes | yes | partial |
| Request & confirm own account deletion (re-auth, retention, anonymise, revoke sessions, audit) | yes | no | no | **missing** |
| Delete dealer account | — | **no** | **no** (remove) | `DELETE /api/admin/users/:id` exists → remove/disable for dealers (decision D-7) |
| Change canonical owner via onboarding | no | no | via separate ownership-transfer workflow only | existing transfer workflow separate |
Rules: ownership verified server-side from `dealers.user`/business ownership, never from browser-supplied ids; every transition records actor, type, from/to, reason, related application, notification outcome.
