// Dealer independence: what the platform TELLS an approved dealer must match what it ENFORCES (no per-listing / per-staff approval).
import { describe, test, expect } from "@jest/globals";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

describe("approval notification", () => {
  const v = read("../../controllers/verificationController.js");
  test("tells the dealer they can publish, add staff and run the business themselves", () => {
    expect(v).toMatch(/You can now publish listings, add staff and run your dealership yourself/);
  });
  test("no longer promises a per-listing review process", () => {
    expect(v).not.toMatch(/listing review process/i);
    expect(v).not.toMatch(/must pass its own moderation/i);
  });
});

describe("draft message honesty", () => {
  const c = read("../../controllers/carController.js");
  test("three distinct reasons, and only the genuine pending case mentions waiting for approval", () => {
    const block = /const DRAFT_MESSAGES = Object\.freeze\(\{([\s\S]*?)\}\);/.exec(c)[1];
    expect(block).toMatch(/chosen:/); expect(block).toMatch(/unconfirmed:/); expect(block).toMatch(/awaiting_approval:/);
    const lines = block.split("\n").filter((l) => /once your dealership is approved/.test(l));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/awaiting_approval/);
    expect(block).toMatch(/chosen:[^\n]*no KAYARD\.KE approval is needed/);
    expect(block).toMatch(/unconfirmed:[^\n]*no new approval is needed/);
  });
  test("the response carries the machine-readable reason", () => {
    expect(c).toMatch(/savedAsDraft: true, draftReason, message: DRAFT_MESSAGES\[draftReason\]/);
  });
  test("an approved dealer's unconfirmed-approval draft is classified as 'unconfirmed', not 'awaiting_approval'", () => {
    expect(c).toMatch(/databaseApproval === null && applicationApproval === true && req\.draftOnly !== true \? "unconfirmed"/);
  });
});

describe("no approval gate on staff or listing for an approved dealer (route wiring)", () => {
  const r = read("../../routes/dealerPlatformRoutes.js");
  test("team invite needs the dealer's own team permission and operational approval only", () => {
    expect(r).toMatch(/router\.post\("\/team\/invite", protect, dealerOrgAccess\("canManageTeam"\), requireApprovedDealer, createLimiter, asyncHandler\(inviteTeamMember\)\)/);
  });
  test("inventory creation is gated by the team permission and dealer verification, with no admin step", () => {
    expect(r).toMatch(/router\.post\("\/inventory", protect, dealerWorkspaceAccess\(\["canListCars"\]\), requireDealerVerification/);
  });
});
