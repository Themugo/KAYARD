# Dealer Ownership Transfer — Design Options (DECISION DOCUMENT, nothing implemented)
Date: 2026-12-06 · Base ec490256 · No structural migration has been written or applied for either option. Garage and inspection ownership transfer (migration 20261208110000) is unchanged and tested.

## Why dealer transfer cannot be faked today
A dealer business **is** a user account: `cars.dealer_id = users.id`, `dealers."user"`, `dealer_teams.dealer`, `dealer_verifications."user"`, `dealer_subscriptions.dealer`, `dealer_payouts.dealer`, `leads.dealer`, `listing_entitlement_reservations.dealer_id`, `marketing_campaigns.dealer`, wallets and auction fees. Measured on the replayed database: 190 foreign-key columns reference `users`, about 30 of them are dealer-keyed; 12 RLS policies mention dealers; 36 backend source files reference `dealer_id`. There is no owner column to move. "Transferring" a dealer by editing one row would hand over a *person's login identity* (email, password, phone, personal history, other roles).

## Option 1 — Keep the architecture; define account/business **succession**
The business stays the dealer user account. Ownership changes by *credential and identity succession*, never by re-pointing rows.
- **Mechanism:** owner-initiated, recipient-accepted "business succession": (1) recipient must be a verified personal account; (2) step-up for both; (3) in one transaction the business account's login identity is re-bound: new login email/phone/password-reset to the recipient's verified contact, all sessions revoked (`token_version` bump), previous owner's access removed, previous owner optionally retained as a staff member; (4) append-only succession event + audit.
- **Identity:** the recipient ends up with a *second* identity (the business login) unless they use the business login only. A person's personal account stays separate. Email must be free to change (uniqueness, lower-casing already enforced).
- **Listings / staff / payouts / history:** unchanged — all keyed on the same user id, so nothing migrates. Staff keep their `dealer_teams` rows. Payout destinations (`dealer_payment_accounts`) must be re-verified because they would otherwise pay the previous owner: succession must freeze payouts until the new owner re-verifies.
- **Audit history:** continuous (same id); events show before/after contact owner.
- **RLS / authorization:** no policy change; existing `auth.uid() = dealer` still works. Risk: historical audit rows name the old person as "the dealer".
- **Backward compatibility:** complete. **Cost:** small (one function + UI), **risk:** the business identity remains a person-like account, so "one person owns several dealers" stays impossible (each dealer needs its own login), and the data-protection position (personal data of the previous owner inside the account) needs a scrub step.

## Option 2 — Introduce an independent **dealer business entity** with ownership and membership
New tables: `dealer_businesses(id, name, status, …)`, `dealer_business_members(business_id, user_id, role, status)` with exactly one `owner` enforced by a partial unique index, plus the same transfer tables used for garages (kind = dealer_business). Listings and money would re-point from `users.id` to `dealer_businesses.id`.
- **Migration impact:** large. Add a nullable `business_id` beside every dealer-keyed column (about 30), backfill one business per existing dealer, dual-write, switch reads, then enforce NOT NULL and retire the old column in a later release. Wallets, subscriptions, entitlements, payouts and open auctions need a frozen-money cutover plan with ledger reconciliation (the Stage E ledger must balance before and after).
- **Identity:** clean — a person is a user; businesses are separate; one person can own or join many dealers (matches the stated platform rule and the garage/inspection model). Dealer registration creates user + business + owner membership atomically.
- **Listings / staff:** `cars.dealer_id` becomes the business id; `dealer_teams` becomes `dealer_business_members` (or gains `business_id`). Existing staff are migrated as members.
- **Audit:** history preserved by keeping `legacy_user_id` on the business and rewriting nothing; new events use business ids.
- **RLS / authorization:** all ~12 dealer-aware policies, the dealer middleware, `dealerVerification` gate, subscription gates, 36 backend files and the frontend dealer workspace need re-scoping from "caller is the dealer" to "caller is an active member with role X of business B". Every one needs a cross-tenant test.
- **Backward compatibility:** requires a compatibility view/dual-read period; mobile/API clients that send the user id as dealer id break without a shim.
- **Cost / risk:** multi-week, high; but it is the only option that makes dealer transfer, multi-business ownership and staff roles consistent with garages and inspection companies.

## Comparison
| Concern | Option 1 succession | Option 2 business entity |
|---|---|---|
| Effort / risk | Low / low-medium | High / high |
| Multi-business per person | No | Yes |
| Data migration | None | Large, money-sensitive |
| Previous owner's personal data | Needs scrub | Not an issue |
| Consistency with garage/inspection | Partial | Full |
| Reversible | Yes | Only before contract phase |

## Recommendation (not an approval)
If the business needs dealer transfers soon with minimal risk: Option 1, with payout freeze and a contact-scrub step. If the platform is committed to "one identity, many businesses" for dealers: Option 2, delivered as an expand → backfill → dual-write → switch → contract sequence behind a feature flag, each step with a fresh-DB replay and ledger reconciliation. **Owner approval of one option (DEC-B2) is required before any structural migration.**
