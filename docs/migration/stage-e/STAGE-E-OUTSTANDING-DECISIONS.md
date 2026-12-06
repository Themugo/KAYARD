# Outstanding decisions
- DEC-C1: may a pending dealer who has submitted publish listings? (current: yes, launch policy)
- DEC-O1: default dealer decision authority owner_only vs admins.
- DEC-P1: duplicate phone number policy (currently allowed).
- DEC-B1: business ownership transfer approval rule and last-owner guard design.
- Production readiness: hosted-only rls_auto_enable() and supabase_realtime needed stubs on replay; 52 hosted-missing functions (44 local, 8 in Stage 5B split); applying migration 20261208100000 to hosted requires explicit authorization.
- Earlier open: DEC-F1/F2, B5-B7, S2, M1; kayad.co.ke domain decision (no domain actions taken).
