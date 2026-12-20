# Admin Role and Permission Matrix (proposal; current = SRC)
| Actor | Platform staff mgmt | Dealer accounts | Dealer staff | Governance (ban/lift/delete) | Break-glass |
|---|---|---|---|---|---|
| Super Admin (owner `webhoist`) | create/revoke (2nd Super Admin approval) | full | oversight only | full; ban-lift needs 2nd person | yes (reauth, reason, notify, review) |
| Super Admin (other) | propose; last-SA protected | full | oversight | full; no self-approval | yes |
| Admin | none | per permission | none | per registry; governance keys never grantable | no |
| Support/limited staff | none | read | none | none | no |
| Dealer owner | none | own | own tenant only | none | no |
| Dealer manager/delegate | none | none | within `canManageTeam`, cannot grant beyond own perms, cannot invite manager | none | no |
| Dealer staff | none | none | none | none | no |
Never: dealer → platform admins; dealer A → dealer B. Verified LOCAL-LIVE: B cannot touch A's invites; dealer gets 403 on admin routes. Open decisions marked **awaiting authorisation:** lockout slice timing, `kayard_identity_set_status` retirement, dealer-approval gate call into `gov_transition_registration`.
