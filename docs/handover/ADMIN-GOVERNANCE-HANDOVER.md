# Admin Governance Handover (E1)
Apply order in your repo: (1) create a new branch from your intended base yourself; (2) copy files from the zip; (3) apply `supabase/migrations/20261210100000_*` to a LOCAL database first; (4) for the earlier governance E1 zip, its three `20261209*` migrations must precede only if you adopt them (this slice does not depend on them).
Feature behaviour is live as soon as the code deploys; the delivery-state columns are optional (code probes for them).
Owner decisions still awaiting authorisation: E2 start; lockout slice timing; retire/wrap `kayard_identity_set_status`; dealer-approval gate calling `gov_transition_registration`; deployment of any migration to hosted.
