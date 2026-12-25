import { describe, it, expect } from 'vitest';
import {
  vehicleImageAtWidth, vehicleImageSrcSet, vehicleImageSourceSet, neededVehicleImageWidth, fitForImage, isResizableVehicleUrl, toImageRecords, VEHICLE_IMAGE_WIDTHS,
} from '../../utils/vehicleImageSources';
import { getCloudinarySrcSet } from '../../utils/helpers';

const PLAIN = 'https://res.cloudinary.com/demo/image/upload/v1700000000/kayard/cars/abc.jpg';
const FULL = 'https://res.cloudinary.com/demo/image/upload/c_limit,w_1400,h_900/q_auto:good/f_auto/fl_progressive/v1700000000/kayard/cars/abc.jpg';
const CARD = 'https://res.cloudinary.com/demo/image/upload/c_fill,g_auto,h_400,w_600/q_auto:good/f_auto/v1700000000/kayard/cars/abc.jpg';

describe('vehicle image delivery URLs', () => {
  it('derives width-limited renditions of the same asset and never upscales (c_limit)', () => {
    expect(vehicleImageAtWidth(PLAIN, 640)).toBe('https://res.cloudinary.com/demo/image/upload/c_limit,w_640,q_auto:good,f_auto/v1700000000/kayard/cars/abc.jpg');
  });
  it('replaces existing transformation segments instead of stacking them (full and card derivatives)', () => {
    const expected = 'https://res.cloudinary.com/demo/image/upload/c_limit,w_800,q_auto:good,f_auto/v1700000000/kayard/cars/abc.jpg';
    expect(vehicleImageAtWidth(FULL, 800)).toBe(expected);
    expect(vehicleImageAtWidth(CARD, 800)).toBe(expected);
  });
  it('uses auto:good quality, never the eco tier, and adds no filter, blur, sharpening or colour effect', () => {
    const set = vehicleImageSrcSet(PLAIN)!;
    expect(set).not.toMatch(/eco|low|e_|blur|sharpen|saturation|contrast|brightness/i);
    expect(set).toMatch(/q_auto:good/);
  });
  it('builds a srcset whose descriptors match the real widths (320..1280), in ascending order', () => {
    const entries = vehicleImageSrcSet(PLAIN)!.split(', ').map((e) => e.split(' '));
    expect(entries.map((e) => e[1])).toEqual(VEHICLE_IMAGE_WIDTHS.map((w) => `${w}w`));
    entries.forEach(([url, d]) => expect(url).toContain(`w_${parseInt(d, 10)},`));
  });
  it('leaves non-Cloudinary URLs untouched', () => {
    for (const u of ['/uploads/cars/a.jpg', 'https://cdn.example.com/a.jpg', 'https://res.cloudinary.com/demo/raw/upload/v1/x.pdf']) {
      expect(isResizableVehicleUrl(u)).toBe(false);
      expect(vehicleImageAtWidth(u, 640)).toBe(u);
      expect(vehicleImageSrcSet(u)).toBeUndefined();
      expect(vehicleImageSourceSet(u)).toEqual({ src: u });
    }
    expect(vehicleImageSourceSet(undefined)).toBeNull();
  });
  it('getCloudinarySrcSet (used at runtime by cards) is the same canonical implementation', () => {
    expect(getCloudinarySrcSet(PLAIN)).toEqual(vehicleImageSourceSet(PLAIN));
    expect(getCloudinarySrcSet(PLAIN)!.srcSet).not.toMatch(/eco/);
  });
  it('picks a width that covers CSS width x device pixel ratio', () => {
    expect(neededVehicleImageWidth(150, 3)).toBe(480);   // 450px needed on a 3x phone card
    expect(neededVehicleImageWidth(341, 2)).toBe(800);   // 682px
    expect(neededVehicleImageWidth(300, 1)).toBe(320);
    expect(neededVehicleImageWidth(900, 2)).toBe(1280);  // capped at the largest rendition
  });
});

describe('fit selection', () => {
  it.each([[1200, 900, 'cover'], [1400, 933, 'cover'], [1280, 720, 'cover'], [2000, 800, 'contain'], [900, 1200, 'contain'], [0, 0, 'cover']])('%ix%i -> %s', (w, h, fit) => {
    expect(fitForImage(w, h)).toBe(fit);
  });
});

describe('image records', () => {
  it('keeps order and drops non-https entries', () => {
    const r = toImageRecords(['https://a/1.jpg', 'http://a/2.jpg', 'https://a/3.jpg'], ['c1', 'c2', 'c3'], ['t1', 't2', 't3']);
    expect(r.map((x) => x.url)).toEqual(['https://a/1.jpg', 'https://a/3.jpg']);
    expect(r[1].thumb).toBe('t3');
  });
});

 describe('duplicate photo records', () => {
  it('counts transformed renditions of the same asset once and preserves aligned metadata', () => {
    const other = 'https://cdn.example.com/other.jpg';
    const records = toImageRecords([FULL, CARD, PLAIN, other, other], ['first','second','third','fourth','fifth']);
    expect(records.map(r => r.url)).toEqual([FULL, other]);
    expect(records.map(r => r.card)).toEqual(['first','fourth']);
  });
});
