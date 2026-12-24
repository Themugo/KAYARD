/**
 * Prepare marketplace listing photos on the user's device, BEFORE multipart
 * upload. Keep supported originals that already fit the server limit intact.
 * Oversize photos and browser-decodable phone formats become high-quality JPEGs.
 * The server still enforces its original file-size, count, MIME and magic-byte
 * checks. Never crop, stretch, filter or modify the user's local original.
 */
const DIRECT_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const CONVERT_TYPES = ['image/heic', 'image/heif', 'image/avif'];
const EXTENSIONS = /\.(?:jpe?g|png|webp|heic|heif|avif)$/i;

export const LISTING_PHOTO_ACCEPT = [...DIRECT_TYPES, ...CONVERT_TYPES, '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif', '.avif'].join(',');
export const LISTING_PHOTO_FORMATS = 'JPG, PNG, WebP or supported HEIC/HEIF/AVIF';

export function isListingPhotoCandidate(file: File): boolean {
  return DIRECT_TYPES.includes(file.type) || CONVERT_TYPES.includes(file.type) ||
    ((!file.type || file.type === 'application/octet-stream') && EXTENSIONS.test(file.name));
}

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: File): Promise<Decoded> {
  // Native decoding respects EXIF orientation. Fall back to the browser's
  // image element for formats/implementations not handled by ImageBitmap.
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch { /* older browser or native format: try the image element */ }
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Image decoding timed out')), 30_000);
      image.onload = () => { clearTimeout(timer); resolve(); };
      image.onerror = () => { clearTimeout(timer); reject(new Error('Image could not be decoded')); };
      image.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, release: () => { image.src = ''; URL.revokeObjectURL(url); } };
  } catch (error) {
    image.src = ''; URL.revokeObjectURL(url); throw error;
  }
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob && blob.type === 'image/jpeg' && blob.size > 0) resolve(blob);
    else reject(new Error('JPEG encoding failed'));
  }, 'image/jpeg', quality));
}

const prepared = new WeakMap<File, Map<number, Promise<File>>>();

async function resize(file: File, maxBytes: number): Promise<File> {
  const decoded = await decode(file);
  const canvas = document.createElement('canvas');
  try {
    if (!decoded.width || !decoded.height) throw new Error('Invalid image dimensions');
    let scale = Math.min(1, 2560 / Math.max(decoded.width, decoded.height));
    // A 2560px long edge retains useful vehicle detail and limits canvas
    // memory. Try high quality first; reduce only when necessary.
    for (let attempt = 0; attempt < 6; attempt++) {
      canvas.width = Math.max(1, Math.round(decoded.width * scale));
      canvas.height = Math.max(1, Math.round(decoded.height * scale));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Image processing unavailable');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.9, 0.8, 0.7]) {
        const blob = await encodeJpeg(canvas, quality);
        if (blob.size <= maxBytes) {
          const stem = file.name.replace(/\.[^.]+$/, '') || 'vehicle-photo';
          return new File([blob], `${stem}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
        }
      }
      scale *= 0.75;
    }
    throw new Error('Could not resize within upload limit');
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    decoded.release();
  }
}

export async function prepareListingPhoto(file: File, maxBytes: number): Promise<File> {
  if (!isListingPhotoCandidate(file) || file.size === 0) {
    throw new Error(`${file.name}: choose a valid ${LISTING_PHOTO_FORMATS} vehicle photo.`);
  }
  if (DIRECT_TYPES.includes(file.type) && file.size <= maxBytes) return file;
  let cache = prepared.get(file);
  if (!cache) { cache = new Map(); prepared.set(file, cache); }
  let pending = cache.get(maxBytes);
  if (!pending) {
    // Reuse encoded bytes for a retry, preserving the existing listing
    // idempotency contract (same file hashes for the same submission).
    pending = resize(file, maxBytes).catch(() => {
      cache!.delete(maxBytes);
      throw new Error(`${file.name}: your device could not prepare this photo. Try a JPG, PNG or WebP copy, or free some device memory and retry. Your other photos and listing details are kept.`);
    });
    cache.set(maxBytes, pending);
  }
  return pending;
}

/** Sequential processing: multiple large phone photos must not decode at once
 * on a low-memory mobile device. No skipped files or reordered poster.
 */
export async function prepareListingPhotos(files: readonly File[], maxBytes: number): Promise<File[]> {
  const result: File[] = [];
  for (const file of files) result.push(await prepareListingPhoto(file, maxBytes));
  return result;
}
