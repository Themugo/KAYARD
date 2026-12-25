/**
 * Responsive delivery helpers for vehicle photographs.
 *
 * The stored `url` of a listing photo is the full-size asset. Cloudinary can derive smaller renditions of the SAME asset on demand
 * (c_limit never upscales), so a card on a phone can ask for ~1.5x its CSS width instead of downloading the full image or a
 * 600px crop that looks soft on a 3x screen. Only Cloudinary upload URLs are rewritten (any existing transformation segments are replaced, so widths never accumulate and a
 * 600x400 card crop is not upscaled); any other URL (local /uploads path, other CDN) is returned untouched, so nothing is ever guessed.
 * Originals are never modified: this only builds read-only delivery URLs.
 */

export interface VehicleImageRecord { url: string; card?: string; thumb?: string }

const CLOUDINARY_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/;
/** One transformation segment such as `c_limit,w_1400,h_900`, `q_auto:good`, `f_auto` or `fl_progressive`. */
const TRANSFORM_SEGMENT = /^[a-z]{1,3}_[^/]*$/;

/** Splits an upload URL into its prefix and the asset path (version + public id), dropping any leading transformation segments. */
function parseUpload(url: string): { prefix: string; asset: string } | null {
  const m = CLOUDINARY_UPLOAD.exec(url);
  if (!m) return null;
  const parts = m[2].split('/');
  let i = 0;
  while (i < parts.length - 1 && !/^v\d+$/.test(parts[i]) && TRANSFORM_SEGMENT.test(parts[i])) i += 1;
  const asset = parts.slice(i).join('/');
  return asset ? { prefix: m[1], asset } : null;
}

/** Widths offered in srcset; chosen to bracket 1x-3x of the card sizes used on 360-1440px layouts. */
export const VEHICLE_IMAGE_WIDTHS = [320, 480, 640, 800, 1000, 1280] as const;

export const isResizableVehicleUrl = (url: string): boolean => parseUpload(url) !== null;

/** Delivery URL for `url` limited to `width` CSS-independent pixels. Quality stays at auto:good (no extra sharpening, filters or recolouring). */
export function vehicleImageAtWidth(url: string, width: number): string {
  const parsed = parseUpload(url);
  if (!parsed) return url;
  return `${parsed.prefix}c_limit,w_${Math.round(width)},q_auto:good,f_auto/${parsed.asset}`;
}

/** srcset for a resizable URL, or undefined when the URL cannot be resized (the plain src is used then). */
export function vehicleImageSrcSet(url: string, widths: readonly number[] = VEHICLE_IMAGE_WIDTHS): string | undefined {
  if (!isResizableVehicleUrl(url)) return undefined;
  return widths.map((w) => `${vehicleImageAtWidth(url, w)} ${w}w`).join(', ');
}

/**
 * Pixel width a card photo needs: CSS width x device pixel ratio, rounded up to the next offered width.
 * Used to pick the single src for browsers without srcset support and to verify sizing in tests.
 */
export function neededVehicleImageWidth(cssWidth: number, dpr = 1, widths: readonly number[] = VEHICLE_IMAGE_WIDTHS): number {
  const px = Math.ceil(cssWidth * Math.max(1, dpr));
  return widths.find((w) => w >= px) ?? widths[widths.length - 1];
}

/** Aspect-ratio window in which `object-fit: cover` loses little of the vehicle in a 4:3 stage (4:3 = 1.33, 3:2 = 1.5, 16:9 = 1.78). Outside it the whole photo is shown. */
export const COVER_MIN_RATIO = 1.15;
export const COVER_MAX_RATIO = 1.8;

export type VehicleImageFit = 'cover' | 'contain';

/** Chooses cover (clean edge-to-edge photo) for ordinary landscape photos and contain (nothing cropped) for portrait / panoramic ones. */
export function fitForImage(naturalWidth: number, naturalHeight: number): VehicleImageFit {
  if (!naturalWidth || !naturalHeight) return 'cover';
  const ratio = naturalWidth / naturalHeight;
  return ratio >= COVER_MIN_RATIO && ratio <= COVER_MAX_RATIO ? 'cover' : 'contain';
}

/** Photos from the API as records (full / card / thumb), keeping order and dropping anything that is not an https URL. */
export function toImageRecords(urls: readonly string[] | undefined, cards?: readonly (string | undefined)[], thumbs?: readonly (string | undefined)[]): VehicleImageRecord[] {
  const seen = new Set<string>();
  return (urls || []).map((url, i) => ({ url, card: cards?.[i], thumb: thumbs?.[i] })).filter((r) => {
    if (typeof r.url !== 'string' || !/^https:\/\//i.test(r.url)) return false;
    const parsed = parseUpload(r.url);
    const key = parsed ? parsed.prefix + parsed.asset : r.url;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Canonical `{ src, srcSet }` for a listing photo (replaces the two diverging copies that lived in utils/helpers.js and helpers.ts).
 * src is a mid-size rendition for browsers without srcset; non-resizable URLs are returned as they are.
 */
export function vehicleImageSourceSet(url: string | undefined | null): { src: string; srcSet?: string } | null {
  if (!url) return null;
  const srcSet = vehicleImageSrcSet(url);
  return srcSet ? { src: vehicleImageAtWidth(url, 800), srcSet } : { src: url };
}
