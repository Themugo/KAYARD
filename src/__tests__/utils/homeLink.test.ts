import { describe, expect, it } from 'vitest';
import { resolveHomeLink } from '../../utils/homeLink';

describe('hero call-to-action link resolution', () => {
  it('opens known public destinations and personal dashboard sections', () => {
    expect(resolveHomeLink('discovery')).toEqual({ kind: 'nav', nav: 'discovery' });
    expect(resolveHomeLink(' inspections ')).toEqual({ kind: 'nav', nav: 'inspections' });
    expect(resolveHomeLink('dashboard:create-listing')).toEqual({ kind: 'nav', nav: 'dashboard:create-listing' });
  });
  it('opens internal paths and https addresses', () => {
    expect(resolveHomeLink('/about')).toEqual({ kind: 'path', path: '/about' });
    expect(resolveHomeLink('/?nav=discovery')).toEqual({ kind: 'path', path: '/?nav=discovery' });
    expect(resolveHomeLink('https://example.test/offer')).toEqual({ kind: 'external', url: 'https://example.test/offer' });
  });
  it('rejects everything that used to produce a blank page or a security risk', () => {
    for (const bad of ['nonsense', 'dashboard:no-such-section', 'admin', 'escrow-operations', '//evil.test', 'javascript:alert(1)', 'http://plain.test', '/admin/users', '', '   ', undefined, null, 42]) {
      expect(resolveHomeLink(bad)).toEqual({ kind: 'none' });
    }
  });
});
