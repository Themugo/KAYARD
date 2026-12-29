# People & Businesses Management Centre — design handoff

**Status:** Design checkpoint, 29 December 2026. Implementation remains paused pending the remaining design corrections and owner review. This document is not a production release certificate.

## Product boundaries

- Personal Accounts can buy and sell subject to applicable verification, account access, and marketplace policies. Do not introduce separate buyer, individual-seller, or broker identities.
- Dealers are distinct business identities and workspaces. Preserve their existing identities, staff relationships, inventory and transactions. Initial registration approval is a one-time decision; reinstatement is a separate access workflow.
- Reuse the existing configuration-driven entitlement and package architecture. Free commercial mode must not require paid checkout or a listing quota. Do not change live policy settings in the design pass.
- Keep provider and ownership oversight within existing authorized specialist workflows. Do not modify unrelated marketplace modules.

## Proposed workspaces

| Workspace | Purpose |
| --- | --- |
| All Accounts | Searchable, paginated directory with clearly scoped counts and contextual actions. |
| Personal Accounts | Personal profiles, verification, activity and access; legacy application history remains distinct from current eligibility. |
| Businesses & Dealers | Business registration, ownership and membership, onboarding state, access and effective entitlements. |
| Verification Centre | Review submissions, request corrections and manage verification communications through existing authorized services. |
| Duplicates & Account Cleanup | Human investigation, compare candidate records, document decisions, and preview protected dependencies. |
| Restricted Accounts | Reasoned access restrictions, requests, decisions, restoration and review. |
| Account History & Audit | Searchable, permission-scoped lifecycle and administrative history. |

Use one coherent admin shell with existing KAYARD classic teal theme tokens, light and dark modes, responsive detail drawers, accessible confirmation dialogs, and server-derived state and permitted actions. Keep existing routes accessible through appropriate permission-checked compatibility links.

## Lifecycle and account detail principles

Display identity verification, business registration approval, access state, deletion state and entitlements separately. Use existing account identifiers and relationships, not a new identity table. Account details should include profile, verification evidence, business and membership context, listings, auction activity, financial activity, support/disputes and audit timeline; sensitive sections must be restricted according to server-enforced permissions.

Use contextual explicit commands rather than generic state mutation. Require reason, actor attribution, timestamp and outcome for administrative changes. Preserve the original account history and existing transactional record IDs.

## Cleanup and duplicate policy

No automatic merge. Matching names or phones alone are not proof of duplicate identity. Use evidence-based investigation and retain original records.

Hard deletion is limited to Super Admins acting on demonstrably eligible junk accounts after independent eligibility and retention checks. Unverified email alone is insufficient. Protect listings, auctions/bids, escrow, payments, transactions, inspections, bookings, disputes, legal/financial records and linked business history. Verified Personal Accounts and approved Dealers are not routinely hard-deleted by administrators; support the owner-request pathway subject to approved retention policy.

No live cleanup or migration is authorized by this design document. Any retention policy, grace period, approval authority change, automated cleanup activation or data remediation requires explicit approval.

## Implementation sequence (after design approval)

1. Preserve the baseline and reconcile source, schema and policies on an isolated test database.
2. Consolidate lifecycle operations, account projections and granular server-side permission enforcement around existing architecture.
3. Certify duplicate investigation, account cleanup eligibility, owner-request handling and durable audit events.
4. Build the coherent directory, account details and seven workspaces with route compatibility.
5. Implement the approved contextual workflows and classic teal responsive design, including light and dark accessibility.
6. Certify frontend, backend, database and direct API permission consistency, concurrency, failure modes and unrelated marketplace regression.

Acceptance gates cover verified and unverified accounts, dealer drafts and initial approval, package activation, Personal Account buying/selling, auction participation, duplicate investigations, eligible/blocked deletion, restrictions and reinstatement, permissions, audit continuity, pagination, responsive rendering and errors. No certification claim without actual evidence. No implementation, database changes or unrelated work is included in this checkpoint.

The detailed technical audit and privately reviewed operational evidence are maintained separately. Consult the owner-approved version before implementing.
