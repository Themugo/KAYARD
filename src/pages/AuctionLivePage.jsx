import { useState, useEffect, useRef, useMemo, useCallback, lazy, Suspense } from 'react';
import { Crown, Check, Lock, Zap } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getIdFromPathPrefix } from '../utils/navigation';
import { auctionRegistrationAPI, formatKES } from '../api/api';
import { AuctionEngagementBar, AuctionComments, useAuctionEngagement } from '../components/auction/AuctionEngagement';
import WinnerHandoverPanel from '../components/auction/WinnerHandoverPanel';
import ManualAuctionDeposit from '../components/auction/ManualAuctionDeposit';
import AuctionRefundCard from '../components/auction/AuctionRefundCard';
import AuctionBalanceMethodsCard from '../components/auction/AuctionBalanceMethodsCard';
import WinnerModal from '../components/features/auction/WinnerModal';
import { fetchAuction, fetchAuctionOutcome, fetchAuctionCertificate, initiateAuctionWinnerPayment } from '../services/auctionService';
import { placeBid, BidApiError } from '../services/bidApi';
import { useAuth } from '../context/AuthContext';
const WalletPanel = lazy(() => import('../components/WalletPanel'));
import { loginPathFor } from '../utils/authIntent';
import { syncServerClock } from '../utils/serverClock';
import { useSocket } from '../context/SocketContext';
import { useToast } from '../context/ToastContext';
import { CountdownDisplay } from '../components/CountdownDisplay';
import { AuctionCinematicGallery, AuctionActivityPulse, AuctionBidConfirmation, AuctionWinningCelebration, AuctionMobileActionBar } from '../components/auction/AuctionWowExperience';
import { AuctionDisclaimerInline } from '../components/auction';
import { DomainPremiumHeader, DomainPremiumStats, DomainJourneyRail, DomainTrustStrip } from '../components/ui/DomainPremiumSurface';

export default function AuctionLivePage() {
  // STAGE 3 MARKETPLACE/VEHICLE/AUCTION CONVERGENCE FIX: this app has no
  // react-router <Routes>/<Route> tree (confirmed: src/main.tsx only wraps
  // the app in <BrowserRouter>; src/App.tsx::AuthRouteSurface renders this
  // page directly from a manual `path.startsWith('/auction/')` check, not a
  // <Route path="/auction/:id">). useParams() therefore always returned {},
  // so `id` was undefined on every real navigation and this page always
  // rendered "Auction not found" regardless of which auction was clicked.
  // Read the id the same way the rest of AuthRouteSurface's manual routing
  // already does (see its `vehiclePathMatch` convention) instead of relying
  // on router-provided params that this app's routing never populates.
  const location = useLocation();
  const id = useMemo(() => getIdFromPathPrefix(location.pathname, '/auction/'), [location.pathname]);
  const { user, isAuth } = useAuth();
  const { joinAuction, leaveChannel, connected } = useSocket();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [car, setCar]             = useState(null);
  const [bids, setBids]           = useState([]);
  const [loading, setLoading]     = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [bidAmount, setBidAmount] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [settling, setSettling] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [certificate, setCertificate] = useState(null);
  const [placing, setPlacing]     = useState(false);
  const [registration, setRegistration] = useState(null);
  const [registrationSetup, setRegistrationSetup] = useState(null);
  const [securityPolicy, setSecurityPolicy] = useState(null);
  const [highValueHold, setHighValueHold] = useState(null);
  const [registrationLoading, setRegistrationLoading] = useState(false);
  const [roomState, setRoomState] = useState(null);
  const [currentBid, setCurrentBid] = useState(0);
  const [bidCount, setBidCount]   = useState(0);
  const [bidConfirmation, setBidConfirmation] = useState(false);
  const [lastBidder, setLastBidder] = useState('');
  const bidListRef = useRef(null);

  // Derived from `car` state. Declared here, ahead of every effect below that
  // reads them in a dependency array or callback body — referencing a `const`
  // before its declaration in the same function throws a temporal-dead-zone
  // ReferenceError on every render, which previously made this page crash
  // unconditionally (see AUCTION_360_AUDIT_REPORT).
  const auctionLive = car?.auctionStatus === 'live';
  const manualCollection = roomState?.commitment?.collectionMode === 'manual' || registrationSetup?.config?.commitment?.collectionMode === 'manual';
  const refreshManualState = useCallback(() => { if (!id || !isAuth) return; auctionRegistrationAPI.get(id).then(d=>setRegistration(d.registration||null)).catch(()=>{}); auctionRegistrationAPI.securityPolicy(id).then(d=>setHighValueHold(d.hold||null)).catch(()=>{}); }, [id,isAuth]);
  const commitmentOnly = roomState?.biddingMode === 'commitment_only' || registrationSetup?.config?.biddingMode === 'commitment_only';
  const ended = !auctionLive && (car?.auctionStatus === 'ended' || car?.auctionStatus === 'sold');

  // The canonical auction detail response already includes the public bid
  // history. Fetch it once, and distinguish a genuine 404 from a server or
  // network failure so a transient outage is never mislabeled "not found".
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    if (!id) {
      setCar(null);
      setLoadError({ kind: 'invalid-link' });
      setLoading(false);
      return () => { cancelled = true; };
    }

    fetchAuction(id).then((auctionData) => {
      if (cancelled) return;
      if (!auctionData?.auction) {
        const missing = new Error('Auction record missing from response');
        missing.status = 404;
        throw missing;
      }
      const a = auctionData.auction || {};
      const c = a.car || {};
      const normalized = { ...c, _id: c._id || a.carId || a.id, auctionStatus: (a.status === 'active' ? 'live' : (a.status || c.auctionStatus)), auctionEnd: a.endTime || c.auctionEnd, auctionStartTime: a.startTime || c.auctionStartTime, currentBid: Number(a.highestBid ?? c.currentBid ?? c.price ?? a.startingBid ?? 0), bidsCount: Number(a.bidCount ?? c.bidsCount ?? 0), price: Number(c.price ?? a.startingBid ?? 0), bidIncrement: Number(a.bidIncrement || c.bidIncrement || 0) };
      setCar(normalized);
      setCurrentBid(normalized.currentBid || normalized.price || 0);
      setBidCount(normalized.bidsCount || 0);
      const bs = Array.isArray(auctionData.bids) ? auctionData.bids : [];
      setBids(bs.slice(0, 30));
      const configuredIncrement = Number(a.bidIncrement || c.bidIncrement || 0);
      const minNext = (normalized.currentBid || normalized.price || 0) + (configuredIncrement || 1000);
      setBidAmount(String(minNext));
    }).catch((err) => {
      if (cancelled) return;
      setCar(null);
      const status = Number(err?.status ?? err?.response?.status ?? 0);
      setLoadError({ kind: status === 404 ? 'not-found' : 'unavailable' });
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [id, loadAttempt]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setRoomState(null);
    const refresh = () => auctionRegistrationAPI.room(id)
      .then((data) => { if (!cancelled) { syncServerClock(data.room?.serverTime); setRoomState(data.room || null); } })
      .catch(() => { if (!cancelled) setRoomState(null); });
    void refresh();
    const timer = window.setInterval(refresh, 10000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [id, car?.auctionStatus]);

  useEffect(() => {
    let cancelled = false;
    setRegistration(null); setRegistrationSetup(null); setTermsAccepted(false);
    if (!id || !isAuth) return;
    setRegistrationLoading(true);
    auctionRegistrationAPI.get(id)
      .then((data) => { if (!cancelled) { setRegistration(data.registration || null); setRegistrationSetup(data.setup || null); } })
      .catch((err) => {
        if (!cancelled && err?.response?.status === 403 && err?.response?.data?.message) toast(err.response.data.message, 'error');
      })
      .finally(() => { if (!cancelled) setRegistrationLoading(false); });
    return () => { cancelled = true; };
  }, [id, isAuth, user?.id]);

  // Asynchronous provider callbacks activate (or expire) a pass; the client never assumes payment success.
  useEffect(() => {
    if (!id || !isAuth || registration?.commitment_status !== 'payment_pending') return;
    let cancelled = false;
    const timer = window.setInterval(() => {
      auctionRegistrationAPI.get(id).then((data) => {
        if (!cancelled) setRegistration(data.registration || null);
      }).catch(() => {});
    }, 4000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [id, isAuth, user?.id, registration?.commitment_status]);

  useEffect(() => {
    let cancelled = false;
    if (!id || !isAuth) {
      setSecurityPolicy(null);
      setHighValueHold(null);
      return () => { cancelled = true; };
    }
    auctionRegistrationAPI.securityPolicy(id).then((data) => {
      if (cancelled) return;
      setSecurityPolicy(data.policy || null);
      setHighValueHold(data.hold || null);
    }).catch(() => {
      if (!cancelled) { setSecurityPolicy(null); setHighValueHold(null); }
    });
    return () => { cancelled = true; };
  }, [id, isAuth]);

  useEffect(() => {
    if (!id || !isAuth || String(highValueHold?.status || '').toLowerCase() !== 'pending') return;
    let cancelled = false;
    const refreshHold = async () => {
      try {
        const data = await auctionRegistrationAPI.securityPolicy(id);
        if (!cancelled) {
          setSecurityPolicy(data.policy || null);
          setHighValueHold(data.hold || null);
        }
      } catch {
        // Keep the pending state visible and retry without claiming payment failed.
      }
    };
    const timer = window.setInterval(refreshHold, 5000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [id, isAuth, highValueHold?.status]);

  useEffect(() => {
    if (!id || !isAuth) { setOutcome(null); return; }
    const status = String(car?.auctionStatus || '').toLowerCase();
    if (!['ended', 'sold'].includes(status)) return;
    fetchAuctionOutcome(id).then((data) => setOutcome(data.outcome || null)).catch(() => setOutcome(null));
  }, [id, isAuth, car?.auctionStatus]);

  const handleRegister = async () => {
    if (!isAuth) { navigate(loginPathFor(location)); return; }
    if (roomState?.biddingRoomClosed || roomState?.registrationOpen === false) {
      toast('Bidding room is closed. You can watch the live auction, but new bidders cannot join.', 'info');
      return;
    }
    const termsVersion = registrationSetup?.config?.termsVersion;
    if (!termsVersion || !termsAccepted) { toast('Review and accept the current auction terms before registering.', 'error'); return; }
    try {
      setRegistrationLoading(true);
      const data = await auctionRegistrationAPI.register(id, { termsVersion, acceptTerms: termsAccepted, idempotencyKey: `${id}:${user?.id}:registration` });
      setRegistration(data.registration);
      toast(data.registration?.status === 'active' ? 'Registration complete. You are cleared to bid.' : 'Registration started. Complete the required commitment to activate bidding.', 'success');
    } catch (err) {
      toast(err.response?.data?.message || 'Unable to register for this auction', 'error');
    } finally { setRegistrationLoading(false); }
  };

  const handleRefreshEligibility = async () => {
    try {
      setRegistrationLoading(true);
      const data = await auctionRegistrationAPI.refreshEligibility(id);
      setRegistration(data.registration || null);
      const status = data.registration?.status;
      toast(status === "active"
        ? "Eligibility confirmed. Your bidder pass is now active."
        : status === "pending_commitment"
          ? "Eligibility confirmed. Complete the required bidder commitment to activate your pass."
          : "Some bidder requirements are still outstanding. Review your profile and try again.", status === "active" ? "success" : "info");
    } catch (err) {
      toast(err.response?.data?.message || "Unable to re-check bidder eligibility", "error");
    } finally {
      setRegistrationLoading(false);
    }
  };

  const handleCommitment = async () => {
    if (roomState?.biddingRoomClosed) {
      toast('Bidding room is closed. An incomplete registration cannot be activated after bidding starts.', 'info');
      return;
    }
    try {
      setRegistrationLoading(true);
      const data = await auctionRegistrationAPI.initiateCommitment(id);
      setRegistration(data.registration);
      toast('M-Pesa commitment initiated. Complete the payment on your phone; your bidder pass activates after provider confirmation.', 'info');
    } catch (err) {
      toast(err.response?.data?.message || 'Unable to initiate auction commitment', 'error');
    } finally { setRegistrationLoading(false); }
  };

  // Join auction room via Socket.IO
  useEffect(() => {
    if (!id) return;
    const channel = joinAuction(id, {
      onBid: (newBid) => {
        setCurrentBid(newBid.amount);
        setBidCount(prev => prev + 1);
        setBids(prev => [newBid, ...prev].slice(0, 30));
        setLastBidder(newBid?.bidderTag || 'Another bidder');
        const minNext = newBid.amount + Number(registrationSetup?.config?.bidIncrement || roomState?.bidIncrement || car?.bidIncrement || 1000);
        setBidAmount(String(minNext));
        bidListRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      },
      onCarUpdate: (updated) => {
        const endedEvent = updated?.auction_status === 'ended' || updated?.auctionStatus === 'ended' || updated?.event === 'auctionEnded' || updated?.phase === 'ended';
        const current = Number(updated?.currentBid ?? updated?.highestBid ?? 0);
        if (current > 0) setCurrentBid(current);
        if (updated?.auctionEnd || updated?.newEndTime) setCar((prev) => prev ? { ...prev, auctionEnd: updated.auctionEnd || updated.newEndTime } : prev);
        if (endedEvent) {
          setCar((prev) => prev ? { ...prev, auctionStatus: 'ended', allowBid: false } : prev);
          toast('Auction has ended. The authoritative outcome is now being prepared.', 'info');
        }
      },
    });
    return () => { if (channel) leaveChannel(channel); };
  }, [id, connected, joinAuction, leaveChannel, registrationSetup?.config?.bidIncrement, roomState?.bidIncrement, car?.bidIncrement]);

  // Reconcile periodically with the authoritative auction read model. Socket.IO
  // is the fast path, but the browser must never remain stale indefinitely when
  // a websocket is interrupted, a mobile network changes, or an event is missed.
  useEffect(() => {
    if (!id || !car || ended) return;
    const refreshAuthoritativeState = async () => {
      try {
        const data = await fetchAuction(id);
        const a = data.auction || {};
        const c = a.car || {};
        const nextStatus = a.status === 'active' ? 'live' : (a.status || c.auctionStatus);
        const nextCurrentBid = Number(a.highestBid ?? c.currentBid ?? c.price ?? a.startingBid ?? 0);
        const nextBidCount = Number(a.bidCount ?? c.bidsCount ?? 0);
        setCar((previous) => previous ? {
          ...previous,
          ...c,
          auctionStatus: nextStatus,
          auctionEnd: a.endTime || c.auctionEnd || previous.auctionEnd,
          auctionStartTime: a.startTime || c.auctionStartTime || previous.auctionStartTime,
          currentBid: nextCurrentBid,
          bidsCount: nextBidCount,
          bidIncrement: Number(a.bidIncrement || c.bidIncrement || previous.bidIncrement || 1000),
        } : previous);
        setCurrentBid(nextCurrentBid);
        setBidCount(nextBidCount);
        if (Array.isArray(data.bids) && data.bids.length) setBids(data.bids.slice(0, 30));
      } catch {
        // Preserve the last known authoritative state; socket reconnect and the
        // next reconciliation attempt will recover without flashing an error.
      }
    };
    void refreshAuthoritativeState();
    const intervalMs = connected ? 30000 : 10000;
    const timer = window.setInterval(refreshAuthoritativeState, intervalMs);
    return () => window.clearInterval(timer);
  }, [id, car?.auctionStatus, ended, connected]);

  const handlePlaceBid = async () => {
    if (!isAuth || registration?.status !== 'active' || !roomState?.biddingOpen) { toast('This is a watch-only room until your registered bidder pass is active and bidding opens.', 'info'); return; }
    const amount = Number(bidAmount);
    const threshold = Number(securityPolicy?.highValueBidThresholdKes || 5000000);
    if (amount > threshold && !['held', 'applied'].includes(String(highValueHold?.status || '').toLowerCase())) {
      toast('Complete the high-value security deposit and wait for M-Pesa confirmation before bidding above the threshold.', 'error');
      return;
    }
    if (amount <= currentBid) {
      toast(`Bid must be above ${formatKES(currentBid)}`, 'error'); return;
    }
    setPlacing(true);
    try {
      const data = await placeBid(id, amount);
      if (data.marketConfirmed === true) { toast('Your bid is confirmed.', 'success'); }
      else { setBidConfirmation(true); toast('Bid request sent. Complete the KAYARD.KE M-Pesa confirmation to make the bid market-active.', 'info'); }
    } catch (err) {
      toast(err instanceof BidApiError ? err.message : err?.response?.data?.message || 'Failed to place bid', 'error');
    } finally {
      setPlacing(false);
    }
  };

  const handleHighValueDeposit = async () => {
    if (!isAuth) { navigate(loginPathFor(location)); return; }
    try {
      setRegistrationLoading(true);
      const data = await auctionRegistrationAPI.initiateHighValueDeposit(id);
      setHighValueHold(data.hold || data.securityHold || { status: "pending" });
      toast("M-Pesa security deposit initiated. Complete the prompt; bidding remains blocked until provider confirmation.", "info");
    } catch (err) {
      toast(err.response?.data?.message || "Unable to initiate high-value security deposit", "error");
    } finally {
      setRegistrationLoading(false);
    }
  };

  const handleWinnerSettlement = async () => {
    if (!isAuth || !outcome) { navigate(loginPathFor(location)); return; }
    setSettling(true);
    try {
      const mode = String(outcome.settlement_mode || registrationSetup?.config?.settlement?.mode || 'direct');
      if (mode === 'escrow' && outcome.escrow_id) {
        navigate(`/?nav=escrow&escrowId=${encodeURIComponent(outcome.escrow_id)}`);
        return;
      }
      if (commitmentOnly && mode === 'direct') { document.getElementById('auction-dealer-balance')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      const phone = String(user?.phone || '').trim();
      if (!phone || user?.phoneVerified !== true) { toast('A verified phone number is required to initiate winner payment. Update your profile first.', 'error'); navigate('/?nav=profile'); return; }
      const payment = await initiateAuctionWinnerPayment(id, phone);
      if (payment?.success === false) throw new Error(payment.message || 'Winner payment is already being processed');
      setOutcome((previous) => previous ? { ...previous, payment_status: 'pending' } : previous);
      toast('Winner payment initiated. Complete the M-Pesa prompt; settlement is not complete until provider confirmation.', 'info');
    } catch (err) {
      toast(err?.message || 'Unable to initiate winner settlement', 'error');
    } finally { setSettling(false); }
  };

  useEffect(() => {
    if (!id || !isAuth || !ended || !outcome || !['payment_due', 'payment_pending'].includes(String(outcome.status || '').toLowerCase())) return;
    let cancelled = false;
    const refreshOutcome = async () => {
      try {
        const data = await fetchAuctionOutcome(id);
        if (!cancelled && data?.outcome) setOutcome(data.outcome);
      } catch {
        // Preserve the last authoritative outcome; retry on the next interval.
      }
    };
    const timer = window.setInterval(refreshOutcome, 10000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [id, isAuth, ended, outcome?.status, outcome?.payment_status]);

  const formatTime = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const bidIncrement = Number(registrationSetup?.config?.bidIncrement || roomState?.bidIncrement || car?.bidIncrement || 1000);
  const minBid = currentBid + bidIncrement;
  const isOwner = Boolean(user?.id && car?.dealer && (String(user.id) === String(car.dealer.id || car.dealer._id || car.dealer)));
  const scheduled = !auctionLive && !ended && car?.auctionStatus === 'draft';
  const [engagement, setEngagement] = useAuctionEngagement(id, isAuth);
  const myTag = registration?.bidder_number || registration?.bidderNumber || '';
  const myBestBid = myTag ? bids.filter(b => b.bidderTag === myTag).reduce((m, b) => Math.max(m, Number(b.amount || 0)), 0) : 0;
  const topBid = bids.reduce((best, bid) => Number(bid.amount || 0) > Number(best?.amount || 0) ? bid : best, null);
  const userWon = ended && Boolean(user?.id && outcome?.winner_user_id && String(user.id) === String(outcome.winner_user_id));

  if (loading) return <div className="page loading-center" role="status" aria-live="polite" aria-label="Loading auction details"><div className="spinner" /></div>;
  if (!car && loadError) {
    const isNotFound = loadError.kind === 'not-found' || loadError.kind === 'invalid-link';
    return (
      <div className="page auction-live-premium" style={{ background: 'var(--bg)' }}>
        <div className="container" style={{ maxWidth: 760, margin: '0 auto', paddingTop: 48, paddingBottom: 64 }}>
          <section className="card" role="alert" aria-live="assertive" style={{ padding: 28, borderRadius: 20, background: 'var(--surface)', border: '1px solid var(--border)' }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: 'var(--text-muted)' }}>KAYARD.KE AUCTION ROOM</p>
            <h1 style={{ margin: '10px 0 8px', fontSize: 26, lineHeight: 1.2, fontWeight: 800, color: 'var(--text)' }}>
              {isNotFound ? 'This auction is unavailable' : 'We could not load this auction'}
            </h1>
            <p style={{ margin: 0, maxWidth: 560, lineHeight: 1.65, color: 'var(--text-muted)' }}>
              {isNotFound
                ? 'This auction may have been withdrawn, is no longer published, or the link may be incorrect.'
                : 'KAYARD.KE could not retrieve the auction details right now. Please retry, or return to the auction list and open the listing again.'}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 22 }}>
              {!isNotFound && <button type="button" className="btn btn-primary btn-sm" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Try again</button>}
              <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/?nav=discovery')}>Back to auctions</button>
            </div>
          </section>
        </div>
      </div>
    );
  }
  if (!car) return <div className="page loading-center" role="status">Auction details are unavailable.</div>;

  return (
    <div className="page auction-live-premium" style={{ background: 'var(--bg)' }}>
      <div className="container" style={{ paddingTop: 32, paddingBottom: 32 }}>
        <DomainPremiumHeader domain="auction" kicker="KAYARD.KE AUCTION ROOM · LIVE MARKET" title={ended ? 'The auction room has closed.' : car.title} description={ended ? 'The vehicle is now in its authoritative post-auction journey.' : 'A focused live room for bidding, market pulse and the next settlement step—without leaving the vehicle context.'} meta={<><span>{auctionLive ? 'Live bidding' : ended ? 'Auction concluded' : 'Registration'}</span><span>{bidCount} bids</span>{currentBid > 0 && <span>{formatKES(currentBid)}</span>}</>} action={<button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/?nav=discovery')}>← All Auctions</button>} />
        <DomainPremiumStats domain="auction" items={[{ label: scheduled ? 'Starting bid' : 'Current bid', value: currentBid > 0 ? formatKES(currentBid) : '—', detail: scheduled ? 'Published opening value' : 'Authoritative live value' }, { label: 'Bids', value: bidCount, detail: 'Live bid count' }, { label: 'Room', value: auctionLive ? 'Open' : ended ? 'Closed' : 'Registration', detail: 'Canonical auction state' }, { label: 'Connection', value: connected ? 'Live' : 'Reconnecting', detail: 'Auction market stream' }]} />
        <DomainJourneyRail domain="auction" steps={[{ label: 'Register', state: ended ? 'complete' : registration ? 'complete' : 'current' }, { label: 'Bid', state: ended ? 'complete' : auctionLive ? 'current' : 'pending' }, { label: 'Outcome', state: ended ? 'current' : 'pending' }, { label: 'Settlement', state: 'pending' }, { label: 'Fulfilment', state: 'pending' }]} />
        <DomainTrustStrip domain="auction" items={[{ label: scheduled ? 'Published auction data' : 'Authoritative bid stream' }, { label: 'Bidding lock enforced' }, { label: 'Dealer settlement policy' }, { label: 'Escrow only when selected' }]} />
        {id && <div style={{ margin: '12px 0' }}><AuctionEngagementBar auctionId={id} state={engagement} setState={setEngagement} isAuth={isAuth} onNeedLogin={() => navigate(loginPathFor(location))} onMessage={(m) => toast(m, 'info')} /></div>}
        {ended && isAuth && registration && !userWon && !manualCollection && <div style={{ margin: '12px 0' }}><Suspense fallback={null}><WalletPanel auctionId={String(car.id || id)} /></Suspense></div>}
        {ended && userWon && <AuctionWinningCelebration title={car.title} amount={Number(outcome?.winning_amount || topBid?.amount || currentBid || 0)} onSettle={settling || ['paid', 'success'].includes(String(outcome?.payment_status || '').toLowerCase()) || outcome?.status !== 'payment_due' ? undefined : handleWinnerSettlement} onHistory={() => navigate('/?nav=discovery')} />}
        {ended && userWon && <section className="card" aria-live="polite" style={{ margin: '12px 0', padding: 16 }}>
          <strong>Winner payment status</strong>
          <p style={{ marginTop: 6, fontSize: 13, color: 'var(--text-muted)' }}>
            {['paid', 'success'].includes(String(outcome?.payment_status || '').toLowerCase()) || outcome?.status === 'completed'
              ? 'Payment confirmed. Continue with the handover and fulfilment steps.'
              : ['pending', 'processing'].includes(String(outcome?.payment_status || '').toLowerCase())
                ? 'Payment request submitted. Waiting for M-Pesa confirmation; do not make another payment.'
                : outcome?.status === 'payment_due'
                  ? `Payment due: ${formatKES(Number(outcome?.payment_due_amount ?? outcome?.winning_amount ?? 0))}.`
                  : `Current settlement state: ${String(outcome?.status || 'being prepared').replace(/_/g, ' ')}.`}
          </p>
        </section>}
        {ended && userWon && <div style={{ margin: '12px 0' }}><button type="button" className="btn btn-outline" style={{ minHeight: 44 }} onClick={() => fetchAuctionCertificate(id).then((d) => setCertificate(d.certificate)).catch(() => toast('Your certificate is not available yet. Please try again shortly.', 'error'))}>View winner certificate</button></div>}
        {ended && isAuth && registration && !userWon && !isOwner && !manualCollection && <AuctionRefundCard auctionId={id} />}
        {manualCollection && isAuth && registration && !isOwner && (ended || (auctionLive && registration.status!=='active')) && <ManualAuctionDeposit auctionId={id} onChange={refreshManualState}/>}
        {manualCollection && isAuth && registration?.status==='active' && !isOwner && !auctionLive && !ended && <details><summary>Optional high-value bidder security (for bids above platform threshold)</summary><ManualAuctionDeposit auctionId={id} type="high_value_deposit" onChange={refreshManualState}/></details>}
        {manualCollection && ended && isAuth && highValueHold && !isOwner && <ManualAuctionDeposit auctionId={id} type="high_value_deposit" onChange={refreshManualState}/>}
        {ended && userWon && <div id="auction-dealer-balance"><AuctionBalanceMethodsCard auctionId={id} /></div>}
        {ended && userWon && <WinnerHandoverPanel auctionId={id} refreshKey={outcome?.status} />}
        <WinnerModal certificate={certificate} onClose={() => setCertificate(null)} onPayBalance={settling ? undefined : () => { setCertificate(null); handleWinnerSettlement(); }} />
        {/* STAGE 12 PHASE B: symmetric with AuctionWinningCelebration above --
            this is the one-time, genuinely meaningful "auction just ended"
            transition for everyone who isn't the winner (including a losing
            bidder or a spectator), not a repeating/decorative update, so it
            gets the same role="status"/aria-live="polite" treatment. */}
        {ended && !userWon && <div className="auction-wow-win auction-wow-ended-neutral" role="status" aria-live="polite"><div className="auction-wow-trophy" aria-hidden="true"><span>✓</span></div><div className="auction-wow-win-copy"><span className="auction-wow-overline">AUCTION CONCLUDED</span><h2>The room has closed.</h2><p>{car.title} has moved into its post-auction journey.</p></div></div>}


        <div className="grid-sidebar-right" style={{ gap: 28, gridTemplateColumns: '1fr 380px' }}>

          {/* ─── LEFT: Car + Bid History ─── */}
          <div>
            <AuctionCinematicGallery title={car.title} images={car.images} status={auctionLive ? 'live' : car.auctionStatus} inspected={car.inspectionStatus === 'passed' || car.inspectionStatus === 'completed'} escrow={Boolean(car.escrowEnabled)} />
            {!ended && <div className="card" style={{ padding: 16, marginTop: 12 }}>
              <strong>Inspect before you bid</strong>
              <p style={{ fontSize: 13, margin: '6px 0 12px' }}>Review this vehicle and request an independent pre-purchase inspection from listed auto service providers.</p>
              <a className="btn btn-outline" href={`/cars/${encodeURIComponent(id)}`}>Request pre-purchase inspection</a>
            </div>}
            {auctionLive && <AuctionActivityPulse currentBid={currentBid} bidCount={bidCount} endsAt={car.auctionEnd} connected={connected} recentBidder={lastBidder} />}

            {/* Car specs strip */}
            <div className="card" style={{ padding: '16px 20px', marginBottom: 20 }}>
              <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                {[
                  { label: 'Brand', val: car.brand },
                  { label: 'Year', val: car.year },
                  { label: 'Fuel', val: car.fuel },
                  { label: 'Trans.', val: car.transmission },
                  { label: 'Mileage', val: car.mileage ? `${Number(car.mileage).toLocaleString()} km` : null },
                  { label: 'Location', val: car.location?.city },
                ].filter(s => s.val).map(s => (
                  <div key={s.label}>
                    <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{s.label}</div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{s.val}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bid History */}
            <div className="card">
              <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '1rem' }}>Bid History</h3>
                <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{bidCount} bids</span>
              </div>
              {myTag && auctionLive && (
                <div data-testid="my-standing" style={{ padding: '10px 20px', fontSize: 13, borderBottom: '1px solid var(--border)', background: 'var(--surface)' }}>
                  Your bidder ID: <strong>{myTag}</strong> · {!myBestBid ? 'You have not bid yet' : topBid && topBid.bidderTag === myTag ? `You are leading at ${formatKES(myBestBid)}` : `Outbid — your best ${formatKES(myBestBid)}, current ${formatKES(currentBid)}`}
                </div>
              )}
              <div ref={bidListRef} style={{ maxHeight: 340, overflowY: 'auto', padding: '8px 0' }}>
                {bids.length === 0 ? (
                  <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>
                    No bids yet — be the first!
                  </div>
                ) : bids.map((bid, i) => (
                  <div key={bid._id || i} className="bid-row" style={{ padding: '12px 20px', display: 'flex', flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <div style={{
                        width: 32, height: 32, borderRadius: '50%',
                        background: i === 0 ? 'var(--brand)' : 'var(--surface)',
                        border: `1px solid ${i === 0 ? 'var(--brand)' : 'var(--border)'}`,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 12, fontWeight: 700,
                        color: i === 0 ? 'var(--color-navy-900)' : 'var(--text-muted)',
                      }}>
                        {i === 0 ? <Crown size={16} aria-label="Highest bid" /> : `#${bidCount - i}`}
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>
                          {bid.bidderTag || 'Bidder'}{myTag && bid.bidderTag === myTag && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: 'var(--brand-light)' }}>YOU</span>}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatTime(bid.createdAt)}</div>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 600, fontSize: '1rem', color: i === 0 ? 'var(--brand-light)' : 'var(--text)' }}>
                        {formatKES(bid.amount)}
                      </div>
                      {bid.mpesaPaid && (
                        <span style={{ fontSize: 10, color: 'var(--green)', display: 'inline-flex', alignItems: 'center', gap: 3 }}><Check size={11} aria-hidden="true" /> M-Pesa confirmed</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ─── RIGHT: Bid Panel ─── */}
          <div>
            <div style={{ position: 'sticky', top: 88 }}>

              {/* Current Bid Display */}
              <div className="card" style={{ padding: 24, marginBottom: 16, border: '1px solid rgba(23, 107, 135, 0.3)' }}>
                <div style={{ textAlign: 'center', marginBottom: 20 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
                    {bidCount > 0 ? 'Current Leading Bid' : 'Starting Price'}
                  </div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '2.4rem', fontWeight: 700, color: 'var(--brand-light)', lineHeight: 1 }}>
                    {formatKES(currentBid || car.price)}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>
                    {bidCount} bid{bidCount !== 1 ? 's' : ''}
                  </div>
                </div>

                {/* Countdown */}
                {(scheduled ? (roomState?.startsAt || car.auctionStartTime) : (roomState?.endsAt || car.auctionEnd)) && (
                  <div style={{ textAlign: 'center', marginBottom: 20 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>{scheduled ? 'Auction starts in' : 'Time remaining'}</div>
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <div className="auction-wow-countdown-frame"><CountdownDisplay endTime={scheduled ? (roomState?.startsAt || car.auctionStartTime) : (roomState?.endsAt || car.auctionEnd)} /></div>
                    </div>
                  </div>
                )}

                {/* Bid increment chips */}
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>Quick Amounts</div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {[minBid, minBid + bidIncrement, minBid + (bidIncrement * 2), minBid + (bidIncrement * 3)].map(amt => (
                      <button
                        key={amt}
                        onClick={() => setBidAmount(String(amt))}
                        style={{
                          background: bidAmount === String(amt) ? 'var(--brand)' : 'var(--surface)',
                          color: bidAmount === String(amt) ? 'var(--color-navy-900)' : 'var(--text-muted)',
                          border: `1px solid ${bidAmount === String(amt) ? 'var(--brand)' : 'var(--border)'}`,
                          borderRadius: 6, padding: '6px 10px', fontSize: 12, cursor: 'pointer',
                          fontWeight: bidAmount === String(amt) ? 700 : 400,
                        }}
                      >
                        {formatKES(amt)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Bid Amount Input */}
                <div className="input-group" style={{ marginBottom: 12 }}>
                  <label className="input-label">Your Bid (KES)</label>
                  <input
                    className="input"
                    type="number"
                    disabled={!roomState?.biddingOpen || !isAuth || registration?.status !== 'active'}
                    placeholder={`Min: ${minBid.toLocaleString()}`}
                    value={bidAmount}
                    onChange={e => setBidAmount(e.target.value)}
                    min={minBid}
                  />
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Minimum: {formatKES(minBid)}
                  </div>
                </div>

                {/* Verified payment identity */}
                <div className="card" style={{ padding: 14, marginBottom: 20, background: 'var(--surface)', border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 5 }}>Bid confirmation</div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{commitmentOnly ? 'Your verified bidder pass authorizes bids.' : 'M-Pesa confirmation uses your verified profile number.'}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 5 }}>{user?.phone ? `Verified number ending ${String(user.phone).slice(-4)}` : 'A verified phone number is required to bid.'}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>{commitmentOnly ? 'Your confirmed commitment unlocks live bids. No new per-bid payment is requested.' : `A KES ${Number(securityPolicy?.bidConfirmationFeeKes ?? 1)} M-Pesa confirmation payment is requested for each bid; the bid amount itself is not collected at bid placement.`}</div>
                  {Number(bidAmount) > Number(securityPolicy?.highValueBidThresholdKes || 5000000) && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>Platform risk control: bids above {formatKES(Number(securityPolicy?.highValueBidThresholdKes || 5000000))} require a confirmed {formatKES(Number(securityPolicy?.highValueDepositKes || 50000))} auction security deposit before bidding.</div>}
                </div>

                {!registrationLoading && !registration?.id && !isOwner && !auctionLive ? null : null}
                {auctionLive && !isOwner && registration?.status === 'active'
                  && Number(bidAmount) > Number(securityPolicy?.highValueBidThresholdKes || 5000000)
                  && !['held', 'applied'].includes(String(highValueHold?.status || '').toLowerCase()) && (
                  <div className="card" style={{ padding: 14, marginBottom: 12, border: '1px solid rgba(234,179,8,0.45)' }}>
                    <strong style={{ display: 'block', marginBottom: 6 }}>High-value bidder security</strong>
                    <p style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 10 }}>
                      A confirmed {formatKES(Number(securityPolicy?.highValueDepositKes || 50000))} security deposit is required before bids above {formatKES(Number(securityPolicy?.highValueBidThresholdKes || 5000000))} can be accepted.
                    </p>
                    {manualCollection ? <ManualAuctionDeposit auctionId={id} type="high_value_deposit" onChange={refreshManualState}/> : String(highValueHold?.status || '').toLowerCase() === 'pending'
                      ? <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Awaiting M-Pesa confirmation. Bids above the threshold remain blocked.</p>
                      : <button className="btn btn-gold btn-full" onClick={handleHighValueDeposit} disabled={registrationLoading || !user?.phone || user?.phoneVerified !== true}>
                          {registrationLoading ? 'Starting payment…' : `Pay ${formatKES(Number(securityPolicy?.highValueDepositKes || 50000))} security deposit`}
                        </button>}
                  </div>
                )}
                {auctionLive && !isOwner && registration?.status !== 'active' ? (
                  <div className="card" style={{ padding: 16, background: 'var(--surface)', border: '1px solid rgba(234,179,8,0.35)' }}>
                    <strong style={{ display: 'block', marginBottom: 8 }}>👀 Bidding room closed — watching only</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
                      This auction is already live. New bidders cannot join after bidding starts. You can watch the live bids, countdown and auction activity here.
                    </div>
                    {registration?.status === 'pending_commitment' && (
                      <div style={{ marginTop: 10, color: 'var(--text-muted)', fontSize: 11 }}>
                        Your registration was not activated before bidding started, so no new commitment can be initiated now.
                      </div>
                    )}
                  </div>
                ) : auctionLive && !isOwner && registration?.status === 'active' ? (
                  <button
                    className="btn btn-gold btn-full btn-lg"
                    onClick={handlePlaceBid}
                    disabled={placing || !roomState?.biddingOpen || !bidAmount || Number(bidAmount) < minBid}
                  >
                    {placing ? <><div className="spinner" style={{ width: 18, height: 18 }} /> Placing...</> : <><Zap size={16} aria-hidden="true" /> Place Bid</>}
                  </button>
                ) : isOwner ? (
                  <div style={{ textAlign: 'center', padding: 12, color: 'var(--text-muted)', fontSize: 13 }}>
                    You cannot bid on your own listing.
                  </div>
                ) : !auctionLive && car.auctionStatus !== 'ended' && car.auctionStatus !== 'sold' ? (
                  <div className="card" style={{ padding: 16, background: 'var(--surface)' }}>
                    <strong style={{ display: 'block', marginBottom: 8 }}>Registration before bidding</strong>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6, marginBottom: 12 }}>
                      Register before the auction starts. Once bidding begins, the room closes to new bidders and becomes watch-only for everyone who is not already active.
                    </div>
                    {registrationSetup?.config?.termsVersion && !registration && (
                      <label style={{ display: 'flex', gap: 9, alignItems: 'flex-start', marginBottom: 12, fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                        <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} style={{ marginTop: 2 }} />
                        <span>I have reviewed and accept the auction terms presented for this auction (version <strong>{registrationSetup.config.termsVersion}</strong>).</span>
                      </label>
                    )}
                    {!isAuth ? (
                      <button className="btn btn-gold btn-full" onClick={() => navigate(loginPathFor(location))}>Sign in to register</button>
                    ) : registration?.status === 'active' ? (
                      <div style={{ color: 'var(--green)', fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Check size={13} aria-hidden="true" /> You are registered and cleared to bid when the auction opens.</div>
                    ) : registration?.status === 'pending_eligibility' ? (
                      <>
                        <div style={{ padding: 12, marginBottom: 10, borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)', fontSize: 11, color: 'var(--text-muted)' }}>
                          <strong style={{ color: 'var(--text)' }}>Verification required before your bidder pass can activate.</strong>
                          {Array.isArray(registration?.eligibility_snapshot?.blockers) && registration.eligibility_snapshot.blockers.length > 0 && (
                            <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                              {registration.eligibility_snapshot.blockers.map((blocker) => <li key={blocker}>{String(blocker).replace(/_/g, ' ')}</li>)}
                            </ul>
                          )}
                        </div>
                        <button className="btn btn-gold btn-full" onClick={handleRefreshEligibility} disabled={registrationLoading || !roomState?.registrationOpen}>
                          {registrationLoading ? 'Checking requirements…' : 'Re-check my eligibility'}
                        </button>
                      </>
                    ) : !roomState?.registrationOpen ? (
                      <div style={{ color: 'var(--red)', fontSize: 12 }}>Registration is closed. You may watch when the auction goes live.</div>
                    ) : !registration ? (
                      <button className="btn btn-gold btn-full" onClick={handleRegister} disabled={registrationLoading}>Register for this auction</button>
                    ) : registration.status === 'pending_commitment' || registration.commitment_status === 'payment_pending' ? (
                      <>
                        <div style={{ padding: 12, marginBottom: 10, borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)', fontSize: 11, color: 'var(--text-muted)' }}>
                          <strong style={{ color: 'var(--text)' }}>Bidder commitment:</strong> {formatKES(Number(registration.commitment_amount || 0))} · {(roomState?.commitment ?? registrationSetup?.config?.commitment)?.refundable === false ? 'non-refundable' : 'refundable according to the published terms'}
                        </div>
                        {manualCollection ? <ManualAuctionDeposit auctionId={id} onChange={refreshManualState}/> : <button className="btn btn-gold btn-full" onClick={handleCommitment} disabled={registrationLoading || registration.commitment_status === 'payment_pending'}>
                          {registration.commitment_status === 'payment_pending' ? 'Awaiting M-Pesa confirmation…' : 'Pay bidder commitment'}
                        </button>}
                      </>
                    ) : (
                      <div style={{ color: 'var(--red)', fontSize: 12 }}>Registration is not currently eligible for bidding. Complete the required verification first.</div>
                    )}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: 12, background: 'rgba(239,68,68,0.05)', borderRadius: 8 }}>
                    <span style={{ color: 'var(--red)', fontSize: 13 }}>This auction has ended.</span>
                  </div>
                )}
              </div>

              {/* Escrow info */}
              <div className="card" style={{ padding: 16 }}>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.7 }}>
                  <strong style={{ color: 'var(--text)', display: 'block', marginBottom: 6 }}><Lock size={13} aria-hidden="true" style={{ marginRight: 6, verticalAlign: '-2px' }} />How Bidding Works</strong>
                  <p>1. Complete any required commitment using the confirmed payment prompt before registration closes. An eligible, confirmed bidder receives an anonymous bidder ID.</p>
                  <p>2. On auction day, bid live. Every bid is confirmed through KAYARD.KE's M-Pesa flow and you are alerted the moment you are outbid.</p>
                  <p>3. When the auction closes, the eligible winning bidder receives a winner certificate if the published reserve and auction rules are satisfied. Settlement of the balance follows the auction's published <strong>{String(registrationSetup?.config?.settlement?.mode || outcome?.settlement_mode || 'direct') === 'escrow' ? 'escrow' : 'direct settlement'}</strong> rule, using the dealer's payment methods.</p>
                  <p>4. {(roomState?.commitment ?? registrationSetup?.config?.commitment)?.refundable === false ? 'This auction\'s commitment is non-refundable under its published terms.' : 'If you do not win, follow the applicable refund process shown on this page; refund completion depends on the recorded custody and published policy.'} Collection and ownership transfer follow the controlled post-auction workflow.</p>
                </div>
              </div>

              {/* Auction Organizer */}
              <AuctionDisclaimerInline className="auction-live-disclaimer" />

              {car.dealer && (
                <div className="card" style={{ padding: 16, marginTop: 12 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Auction Organizer</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--brand)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--color-navy-900)', fontWeight: 700 }}>
                      {(car.dealer?.name || 'A')[0].toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{car.dealer?.name}</div>
                      {car.dealer?.dealerRating && (
                        <div style={{ color: 'var(--brand)', fontSize: 12 }}>★ {car.dealer.dealerRating}/5</div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        {id && <div style={{ marginTop: 16 }}><AuctionComments auctionId={id} isAuth={isAuth} myTag={myTag} canModerate={Boolean(user?.id && car?.dealer && String(car.dealer?._id || car.dealer?.id || car.dealer) === String(user.id))} onNeedLogin={() => navigate(loginPathFor(location))} /></div>}
      </div>
      <AuctionBidConfirmation amount={Number(bidAmount || 0)} open={bidConfirmation} onClose={() => setBidConfirmation(false)} />
      <AuctionMobileActionBar
        live={auctionLive && isAuth && registration?.status === 'active' && Boolean(roomState?.biddingOpen)}
        canBid={Boolean((!isAuth || (isAuth && !isOwner && registration?.status === 'active' && bidAmount && Number(bidAmount) >= minBid && (Number(bidAmount) <= Number(securityPolicy?.highValueBidThresholdKes || 5000000) || ['held', 'applied'].includes(String(highValueHold?.status || '').toLowerCase())))))}
        label={!isAuth ? 'Sign in to bid' : registration?.status !== 'active' ? 'Registration required' : Number(bidAmount) > Number(securityPolicy?.highValueBidThresholdKes || 5000000) && !['held', 'applied'].includes(String(highValueHold?.status || '').toLowerCase()) ? 'Deposit required' : 'Place bid'}
        amount={bidAmount}
        onBid={handlePlaceBid}
        disabled={placing}
      />
    </div>
  );
}
