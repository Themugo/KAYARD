import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageCircle, Phone, X, ChevronRight, Copy } from 'lucide-react';
import { getCarById, mapBackendCarToVehicle } from '../../../services/vehicleApi';
import { getListingContactOptions } from '../../../services/listingContactApi';
import { recordListingInterest } from '../../../services/listingInterestApi';
import { useOptionalAuth } from '../../../context/AuthContext';

interface Props {
  vehicleId: string;
  title: string;
  onClose: () => void;
  onOpenListing?: () => void;
  onMessageSeller?: () => void | Promise<void>;
  channel?: 'call' | 'whatsapp';
  viewerId?: string;
}

/** Digits only, Kenyan numbers normalised to international form for wa.me. Returns '' when it cannot be a phone number. */
export const toWhatsAppNumber = (raw: string): string => {
  const compact = raw.trim().replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return '';
  if (/^0[1-9]\d{8}$/.test(compact)) return `254${compact.slice(1)}`;
  if (/^[1-9]\d{8}$/.test(compact)) return `254${compact}`;
  const international = compact.replace(/^\+|^00/, '');
  if (international.startsWith('254')) return /^254[1-9]\d{8}$/.test(international) ? international : '';
  return /^(\+|00)/.test(compact) && /^[1-9]\d{7,14}$/.test(international) ? international : '';
};

/** The contact endpoint returns canonical international digits, not a national
 * number. Preserve the country code rather than interpreting it as local again.
 * Retain the older formatter for national-format legacy contact responses. */
const fromAuthorizedContact = (raw: string | null): string =>
  raw && /^[1-9]\d{7,14}$/.test(raw) ? raw : toWhatsAppNumber(raw || '');

/** "254712345678" -> "+254 712 345 678" for display only; the tel: link and copy action use the canonical digits. */
export const formatPhoneForDisplay = (digits: string): string =>
  /^254\d{9}$/.test(digits) ? `+254 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}` : `+${digits}`;

/**
 * Direct contact for a listing: no account needed. Reads the public listing record and offers
 * Call and WhatsApp when the seller shares a number; otherwise says so and points to the listing.
 */
const ContactSellerSheet: React.FC<Props> = ({ vehicleId, title, onClose, onOpenListing, onMessageSeller, channel, viewerId }) => {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'ready'; phone: string; whatsapp: string; seller: string; sellerId: string; vehicleTitle: string } | { status: 'error' }>({ status: 'loading' });
  const closeRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const actionPending = useRef(false);
  const [actionError, setActionError] = useState('');
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setState({ status: 'loading' });
    setCopyState('idle');
    setActionError('');
    let live = true;
    (async () => {
      try {
        const [car, options] = await Promise.all([getCarById(vehicleId), getListingContactOptions(vehicleId)]);
        if (!live) return;
        if (!car || car.status !== 'available') return setState({ status: 'error' });
        const v = mapBackendCarToVehicle(car);
        if (v.sellerId !== options.sellerId) return setState({ status: 'error' });
        setState({ status: 'ready', phone: fromAuthorizedContact(options.phone), whatsapp: fromAuthorizedContact(options.whatsapp),
          seller: v.sellerName && v.sellerName !== 'Unknown Seller' ? v.sellerName : '', sellerId: options.sellerId,
          vehicleTitle: [v.make, v.model, v.year].filter(Boolean).join(' ') });
      } catch {
        if (live) setState({ status: 'error' });
      }
    })();
    return () => { live = false; };
  }, [vehicleId, retryAttempt]);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
      if (e.key === 'Tab') {
        const controls = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]');
        if (!controls?.length) return;
        const first = controls[0], last = controls[controls.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  const auth = useOptionalAuth();
  const activeViewerId = auth ? (auth.isAuth ? auth.user?.id : undefined) : viewerId;
  const ready = state.status === 'ready' ? state : null;
  const isOwner = Boolean(ready && activeViewerId === ready.sellerId);
  const message = encodeURIComponent(`Hello, I am interested in the ${ready?.vehicleTitle || title} listed on KAYARD.KE. Is it still available? Ref: ${vehicleId}. https://kayard.co.ke/cars/${encodeURIComponent(vehicleId)}`);
  const explicit = Boolean(activeViewerId && !isOwner);
  const copyNumber = async (digits: string) => {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(`+${digits}`); ok = true; }
    } catch { /* fall through to the manual fallback */ }
    if (!ok) {
      try {
        const area = document.createElement('textarea');
        area.value = `+${digits}`; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
        document.body.appendChild(area); area.select(); ok = document.execCommand('copy'); document.body.removeChild(area);
      } catch { ok = false; }
    }
    setCopyState(ok ? 'copied' : 'failed');
    if (ok) void recordListingInterest(vehicleId, 'call_intent', { explicit });
  };
  const perform = async (action: () => void | Promise<void>) => {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy(true); setActionError('');
    try { await action(); } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to complete this action. Please retry.');
    } finally { actionPending.current = false; setBusy(false); }
  };

  return createPortal(
    <div className="kayard-contact-sheet fixed inset-0 z-[1200] flex items-end justify-center bg-[#071F2A]/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="kayard-contact-title" onClick={onClose}>
      <div ref={panelRef} className="kayard-contact-panel w-full max-w-sm rounded-2xl bg-white p-4 shadow-2xl max-h-[85dvh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="kayard-contact-title" className="text-base font-extrabold text-[#0A3340]">{channel === 'call' ? 'Call seller' : channel === 'whatsapp' ? 'WhatsApp seller' : 'Contact seller'}</h3>
            <p className="mt-0.5 break-words text-[13px] text-[#64748B]">{title}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="kayard-contact-close flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#64748B] hover:bg-[#F1F5F9]"><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>

        <div className="mt-4 space-y-2.5">
          {state.status === 'loading' && <p role="status" className="py-3 text-sm text-[#64748B]">Loading seller details…</p>}
          {state.status === 'error' && <div className="kayard-contact-error rounded-xl bg-[#F6FAF9] p-3 text-sm text-[#475569]"><p role="status">We could not load the seller details. Please try again in a moment.</p><button type="button" className="kayard-contact-option mt-2 flex min-h-11 w-full items-center justify-center rounded-xl border px-3 font-bold" onClick={() => setRetryAttempt(attempt => attempt + 1)}>Retry contact details</button></div>}
          {ready?.seller && <p className="text-[13px] font-semibold text-[#0A3340]">{ready.seller}</p>}
          {ready && (!channel || channel === 'call') && (ready.phone ?
            <div className="kayard-contact-call space-y-1.5">
              <a href={`tel:+${ready.phone}`} onClick={() => void recordListingInterest(vehicleId, 'call_intent', { explicit })}
                className="kayard-contact-option flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-bold"><Phone className="h-4 w-4" aria-hidden="true" /> Call seller <ChevronRight className="ml-auto h-4 w-4" aria-hidden="true" /></a>
              <div className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-[#F6FAF9] px-3 text-sm">
                <span data-testid="seller-phone" className="font-bold tabular-nums text-[#0A3340]">{formatPhoneForDisplay(ready.phone)}</span>
                <button type="button" onClick={() => void copyNumber(ready.phone)} className="kayard-contact-copy inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-[13px] font-bold text-[#12576D]"><Copy className="h-4 w-4" aria-hidden="true" />Copy number</button>
              </div>
              <p role="status" className="min-h-[1.25rem] text-xs text-[#475569]">{copyState === 'copied' ? 'Number copied.' : copyState === 'failed' ? 'Could not copy. Select the number above instead.' : ''}</p>
            </div>
            : <p className="text-sm text-[#475569]">This seller has not shared a phone number. You can still chat with the seller on KAYARD.</p>)}
          {ready && (!channel || channel === 'whatsapp') && (ready.whatsapp ?
            <>
            <a href={`https://wa.me/${ready.whatsapp}?text=${message}`} target="_blank" rel="noopener noreferrer" onClick={() => void recordListingInterest(vehicleId, 'whatsapp_intent', { explicit })}
              className="kayard-contact-option flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-bold"><MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp seller <ChevronRight className="ml-auto h-4 w-4" aria-hidden="true" /></a>
              <p className="kayard-contact-wa-note text-xs text-[#475569]">Opens WhatsApp with the seller's registered number. If it is not on WhatsApp, WhatsApp will say so and you can call or chat on KAYARD instead.</p></>
            : <p className="text-sm text-[#475569]">WhatsApp is not available because no seller number is listed. You can chat with the seller on KAYARD instead.</p>)}
          {ready && !isOwner && onMessageSeller && <button type="button" disabled={busy} onClick={() => void perform(onMessageSeller)} className="kayard-contact-option flex min-h-11 w-full items-center gap-2 rounded-xl border px-3 text-sm font-bold"><MessageCircle className="h-4 w-4" aria-hidden="true" />{busy ? 'Opening conversation…' : 'Chat on KAYARD'}<ChevronRight className="ml-auto h-4 w-4" aria-hidden="true" /></button>}
          {actionError && <p role="alert" className="text-sm font-bold text-red-700">{actionError}</p>}
          {onOpenListing && <button type="button" onClick={onOpenListing} className="kayard-contact-option flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#B8D9D6] bg-white px-4 text-[13px] font-bold text-[#12576D] hover:bg-[#DDF4F0]">View full listing <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></button>}
        </div>
      </div>
    </div>, document.body
  );
};

export default ContactSellerSheet;
