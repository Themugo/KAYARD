import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppInstallPrompt, { INSTALL_DISMISS_KEY, isIosSafari } from '../../../components/features/common/AppInstallPrompt';

const mm = (standalone: boolean) => ((q: string) => ({ matches: standalone && q.includes('standalone'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
function fire(name: string, props: Record<string, unknown> = {}) {
  const e = new Event(name, { cancelable: true }); Object.assign(e, props); act(() => { window.dispatchEvent(e); }); return e;
}

describe('AppInstallPrompt', () => {
  const original = window.matchMedia;
  beforeEach(() => { localStorage.clear(); window.matchMedia = mm(false); });
  afterEach(() => { window.matchMedia = original; vi.useRealTimers(); });

  it('stays hidden until the browser offers installation', () => {
    render(<AppInstallPrompt />);
    expect(screen.queryByTestId('app-install-prompt')).toBeNull();
  });

  it('shows after beforeinstallprompt, triggers the native prompt and hides on acceptance', async () => {
    const prompt = vi.fn().mockResolvedValue(undefined);
    render(<AppInstallPrompt />);
    const e = fire('beforeinstallprompt', { prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) });
    expect(e.defaultPrevented).toBe(true);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Install' })); });
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('app-install-prompt')).toBeNull();
  });

  it('remembers dismissal and does not reappear on the next visit', () => {
    const { unmount } = render(<AppInstallPrompt />);
    fire('beforeinstallprompt', { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: 'dismissed' }) });
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(localStorage.getItem(INSTALL_DISMISS_KEY)).toBeTruthy();
    unmount();
    render(<AppInstallPrompt />);
    fire('beforeinstallprompt', { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: 'dismissed' }) });
    expect(screen.queryByTestId('app-install-prompt')).toBeNull();
  });

  it('hides on appinstalled', () => {
    render(<AppInstallPrompt />);
    fire('beforeinstallprompt', { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: 'accepted' }) });
    expect(screen.getByTestId('app-install-prompt')).toBeTruthy();
    fire('appinstalled');
    expect(screen.queryByTestId('app-install-prompt')).toBeNull();
  });

  it('never shows inside an installed app', () => {
    window.matchMedia = mm(true);
    render(<AppInstallPrompt />);
    fire('beforeinstallprompt', { prompt: vi.fn(), userChoice: Promise.resolve({ outcome: 'accepted' }) });
    expect(screen.queryByTestId('app-install-prompt')).toBeNull();
  });

  it('detects iOS Safari only (not iOS Chrome or desktop)', () => {
    const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
    expect(isIosSafari(safari)).toBe(true);
    expect(isIosSafari(safari.replace('Version/17.0', 'CriOS/120.0.0.0'))).toBe(false);
    expect(isIosSafari('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36')).toBe(false);
  });

  it('shows manual iOS steps after a delay without calling any install API', () => {
    vi.useFakeTimers();
    const ua = vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1');
    render(<AppInstallPrompt />);
    act(() => { vi.advanceTimersByTime(6100); });
    fireEvent.click(screen.getByRole('button', { name: 'How to install' }));
    expect(screen.getByText('Add to Home Screen')).toBeTruthy();
    ua.mockRestore();
  });
});
