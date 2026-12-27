import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import { mapKeyOut, mapRowIn } from "../../utils/fieldMap.js";

const modelNames = ["CMSPage", "CMSContent", "CMSMedia", "CMSCampaign", "CMSBanner", "CMSFaq", "CMSTaxonomy", "CMSRevision", "CMSABTest", "CMSAnalytics"];
const models = Object.fromEntries(modelNames.map(name => [name, {
  create: jest.fn(), findOne: jest.fn(), findByIdAndUpdate: jest.fn(),
}]));
for (const name of modelNames) jest.unstable_mockModule(`../../models/${name}.js`, () => ({ default: models[name] }));
const cms = await import("../../controllers/cmsController.js");
const res = () => ({ status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() });
const req = body => ({ body, user: { id: "admin" }, params: { id: "media" } });
beforeEach(() => {
  jest.resetAllMocks();
  for (const model of Object.values(models)) model.create.mockResolvedValue({ id: "record" });
});

const cases = [
  ["createPage", "CMSPage", { title: "About", slug: "about" }],
  ["createContent", "CMSContent", { title: "Article", slug: "article" }],
  ["createFaq", "CMSFaq", { question: "What?", answer: "Answer" }],
  ["createCampaign", "CMSCampaign", { name: "Campaign" }],
  ["createBanner", "CMSBanner", { title: "Banner" }],
  ["createTaxonomy", "CMSTaxonomy", { name: "Taxonomy", slug: "taxonomy" }],
  ["createABTest", "CMSABTest", { name: "Experiment" }],
  ["uploadMedia", "CMSMedia", { url: "https://example.test/vehicle.jpg", filename: "vehicle.jpg" }],
];

describe("CMS write contract", () => {
  test.each(cases)("%s refuses missing required data without database writes", async (handler, model, valid) => {
    const bad = res();
    await cms[handler](req({}), bad);
    expect(bad.status).toHaveBeenCalledWith(400);
    expect(models[model].create).not.toHaveBeenCalled();
    expect(models[model].findOne).not.toHaveBeenCalled();
    const good = res();
    await cms[handler](req(valid), good);
    expect(good.status).toHaveBeenCalledWith(201);
    expect(models[model].create).toHaveBeenCalledTimes(1);
  });

  test("page creation assigns unique SQL-required pageCode and preserves the title", async () => {
    await cms.createPage(req({ title: "About", slug: "about" }), res());
    await cms.createPage(req({ title: "Support", slug: "support" }), res());
    const [first, second] = models.CMSPage.create.mock.calls.map(([payload]) => payload);
    expect(first).toMatchObject({ title: "About", slug: "about", pageCode: expect.stringMatching(/^page_/) });
    expect(first.pageCode.length).toBeLessThanOrEqual(50);
    expect(first.pageCode).not.toBe(second.pageCode);
    expect(models.CMSRevision.create).toHaveBeenCalledTimes(2);
  });

  test("non-text article content is rejected before create", async () => {
    const response = res();
    await cms.createContent(req({ title: "Article", slug: "article", body: {} }), response);
    expect(response.status).toHaveBeenCalledWith(400);
    expect(models.CMSContent.create).not.toHaveBeenCalled();
  });

  test("media registration writes only real columns, preserves response aliases", async () => {
    await cms.uploadMedia(req({ url: "https://example.test/image.jpg", filename: "image.jpg", size: 100, alt: "Vehicle" }), res());
    const payload = models.CMSMedia.create.mock.calls[0][0];
    const mapped = Object.fromEntries(Object.entries(payload).map(([key, value]) => [mapKeyOut("cms_media", key), value]));
    expect(mapped).toMatchObject({ media_code: expect.stringMatching(/^media_/), file_name: "image.jpg", file_size: 100, alt_text: "Vehicle" });
    expect(mapped).not.toHaveProperty("metadata");
    expect(mapped).not.toHaveProperty("uploaded_by");
    expect(mapRowIn("cms_media", { ...mapped })).toMatchObject({ filename: "image.jpg", size: 100, alt: "Vehicle" });
  });

  test("media refuses unsupported custom metadata rather than silently discarding it", async () => {
    const response = res();
    await cms.uploadMedia(req({ url: "https://example.test/image.jpg", metadata: { custom: true } }), response);
    expect(response.status).toHaveBeenCalledWith(400);
    expect(models.CMSMedia.create).not.toHaveBeenCalled();
  });

  test("media partial update maps supported fields only", async () => {
    models.CMSMedia.findByIdAndUpdate.mockResolvedValue({ id: "media" });
    await cms.updateMedia(req({ alt: "Updated" }), res());
    expect(models.CMSMedia.findByIdAndUpdate).toHaveBeenCalledWith("media", { $set: { alt: "Updated" } });
  });
});
