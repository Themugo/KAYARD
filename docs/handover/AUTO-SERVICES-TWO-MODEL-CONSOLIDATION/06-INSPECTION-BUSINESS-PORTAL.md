# 06 — Vehicle Inspection Business portal

Exists (VERIFIED in code, existing): organisation workspace (`OrganizationWorkspace`, `TeamPanel`, `OperationsPanel`, `OrgReportPanel`), provider business centre, branch management, inspector membership/invitations, booking assignment, reports with QA versions, settlements. Role scoping lives in `organizationService` + SQL functions `kayard_org_*` (migration `20261020180000`, NOT on hosted).
Changed this round: the business can only declare `pre_purchase_inspection`; public profile carries `businessModel`.
Gaps (not implemented by this work): quality-review roles beyond `report_reviewer`; "inspector availability" and "packages" screens were not re-audited; owner-facing audit-history screen not verified.
