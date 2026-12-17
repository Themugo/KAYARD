// The public config GET is unauthenticated. Its field allow-list must expose only presentation and public contact data,
// never provider credentials, bank, fee, commission or reconciliation settings.
import fs from "node:fs";
import path from "node:path";

const src = fs.readFileSync(path.resolve(process.cwd(), "routes/adminRoutes.js"), "utf8");
const block = src.match(/const PUBLIC_CONFIG_FIELDS = \[([\s\S]*?)\];/);
const fields = block ? [...block[1].matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]) : [];

describe("public config allow-list", () => {
  it("is found and does NOT expose support contact (the footer document is the single contact source)", () => {
    expect(fields.length).toBeGreaterThan(5);
    expect(fields).toEqual(expect.arrayContaining(["navigation", "branding"]));
    expect(fields).not.toContain("supportEmail");
    expect(fields).not.toContain("supportPhone");
  });
  it("never exposes secrets, money or internal settings", () => {
    const forbidden = ["daraja", "bank", "reconciliation", "escrowRules", "listingFee", "commissionPercentage", "dealerCommission",
      "buyerPremiumPct", "platformVat", "ghostCheckFee", "auctionRegistrationFee", "packages", "activePromos", "requireDealerApproval", "waivePayments"];
    for (const f of forbidden) expect(fields).not.toContain(f);
  });
});
