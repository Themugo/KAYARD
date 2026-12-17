// Static guards for the permanent dealer-independence policy (behaviour is proved over real HTTP/DB by ci/db-journeys/53_dealer_independence.mjs).
import { describe, it, expect } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(process.cwd(), "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

describe("dealer independence contract", () => {
  it("the decision-needs-submission guard never applies to reinstatement of a suspended dealer", () => {
    const sql = read("supabase/migrations/20261212100000_gov_slice2_application_revisions.sql");
    const fn = sql.slice(sql.indexOf("gov__guard_decision_needs_submission() RETURNS trigger"), sql.indexOf("DROP TRIGGER IF EXISTS trg_gov_guard_decision"));
    expect(fn).toMatch(/OLD\.verification_status IS DISTINCT FROM 'suspended'/);
  });
  it("editing price/inventory in the car controller never routes an approved dealer's listing back to a platform review state", () => {
    const src = read("backend/controllers/carController.js");
    expect(src).not.toMatch(/status:\s*["']pending_review["']/);
    expect(src).not.toMatch(/requiresReapproval|needsReapproval|reapprov/i);
  });
  it("no scheduled job re-approves or expires dealer approval", () => {
    const jobs = fs.readdirSync(path.join(root, "backend/services")).filter((f) => /cron|job|scheduler/i.test(f));
    for (const f of jobs) {
      const t = read(`backend/services/${f}`);
      expect(t).not.toMatch(/dealers?\b[^\n]{0,80}approved\s*[:=]\s*false/i);
    }
  });
});

