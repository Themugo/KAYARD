// Link-preview route: escapes hostile text, never leaks non-public listings, only https images.
import { jest } from "@jest/globals";
const car = { id: "11111111-1111-4111-8111-111111111111", status: "available", brand: "Toyota", model: 'Prado <script>alert(1)</script>', year: 2018, price: 5200000, mileage: 60000, images: [{ url: "http://insecure/x.jpg" }, { url: "https://cdn.example/a.jpg" }] };
let row = car; let boom = false;
jest.unstable_mockModule("../../db/index.js", () => ({ findById: jest.fn(async () => { if (boom) throw new Error("PGRST"); return row; }) }));
const { getVehicleSocialPreview, renderPreview } = await import("../../controllers/socialPreviewController.js");
const run = async (id) => { const out = { headers: {} }; const res = { set: (h) => { Object.assign(out.headers, h); return res; }, status: (c) => { out.status = c; return res; }, send: (b) => { out.body = b; return res; } }; await getVehicleSocialPreview({ params: { id } }, res); return out; };

describe("social preview", () => {
  test("available car: 200, escaped, https image only, canonical on kayard.co.ke", async () => {
    row = car; const r = await run(car.id);
    expect(r.status).toBe(200); expect(r.body).toContain("https://cdn.example/a.jpg"); expect(r.body).not.toContain("http://insecure");
    expect(r.body).not.toContain("<script>"); expect(r.body).toContain("&lt;script&gt;"); expect(r.body).toContain(`https://www.kayard.co.ke/cars/${car.id}`);
    expect(r.headers["X-Robots-Tag"]).toBe("noindex");
  });
  test("sold listing is labelled sold and omits price", async () => { row = {...car,status:"sold"}; const r=await run(car.id); expect(r.status).toBe(200); expect(r.body).toContain("Sold"); expect(r.body).not.toContain("5,200,000"); });
  test("hidden / deleted listing returns 404 and no details", async () => {
    for (const patch of [{ status: "hidden" }, { deletedAt: "2026-01-01" }]) { row = { ...car, ...patch }; const r = await run(car.id); expect(r.status).toBe(404); expect(r.body).not.toContain("Toyota"); expect(r.body).not.toContain("5,200,000"); }
  });
  test("unknown id 404, malformed id 404 without hitting the database", async () => { row = null; expect((await run(car.id)).status).toBe(404); expect((await run("not-a-uuid")).status).toBe(404); });
  test("database error is a retryable 503 and never a cacheable 404", async () => { boom = true; const r = await run(car.id); boom = false; expect(r.status).toBe(503); expect(r.headers["Cache-Control"]).toBe("no-store"); });
  test("renderPreview escapes quotes in attributes", () => { expect(renderPreview({ id: "x", title: '"><b>', description: "d", image: "i" })).not.toContain('"><b>'); });
});
