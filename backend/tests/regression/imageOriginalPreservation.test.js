import { jest } from "@jest/globals";

// Vehicle photographs are evidence: the uploaded original must be stored as received, and every size must be a derived delivery URL.
const uploads = [];
const urlMock = jest.fn((publicId, o = {}) => `https://res.test/${o.type || "upload"}/${o.transformation ? JSON.stringify(o.transformation) : "orig"}/${publicId}`);
jest.unstable_mockModule("cloudinary", () => ({
  v2: {
    config: jest.fn(),
    url: urlMock,
    uploader: {
      upload_stream: (options, cb) => ({
        end: () => { uploads.push(options); cb(null, { public_id: "kayard/cars/abc", secure_url: "https://res.test/upload/orig/kayard/cars/abc", width: 4032, height: 3024, bytes: 3_400_000, format: "jpg", resource_type: "image" }); },
      }),
    },
  },
}));
jest.unstable_mockModule("../../services/sqlUploadStore.js", () => ({ createUploadRecord: jest.fn(() => ({ id: "u1" })), deleteUploadRecord: jest.fn() }));

const { uploadImage } = await import("../../config/cloudinary.js");
const file = { buffer: Buffer.from("x"), originalname: "a.jpg", mimetype: "image/jpeg", size: 1 };

describe("vehicle photo upload preserves the original", () => {
  beforeEach(() => { uploads.length = 0; });

  it("sends no incoming transformation, quality or format conversion by default (original stored as received)", async () => {
    await uploadImage(file, "kayard/cars", { generateVariants: true });
    const o = uploads[0];
    expect(o.transformation).toBeUndefined();
    expect(o.quality).toBeUndefined();
    expect(o.fetch_format).toBeUndefined();
    expect(o.progressive).toBeUndefined();
  });

  it("returns a derived full-size delivery url (<=1400x900), the untouched original url, and original dimensions", async () => {
    const r = await uploadImage(file, "kayard/cars", { generateVariants: true });
    expect(r.url).toContain("1400");
    expect(r.url).toContain("limit");
    expect(r.url).not.toBe(r.original_url);
    expect(r.original_url).toBe("https://res.test/upload/orig/kayard/cars/abc");
    expect(r.width).toBe(4032);
    expect(r.height).toBe(3024);
  });

  it("derives card/thumb/mobile/tablet/desktop renditions from the same asset instead of recompressing it", async () => {
    const r = await uploadImage(file, "kayard/cars");
    for (const k of ["card", "thumb", "mobile", "tablet", "desktop"]) expect(r[k]).toContain("kayard/cars/abc");
  });

  it("keeps private uploads behind signed delivery and never exposes an unsigned original url", async () => {
    const r = await uploadImage(file, "kayard/cars", { visibility: "private" });
    expect(r.original_url).toBeUndefined();
    expect(uploads[0].type).toBe("authenticated");
    const calls = urlMock.mock.calls.filter(([, o]) => o.type === "authenticated");
    expect(calls.length).toBeGreaterThan(0);
    calls.forEach(([, o]) => expect(o.sign_url).toBe(true));
  });

  it("only recompresses the stored asset when a caller explicitly opts out of preserveOriginal", async () => {
    await uploadImage(file, "kayard/cars", { preserveOriginal: false });
    expect(uploads[0].transformation).toBeDefined();
    expect(uploads[0].quality).toBe("auto:good");
  });
});
