import { useEffect, useState } from 'react';
import { Gavel, Clock, ShieldCheck, Mail, Trophy, Undo2 } from 'lucide-react';
import { request } from '../../api/httpRequest';
import { useCountdown } from '../../hooks/useCountdown';
import { syncServerClock } from '../../utils/serverClock';

interface Room {
  serverTime?: string; auctionStatus?: string; biddingOpen?: boolean; registrationOpen?: boolean;
  startsAt?: string | null; endsAt?: string | null; registrationDeadline?: string | null; bidIncrement?: number;
  commitment?: { required: boolean; amount?: number; percent?: number; type?: string; refundable?: boolean; collectionMode?: 'manual' | 'automated'; collectedBy?: 'dealer' | 'platform' | null; collectionBlocked?: boolean; collectionBlockReason?: string };
}

const kes = (n: number) => `KES ${Number(n || 0).toLocaleString('en-KE')}`;
const eat = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }) + ' EAT' : null);

/** The auction "details space" on a vehicle's detail view: status, time codes, what it costs to take part and what happens next. Server-driven; shows nothing it cannot verify. */
export default function AuctionDetailsPanel({ vehicleId, onOpenRoom }: { vehicleId: string; onOpenRoom?: () => void }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    setRoom(null); setFailed(false);
    request<{ room?: Room }>(`/api/auctions/${encodeURIComponent(vehicleId)}/room`)
      .then((d) => { if (cancelled) return; syncServerClock(d?.room?.serverTime); setRoom(d?.room || null); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [vehicleId]);

  const live = Boolean(room?.biddingOpen);
  const target = live ? room?.endsAt : room?.startsAt;
  const countdown = useCountdown(target || null);
  if (failed || !room) return null;
  const ended = !live && String(room.auctionStatus || '').toLowerCase() === 'ended';
  const c = room.commitment;
  const collector = c?.collectedBy === 'platform' ? 'to KAYARD.KE' : c?.collectedBy === 'dealer' ? 'straight to the dealer' : 'using the verified payment instructions';
  const payment = c?.collectionMode === 'manual' ? 'paid using the dealer’s verified instructions' : `paid by M-Pesa ${collector}`;
  const commitText = c?.collectionBlocked ? (c.collectionBlockReason || 'Deposit collection is unavailable. Do not send a payment.') : !c?.required ? 'No bid commitment is required.'
    : `${c.type === 'percent' ? `${c.percent}% of the opening price` : kes(c.amount || 0)} commitment, ${payment}${c.refundable === false ? ' (non-refundable)' : ', refunded if you do not win'}.`;

  return (
    <section aria-label="Auction details" className="rounded-2xl border border-[#cfe3e8] bg-[#f6fbfc] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-black text-[#0A3340]"><Gavel className="w-4 h-4" /> {live ? 'Live auction' : ended ? 'Auction ended' : 'Upcoming auction'}</span>
        {!ended && target && (
          <span className="flex items-center gap-1 text-xs font-bold text-[#176B87]" aria-live="off"><Clock className="w-3 h-3" /> {countdown.expired ? (live ? 'Closing' : 'Starting') : `${live ? 'Ends in' : 'Starts in'} ${countdown.label}`}</span>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-2 text-xs text-[#475569]">
        {room.startsAt && <div><dt className="font-bold text-[#0A3340]">Opens</dt><dd>{eat(room.startsAt)}</dd></div>}
        {room.endsAt && <div><dt className="font-bold text-[#0A3340]">Closes</dt><dd>{eat(room.endsAt)}</dd></div>}
        {room.registrationDeadline && !live && <div><dt className="font-bold text-[#0A3340]">Register by</dt><dd>{eat(room.registrationDeadline)}</dd></div>}
        {Number(room.bidIncrement) > 0 && <div><dt className="font-bold text-[#0A3340]">Bid step</dt><dd>{kes(room.bidIncrement as number)}</dd></div>}
      </dl>
      <p className="text-xs text-[#334155] flex gap-2"><ShieldCheck className="w-4 h-4 shrink-0 text-[#176B87]" /> {commitText}</p>
      <ol className="text-[11px] text-[#64748B] space-y-1">
        <li className="flex gap-2"><Mail className="w-3 h-3 mt-0.5 shrink-0" /> {c?.collectionBlocked ? 'Wait for the organiser to resolve the payment configuration.' : c?.required ? 'Pay the commitment and receive your bidder ID once payment is verified.' : 'Complete bidder registration to receive your bidder ID.'}</li>
        <li className="flex gap-2"><Gavel className="w-3 h-3 mt-0.5 shrink-0" /> Join the room on auction day and bid live; every bid alerts you.</li>
        <li className="flex gap-2"><Trophy className="w-3 h-3 mt-0.5 shrink-0" /> If the reserve is met, the eligible winner receives a certificate and verified balance-payment instructions.</li>
        {c?.required && <li className="flex gap-2"><Undo2 className="w-3 h-3 mt-0.5 shrink-0" /> {c?.refundable === false ? 'Non-refundable commitment: see the published auction terms.' : c?.collectedBy === 'dealer' ? 'Not the winner? Request your commitment back from the dealer.' : 'Not the winner? Follow the published refund instructions for your payment.'}</li>}
      </ol>
      {onOpenRoom && <button type="button" onClick={onOpenRoom} className="w-full rounded-xl bg-[#176B87] px-4 py-2 text-sm font-black text-white">{live ? 'Enter the live room' : ended ? 'View the result' : room.registrationOpen ? 'Register to bid' : 'Open the auction room'}</button>}
    </section>
  );
}
