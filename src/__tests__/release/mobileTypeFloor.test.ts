import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const css = fs.readFileSync(path.resolve(__dirname, '../../styles/mobile-type-floor.css'), 'utf8');
const main = fs.readFileSync(path.resolve(__dirname, '../../main.tsx'), 'utf8');

describe('phone type floor', () => {
  it('is loaded by the app, after index.css so it wins', () => {
    expect(main.indexOf("./styles/mobile-type-floor.css")).toBeGreaterThan(main.indexOf("./index.css"));
  });
  it('applies on phones only, never on desktop', () => {
    expect(css).toMatch(/@media \(max-width: 767px\)/);
    expect(css.trim().endsWith('}')).toBe(true);
  });
  it('sets no font size below 13px and keeps form controls at 16px', () => {
    const sizes = [...css.matchAll(/font-size:\s*([\d.]+)(rem|px)/g)].map((m) => (m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1])));
    expect(sizes.length).toBeGreaterThan(20);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(13);
    expect(css).toMatch(/select, textarea \{ font-size: 1rem !important; \}/);
  });
  it('gives tap targets at least 44px', () => { expect(css).toMatch(/button, \[role="button"\][^}]*min-height: 44px/); });
});
