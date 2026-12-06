# Dealer registration remediation
Approval is not bypassed. Flow: register (status pending) -> verify email -> submit application -> admin request-info / approve / reject (reason >= 10 chars) -> suspend / reinstate. Registration cannot produce an admin (J1-10/11). Admin authority over dealer decisions follows the owner-saved policy (default owner_only).
New: `POST /api/verification/admin/:id/request-info`; migration `20261208100000_core_dealer_application_info_requests.sql` (3 columns, consistency CHECK, partial index; applied twice without error); decisions clear an outstanding request.
Unresolved: DEC-C1 (publishing while pending). Behaviour is documented by J2-14, not changed.
