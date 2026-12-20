import { readFileSync } from "node:fs";
import { v2 as cloudinary } from "cloudinary";
import { IMAGE_VARIANTS, QUALITY_PRESETS } from "./imageProcessing.js";
import { createUploadRecord, deleteUploadRecord } from "../services/sqlUploadStore.js";

// =============================
// 🔐 CONFIG
// =============================
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

// =============================
// ⚡ BASE OPTIMIZATION
// =============================
const BASE = [{ fetch_format: "auto" }, { quality: "auto:eco" }, { dpr: "auto" }];

// =============================
// 🎯 TRANSFORMS (ENHANCED)
// =============================
const T = {
  // Original - no transformation
  original: [],

  // Full view - enhanced
  full: [
    { width: 1400, height: 900, crop: "limit" },
    { quality: "auto:good" },
    { fetch_format: "auto" },
    { progressive: "auto" },
  ],

  // Card view - enhanced
  card: [
    { width: 600, height: 400, crop: "fill", gravity: "auto" },
    { quality: "auto:good" },
    { fetch_format: "auto" },
  ],

  // Thumbnail - enhanced
  thumb: [
    { width: 300, height: 200, crop: "fill", gravity: "auto" },
    { quality: "auto:good" },
    { fetch_format: "auto" },
  ],

  // Responsive variants
  mobile: [{ width: 320, crop: "limit" }, { quality: "auto:good" }, { fetch_format: "auto" }],

  tablet: [{ width: 768, crop: "limit" }, { quality: "auto:good" }, { fetch_format: "auto" }],

  desktop: [{ width: 1200, crop: "limit" }, { quality: "auto:good" }, { fetch_format: "auto" }],

  large: [{ width: 1920, crop: "limit" }, { quality: "auto:good" }, { fetch_format: "auto" }],

  // Blur placeholder
  blur: [
    { width: 20, height: 20, crop: "fill" },
    { quality: "auto:low" },
    { effect: "blur:1000" },
    { fetch_format: "auto" },
  ],
};

// =============================
// 📤 UPLOAD IMAGE (ENHANCED)
// =============================
export const uploadImage = async (file, folder = "kayard/cars", options = {}) => {
  try {
    const { generateVariants = true, preserveOriginal = true, compress = true, userId = null, visibility = "public" } = options;

    // 🔥 SUPPORT BOTH MEMORY + DISK
    const uploadOptions = {
      folder,
      resource_type: "image",

      // Generate responsive variants if enabled
      eager: generateVariants ? [T.card, T.thumb, T.mobile, T.tablet, T.desktop] : [T.card, T.thumb],
      eager_async: true,

      invalidate: true,

      type: visibility === "private" ? "authenticated" : "upload",
    };

    // Originals are evidence of the vehicle. With preserveOriginal (the default) the uploaded file is stored as received and every
    // size is a read-only DERIVED delivery URL (never re-compressing a compressed file). Only when a caller explicitly opts out
    // (preserveOriginal: false) is the resize/recompression applied to the stored asset itself.
    if (!preserveOriginal) {
      uploadOptions.transformation = T.full;
      uploadOptions.quality = compress ? "auto:good" : "auto";
      uploadOptions.fetch_format = "auto";
      uploadOptions.progressive = "auto";
    }

    let result;

    // memoryStorage (buffer)
    if (file.buffer) {
      result = await new Promise((resolve, reject) => {
        cloudinary.uploader
          .upload_stream(uploadOptions, (err, res) => {
            if (err) reject(err);
            else resolve(res);
          })
          .end(file.buffer);
      });
    } else {
      // diskStorage (file.path)
      result = await cloudinary.uploader.upload(file.path, uploadOptions);
    }

    const publicId = result.public_id;
    const buffer = file.buffer ? Buffer.from(file.buffer) : file.path ? readFileSync(file.path) : null;
    const storageRecord = createUploadRecord({
      originalName: file.originalname || file.name || "upload",
      mimeType: file.mimetype || result.resource_type || "application/octet-stream",
      size: file.size || result.bytes || (buffer ? buffer.length : null),
      folder,
      provider: "cloudinary",
      storagePath: file.path || null,
      publicId,
      url: result.secure_url,
      thumb: cloudinary.url(publicId, { transformation: T.thumb }),
      content: buffer,
      userId,
      metadata: {
        source: file.buffer ? "memory" : file.path ? "disk" : "unknown",
        resourceType: result.resource_type,
        format: result.format,
        visibility,
      },
    });

    return {
      public_id: publicId,

      // 🔥 ALWAYS KEEP THIS
      // Private resources are uploaded as Cloudinary authenticated assets and
      // must never expose an unsigned public delivery URL. The signed URL is
      // intentionally short-lived at the application boundary.
      url: preserveOriginal
        ? cloudinary.url(publicId, {
            secure: true,
            type: visibility === "private" ? "authenticated" : "upload",
            sign_url: visibility === "private",
            transformation: T.full,
          })
        : visibility === "private"
          ? cloudinary.url(publicId, { secure: true, type: "authenticated", sign_url: true })
          : result.secure_url,

      // Untouched upload (public only; private originals stay behind signed delivery). Kept for audit/restoration, not used for display.
      original_url: preserveOriginal && visibility !== "private" ? result.secure_url : undefined,

      // 🔥 STRUCTURED IMAGES (NEW UI)
      card: cloudinary.url(publicId, {
        secure: true,
        type: visibility === "private" ? "authenticated" : "upload",
        sign_url: visibility === "private",
        transformation: T.card,
      }),
      thumb: cloudinary.url(publicId, {
        secure: true,
        type: visibility === "private" ? "authenticated" : "upload",
        sign_url: visibility === "private",
        transformation: T.thumb,
      }),
      blur: cloudinary.url(publicId, {
        secure: true,
        type: visibility === "private" ? "authenticated" : "upload",
        sign_url: visibility === "private",
        transformation: T.blur,
      }),

      // 🔥 RESPONSIVE VARIANTS (NEW)
      mobile: cloudinary.url(publicId, {
        secure: true,
        type: visibility === "private" ? "authenticated" : "upload",
        sign_url: visibility === "private",
        transformation: T.mobile,
      }),
      tablet: cloudinary.url(publicId, {
        secure: true,
        type: visibility === "private" ? "authenticated" : "upload",
        sign_url: visibility === "private",
        transformation: T.tablet,
      }),
      desktop: cloudinary.url(publicId, {
        secure: true,
        type: visibility === "private" ? "authenticated" : "upload",
        sign_url: visibility === "private",
        transformation: T.desktop,
      }),
      large: cloudinary.url(publicId, {
        secure: true,
        type: visibility === "private" ? "authenticated" : "upload",
        sign_url: visibility === "private",
        transformation: T.large,
      }),

      width: result.width,
      height: result.height,
      format: result.format,
      bytes: result.bytes,
      storageId: storageRecord.id,
      storageProvider: "sql+cloudinary",
    };
  } catch (err) {
    console.error("❌ CLOUDINARY ERROR:", err);
    throw new Error("Upload failed");
  }
};

// =============================
// 📦 MULTIPLE UPLOAD
// =============================

// Upload non-image inspection artifacts such as generated PDF reports.
// Raw assets are kept in authenticated delivery mode so report URLs are never
// exposed as unsigned public objects.
export const uploadRawBuffer = async (buffer, { folder = "kayard/inspection-reports", publicId, format = "pdf" } = {}) => {
  if (!buffer || !Buffer.isBuffer(buffer)) throw new Error("Raw upload requires a Buffer");
  return new Promise((resolve, reject) => {
    cloudinary.uploader.upload_stream({
      folder,
      public_id: publicId,
      resource_type: "raw",
      type: "authenticated",
      format,
      invalidate: true,
    }, (err, result) => {
      if (err) return reject(err);
      resolve({
        public_id: result.public_id,
        url: cloudinary.url(result.public_id, {
          secure: true,
          resource_type: "raw",
          type: "authenticated",
          sign_url: true,
          format,
        }),
        bytes: result.bytes,
        format: result.format || format,
      });
    }).end(buffer);
  });
};

/**
 * All-or-nothing: if any file fails, every file that DID upload is removed from storage before the error is rethrown, so a failed
 * request can never leave orphaned assets that no listing references. (Promise.all alone abandons the successful ones.)
 */
export const uploadMultiple = async (files, folder, options = {}) => {
  const settled = await Promise.allSettled(files.map((file) => uploadImage(file, folder, options)));
  const failed = settled.find((entry) => entry.status === "rejected");
  if (failed) {
    await Promise.all(settled.filter((entry) => entry.status === "fulfilled" && entry.value?.public_id).map((entry) => deleteImage(entry.value.public_id)));
    throw failed.reason;
  }
  return settled.map((entry) => entry.value);
};

// =============================
// ❌ DELETE
// =============================
export const deleteImage = async (publicId) => {
  try {
    if (!publicId) return;
    await cloudinary.uploader.destroy(publicId, {
      invalidate: true,
    });
    deleteUploadRecord(publicId);
  } catch (err) {
    console.error("❌ DELETE ERROR:", err.message);
  }
};

// =============================
// 🧠 UNIVERSAL IMAGE RESOLVER
// =============================
export const resolveImage = (img) => {
  if (!img) return "/placeholder.jpg";

  // 🔥 NEW FORMAT (object)
  if (typeof img === "object") {
    return img.card || img.url || "/placeholder.jpg";
  }

  // 🔥 OLD FORMAT (string)
  if (typeof img === "string") {
    return img;
  }

  return "/placeholder.jpg";
};

export default cloudinary;
