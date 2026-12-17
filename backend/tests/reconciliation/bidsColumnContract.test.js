// bids has no paid_at column on hosted (42703 in Postgres logs). No service may filter or select bids by paid_at / paidAt.
import { describe, test, expect } from "@jest/globals";
import fs from "node:fs";
const src = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
describe("bids column contract", () => {
  test("reconciliation does not filter bids by paidAt", () => {
    const s = src("services/reconciliationService.js");
    const m = s.match(/findAll\("bids",\s*\{\s*filters:\s*\{[\s\S]*?\}\s*\}\)/g) || [];
    expect(m.length).toBeGreaterThan(0);
    for (const q of m) expect(q).not.toMatch(/paidAt|paid_at/);
  });
});
