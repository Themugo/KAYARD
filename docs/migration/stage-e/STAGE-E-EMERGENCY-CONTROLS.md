# STAGE E — Emergency Controls (E2)

Stage E, 2026-12-06. Scope: local implementation and disposable-database certification only. Hosted Supabase was not written to. Nothing staged, committed, pushed or deployed.

Migration `20261207110000_stage_e_financial_controls.sql`.
- `fin_control_state` (payments_paused, payouts_paused), immutable `fin_control_events`, immutable `fin_emergency_authorizations`.
- `kayad_fin_set_control`: activation by any active superadmin; deactivation needs a different active superadmin as approver; every change audited.
- `kayad_fin_assert_open(op_class, emergency, actor)` called inside `kayad_fin_post`. Classes: PAYMENT_IN, PAYOUT_OUT, REFUND, REVERSAL, CALLBACK_RECORD, INTERNAL. Callback recording is allowed during a pause (records are not lost).
- Lock ordering: guard takes FOR SHARE, setter FOR UPDATE; tested both orders; a setter waits for in-flight money transactions.
- Refunds/reversals during a pause need a two-superadmin, time-boxed (≤ 4 h) authorization. This is a safe default; owner policy **DEC-S2 unresolved**.
- Hosted legacy `admin_control_state` flags are unioned in (tested only against a stub of that table).
- **Coverage gap:** only functions that post via `kayad_fin_post` are protected. Today that is subscription activation and report download. All other money functions remain unprotected (SE-14 IN PROGRESS).
