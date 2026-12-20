import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import Navbar from '../../components/Navbar';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'u1', name: 'TestUser', role: 'dealer' },
    isAuth: true,
    isAdmin: false,
    logout: vi.fn(),
  }),
}));
vi.mock('../../context/SocketContext', () => ({
  useSocket: () => ({ connected: true }),
}));
vi.mock('../../context/NotificationContext', () => ({
  useNotifications: () => ({ unreadCount: 3 }),
}));
vi.mock('../../context/BrandingContext', () => ({
  DEFAULT_LOGO_URL: '/branding/kayard-ke-logo.png',
  DEFAULT_LOGO_DARK_URL: '/branding/kayard-ke-logo-dark.png',
  onBrandLogoError: () => {},
  useBranding: () => ({
    branding: { logoType: 'icon', logoText: 'KAYARD' },
    loading: false,
    hydrated: true,
  }),
}));
vi.mock('../../api/api', () => ({
  carsAPI: { list: vi.fn().mockResolvedValue({ data: [] }) },
  notifAPI: { list: vi.fn().mockResolvedValue({ notifications: [] }) },
}));
vi.mock('../../utils/helpers', () => ({ initials: () => 'TU' }));
vi.mock('../../utils/authRoutes', async (importOriginal) => ({ ...(await importOriginal()), isSellerRole: () => false }));
vi.mock('../../components/features/common/NotificationCenter', () => ({ default: () => null }));
vi.mock('framer-motion', () => ({
  motion: { div: ({ children, ...p }) => <div {...p}>{children}</div> },
  AnimatePresence: ({ children }) => children,
}));

describe('Navbar', () => {
  afterEach(() => { cleanup(); });

  const guestProps = {
    user: null, savedCount: 0, activeNav: 'marketplace', onNavClick: vi.fn(),
    selectedCounty: 'All Kenya', onCountyChange: vi.fn(), onOpenAuth: vi.fn(),
    onOpenAlerts: vi.fn(), onLogout: vi.fn(), unreadCount: 0,
  };

  it('renders KAYARD branding', () => {
    render(<MemoryRouter><Navbar {...guestProps} /></MemoryRouter>);
    expect(screen.getAllByText('KAYARD').length).toBeGreaterThan(0);
  });

  it('places the mobile menu as the final header control after the brand and utility actions', () => {
    render(<MemoryRouter><Navbar {...guestProps} /></MemoryRouter>);
    const headerBar = document.querySelector('.kayard-header__bar');
    const brand = headerBar?.querySelector(':scope > .kayard-brand');
    const utilities = headerBar?.querySelector(':scope > .kayard-utilities');
    const menu = screen.getByRole('button', { name: /toggle navigation menu/i });
    expect(headerBar).toBeTruthy();
    expect(brand).toBeTruthy();
    expect(utilities).toBeTruthy();
    expect(menu.parentElement).toBe(headerBar);
    // Approved mobile order: brand (left), utilities, search, then the menu as the extreme-right, final control.
    const kids = Array.from(headerBar.children);
    const search = screen.getByRole('button', { name: 'Search vehicles' });
    expect(search.parentElement).toBe(headerBar);
    expect(kids.indexOf(search)).toBe(kids.indexOf(utilities) + 1);
    expect(kids.indexOf(menu)).toBe(kids.length - 1);
    expect(kids.indexOf(menu)).toBe(kids.indexOf(search) + 1);
    expect(utilities.contains(menu)).toBe(false);
  });

  it('draws a wide admin-managed logo alone at its natural ratio and keeps square marks with the live wordmark', () => {
    render(<MemoryRouter><Navbar {...guestProps} /></MemoryRouter>);
    const img = document.querySelector('.kayard-brand__image');
    expect(img).toBeTruthy();
    Object.defineProperty(img, 'naturalWidth', { value: 1200, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 403, configurable: true });
    fireEvent.load(img);
    expect(document.querySelector('.kayard-brand--lockup')).toBeTruthy();
    expect(document.querySelector('.kayard-header--lockup')).toBeTruthy();
    expect(img.getAttribute('alt')).toMatch(/KAYA/);
    Object.defineProperty(img, 'naturalWidth', { value: 512, configurable: true });
    Object.defineProperty(img, 'naturalHeight', { value: 512, configurable: true });
    fireEvent.load(img);
    expect(document.querySelector('.kayard-brand--lockup')).toBeNull();
  });

  it('uses the supplied authoritative unread count for the Messages badge', () => {
    render(<MemoryRouter><Navbar {...guestProps} user={{ id: 'u1', name: 'Test User', role: 'buyer' }} unreadCount={4} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'Messages, 4 unread' })).toBeInTheDocument();
  });

  // Approved product contract (Stage 4 -> present): the signed-out header exposes ONE combined
  // "Sign In / Sign Up" entry that routes to the standalone /login surface, and /login itself carries
  // the "Create your KAYARD account" link to /register (asserted in pages/LoginPage.test.jsx and
  // validate-explicit-auth-flows). There is deliberately no second header control for registration.
  it('renders a single combined Sign In / Sign Up entry for guests (registration is reached through /login)', () => {
    render(<MemoryRouter><Navbar {...guestProps} /></MemoryRouter>);
    const entry = screen.getByRole('button', { name: /sign in \/ sign up/i });
    expect(entry).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /sign (in|up)/i })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /^create account$/i })).toBeNull();
  });

  it('navbar Sign In navigates to the standalone login flow', () => {
    function LocationProbe() {
      const location = useLocation();
      return <span data-testid="location">{location.pathname}</span>;
    }
    render(
      <MemoryRouter initialEntries={['/']}>
        <Navbar {...guestProps} />
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(screen.getByTestId('location')).toHaveTextContent('/login');
    expect(guestProps.onOpenAuth).not.toHaveBeenCalled();
  });

  it('the mobile drawer offers the same single Sign In / Sign Up entry and it opens the standalone login flow', () => {
    function LocationProbe() {
      const location = useLocation();
      return <span data-testid="location">{location.pathname}</span>;
    }
    render(
      <MemoryRouter initialEntries={['/']}>
        <Navbar {...guestProps} />
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    const drawer = screen.getByRole('dialog');
    const entries = Array.from(drawer.querySelectorAll('button')).filter((b) => /sign in \/ create account/i.test(b.textContent || ''));
    expect(entries).toHaveLength(1);
    expect(Array.from(drawer.querySelectorAll('button')).some((b) => /^create account$/i.test((b.textContent || '').trim()))).toBe(false);
    fireEvent.click(entries[0]);
    expect(screen.getByTestId('location')).toHaveTextContent('/login');
  });

  // STAGE 4 ACCOUNT/SESSION/IDENTITY CONVERGENCE REGRESSION TEST: while the
  // authoritative session check is in flight, `user` is always null
  // regardless of whether the visitor is actually signed in. Before this
  // fix, Navbar rendered straight off `user`, so an already-authenticated
  // customer saw the signed-out "Sign In / Sign Up" button flash on every
  // reload. With `authLoading` true, neither the signed-in nor the
  // signed-out control should render.
  it('a returning member sees neither the signed-in menu nor the sign-in button while the session check is still in flight', () => {
    window.localStorage.setItem('kayard_session_hint', '1');
    try {
      render(<MemoryRouter><Navbar {...guestProps} authLoading={true} /></MemoryRouter>);
      expect(screen.queryByRole('button', { name: /sign in/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /create account/i })).toBeNull();
      expect(screen.queryByText(/sign in \/ sign up/i)).toBeNull();
    } finally { window.localStorage.removeItem('kayard_session_hint'); }
  });

  it('a first-time or signed-out visitor gets a working Sign In immediately, without waiting for the session check', () => {
    window.localStorage.removeItem('kayard_session_hint');
    render(<MemoryRouter><Navbar {...guestProps} authLoading={true} /></MemoryRouter>);
    expect(screen.getByText(/sign in \/ sign up/i)).toBeTruthy();
  });

  it('renders the signed-out sign-in control once the session check resolves to unauthenticated', () => {
    render(<MemoryRouter><Navbar {...guestProps} authLoading={false} /></MemoryRouter>);
    expect(screen.getByText(/sign in \/ sign up/i)).toBeTruthy();
  });

  it('mobile drawer: shows the approved tagline, no Quick Access section and the two informational buttons', () => {
    render(<MemoryRouter initialEntries={['/']}><Navbar {...guestProps} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    const drawer = screen.getByRole('dialog');
    expect(drawer.querySelector('#kayard-drawer-quick-access')).toBeNull();
    expect(drawer.textContent).not.toMatch(/quick access/i);
    expect(drawer.querySelector('.kmm-brand__tagline')?.textContent).toBe('VEHICLE MARKETPLACE');
    expect(drawer.querySelector('.kmm-brand')?.getAttribute('aria-label')).toMatch(/Vehicle Marketplace$/);
    const how = within(drawer).getByRole('link', { name: 'How It Works' });
    const about = within(drawer).getByRole('link', { name: 'About KAYARD.KE' });
    expect(how.getAttribute('href')).toBe('/how-it-works');
    expect(about.getAttribute('href')).toBe('/about');
  });

  it('guest drawer has no account workspace section and no Quick Access', () => {
    render(<MemoryRouter initialEntries={['/']}><Navbar {...guestProps} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    const drawer = screen.getByRole('dialog');
    expect(drawer.querySelector('#kayard-drawer-quick-access')).toBeNull();
    expect(drawer.querySelector('#kayard-drawer-workspace')).toBeNull();
  });

  it('signed-in buyer keeps Messages in the drawer and has no Quick Access', () => {
    const buyer = { ...guestProps, user: { id: 'buyer-1', name: 'Buyer', email: 'buyer@example.test', role: 'buyer' } };
    render(<MemoryRouter><Navbar {...buyer} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    const drawer = screen.getByRole('dialog');
    const workspace = drawer.querySelector('#kayard-drawer-workspace')?.parentElement;
    expect(workspace).toBeTruthy();
    expect(workspace.textContent).toContain('Messages');
    expect(drawer.querySelector('#kayard-drawer-quick-access')).toBeNull();
  });

  it('mobile menu is a single readable list with an always-visible close control', () => {
    render(<MemoryRouter><Navbar {...guestProps} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    const drawer = screen.getByRole('dialog');
    expect(screen.getByRole('button', { name: /close navigation menu/i })).toBeTruthy();
    expect(drawer.querySelector('.kmm-header img')?.getAttribute('src')).toMatch(/kayard-ke-logo/);
    expect(drawer.querySelector('.kmm-primary')).toBeTruthy();
    // five primary rows, each a labelled row with a right-facing chevron
    expect(drawer.querySelectorAll('.kmm-primary .kmm-row')).toHaveLength(5);
    expect(drawer.querySelectorAll('.kmm-primary .kmm-row__chev')).toHaveLength(5);
  });


  it('does not show a signed-out prompt while a returning member session is still being checked', () => {
    localStorage.setItem('kayard_session_hint', '1');
    render(<MemoryRouter><Navbar {...guestProps} authLoading /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    const drawer = screen.getByRole('dialog');
    expect(screen.getByRole('status', { name: /checking your account/i })).toBeTruthy();
    expect(drawer.querySelector('button')?.textContent).not.toMatch(/sign in|sign up/i);
    expect(screen.queryByText('Welcome to KAYARD')).toBeNull();
    localStorage.removeItem('kayard_session_hint');
  });

  it('locks background page scrolling while the mobile drawer is open and restores prior styles', () => {
    document.body.style.overflow = 'clip';
    document.documentElement.style.overflow = 'auto';
    render(<MemoryRouter><Navbar {...guestProps} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.documentElement.style.overflow).toBe('hidden');
    fireEvent.click(screen.getByRole('button', { name: /close navigation menu/i }));
    expect(document.body.style.overflow).toBe('clip');
    expect(document.documentElement.style.overflow).toBe('auto');
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  });

  it('the home surface opens the menu fully collapsed', () => {
    render(<MemoryRouter><Navbar {...guestProps} activeNav="marketplace" /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    expect(screen.getByRole('dialog').querySelectorAll('.kmm-row[aria-expanded="true"]')).toHaveLength(0);
  });

  it('mobile menu keeps categories compact with accessible expandable child lists', () => {
    render(<MemoryRouter initialEntries={['/']}>
      <Navbar {...guestProps} activeNav="financing" />
    </MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    const drawer = screen.getByRole('dialog');
    // The row itself is the expander (it never navigates); the current section opens with the menu, the others stay collapsed.
    const marketplaceToggle = within(drawer).getByRole('button', { name: /^marketplace$/i });
    expect(marketplaceToggle.getAttribute('aria-expanded')).toBe('true');
    expect(drawer.querySelector('#kayard-drawer-links-marketplace')).toBeTruthy();

    const auctionToggle = within(drawer).getByRole('button', { name: /^auctions$/i });
    expect(auctionToggle.getAttribute('aria-expanded')).toBe('false');
    expect(drawer.querySelector('#kayard-drawer-links-auction')?.hasAttribute('hidden')).toBe(true);
    fireEvent.click(auctionToggle);
    expect(within(drawer).getByRole('button', { name: /^auctions$/i }).getAttribute('aria-expanded')).toBe('true');
    expect(drawer.querySelector('#kayard-drawer-links-auction')?.hasAttribute('hidden')).toBe(false);
    // nothing that was reachable is lost: the auctions landing page is listed first alongside the existing destinations
    const labels = Array.from(drawer.querySelectorAll('#kayard-drawer-links-auction a')).map((a) => a.textContent);
    expect(labels).toEqual(['All Auctions', 'Live now', 'Starting soon', 'Completed']);
    expect(auctionToggle.tagName).toBe('BUTTON');
  });

  it('does not render Price Alerts or Compare Vehicles shortcuts in the drawer (they stay on vehicle pages, dashboard, dock and marketplace)', () => {
    const buyer = { ...guestProps, user: { id: 'buyer-1', name: 'Buyer', email: 'buyer@example.test', role: 'buyer' }, onOpenCompare: vi.fn() };
    render(<MemoryRouter><Navbar {...buyer} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    const drawer = screen.getByRole('dialog');
    const labels = Array.from(drawer.querySelectorAll('button')).map((b) => (b.textContent || '').trim());
    expect(labels).not.toContain('Price Alerts');
    expect(labels).not.toContain('Compare Vehicles');
  });

  it('signed-in buyer sees Saved Vehicles only once in the unified menu list', () => {
    const buyer = { ...guestProps, user: { id: 'buyer-1', name: 'Buyer', email: 'buyer@example.test', role: 'buyer' } };
    render(<MemoryRouter><Navbar {...buyer} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /toggle navigation menu/i }));
    const drawer = screen.getByRole('dialog');
    const savedLinks = Array.from(drawer.querySelectorAll('a')).filter((a) => (a.textContent || '').trim() === 'Saved vehicles');
    expect(savedLinks).toHaveLength(1);
  });

});
