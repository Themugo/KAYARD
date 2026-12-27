import { useEffect, useState } from 'react';
import { Calendar, Car, MapPin, ShieldCheck, User, FileText } from 'lucide-react';
import { useOptionalAuth } from '../../../context/AuthContext';
import { buildAuthPath } from '../../../utils/authIntent';
import { inspectionApi } from '../services/api';
import type { Booking } from '../types/inspection';
import { bookingStatus, paymentStatus, validReference, matchesBooking, displayPrice } from '../utils/confirmation';
import './inspectionJourney.css';

interface Props { reference: string; onBookings?: () => void; onBack?: () => void }
export default function BookingConfirmation({ reference, onBookings, onBack }: Props) {
  const auth = useOptionalAuth();
  const owner = auth?.user?.id || auth?.user?._id;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ owner: string; reference: string; attempt: number; booking?: Booking; error?: string } | null>(null);
  useEffect(() => {
    if (!auth?.isAuth || auth.loading || auth.sessionStatus === 'error' || !owner || !validReference(reference)) { setResult(null); return; }
    let active = true;
    inspectionApi.getBooking(reference).then(booking => {
      if (!active) return;
      if (!matchesBooking(booking, reference)) throw new Error('Invalid booking response');
      setResult({ owner, reference, attempt, booking: booking as Booking });
    }).catch((error: unknown) => {
      if (!active) return;
      const status = (error as { response?: { status?: number } })?.response?.status;
      setResult({ owner, reference, attempt, error: status === 401 ? 'Your session has expired. Sign in again to view this booking.' : status === 403 || status === 404 ? 'This booking is unavailable or you do not have access.' : 'Could not retrieve the booking. Please retry.' });
    });
    return () => { active = false; };
  }, [auth?.isAuth, auth?.loading, auth?.sessionStatus, owner, reference, attempt]);
  const current = result?.owner === owner && result?.reference === reference && result?.attempt === attempt ? result : null;
  const booking = auth?.isAuth && !auth.loading ? current?.booking : undefined;
  const signIn = buildAuthPath('login', { next: `/?nav=inspection-marketplace&bookingRef=${encodeURIComponent(reference)}` });
  const sections = booking ? [
    { title: 'Vehicle', icon: Car, rows: [['Make', booking.vehicle?.make], ['Model', booking.vehicle?.model], ['Year', booking.vehicle?.year], ['Registration', booking.vehicle?.registration]] },
    { title: 'Inspection location', icon: MapPin, rows: [['County', booking.location?.county], ['Town', booking.location?.town], ['Address', booking.location?.address]] },
    { title: 'Appointment', icon: Calendar, rows: [['Date', booking.scheduledDate], ['Time (East Africa Time)', booking.scheduledTime], ['Service', booking.inspectionType]] },
    { title: 'Independent provider', icon: User, rows: [['Provider', booking.provider?.name], ['Assigned inspector', booking.inspector?.name], ['Package', booking.package?.name]] },
  ] : [];
  return <main className="as-inspection-journey as-booking-confirmation">
    <div className="as-confirmation-shell">
      <header><p>Auto Services / Inspection booking</p><h1>Inspection booking details</h1></header>
      {auth?.loading ? <p role="status">Checking your session…</p> : auth?.sessionStatus === 'error' ? <div role="alert">Could not verify your session. <button onClick={() => void auth.retrySession()}>Retry session</button></div> : !auth?.isAuth || !owner ? <p role="alert">Sign in to view your booking. <a href={signIn}>Sign in</a></p> : !validReference(reference) ? <p role="alert">This booking reference is invalid.</p> : current?.error ? <div role="alert"><p>{current.error}</p><button onClick={() => setAttempt(a => a + 1)}>Retry retrieval</button> <a href={signIn}>Sign in again</a></div> : !booking ? <p role="status">Retrieving your booking…</p> : <>
        <section className="as-confirmation-status" aria-live="polite"><ShieldCheck aria-hidden="true"/><h2>{bookingStatus(booking.status)}</h2><p>Booking reference: <strong>{booking.reference}</strong></p><p>{paymentStatus(booking.paymentStatus)}</p></section>
        <div className="as-review-grid">{sections.map(({title,icon:Icon,rows}) => <section className="as-review-section" key={title}><h3><Icon aria-hidden="true" size={20}/> {title}</h3><dl>{rows.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value ?? 'Not available'}</dd></div>)}</dl></section>)}</div>
        <section className="as-review-section"><h3><FileText aria-hidden="true" size={20}/> Booking charges</h3><p>{displayPrice(booking.totalPrice, booking.currency)}</p><p>{paymentStatus(booking.paymentStatus)}</p></section>
        <p>Independent providers perform inspections. Check My inspections for updates. Payment alone does not establish provider acceptance.</p>
        <div className="as-confirmation-actions"><button onClick={() => setAttempt(a => a + 1)}>Refresh status</button>{booking.provider?.phone && /^\+?[0-9 ()-]{7,20}$/.test(booking.provider.phone) && <a href={`tel:${booking.provider.phone.replace(/[ ()-]/g,'')}`}>Contact provider</a>}</div>
      </>}
      <div className="as-confirmation-actions">{onBookings && <button onClick={onBookings}>My inspections</button>}{onBack && <button onClick={onBack}>Return to Auto Services</button>}</div>
    </div>
  </main>;
}
