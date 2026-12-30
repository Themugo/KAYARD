import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import PremiumHero, { type PremiumHeroProps } from '../../components/home/PremiumHero';

const vehicle = { key: 'v1', title: '2021 Toyota Prado', alt: '2021 Toyota Prado', imageSrc: '/img/a.png', isPhoto: true, illustrative: false, eyebrow: 'KAYARD.KE SELECT', detail: 'Nairobi', broken: false, ariaLabel: 'View 2021 Toyota Prado' };
const props = (o: Partial<PremiumHeroProps> = {}): PremiumHeroProps => ({
  eyebrow: "KENYA'S VEHICLE MARKETPLACE", headline: 'Drive Your Dream Today', supportCopy: 'Find, compare and buy verified vehicles from trusted sellers across Kenya.',
  primaryLabel: 'Explore Vehicles', primaryAria: 'Explore Vehicles', secondaryLabel: 'Sell Your Vehicle', secondaryAria: 'Sell Your Vehicle',
  onPrimary: vi.fn(), onSecondary: vi.fn(), vehicle, onVehicleSelect: vi.fn(), onVehicleBroken: vi.fn(),
  slideCount: 3, slideIndex: 0, onPrev: vi.fn(), onNext: vi.fn(), onGo: vi.fn(), showArrows: true, showDots: true, autoplay: true, paused: false, onTogglePause: vi.fn(),
  showVehicleInfo: true, environment: 'brand', ...o,
});

describe('PremiumHero (presentation only)', () => {
  it('renders the approved copy, CTAs and trust indicators', () => {
    render(<PremiumHero {...props()} />);
    expect(screen.getByText("KENYA'S VEHICLE MARKETPLACE")).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Drive Your Dream Today');
    for (const t of ['Explore Vehicles', 'Sell Your Vehicle', 'Verified Listings', 'Trusted Sellers', 'Secure Transactions']) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
  });
  it('CTAs and the vehicle call their handlers', () => {
    const p = props(); render(<PremiumHero {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Explore Vehicles' })); fireEvent.click(screen.getByRole('button', { name: 'Sell Your Vehicle' })); fireEvent.click(screen.getByTestId('hero-vehicle'));
    expect(p.onPrimary).toHaveBeenCalled(); expect(p.onSecondary).toHaveBeenCalled(); expect(p.onVehicleSelect).toHaveBeenCalled();
  });
  it('uses a dedicated fixed presentation canvas and classifies mobile alternates as real photos', () => {
    render(<PremiumHero {...props({ vehicle: { ...vehicle, mobileSrc: '/img/a-mobile.webp', isPhoto: true } })} />);
    const frame = screen.getByTestId('hero-image-frame');
    const canvas = screen.getByTestId('vehicle-presentation-canvas');
    const image = screen.getByTestId('hero-vehicle').querySelector('img')!;
    expect(frame.getAttribute('data-vehicle-kind')).toBe('photograph');
    expect(canvas.getAttribute('data-image-kind')).toBe('photograph');
    expect(image.classList.contains('kk-hero__img--photo')).toBe(true);
    expect(image.classList.contains('kk-hero__img--cutout')).toBe(false);
    expect(frame.contains(canvas)).toBe(true);
  });
  it('records source orientation for photo handling without changing the reserved frame', () => {
    render(<PremiumHero {...props({ shortcuts: [1, 2, 3, 4].map((n) => ({ label: `S${n}`, ariaLabel: `S${n}`, icon: 'x' as never, onClick: vi.fn() })) as never })} />);
    const frame = screen.getByTestId('hero-image-frame');
    const canvas = screen.getByTestId('vehicle-presentation-canvas');
    const image = screen.getByTestId('hero-vehicle').querySelector('img')!;
    Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 600 });
    Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 1200 });
    fireEvent.load(image);
    expect(canvas.getAttribute('data-source-shape')).toBe('portrait');
    expect(image.getAttribute('data-source-shape')).toBe('portrait');
    expect(frame.getAttribute('style')).toBeNull();
    expect(frame.getAttribute('data-vehicle-kind')).toBe('photograph');
  });
  it('keeps source image untouched and never resizes the window from source metadata or canvas support', () => {
    const original = HTMLCanvasElement.prototype.getContext;
    const getContext = vi.fn(() => null);
    HTMLCanvasElement.prototype.getContext = getContext as never;
    try {
      render(<PremiumHero {...props({ shortcuts: [1, 2, 3, 4].map((n) => ({ label: `S${n}`, ariaLabel: `S${n}`, icon: 'x' as never, onClick: vi.fn() })) as never })} />);
      const image = screen.getByTestId('hero-vehicle').querySelector('img')!;
      Object.defineProperty(image, 'naturalWidth', { configurable: true, value: 1600 });
      Object.defineProperty(image, 'naturalHeight', { configurable: true, value: 900 });
      fireEvent.load(image);
      const shell = image.closest('.kk-hero__photo-shell') as HTMLElement;
      // Source shape is recorded for image fitting only; no canvas is ever used and the window gets no inline sizing.
      expect(image.dataset.sourceShape).toBe('landscape');
      expect(getContext).not.toHaveBeenCalled();
      expect(shell.getAttribute('style') || '').toBe('');
      expect(shell.dataset.featherReady).toBeUndefined();
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });
  it('preserves a wide phone photo when the stage aspect would otherwise crop too much', () => {
    render(<PremiumHero {...props()} />);
    const canvas = screen.getByTestId('vehicle-presentation-canvas');
    const img = screen.getByTestId('hero-vehicle').querySelector('img')!;
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 8160 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 3768 });
    Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: 362 });
    Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: 252 });
    fireEvent.load(img);
    expect(canvas.dataset.imageFit).toBe('contain');
    Object.defineProperty(canvas, 'clientWidth', { configurable: true, value: 864 });
    Object.defineProperty(canvas, 'clientHeight', { configurable: true, value: 456 });
    fireEvent.load(img);
    expect(canvas.dataset.imageFit).toBe('contain');
    expect(screen.getByTestId('hero-image-frame').getAttribute('style')).toBeNull();
  });
  it('fits against the actual picture pane rather than the larger stage', () => {
    render(<PremiumHero {...props()} />);
    const canvas = screen.getByTestId('vehicle-presentation-canvas');
    const img = screen.getByTestId('hero-vehicle').querySelector('img')!;
    const picture = img.closest('picture')!;
    Object.defineProperties(img, { naturalWidth: { value: 1600 }, naturalHeight: { value: 900 } });
    Object.defineProperties(canvas, { clientWidth: { value: 1100 }, clientHeight: { value: 320 } });
    Object.defineProperties(picture, { clientWidth: { value: 640 }, clientHeight: { value: 360 } });
    fireEvent.load(img);
    expect(canvas.dataset.imageFit).toBe('cover');
    expect(img.style.getPropertyValue('--hero-photo-focus')).toBe('50% 50%');
    expect(screen.getByTestId('hero-image-frame').getAttribute('style')).toBeNull();
  });
  it('keeps long vehicle titles and dealer details inside the information rail content region', () => {
    render(<PremiumHero {...props({ vehicle: { ...vehicle, title: '2026 Mercedes-Benz GLE 450 4MATIC AMG Line Premium Executive Edition', detail: 'Premium Motors and Commercial Vehicle Specialists, Nairobi Kenya' } })} />);
    const rail = screen.getByTestId('hero-caption');
    expect(rail.contains(screen.getByTestId('vehicle-information-content'))).toBe(true);
    expect(rail.querySelector('.kk-hero__panel-title')?.getAttribute('title')).toContain('Mercedes-Benz');
    expect(rail.querySelector('.kk-hero__panel-detail')?.textContent).toContain('Nairobi Kenya');
  });
  it('loads the hero image eagerly (priority) with intrinsic size to avoid layout shift', () => {
    render(<PremiumHero {...props()} />);
    const img = screen.getByTestId('hero-vehicle').querySelector('img')!;
    expect(img.getAttribute('loading')).toBe('eager'); expect(img.getAttribute('width')).toBeTruthy(); expect(img.getAttribute('height')).toBeTruthy(); expect(img.getAttribute('alt')).toBe('2021 Toyota Prado');
  });
  it('does not let loaded landscape or portrait image metadata change the hero sizing state', () => {
    const { rerender } = render(<PremiumHero {...props({ shortcuts: [1, 2, 3, 4].map((n) => ({ label: `S${n}`, ariaLabel: `S${n}`, icon: 'x' as never, onClick: vi.fn() })) as never })} />);
    const hero = screen.getByTestId('premium-hero');
    const frame = screen.getByTestId('hero-image-frame');
    const img = screen.getByTestId('hero-vehicle').querySelector('img')!;
    expect(frame.getAttribute('style')).toBeNull();
    expect(hero.hasAttribute('data-photo-shape')).toBe(false);
    Object.defineProperty(img, 'naturalWidth', { configurable: true, value: 2400 });
    Object.defineProperty(img, 'naturalHeight', { configurable: true, value: 600 });
    fireEvent.load(img);
    expect(frame.getAttribute('style')).toBeNull();
    expect(hero.hasAttribute('data-photo-shape')).toBe(false);
    rerender(<PremiumHero {...props({ shortcuts: [1, 2, 3, 4].map((n) => ({ label: `S${n}`, ariaLabel: `S${n}`, icon: 'x' as never, onClick: vi.fn() })) as never, vehicle: { ...vehicle, key: 'portrait', imageSrc: '/img/portrait.png' } })} />);
    const portrait = screen.getByTestId('hero-vehicle').querySelector('img')!;
    Object.defineProperty(portrait, 'naturalWidth', { configurable: true, value: 600 });
    Object.defineProperty(portrait, 'naturalHeight', { configurable: true, value: 1200 });
    fireEvent.load(portrait);
    expect(screen.getByTestId('hero-image-frame').getAttribute('style')).toBeNull();
    expect(screen.getByTestId('premium-hero').hasAttribute('data-photo-shape')).toBe(false);
  });
  it('shows controls only for more than one slide and wires them', () => {
    const p = props(); const { rerender } = render(<PremiumHero {...p} />);
    const group = screen.getByRole('group', { name: /featured vehicle controls/i });
    fireEvent.click(within(group).getByRole('button', { name: 'Next featured vehicle' })); fireEvent.click(within(group).getByRole('button', { name: 'Previous featured vehicle' }));
    fireEvent.click(within(group).getByRole('button', { name: 'Show featured vehicle 2 of 3' })); fireEvent.click(within(group).getByRole('button', { name: /Pause automatic/ }));
    expect(p.onNext).toHaveBeenCalled(); expect(p.onPrev).toHaveBeenCalled(); expect(p.onGo).toHaveBeenCalledWith(1); expect(p.onTogglePause).toHaveBeenCalled();
    rerender(<PremiumHero {...props({ slideCount: 1 })} />);
    expect(screen.queryByRole('group', { name: /featured vehicle controls/i })).toBeNull();
  });
  it('shows the designed empty state without a fake vehicle or photo frame', () => {
    render(<PremiumHero {...props({ vehicle: undefined, presentationState: 'empty', slideCount: 0 })} />);
    expect(screen.getByTestId('hero-empty-state').textContent).toContain('Your next spotlight starts here.');
    expect(screen.getByText("Dealers can request to feature a vehicle on the KAYARD.KE homepage.")).toBeTruthy();
    expect(document.querySelector('[data-testid="premium-hero"] img')).toBeNull();
    const emptyState = screen.getByTestId('hero-empty-state');
    expect(within(emptyState).getByRole('button', { name: 'Browse Vehicles' })).toBeTruthy();
    expect(within(emptyState).getByRole('button', { name: 'Sell Your Vehicle' })).toBeTruthy();
  });
  it('does not show a broken image or listing information when the selected photograph fails', () => {
    render(<PremiumHero {...props({ vehicle: { ...vehicle, broken: true } })} />);
    expect(screen.getByTestId('hero-error-state')).toBeTruthy();
    expect(screen.queryByTestId('hero-vehicle')).toBeNull();
    expect(screen.queryByTestId('hero-caption')).toBeNull();
    expect(document.querySelector('[data-testid="premium-hero"] img')).toBeNull();
  });
  it('reports an image error to the owner', () => {
    const p = props(); render(<PremiumHero {...p} />); fireEvent.error(screen.getByTestId('hero-vehicle').querySelector('img')!); expect(p.onVehicleBroken).toHaveBeenCalled();
  });
  it('announces the current vehicle politely and never overstates verification for illustrative art', () => {
    render(<PremiumHero {...props({ vehicle: { ...vehicle, illustrative: true, eyebrow: 'ILLUSTRATIVE · NOT A LISTING', ariaLabel: 'Browse vehicles. Prado is illustrative artwork, not a listing' } })} />);
    expect(screen.getByTestId('hero-vehicle').getAttribute('data-illustrative')).toBe('true'); expect(screen.getByText('ILLUSTRATIVE · NOT A LISTING')).toBeTruthy();
  });
  it('renders integrated marketplace shortcuts and preserves configured desktop CTAs (compact mobile trust list kept)', () => {
    const handlers = [vi.fn(), vi.fn(), vi.fn(), vi.fn()];
    const shortcuts = [
      { label: 'Find a Car', ariaLabel: 'Find a Car', icon: 'search', onClick: handlers[0] },
      { label: 'Sell a Car', ariaLabel: 'Sell a Car', icon: 'car', onClick: handlers[1] },
      { label: 'Auctions', ariaLabel: 'Auctions', icon: 'gavel', onClick: handlers[2] },
      { label: 'Verified', ariaLabel: 'Verified', icon: 'shield', onClick: handlers[3] },
    ];
    render(<PremiumHero {...props({ shortcuts })} />);
    const nav = screen.getByRole('navigation', { name: 'Marketplace shortcuts' });
    for (const label of ['Find a Car', 'Sell a Car', 'Auctions', 'Verified']) {
      fireEvent.click(within(nav).getByRole('button', { name: label }));
    }
    handlers.forEach((handler) => expect(handler).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Explore Vehicles' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sell Your Vehicle' })).toBeTruthy();
    // The reference keeps a compact, icon-led trust list (existing supported claims only) beside the heading.
    const trust = screen.getByRole('list', { name: 'Why buyers choose KAYARD.KE' });
    expect(within(trust).getAllByRole('listitem').length).toBeGreaterThanOrEqual(3);
    expect(within(trust).getByText('Vehicle listings')).toBeTruthy();
    expect(within(trust).getByText('Seller profiles')).toBeTruthy();
    expect(within(trust).getByText('Eligible escrow')).toBeTruthy();
  });


  it('shows Auto Services instead of Verified on phones only, keeping the same destination handler', () => {
    const original = window.matchMedia;
    const handler = vi.fn();
    const shortcuts = [
      { label: 'Find a Car', ariaLabel: 'Find a Car', icon: 'search', onClick: vi.fn() },
      { label: 'Verified', ariaLabel: 'Verified', icon: 'shield', onClick: handler,
        phone: { label: 'Auto Services', ariaLabel: 'Auto Services', icon: 'wrench' } },
    ];
    try {
      window.matchMedia = ((query: string) => ({ matches: query.includes('599'), media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
      const { unmount } = render(<PremiumHero {...props({ shortcuts })} />);
      const nav = screen.getByRole('navigation', { name: 'Marketplace shortcuts' });
      expect(within(nav).queryByRole('button', { name: 'Verified' })).toBeNull();
      fireEvent.click(within(nav).getByRole('button', { name: 'Auto Services' }));
      expect(handler).toHaveBeenCalledTimes(1);
      unmount();
      window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
      render(<PremiumHero {...props({ shortcuts })} />);
      const desktopNav = screen.getByRole('navigation', { name: 'Marketplace shortcuts' });
      expect(within(desktopNav).getByRole('button', { name: 'Verified' })).toBeTruthy();
      expect(within(desktopNav).queryByRole('button', { name: 'Auto Services' })).toBeNull();
    } finally { window.matchMedia = original; }
  });

  describe('showcase composition (shortcut rail)', () => {
    const shortcuts = [1, 2, 3, 4].map((n) => ({ key: `s${n}`, label: `Shortcut ${n}`, ariaLabel: `Shortcut ${n}`, onClick: vi.fn(), icon: 'search' as never }));
    const showcase = (o: Partial<PremiumHeroProps> = {}) => props({ shortcuts: shortcuts as never, ...o });
    it('renders the photograph and the information panel from the same record', () => {
      render(<PremiumHero {...showcase({ vehicle: { ...vehicle, detail: 'Clean, one owner', price: 'Ksh 4.2M' } as never })} />);
      const panel = screen.getByTestId('hero-caption');
      expect(panel.textContent).toContain('2021 Toyota Prado'); expect(panel.textContent).toContain('Clean, one owner'); expect(panel.textContent).toContain('Ksh 4.2M');
      expect(screen.getByTestId('hero-vehicle').querySelector('img')!.getAttribute('src')).toBe('/img/a.png');
    });
    it('shows no price line when the record has none (nothing is fabricated)', () => {
      render(<PremiumHero {...showcase()} />);
      expect(screen.getByTestId('hero-caption').querySelector('.kk-hero__panel-price')).toBeNull();
    });
    it('gives the panel a real View Listing action to the same destination as the photo button', () => {
      const onVehicleSelect = vi.fn();
      render(<PremiumHero {...showcase({ onVehicleSelect })} />);
      const panel = screen.getByTestId('hero-caption');
      expect(panel.getAttribute('aria-hidden')).toBeNull();
      const cta = within(panel).getByTestId('hero-listing-link');
      expect(cta.textContent).toContain('View Listing');
      expect(cta.getAttribute('aria-label')).toBe('View 2021 Toyota Prado');
      fireEvent.click(cta); expect(onVehicleSelect).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('hero-vehicle').getAttribute('aria-label')).toBe('View 2021 Toyota Prado');
    });
    it('shows an accurate n / N counter over the photo and keeps every slide control available when many vehicles would overflow a phone', () => {
      const { container, rerender } = render(<PremiumHero {...showcase({ slideCount: 3 })} />);
      expect(container.querySelector('.kk-hero__count')!.textContent).toBe('1 / 3');
      expect(container.querySelector('.kk-hero__dots')!.getAttribute('data-many')).toBeNull();
      rerender(<PremiumHero {...showcase({ slideCount: 12, slideIndex: 4 })} />);
      expect(container.querySelector('.kk-hero__count')!.textContent).toBe('5 / 12');
      expect(container.querySelector('.kk-hero__dots')!.getAttribute('data-many')).toBe('true');
      rerender(<PremiumHero {...showcase({ slideCount: 14, slideIndex: 0 })} />);
      expect(container.querySelector('.kk-hero__dots')!.getAttribute('data-huge')).toBe('true');
      expect(screen.getAllByRole('button', { name: /Show featured vehicle \d+ of 14/ })).toHaveLength(14);
    });
  });
});

describe('hero two-segment composition', () => {
  const shortcuts = [1, 2, 3, 4].map((n) => ({ key: `s${n}`, label: `S${n}`, ariaLabel: `S${n}`, onClick: vi.fn(), icon: 'x' as never }));
  it('renders the approved shortcut descriptions and directional affordances without changing the original actions', () => {
    const onFind = vi.fn();
    const items = [
      { label: 'Find a Car', ariaLabel: 'Find a car', icon: 'x' as never, onClick: onFind },
      { label: 'Sell a Car', ariaLabel: 'Sell a car', icon: 'x' as never, onClick: vi.fn() },
      { label: 'Auctions', ariaLabel: 'Auctions', icon: 'x' as never, onClick: vi.fn() },
      { label: 'Verified', ariaLabel: 'Verified', icon: 'x' as never, onClick: vi.fn() },
    ];
    render(<PremiumHero {...props({ shortcuts: items })} />);
    expect(screen.getByText('Discover your next vehicle')).toBeTruthy();
    expect(screen.getByText('List and reach more buyers')).toBeTruthy();
    expect(screen.getByText('Bid on great deals')).toBeTruthy();
    expect(screen.getByText('Buy with confidence')).toBeTruthy();
    const findButton = screen.getByRole('button', { name: 'Find a car' });
    expect(findButton.querySelector('.kk-hero__shortcut-arrow')).toBeTruthy();
    fireEvent.click(findButton);
    expect(onFind).toHaveBeenCalledTimes(1);
  });
  it('renders one source image and a separate interactive caption layer', () => {
    render(<PremiumHero {...props({ shortcuts: shortcuts as never })} />);
    expect(document.querySelector('[data-testid="hero-veil"]')).toBeNull();
    expect(document.querySelector('[data-testid="hero-env"]')).toBeNull();
    const frame = document.querySelector('.kk-hero__frame')!;
    expect(frame.querySelectorAll('img')).toHaveLength(1);
    expect(frame.contains(screen.getByTestId('hero-caption'))).toBe(false);
    expect(frame.nextElementSibling).toBe(screen.getByTestId('hero-caption'));
    expect(document.querySelector('[data-testid="premium-hero"]')!.contains(screen.getByTestId('hero-caption'))).toBe(true);
  });
  it('keeps loading distinct from a genuine empty feed and from a request failure', () => {
    const { rerender } = render(<PremiumHero {...props({ shortcuts: shortcuts as never, vehicle: undefined, presentationState: 'loading' })} />);
    expect(screen.getByTestId('hero-loading-state').textContent).toContain('Loading featured vehicles');
    expect(screen.queryByTestId('hero-empty-state')).toBeNull();
    rerender(<PremiumHero {...props({ shortcuts: shortcuts as never, vehicle: undefined, presentationState: 'error' })} />);
    expect(screen.getByTestId('hero-error-state').textContent).toContain('FEATURED VEHICLES TEMPORARILY UNAVAILABLE');
    expect(screen.queryByTestId('hero-empty-state')).toBeNull();
  });
  it('uses the existing Find and Sell shortcut destinations for empty-state actions', () => {
    const onBrowse = vi.fn(); const onSell = vi.fn();
    const items = [
      { label: 'Find a Car', ariaLabel: 'Find a car', icon: 'x' as never, onClick: onBrowse },
      { label: 'Sell a Car', ariaLabel: 'Sell a car', icon: 'x' as never, onClick: onSell },
    ];
    render(<PremiumHero {...props({ shortcuts: items, vehicle: undefined, presentationState: 'empty' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Browse Vehicles' }));
    fireEvent.click(within(screen.getByTestId('hero-empty-state')).getByRole('button', { name: 'Sell Your Vehicle' }));
    expect(onBrowse).toHaveBeenCalledTimes(1);
    expect(onSell).toHaveBeenCalledTimes(1);
  });
  it('offers featuring only on a genuine empty result and calls the existing request destination', () => {
    const onRequestFeaturing = vi.fn();
    const { rerender } = render(<PremiumHero {...props({ shortcuts: shortcuts as never, vehicle: undefined, slideCount: 0, presentationState: 'empty', onRequestFeaturing })} />);
    expect(document.querySelector('.kk-hero__promo-art')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Request featuring' }));
    expect(onRequestFeaturing).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('hero-vehicle')).toBeNull();
    rerender(<PremiumHero {...props({ shortcuts: shortcuts as never, vehicle: undefined, presentationState: 'error', onRequestFeaturing })} />);
    expect(screen.queryByRole('button', { name: 'Request featuring' })).toBeNull();
    expect(document.querySelector('.kk-hero__promo-art')).toBeNull();
  });
  it('does not render a fake image for a broken photograph', () => {
    render(<PremiumHero {...props({ shortcuts: shortcuts as never, vehicle: { ...vehicle, broken: true } as never })} />);
    expect(screen.queryByTestId('hero-env')).toBeNull();
    expect(screen.queryByTestId('hero-vehicle')).toBeNull();
    expect(screen.getByTestId('hero-error-state')).toBeTruthy();
  });
});
