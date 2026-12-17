import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ADMIN_ROUTE_COMPONENTS } from '../../components/admin/AdminRouteSurface';
import { PUBLIC_PLATFORM_GROUPS, allEntries, searchGroups } from '../../config/publicPlatformRegistry';
import { ADMIN_ROLE_ONLY } from '../../utils/permissions';
import PublicPlatformManagement from '../../pages/admin/PublicPlatformManagement';

describe('Public Platform Management registry', () => {
  it('has the twelve required groups in order', () => {
    expect(PUBLIC_PLATFORM_GROUPS.map((g) => g.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
  it('has unique entry ids and every admin destination is a real registered route (or the homepage)', () => {
    const ids = allEntries().map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of allEntries()) if (e.path && e.path !== '/' && e.path !== '/admin') expect(ADMIN_ROUTE_COMPONENTS[e.path.split('?')[0]], `${e.id} -> ${e.path}`).toBeTruthy();
  });
  it('never claims a code-only item has an admin screen, and explains every inert control', () => {
    for (const e of allEntries()) {
      if (e.status === 'code-only') expect(e.path, e.id).toBeNull();
      if (e.status === 'inert') expect(e.note || e.consumer, e.id).toBeTruthy();
    }
  });
  it('lists no secrets or provider credentials as manageable', () => {
    const text = JSON.stringify(PUBLIC_PLATFORM_GROUPS).toLowerCase();
    for (const bad of ['daraja', 'consumer_secret', 'api key', 'password', 'service' + '_role']) expect(text.includes(bad), bad).toBe(false);
  });
  it('is admin/superadmin only', () => {
    expect(ADMIN_ROLE_ONLY.has('/admin/public-platform')).toBe(true);
  });
  it('search narrows groups and reports no match', () => {
    expect(searchGroups('footer').length).toBeGreaterThan(0);
    expect(searchGroups('zzzz-no-such-thing')).toEqual([]);
  });
});

describe('Public Platform Management page', () => {
  it('renders health counts and filters by search', () => {
    render(<MemoryRouter><PublicPlatformManagement /></MemoryRouter>);
    expect(screen.getByTestId('ppm-health')).toBeTruthy();
    expect(screen.getByTestId('ppm-group-navigation')).toBeTruthy();
    fireEvent.change(screen.getByTestId('ppm-search'), { target: { value: 'logo' } });
    expect(screen.getByTestId('ppm-entry-branding')).toBeTruthy();
    expect(screen.queryByTestId('ppm-group-seo')).toBeNull();
    fireEvent.change(screen.getByTestId('ppm-search'), { target: { value: 'zzzz' } });
    expect(screen.getByRole('status').textContent).toMatch(/No section matches/);
  });
  it('links to the canonical screen instead of duplicating controls', () => {
    render(<MemoryRouter><PublicPlatformManagement /></MemoryRouter>);
    const link = screen.getByTestId('ppm-entry-featured').querySelector('a');
    expect(link?.getAttribute('href')).toBe('/admin/featured-vehicles');
  });
});
