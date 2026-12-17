import { describe, it, expect } from "@jest/globals";
import { mapApplicationGuard } from "../../services/dealerVerificationService.js";

describe("mapApplicationGuard", () => {
  it("turns the data-layer draft/withdrawn refusal into a 409, not a 500", () => {
    try { mapApplicationGuard(Object.assign(new Error("APPLICATION_NOT_SUBMITTED: the application is a draft"), { code: "55000" })); throw new Error("should throw"); }
    catch (e) { expect(e.statusCode).toBe(409); expect(e.code).toBe("APPLICATION_NOT_SUBMITTED"); }
  });
  it("rethrows unrelated errors unchanged", () => {
    const boom = new Error("connection reset");
    expect(() => mapApplicationGuard(boom)).toThrow(boom);
  });
});
