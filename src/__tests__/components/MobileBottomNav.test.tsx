import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MobileBottomNav from '../../components/MobileBottomNav';

describe('MobileBottomNav (approved KAYARD.KE mobile dock)', () => {
  it('exposes exactly Home, Buy/Sell, Auctions, Services, Account in order', () => {
    render(<MobileBottomNav activeNav="marketplace" onNavigate={vi.fn()} />);
    const labels = screen.getAllByRole('button').map((b) => b.textContent?.trim());
    expect(labels).toEqual(['Home', 'Buy/Sell', 'Auctions', 'Services', 'Account']);
  });

  it('routes Buy/Sell to the existing marketplace results surface', () => {
    const onNavigate = vi.fn();
    const scrollIntoView = vi.fn();
    const originalRaf = window.requestAnimationFrame;
    const originalGetElementById = document.getElementById;
    window.requestAnimationFrame = ((callback: FrameRequestCallback) => { callback(0); return 1; }) as typeof window.requestAnimationFrame;
    document.getElementById = ((id: string) => id === 'market-results' ? ({ scrollIntoView } as unknown as HTMLElement) : null) as typeof document.getElementById;
    render(<MobileBottomNav activeNav="marketplace" onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: /Buy\/Sell/i }));
    expect(onNavigate).toHaveBeenCalledWith('marketplace');
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    window.requestAnimationFrame = originalRaf;
    document.getElementById = originalGetElementById;
  });

  it('routes Home, Auctions, Services and Account to existing destinations only', () => {
    const onNavigate = vi.fn();
    render(<MobileBottomNav activeNav="marketplace" onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: /^Home$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Auctions/i }));
    fireEvent.click(screen.getByRole('button', { name: /Services/i }));
    fireEvent.click(screen.getByRole('button', { name: /Account/i }));
    expect(onNavigate.mock.calls.map((c) => c[0])).toEqual(['marketplace', 'discovery', 'inspections', 'dashboard:account']);
  });

  it('choosing a dock destination closes an open mobile menu', () => {
    const closed = vi.fn();
    window.addEventListener('kayard:close-mobile-menu', closed);
    render(<MobileBottomNav activeNav="marketplace" onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Services/i }));
    expect(closed).toHaveBeenCalledTimes(1);
    window.removeEventListener('kayard:close-mobile-menu', closed);
  });

  it.each([['discovery', 'Auctions'], ['auctions', 'Auctions'], ['inspections', 'Services'], ['inspection-marketplace', 'Services'], ['profile', 'Account'], ['marketplace', 'Home']])('marks only the %s tab as current', (activeNav, label) => {
    render(<MobileBottomNav activeNav={activeNav} onNavigate={vi.fn()} />);
    const current = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'page');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toContain(label);
  });
});

describe('MobileBottomNav for business accounts', () => {
  it('does not replace the independent dealer workspace navigation with the personal dock', () => {
    const { container } = render(<MobileBottomNav activeNav="dealer-dashboard" onNavigate={vi.fn()} authUser={{ id: 'd1', role: 'dealer' }} />);
    expect(container.querySelector('nav.kayard-mobile-bottom-nav')).toBeNull();
  });
});
