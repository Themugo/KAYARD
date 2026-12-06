# Admin approval workflow
Page: `/admin/applications` (sidebar: Accounts & Onboarding > Registration Applications; admin and superadmin). Backed by `GET /api/admin/applications` and `/:kind/:id` which unify dealers, inspection businesses and garage businesses, including registered-but-not-submitted ones.
Controls: search, Account type, Status, Source, quick status tabs with server counts, pagination, detail dialog with outstanding requirements, information request and history, and decision dialogs. Buttons shown are only those the server says are allowed; where a decision is unavailable the row says why. Decisions go through the existing audited endpoints; a refusal keeps the dialog open with the server message.
Not built: document viewing inside the workspace.
