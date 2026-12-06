import { describe, expect, it } from 'vitest';
import { navLocationFor } from '../../utils/navLocation';

describe('personal dashboard sections', () => {
  // Every section DashboardHub can select calls onNavigate(`dashboard:${section}`); each must stay inside the unified dashboard.
  const sections = ['overview', 'activity', 'my-vehicles', 'create-listing', 'buying', 'messages', 'seller-enquiries', 'auctions', 'deals', 'performance', 'account', 'trust', 'help'];
  it.each(sections)('dashboard:%s resolves to the dashboard with its section preserved', (section) => {
    const loc = navLocationFor(`dashboard:${section}`, 'https://kayard.co.ke/');
    expect(loc.nav).toBe('dashboard');
    expect(loc.href).toContain(`section=${section}`);
  });
});

describe('canonical navigation URL', () => {
  it('uses Marketplace as the clean root landing page', () => {
    expect(navLocationFor('marketplace', 'https://kayard.co.ke/?nav=auctions&auctionTab=scheduled').href).toBe('/');
  });

  it('preserves intentional auction deep links and their selected tab', () => {
    expect(navLocationFor('auctions', 'https://kayard.co.ke/?auctionTab=scheduled').href).toBe('/?auctionTab=scheduled&nav=auctions');
  });

  it('removes a stale auction tab when navigating to another surface', () => {
    expect(navLocationFor('support', 'https://kayard.co.ke/?nav=auctions&auctionTab=saved').href).toBe('/?nav=support');
  });

  it('canonicalizes legacy aliases without losing unrelated context', () => {
    expect(navLocationFor('home', 'https://kayard.co.ke/?vehicleId=car-1&nav=discovery').href).toBe('/?vehicleId=car-1');
  });
  it('normalizes legacy escrow sub-navigation to the public information page', () => {
    const escrowHref = navLocationFor('escrow:deals', 'https://kayard.co.ke/?nav=escrow:deals&escrowId=e1').href;
    // Parameter order is not part of the contract; the set of parameters is.
    expect(Object.fromEntries(new URL(escrowHref, 'https://kayard.co.ke').searchParams)).toEqual({ nav: 'dashboard', section: 'deals', escrowId: 'e1' });
    expect(navLocationFor('escrow:operations', 'https://kayard.co.ke/?nav=escrow:operations').href).toBe('/?nav=escrow');
  });

  it('keeps the mobile Account tab inside DashboardHub and selects the account section', () => {
    const result = navLocationFor('dashboard:account', 'https://kayard.co.ke/?nav=marketplace&auctionTab=saved');
    expect(result.nav).toBe('dashboard');
    expect(result.href).toBe('/?nav=dashboard&section=account');
  });


  it('keeps the personal activity timeline inside the unified dashboard URL', () => {
    const result = navLocationFor('dashboard:activity', 'https://kayard.co.ke/?nav=dashboard&section=overview');
    expect(result.nav).toBe('dashboard');
    expect(result.href).toBe('/?nav=dashboard&section=activity');
  });

  it('keeps every personal account section in the same dashboard URL', () => {
    expect(navLocationFor('dashboard:create-listing', 'https://kayard.co.ke/?nav=marketplace').href).toBe('/?nav=dashboard&section=create-listing');
    expect(navLocationFor('dashboard:trust', 'https://kayard.co.ke/?nav=dashboard').href).toBe('/?nav=dashboard&section=trust');
    expect(navLocationFor('dashboard:help', 'https://kayard.co.ke/?nav=dashboard').href).toBe('/?nav=dashboard&section=help');
  });

  it('normalizes legacy buyer and seller dashboard routes into the one personal dashboard', () => {
    expect(navLocationFor('buyer-platform', 'https://kayard.co.ke/?nav=buyer-platform').href).toBe('/?nav=dashboard&section=buying');
    expect(navLocationFor('seller-platform', 'https://kayard.co.ke/?nav=seller-platform').href).toBe('/?nav=dashboard&section=my-vehicles');
    expect(navLocationFor('seller-dashboard', 'https://kayard.co.ke/?nav=seller-dashboard').href).toBe('/?nav=dashboard&section=my-vehicles');
    expect(navLocationFor('sell', 'https://kayard.co.ke/?nav=sell').href).toBe('/?nav=dashboard&section=create-listing');
  });

  it('keeps dashboard section deep links inside the unified account shell', () => {
    const result = navLocationFor('dashboard:my-vehicles', 'https://kayard.co.ke/?nav=dashboard&section=overview');
    expect(result.nav).toBe('dashboard');
    expect(result.href).toBe('/?nav=dashboard&section=my-vehicles');
  });


  it('keeps the dealer workspace section when navigating to the dealer workspace, and drops it elsewhere', () => {
    expect(navLocationFor('dealer-dashboard', 'https://kayard.co.ke/?nav=dealer-dashboard&section=settings').href).toBe('/?nav=dealer-dashboard&section=settings');
    expect(navLocationFor('marketplace', 'https://kayard.co.ke/?nav=dealer-dashboard&section=settings').href).toBe('/');
    expect(navLocationFor('chat', 'https://kayard.co.ke/?nav=dashboard&section=buying').href).toBe('/?nav=chat');
  });
});
