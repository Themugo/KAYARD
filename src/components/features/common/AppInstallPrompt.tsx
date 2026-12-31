import { useCallback, useEffect, useState } from 'react';

// Non-blocking "install KAYARD.KE" card.
//  - Chromium (Android/desktop): uses the browser's beforeinstallprompt event, remembers dismissal, reacts to appinstalled.
//  - iOS Safari: there is no install API, so it shows the real manual steps. It never claims an install happened.
//  - Hidden when already running as an installed app, or when installation is unavailable.
export const INSTALL_DISMISS_KEY = 'kayard.install.dismissedAt';
export const INSTALL_DISMISS_DAYS = 14;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

export function isIosSafari(ua: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): boolean {
  const ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && typeof document !== 'undefined' && 'ontouchend' in document);
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
  return ios && /Safari/.test(ua) && !otherBrowser;
}

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(INSTALL_DISMISS_KEY));
    return Number.isFinite(at) && at > 0 && Date.now() - at < INSTALL_DISMISS_DAYS * 86_400_000;
  } catch { return false; }
}
function rememberDismissal() {
  try { localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now())); } catch { /* storage unavailable: dismissal lasts for this page view only */ }
}

export default function AppInstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [iosHelp, setIosHelp] = useState(false);
  const [hidden, setHidden] = useState(() => isStandaloneDisplay() || recentlyDismissed());
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    if (hidden) return undefined;
    const onPrompt = (event: Event) => { event.preventDefault(); setDeferred(event as BeforeInstallPromptEvent); };
    const onInstalled = () => { setDeferred(null); setHidden(true); rememberDismissal(); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    let timer: number | undefined;
    if (isIosSafari()) timer = window.setTimeout(() => setIosHelp(true), 6000);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      if (timer) window.clearTimeout(timer);
    };
  }, [hidden]);

  const dismiss = useCallback(() => { rememberDismissal(); setHidden(true); setDeferred(null); setIosHelp(false); }, []);

  const install = useCallback(async () => {
    if (!deferred) return;
    try {
      await deferred.prompt();
      const choice = await deferred.userChoice;
      if (choice.outcome === 'dismissed') rememberDismissal();
    } catch { /* the browser refused to show its prompt; keep the card so the user can retry later */ return; }
    setDeferred(null);
    setHidden(true);
  }, [deferred]);

  if (hidden || (!deferred && !iosHelp)) return null;

  return (
    <section
      role="region"
      aria-label="Install KAYARD.KE"
      data-testid="app-install-prompt"
      className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[200] mx-auto max-w-sm rounded-2xl border border-[#d6e4e2] bg-white p-3 text-[#0A3340] shadow-[0_10px_30px_rgba(10,51,64,0.22)] lg:bottom-6 lg:left-auto lg:right-6 lg:mx-0"
    >
      <div className="flex items-start gap-3">
        <img src="/icons/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold leading-tight">Install KAYARD.KE</p>
          <p className="mt-0.5 text-xs leading-snug text-[#47636a]">
            {deferred ? 'Open the marketplace from your home screen or desktop, full screen and one tap away.' : 'Add KAYARD.KE to your iPhone home screen for one-tap access.'}
          </p>
          {iosHelp && !deferred && showSteps && (
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-xs text-[#0A3340]">
              <li>Open KAYARD.KE in Safari.</li>
              <li>Tap the Share button.</li>
              <li>Choose <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong> to confirm.</li>
            </ol>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {deferred ? (
              <button type="button" onClick={install} className="min-h-9 rounded-lg bg-[#0A3340] px-3 text-xs font-bold text-white">Install</button>
            ) : (
              <button type="button" onClick={() => setShowSteps((v) => !v)} aria-expanded={showSteps} className="min-h-9 rounded-lg bg-[#0A3340] px-3 text-xs font-bold text-white">{showSteps ? 'Hide steps' : 'How to install'}</button>
            )}
            <button type="button" onClick={dismiss} className="min-h-9 rounded-lg px-3 text-xs font-semibold text-[#47636a] hover:underline">Not now</button>
          </div>
        </div>
      </div>
    </section>
  );
}
