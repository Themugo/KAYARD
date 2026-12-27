# Candidate migrations — local only

Neither migration executed. Naming/content validator passes, which does NOT establish SQL runtime compatibility. Rehearse on a disposable restored PostgreSQL before owner-approved production application.

## 20261227090000_inspection_appointment_overlap.sql
Depends on inspection_marketplace_activation, inspection marketplace integrity, existing btree_gist extension and canonical package duration. Adds nullable appointment_window int4range, minute parser, provider/date/range exclusion, schedule trigger. Existing future/current active booking records get window from genuine stored end or conservatively block the entire day if unknown. A collision aborts transaction; never silently cancel, shorten or delete existing work. Historical rows are not recalculated from mutable packages. New scheduled writes must carry valid actual package duration and have end before midnight; duration is rechecked with package lock. Existing provider-wide unique active-slot constraint preserved. Does not implement travel buffers, concurrent provider config/capacity validation or exact location-point provenance. No RLS broadened.

## 20261227091000_inspection_booking_replay.sql
Requires previous migration. Adds nullable customer-scoped key/hash, check and partial unique index; only new keyed inserts atomically write initial booked history in same transaction. Old rows remain unchanged; customer deletion remains possible. Backend scopes replay query by authenticated actor. Checks and trigger intended to fail closed if new record has wrong initial status or missing appointment window. No direct-client grants expanded. The prior client write revocation migration remains in place. Existing post-commit notification sends only on first insertion; a durable outbox/retry/dedup still needs certification.

## Rehearsal and recovery
- Run full existing isolated DB migration runner (ci/db-journeys/run.sh); only loopback, disposable kayard_* DB. Add data scenarios with overlapping future bookings, missing ends, cancelled/no-show, package duration change and concurrent inserts, including same key vs different key requests.
- Verify existing RLS and function EXECUTE privileges with authenticated/anon/service_role, direct-write denies, row visibility, package/branch state and status transitions. Verify no older migration fails and all booking/settlement journeys remain intact. Migration abort is not success.
- Before any approved production action require backup and isolated restoration. For rollback on an isolated rehearsal, remove replay trigger/function/index/constraint and its columns first, then overlap trigger/function/constraint and its column; do not drop shared btree_gist. Roll back app source together; dropping replay identity would lose retry semantics, so on a real environment obtain explicit reviewed recovery plan, preserve data first and prefer forward correction.
- No hosted changes authorized or performed.
