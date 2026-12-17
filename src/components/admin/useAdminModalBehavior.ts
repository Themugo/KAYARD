import { useEffect } from 'react';

/**
 * One consistent modal behaviour for every admin overlay, without rewriting each page's markup:
 *  - Escape closes the top-most open modal (through its own Close button, so each page's own cleanup/"saving" guard still runs);
 *  - a modal panel gets role="dialog", aria-modal and an accessible name taken from its heading;
 *  - focus moves into the modal when it opens and returns to the control that opened it when it closes.
 * Pages that already handle Escape themselves (event.defaultPrevented) are left alone.
 */
const OVERLAY = '.modal-overlay, [data-admin-modal-overlay], [role="presentation"][style*="position: fixed"]';
const PANEL = '.modal-box, .modal, [data-admin-modal]';
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const topOverlay = (): HTMLElement | null => {
  const all = Array.from(document.querySelectorAll<HTMLElement>(OVERLAY)).filter((el) => el.isConnected);
  return all.length ? all[all.length - 1] : null;
};

export function enhancePanel(panel: HTMLElement): boolean {
  if (panel.getAttribute('role') === 'dialog' || panel.dataset.modalEnhanced) return false;
  panel.dataset.modalEnhanced = '1';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  if (!panel.hasAttribute('aria-label') && !panel.hasAttribute('aria-labelledby')) {
    const heading = panel.querySelector<HTMLElement>('h1, h2, h3, h4, .modal-title');
    const name = heading?.textContent?.trim();
    panel.setAttribute('aria-label', name ? name.slice(0, 80) : 'Dialog');
  }
  return true;
}

export function useAdminModalBehavior(): void {
  useEffect(() => {
    const openers: Array<{ panel: HTMLElement; opener: HTMLElement | null }> = [];

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const overlay = topOverlay();
      if (!overlay) return;
      const close = overlay.querySelector<HTMLElement>('.modal-close, button[aria-label="Close"], button[aria-label="Cancel"]');
      event.preventDefault();
      if (close) close.click();
      else overlay.dispatchEvent(new MouseEvent('click', { bubbles: true })); // pages close on a click whose target is the overlay itself
    };

    const scan = () => {
      document.querySelectorAll<HTMLElement>(PANEL).forEach((panel) => {
        if (!panel.closest(OVERLAY)) return;
        if (enhancePanel(panel)) {
          const active = document.activeElement as HTMLElement | null;
          openers.push({ panel, opener: active && active !== document.body ? active : null });
          const first = panel.querySelector<HTMLElement>(FOCUSABLE);
          if (first) first.focus({ preventScroll: true });
          else { panel.setAttribute('tabindex', '-1'); panel.focus({ preventScroll: true }); }
        }
      });
      for (let i = openers.length - 1; i >= 0; i--) {
        if (!openers[i].panel.isConnected) {
          const { opener } = openers[i];
          openers.splice(i, 1);
          if (opener && opener.isConnected) opener.focus({ preventScroll: true });
        }
      }
    };

    document.addEventListener('keydown', onKey);
    const observer = new MutationObserver(scan);
    observer.observe(document.body, { childList: true, subtree: true });
    scan();
    return () => { document.removeEventListener('keydown', onKey); observer.disconnect(); };
  }, []);
}
