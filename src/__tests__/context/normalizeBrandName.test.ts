import { describe, it, expect } from 'vitest';
import { normalizeBrandName } from '../../context/BrandingContext';

describe('normalizeBrandName (DA-05)', () => {
  it.each(['KAYARD', 'KAYAD', 'KAYARD KE', 'KAYARD.KE', 'KAYARD ', ' kayard ', 'Kayard  Ke', 'kayard ke'])('maps %j to the approved name', (v) => {
    expect(normalizeBrandName(v)).toBe('KAYARD.KE');
  });
  it.each(['Kayard Motors Ltd', 'KAYARD-IR-1234', 'kayard.co.ke', 'Eric Kamau Motors', ''])('leaves %j untouched', (v) => {
    expect(normalizeBrandName(v)).toBe(v);
  });
  it('passes null and undefined through', () => {
    expect(normalizeBrandName(null)).toBeNull();
    expect(normalizeBrandName(undefined)).toBeUndefined();
  });
});
