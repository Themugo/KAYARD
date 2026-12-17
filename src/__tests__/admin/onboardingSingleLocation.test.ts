import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');
describe('onboarding policy has one control location', () => {
  it('only Settings mounts the editor; the Command Centre tab points to it', () => {
    const mounts = ['src/features/AdminView.tsx', 'src/pages/admin/AdminSettings.jsx'].map((f) => [f, /<AdminSettingsOnboarding\s*\/>/.test(read(f))]);
    expect(mounts).toEqual([['src/features/AdminView.tsx', false], ['src/pages/admin/AdminSettings.jsx', true]]);
    expect(read('src/features/AdminView.tsx')).toContain('/admin/settings?tab=onboarding');
  });
  it('the Settings page opens the requested tab from ?tab= (and ignores unknown values)', () => {
    const src = read('src/pages/admin/AdminSettings.jsx');
    expect(src).toMatch(/URLSearchParams\(window\.location\.search\)\.get\('tab'\)/);
    expect(src).toContain("includes(t) ? t : 'general'");
  });
  it('the backend keeps a single store and owner-only writes', () => {
    const routes = read('backend/routes/adminRoutes.js');
    expect(routes).toMatch(/router\.put\(\s*"\/settings\/onboarding",\s*adminOrSuper,\s*ownerOnly/);
    expect(read('backend/services/onboardingPolicy.service.js')).toContain('export const ONBOARDING_POLICY_KEY = "onboarding_policy"');
  });
});
