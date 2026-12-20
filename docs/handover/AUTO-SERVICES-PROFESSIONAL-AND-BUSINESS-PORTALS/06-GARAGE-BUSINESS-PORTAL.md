# 06 — Garage Business Portal

## Customer side (`/api/garage/requests*`)
`POST /requests` (Idempotency-Key required) → `requested`. The database refuses: unverified/inactive garage, category the garage is not **verified** for (or `pre_purchase_inspection`), the garage's own owner/staff, a car that is not the requester's, a recovery request without a location. Replays return the same request (journey 49 G2). `GET /requests/mine`, `GET /requests/:id` (own only; another customer → 404).
Customer actions: `cancel`, `clarify_reply`, `estimate_accept`, `estimate_reject` (estimate must be the currently **sent** one; expired → 410).

## Garage side (`/api/garage/provider/:providerId/*`)
Dashboard, job list, job detail, assignable staff, estimate save, actions. `requireOrgAccess` (standing recomputed from the DB; strangers get a uniform 404) + `requireGarage` (an inspection business is a 404 here) + per-row authority inside PostgreSQL.

## Lifecycle (DB-locked state machine, `kayard_garage_job_act`)
`requested → garage_accepted | declined | clarification_requested`; `clarification_requested → requested`; `garage_accepted → quoted` (estimate sent); `quoted → accepted | garage_accepted` (customer accepts / rejects, or garage revises → v+1); `accepted → (scheduled) → in_progress → completed`; cancellations by customer before acceptance and by owner/garage_admin after.
* Estimates: versioned (`v1, v2…`), one open (draft|sent) per job, decimal-safe, `valid_until` honoured, revising a sent estimate supersedes it.
* Job card: opened only after the customer accepts; assignee must be a **confirmed active member of this garage** with a fitting role (mechanic/technician for repairs, recovery_operator for recovery); checklist must be complete to finish; `internal_notes` are never returned to customers.
* Customer timeline shows only events whose `visibility='customer'`; staff ids and internal notes never reach the customer view (journey 49 J7).
* Recovery: a `roadside_service_requests` row is created and the job uses `kind='recovery'`. **KAYARD KE does not dispatch or track vehicles** (copy says so). No live tracking exists.
* **No payment collection** is added; accepting an estimate agrees price with the garage only.

NOT IMPLEMENTED: customer-facing scheduling UI beyond optional `scheduledAt` at job-card creation; photo attachments on job cards; customer ratings of completed garage jobs; payment/escrow for garage work.

## R16B update
Assignee lists return `{staff, unverified}` so the portal can show who is blocked and why (standing label only, never a rejection reason). Assignment notifies the assignee. See doc 20.
