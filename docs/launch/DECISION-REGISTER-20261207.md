# Decision register (owner decisions — not guessed)

| ID | Decision needed | Default if no answer | Impact |
|---|---|---|---|
| DEC-L1 | Apply the 14 candidate migrations to hosted (ledger doc) and confirm Stage 5B owner-governance state | **Do not merge to `main` until answered** | S1 |
| DEC-L2 | Brevo sender domain authenticated (SPF/DKIM/DMARC) and a real-mailbox registration passes | **No public launch until it passes** (registration is impossible otherwise) | S1 hard gate |
| DEC-L3 | Render plan: keep `free` (cold starts, keep-warm) or upgrade to `starter` | Launch on free with keep-warm; expect 30–60 s first hit if the pinger lapses | S1 |
| DEC-L4 | Money flows at launch: complete Daraja test → enable, or launch with paid flows disabled | Paid flows (escrow deposits, featured billing) **off**; browsing, listing, enquiry, auctions-view only | S1 |
| DEC-L8 | Remove hard-coded `kayad-space.vercel.app` CORS origins after cutover | Keep until old Vercel project is retired | S2 |
| DEC-L11 | Counsel review of Terms/Privacy; ODPC registration | Launch with current text; schedule review | S2 (legal) |
| DEC-A1 | Duplicate phone numbers across accounts | existing behaviour (allowed) | open since Stage D |
| DEC-B2, C1/C2, E1, F1/F2, G1–G4 | carried from earlier stages (unchanged) | existing behaviour | open |
| DEC-I1 | Git history rewrite (secrets/large files) | none | open |
| DEC-I2 | Cross-device business landing | none | open |
| DEC-BILL | Billing model for featured placement | placement is admin-managed, **unbilled** | commercial |
| DEC-DHS | Ship or disable dealer health scores | disabled (503 `HEALTH_SCORES_NOT_AVAILABLE`) | product |
| DEC-DOM | `kayad.space` → `kayard.co.ke` 301 redirect in Vercel | owner action | SEO continuity |
