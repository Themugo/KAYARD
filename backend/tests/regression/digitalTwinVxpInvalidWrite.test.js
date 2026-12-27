import { beforeEach, describe, expect, jest, test } from "@jest/globals";

const update = jest.fn();
jest.unstable_mockModule("../../models/VXSection.js", () => ({ default: { update } }));
for (const model of ["Simulation", "Scenario", "SimulationResult", "Prediction", "VXPage", "VXComponent", "VXTheme", "VXLayout", "VXAdvertisement", "VXCard", "VXWidget", "VXVersion", "VXStyle"]) {
  jest.unstable_mockModule(`../../models/${model}.js`, () => ({ default: {} }));
}
const { generatePrediction, whatIfAnalysis } = await import("../../controllers/digitalTwinController.js");
const { aiDesignAssist, reorderSections } = await import("../../controllers/vxpController.js");
const response = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() });
const first = "00000000-0000-4000-8000-000000000001";
const second = "00000000-0000-4000-8000-000000000002";
beforeEach(() => jest.resetAllMocks());

describe("text-based tools", () => {
  test.each([
    [generatePrediction, "query"],
    [whatIfAnalysis, "question"],
    [aiDesignAssist, "instruction"],
  ])("%p rejects missing or non-text input", async (handler, field) => {
    for (const body of [undefined, null, {}, {[field]: null}, {[field]: 12}, {[field]: []}, {[field]: "   "}]) {
      const res = response();
      await handler({ body }, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    }
  });
  test("prediction still accepts a normal query", async () => {
    const res = response();
    await generatePrediction({ body: { query: "general market" } }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: expect.objectContaining({ query: "general market" }) }));
  });
  test("design assistant still accepts a normal instruction", async () => {
    const res = response();
    await aiDesignAssist({ body: { instruction: "modern homepage" } }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
});

describe("section ordering", () => {
  test.each([undefined, null, {}, { sections: {} }, { sections: [null] },
    { sections: [{ id: first, order: 0 }, { id: "invalid", order: 1 }] },
    { sections: [{ id: first, order: -1 }] },
    { sections: [{ id: first, order: 1.5 }] },
    { sections: [{ id: first, order: "1" }] },
    { sections: [{ id: first, order: 0 }, { id: first, order: 1 }] },
  ])("refuses malformed entries before any write (%p)", async (body) => {
    const res = response();
    await reorderSections({ body }, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(update).not.toHaveBeenCalled();
  });
  test("valid order updates remain unchanged", async () => {
    const res = response();
    await reorderSections({ body: { sections: [{ id: first, order: 1 }, { id: second, order: 0 }] } }, res);
    expect(update.mock.calls).toEqual([[first, { order: 1 }], [second, { order: 0 }]]);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
  });
  test("real write failure is not suppressed", async () => {
    const failure = new Error("database unavailable");
    update.mockRejectedValue(failure);
    await expect(reorderSections({ body: { sections: [{ id: first, order: 0 }] } }, response())).rejects.toBe(failure);
  });
});
