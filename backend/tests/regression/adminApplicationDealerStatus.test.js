import { describe, test, expect } from "@jest/globals";
import { dealerDisplayStatus } from "../../services/adminApplications.service.js";

describe("admin dealer application display status", () => {
  test("does not show a stale approved user projection as approved without a verified dealer profile", () => {
    expect(dealerDisplayStatus({ userStatus: "approved", verification: null, dealerProfile: { approved: false } })).toBe("registered");
    expect(dealerDisplayStatus({ userStatus: "approved", verification: null, dealerProfile: null })).toBe("registered");
  });
  test("accepts legacy approved dealer profile only when it is explicitly approved", () => {
    expect(dealerDisplayStatus({ userStatus: "approved", verification: null, dealerProfile: { approved: true } })).toBe("approved");
  });
  test("uses the submitted verification decision when a verification record exists", () => {
    expect(dealerDisplayStatus({ userStatus: "pending", verification: { verification_status: "approved" }, dealerProfile: { approved: true } })).toBe("approved");
    expect(dealerDisplayStatus({ userStatus: "pending", verification: { verification_status: "pending" }, dealerProfile: { approved: false } })).toBe("pending");
    expect(dealerDisplayStatus({ userStatus: "approved", verification: { verification_status: "pending", info_requested_at: "2026-12-01T00:00:00Z" }, dealerProfile: { approved: false } })).toBe("info_requested");
  });
  test("dealer profile or governance access suspension overrides stale approval projections", () => {
    expect(dealerDisplayStatus({ userStatus: "approved", verification: { verification_status: "approved" }, dealerProfile: { approved: true, is_suspended: true } })).toBe("suspended");
    expect(dealerDisplayStatus({ userStatus: "approved", userAccessState: "suspended", verification: { verification_status: "approved" }, dealerProfile: { approved: true } })).toBe("suspended");
  });
});
