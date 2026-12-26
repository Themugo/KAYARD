import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageCircle, Phone, X, ChevronRight } from 'lucide-react';
import { getCarById, mapBackendCarToVehicle } from '../../../services/vehicleApi';

interface Props {
  vehicleId: string;
  title: string;
  onClose: () => void;
  onOpenListing?: () => void;
  onMessageSeller?: () => void;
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

/**
 * Direct contact for a listing: no account needed. Reads the public listing record and offers
 * Call and WhatsApp when the seller shares a number; otherwise says so and points to the listing.
 */
const ContactSellerSheet: React.FC<Props> = ({ vehicleId, title, onClose, onOpenListing, onMessageSeller }) => {
  const [state, setState] = useState<{ status: 'loading' } | { status: 'ready'; phone: string; seller: string } | { status: 'error' }>({ status: 'loading' });
  const closeRef = useRef<HTMLButtonElement>(null);

  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setState({ status: 'loading' });
    let live = true;
    (async () => {
      try {
        const car = await getCarById(vehicleId);
        if (!live) return;
        if (!car) return setState({ status: 'error' });
        const v = mapBackendCarToVehicle(car);
        setState({ status: 'ready', phone: (v.sellerPhone || '').trim(), seller: v.sellerName && v.sellerName !== 'Unknown Seller' ? v.sellerName : '' });
      } catch {
        if (live) setState({ status: 'error' });
      }
    })();
    return () => { live = false; };
  }, [vehicleId]);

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

  const wa = state.status === 'ready' ? toWhatsAppNumber(state.phone) : '';
  const message = encodeURIComponent(`Hello, I am interested in the ${title} listed on KAYARD.KE.`);

  return createPortal(
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-[#071F2A]/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="kayard-contact-title" onClick={onClose}>
      <div ref={panelRef} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="kayard-contact-title" className="text-base font-extrabold text-[#0A3340]">Contact seller</h3>
            <p className="mt-0.5 truncate text-[13px] text-[#64748B]">{title}</p>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-[#64748B] hover:bg-[#F1F5F9]"><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>

        <div className="mt-4 space-y-2.5">
          {state.status === 'loading' && <p role="status" className="py-3 text-sm text-[#64748B]">Loading seller details…</p>}
          {state.status === 'error' && <p role="status" className="rounded-xl bg-[#F6FAF9] p-3 text-sm text-[#475569]">We could not load the seller details. Please try again in a moment.</p>}
          {state.status === 'ready' && !wa && <p className="rounded-xl bg-[#F6FAF9] p-3 text-sm text-[#475569]">This seller has not shared a phone number. You can use other available contact options.</p>}
          {state.status === 'ready' && wa && (
            <>
              {state.seller && <p className="text-[13px] font-semibold text-[#0A3340]">{state.seller}</p>}
              <a href={`tel:+${wa}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#176B87] px-4 text-[14px] font-extrabold text-white hover:bg-[#12576D]"><Phone className="h-4 w-4" aria-hidden="true" /> Call {state.phone}</a>
              {wa && <a href={`https://wa.me/${wa}?text=${message}`} target="_blank" rel="noopener noreferrer" style={{ color: '#06303A' }} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#13B8A6] px-4 text-[14px] font-extrabold hover:brightness-95"><MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp the seller</a>}
            </>
          )}
          {onMessageSeller && <button type="button" onClick={onMessageSeller} className="flex min-h-11 w-full items-center justify-center rounded-xl border border-[#B8D9D6] bg-white px-4 text-[13px] font-bold text-[#12576D] hover:bg-[#DDF4F0]">Message on KAYARD (account required)</button>}
          {onOpenListing && <button type="button" onClick={onOpenListing} className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#B8D9D6] bg-white px-4 text-[13px] font-bold text-[#12576D] hover:bg-[#DDF4F0]">View full listing <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></button>}
        </div>
      </div>
    </div>, document.body
  );
};

export default ContactSellerSheet;
