# Certification Matrix (status as of audit; nothing is certified)
Legend: LOCAL-LIVE done · SRC only · NOT TESTED
| Area | Status |
|---|---|
| Dealer invite happy/dup/invalid/self | LOCAL-LIVE pass |
| Concurrent invite | LOCAL-LIVE **FAIL (500)** |
| Cross-tenant resend/update/remove | LOCAL-LIVE pass (404) |
| Dealer → admin route | LOCAL-LIVE pass (403) |
| Personal account → team route | LOCAL-LIVE pass (403) |
| CSRF | LOCAL-LIVE pass |
| Email not configured | LOCAL-LIVE (201, sent:false) |
| Unapproved dealer invites | LOCAL-LIVE **gap** |
| Accept/expired/used/email-mismatch, delegate invite, suspend/restore, last-owner, platform-admin protection | NOT TESTED |
| Admin pages browser execution, responsive widths, a11y, global error screen | NOT TESTED |
| Governance E1 SQL (58) / permission unit (11) | LOCAL-LIVE pass (see E1 results) |
| Hosted schema, email provider, production | UNVERIFIED-ENV |
