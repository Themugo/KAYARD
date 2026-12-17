# Legal pages: inventory and central-management proposal

**No legal wording was changed, shortened, removed or published.** Terms and Privacy remain code-controlled in `src/pages/LegalPage.tsx` (routes `/terms`, `/privacy`).

## Inventory (VERIFIED)

- File: `src/pages/LegalPage.tsx`; "Last updated" constant `10 November 2026`.
- Terms of Service: 9 sections: 1 About these terms; 2 Accounts; 3 Listings; 4 Auctions and bid commitments; 5 Refunds of commitments; 6 Comments and conduct; 7 Fees and payments; 8 Liability; 9 Changes and contact.
- Privacy Policy: 9 sections: 1 What this covers; 2 Information we collect; 3 How we use it; 4 Sharing; 5 Keeping and protecting it; 6 Your rights; 7 Cookies and local storage; 8 Data controller and contact; 9 Changes.
- The Privacy Policy contact section names `support@kayard.co.ke`. It was preserved verbatim and is **not** the same address as the hosted `support_email` (`support@kayad.space`). Owner must confirm the public contact address (see the footer owner decisions).
- Lock: `src/__tests__/content/publicContent.test.tsx` asserts `LegalPage.tsx` is byte-identical to the preserved baseline copy `baseline/LegalPage.original.tsx.txt` (sha256 `f8aed13525ade28a...`). Any edit to the wording fails that test until the baseline is deliberately replaced.
- Footer and mini-footer legal links now come from the footer document (`/terms`, `/privacy`, `/?nav=support`); the link targets are allow-listed.

## Proposal (not implemented): managing legal pages centrally

Typed schema (same closed-text rules as the content schemas), one document per instrument:

```
LegalDocument { kind: 'terms' | 'privacy', title, updatedLabel, sections: [{ id, heading, paragraphs: [text<=2000] (1..20) }] (1..20) }
```

Approval workflow (stricter than About/How it works):
1. **Draft** by an authorised admin; a plain-text diff against the published version is shown.
2. **Legal review**: a named second approver (owner or designated legal reviewer) must approve the exact revision; the author cannot approve their own revision.
3. **Publish** creates an immutable versioned record (revision, approver, timestamp, content hash) and sets "Last updated" automatically; every prior version stays readable.
4. **Rollback** republishes a prior version through the same approval step.
5. Material changes to Terms or Privacy trigger the re-acceptance and notice rules the owner decides on.
6. Until the owner approves this workflow and a legal reviewer role exists, the pages stay code-reviewed and test-locked.

Storage option: extend `public_content_documents` kinds with `terms`/`privacy` plus an approvals table; no hosted change without approval.

## Owner decisions required

- Approve (or reject) the central legal workflow and name the legal reviewer.
- Confirm the contact address in the Privacy Policy and the public support address.
