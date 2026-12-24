import { afterEach, describe, expect, it, vi } from 'vitest';
import { isListingPhotoCandidate, prepareListingPhoto, prepareListingPhotos } from '../../utils/listingPhotos';

const LIMIT = 10 * 1024 * 1024;
const file = (name: string, type: string, size: number) => new File([new Uint8Array(size)], name, { type, lastModified: 123 });

function nativeDecoder(width = 4000, height = 6000, sizes = [300_000]) {
  const close = vi.fn();
  const bitmap = { width, height, close };
  const decode = vi.fn(async () => bitmap);
  vi.stubGlobal('createImageBitmap', decode);
  const draw = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: draw, fillRect: vi.fn() } as any);
  const encoded: Array<{ width: number; height: number; quality?: number }> = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, cb, type, quality) {
    encoded.push({ width: this.width, height: this.height, quality });
    cb(new Blob([new Uint8Array(sizes.shift() ?? 100_000)], { type }));
  });
  return { close, decode, draw, encoded };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('listing photo preparation', () => {
  it('keeps valid 6 MiB and exactly 10 MiB original photos untouched', async () => {
    const a = file('a.jpg', 'image/jpeg', 6 * 1024 * 1024);
    const b = file('b.png', 'image/png', LIMIT);
    expect(await prepareListingPhotos([a, b], LIMIT)).toEqual([a, b]);
  });

  it('automatically prepares all oversize originals, retains poster/order and aspect ratio, caches retry bytes', async () => {
    const { close, decode, encoded, draw } = nativeDecoder();
    const poster = file('portrait.png', 'image/png', LIMIT + 1);
    const small = file('side.jpg', 'image/jpeg', 1000);
    const rear = file('rear.webp', 'image/webp', LIMIT + 100);
    const result = await prepareListingPhotos([poster, small, rear], LIMIT);
    expect(result.map(f => f.name)).toEqual(['portrait.jpg', 'side.jpg', 'rear.jpg']);
    expect(result.every(f => f.size <= LIMIT)).toBe(true);
    expect(result[1]).toBe(small);
    expect(result[0].type).toBe('image/jpeg');
    expect(encoded[0]).toMatchObject({ width: 1707, height: 2560, quality: 0.9 });
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 0, 1707, 2560);
    expect(close).toHaveBeenCalledTimes(2);
    expect(await prepareListingPhoto(poster, LIMIT)).toBe(result[0]);
    expect(decode).toHaveBeenCalledTimes(2);
  });

  it('reduces quality only as needed and handles native phone formats', async () => {
    const { encoded } = nativeDecoder(5000, 3000, [LIMIT + 1, LIMIT + 1, LIMIT - 1]);
    const heic = file('phone.heic', 'image/heic', 1000);
    expect(isListingPhotoCandidate(heic)).toBe(true);
    const result = await prepareListingPhoto(heic, LIMIT);
    expect(result.name).toBe('phone.jpg');
    expect(result.size).toBe(LIMIT - 1);
    expect(encoded.map(x => x.quality)).toEqual([0.9, 0.8, 0.7]);
  });

  it('rejects documents rather than silently dropping files', async () => {
    const input = file('bad.pdf', 'application/pdf', 1000);
    expect(isListingPhotoCandidate(input)).toBe(false);
    await expect(prepareListingPhotos([file('front.jpg', 'image/jpeg', 1000), input], LIMIT)).rejects.toThrow('bad.pdf');
  });

  it('surfaces failed encoding with a named error rather than sending an unsafe original', async () => {
    nativeDecoder();
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(cb => cb(null));
    const input = file('broken.jpg', 'image/jpeg', LIMIT + 1);
    await expect(prepareListingPhoto(input, LIMIT)).rejects.toThrow(/broken.jpg.*could not prepare/);
  });
});
