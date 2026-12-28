import { useCallback, useEffect, useState } from 'react';
import { personalAuctionAPI } from '../../api/api';
import { useToast } from '../../context/ToastContext';

// Personal-account auction setup. KAYARD.KE fixes the rules; the seller sets only price, optional reserve, dates, collection place and the terms.
// Auctions must first be switched on for the account by KAYARD.KE, and each car still passes the platform's safety checks before it can go live.
const pad = (n) => String(n).padStart(2, '0');
const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toIso = (v) => (v ? new Date(v).toISOString() : null);
const idOf = (c) => c.id || c._id;
const rows = (res) => res?.cars || res?.data || res?.listings || (Array.isArray(res) ? res : []);
const empty = { startingBid: '', reservePrice: '', startsAt: '', endsAt: '', collectionLocation: '', collectionInstructions: '', termsAccepted: false };
const input = { width: '100%', padding: '11px 12px', borderRadius: 9, border: '1px solid #d7e7e4', background: '#fff', fontSize: 14 };
const card = { background: '#fff', border: '1px solid #d7e7e4', borderRadius: 16, padding: 20 };

export default function PersonalAuctionSetup() {
  const { toast } = useToast();
  const [state, setState] = useState({ status: 'loading' });
  const [cars, setCars] = useState([]);
  const [carId, setCarId] = useState('');
  const [form, setForm] = useState(empty);
  const [setup, setSetup] = useState(null);
  const [errors, setErrors] = useState([]);
  const [blockers, setBlockers] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const s = await personalAuctionAPI.status();
      setState({ status: 'ready', ...s });
      if (s.granted) setCars(rows(await personalAuctionAPI.myVehicles().catch(() => [])));
    } catch { setState({ status: 'error' }); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const pick = async (id) => {
    setCarId(id); setErrors([]); setBlockers([]); setSetup(null); setForm(empty);
    if (!id) return;
    try {
      const r = await personalAuctionAPI.getSetup(id);
      const c = r?.setup?.config;
      if (c) {
        setSetup(r.setup);
        setForm({ startingBid: c.startingBid ?? '', reservePrice: c.reservePrice ?? '', startsAt: toLocalInput(c.startsAt), endsAt: toLocalInput(c.endsAt), collectionLocation: c.winnerFulfilment?.collectionLocation || '', collectionInstructions: c.winnerFulfilment?.collectionInstructions || '', termsAccepted: c.termsAccepted === true });
        setBlockers(r.setup.readiness_snapshot?.blockers || []);
        setErrors(r.setup.readiness_snapshot?.validationErrors || []);
      }
    } catch { /* no saved setup yet */ }
  };

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const payload = () => ({ startingBid: Number(form.startingBid), ...(form.reservePrice === '' ? {} : { reservePrice: Number(form.reservePrice) }), startsAt: toIso(form.startsAt), endsAt: toIso(form.endsAt), collectionLocation: form.collectionLocation, collectionInstructions: form.collectionInstructions, termsAccepted: form.termsAccepted });

  const save = async (publish) => {
    if (!carId) return;
    setBusy(true); setErrors([]);
    try {
      const saved = await personalAuctionAPI.save(carId, payload());
      setSetup(saved.setup); setErrors(saved.validationErrors || []); setBlockers(saved.readiness?.blockers || []);
      if (saved.validationErrors?.length || saved.readiness?.blockers?.length) { toast('Saved as a draft. Fix the items listed below to publish.', 'info'); return; }
      if (!publish) { toast('Auction setup saved', 'success'); return; }
      const pub = await personalAuctionAPI.publish(carId);
      setSetup(pub.setup); toast('Auction published. Its terms are now locked.', 'success');
    } catch (e) {
      const d = e?.response?.data || {};
      setErrors(d.validationErrors || d.errors || []); setBlockers(d.readiness?.blockers || d.details?.blockers || []);
      toast(d.message || 'Could not save the auction', 'error');
    } finally { setBusy(false); }
  };

  if (state.status === 'loading') return <main className="mx-auto max-w-3xl p-6" role="status">Loading…</main>;
  if (state.status === 'error') return <main className="mx-auto max-w-3xl p-6"><p role="alert">Could not load your auction access.</p><button className="mt-3 rounded-lg border px-4 py-2" onClick={load}>Retry</button></main>;
  const f = state.fixedRules || {};
  const locked = setup?.publication_status === 'published';

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6" data-testid="personal-auction-setup">
      <header style={card}>
        <p className="text-xs font-bold uppercase tracking-wide text-[#64748B]">Personal account</p>
        <h1 className="text-xl font-black text-[#0A3340]">Auction your vehicle</h1>
        <p className="mt-1 text-sm text-[#475569]">KAYARD.KE sets the auction rules for personal accounts. You choose the price, an optional reserve, the dates and where the winner collects.</p>
      </header>

      {state.unavailable && <p role="alert" className="rounded-xl border border-[#F2D2A0] bg-[#FFFBEB] p-4 text-sm">We could not check your auction access right now. Please try again shortly.</p>}
      {!state.granted && !state.unavailable && (
        <section style={card} data-testid="auction-not-granted">
          <h2 className="font-bold text-[#0A3340]">{state.globalEnabled === false ? 'Personal auction selling is currently disabled' : 'Auctions are not switched on for your account'}</h2>
          <p className="mt-1 text-sm text-[#475569]">{state.globalEnabled === false ? 'New personal auctions are paused. You can still buy, sell at a fixed price, and bid where eligible.' : 'Contact KAYARD.KE support to ask for auctions to be enabled on your account. You can still list your vehicle at a fixed price.'}</p>
        </section>
      )}

      {state.granted && (
        <>
          <section style={card} data-testid="fixed-rules">
            <h2 className="font-bold text-[#0A3340]">Rules fixed by KAYARD.KE</h2>
            <ul className="mt-2 grid gap-1 text-sm text-[#334155] sm:grid-cols-2">
              <li>Minimum bid increment: <strong>KES {Number(f.bidIncrement).toLocaleString()}</strong></li>
              <li>Bidder commitment: <strong>{f.commitmentPercent}%</strong>, held by {f.commitmentHeldBy}</li>
              <li>Anti-sniping: <strong>{f.antiSnipe ? `${f.antiSnipeWindowSeconds}s window, up to ${f.maxExtensions} extensions` : 'off'}</strong></li>
              <li>Settlement: <strong>{f.settlement === 'escrow' ? 'Escrow (bank custody)' : f.settlement}</strong></li>
              <li>Winner payment deadline: <strong>{f.paymentDeadlineHours} hours</strong></li>
            </ul>
          </section>

          <section style={card}>
            <label className="grid gap-1 text-sm font-bold text-[#12576D]">Vehicle
              <select aria-label="Vehicle" style={input} value={carId} disabled={locked} onChange={(e) => pick(e.target.value)}>
                <option value="">{cars.length ? 'Select a vehicle' : 'You have no listed vehicles yet'}</option>
                {cars.map((c) => <option key={idOf(c)} value={idOf(c)}>{c.title || `${c.brand || ''} ${c.model || ''}`.trim() || idOf(c)}</option>)}
              </select>
            </label>

            {carId && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-bold text-[#12576D]">Starting bid (KES)<input aria-label="Starting bid" type="number" min="1000" style={input} value={form.startingBid} disabled={locked} onChange={(e) => set('startingBid', e.target.value)} /></label>
                <label className="grid gap-1 text-sm font-bold text-[#12576D]">Reserve price (KES, optional)<input aria-label="Reserve price" type="number" min="0" style={input} value={form.reservePrice} disabled={locked} onChange={(e) => set('reservePrice', e.target.value)} /></label>
                <label className="grid gap-1 text-sm font-bold text-[#12576D]">Auction starts<input aria-label="Auction starts" type="datetime-local" style={input} value={form.startsAt} disabled={locked} onChange={(e) => set('startsAt', e.target.value)} /></label>
                <label className="grid gap-1 text-sm font-bold text-[#12576D]">Auction ends<input aria-label="Auction ends" type="datetime-local" style={input} value={form.endsAt} disabled={locked} onChange={(e) => set('endsAt', e.target.value)} /></label>
                <label className="grid gap-1 text-sm font-bold text-[#12576D] sm:col-span-2">Where the winner collects<input aria-label="Collection location" style={input} value={form.collectionLocation} disabled={locked} onChange={(e) => set('collectionLocation', e.target.value)} /></label>
                <label className="grid gap-1 text-sm font-bold text-[#12576D] sm:col-span-2">Collection instructions (optional)<textarea aria-label="Collection instructions" rows={3} style={input} value={form.collectionInstructions} disabled={locked} onChange={(e) => set('collectionInstructions', e.target.value)} /></label>
                <label className="flex items-start gap-2 text-sm sm:col-span-2"><input aria-label="I accept the auction terms" type="checkbox" checked={form.termsAccepted} disabled={locked} onChange={(e) => set('termsAccepted', e.target.checked)} className="mt-1" /> I accept the KAYARD.KE auction terms (auction-terms-v1).</label>
              </div>
            )}

            {carId && (errors.length > 0 || blockers.length > 0) && (
              <div role="alert" data-testid="auction-problems" className="mt-4 rounded-xl border border-[#F2C4BE] bg-[#FFF4F2] p-3 text-sm text-[#7A271A]">
                <p className="font-bold">To publish, fix:</p>
                <ul className="mt-1 list-disc pl-5">{[...errors, ...blockers].map((m, i) => <li key={i}>{String(m)}</li>)}</ul>
              </div>
            )}
            {carId && <p className="mt-3 text-xs text-[#64748B]">{locked ? 'This auction is published; its terms are locked.' : 'Publishing also needs your vehicle to pass KAYARD.KE inspection, custody and ownership checks.'}</p>}
            {carId && !locked && (
              <div className="mt-4 flex flex-wrap gap-3">
                <button className="rounded-lg border border-[#D7E7E4] px-4 py-2 text-sm font-bold" disabled={busy} onClick={() => save(false)}>Save draft</button>
                <button className="rounded-lg bg-[#0A3340] px-4 py-2 text-sm font-bold text-white" disabled={busy} onClick={() => save(true)}>{busy ? 'Working…' : 'Save and publish'}</button>
              </div>
            )}
            {setup && <p className="mt-3 text-xs font-bold text-[#12576D]" data-testid="setup-status">Status: {setup.publication_status}</p>}
          </section>
        </>
      )}
    </main>
  );
}
