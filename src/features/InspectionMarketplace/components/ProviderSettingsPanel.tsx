// Owner-side business configuration: price list (packages), opening hours, mobile fee and payout details.
// Every value is validated again by the server (providerUpdateSchema / inspectionPackageSchema); the price a customer pays is always
// computed by the server from these records, never from the browser.
import { useCallback, useEffect, useId, useState } from 'react';
import { automotiveApi } from '../services/api';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
type Day = (typeof DAYS)[number];
type Hours = Record<Day, { enabled: boolean; open: string; close: string }>;
const defaultHours = (): Hours => Object.fromEntries(DAYS.map((d) => [d, { enabled: d !== 'sunday', open: '08:00', close: '17:00' }])) as Hours;
const field = 'w-full min-h-[44px] rounded-xl border border-[#D7E7E4] bg-white px-3 text-sm text-[#12576D] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#176B87]';
const label = 'text-xs font-bold text-[#64748B] block mb-1';
const reason = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

type FeeView = { mode: 'per_deal' | 'per_account'; commissionPercent: number; flatFee: number; minFee?: number | null; maxFee?: number | null; accountFeeMonthly: number };
const kes = (n: number) => `KES ${Number(n).toLocaleString()}`;
export const feeText = (t: FeeView) => t.mode === 'per_deal'
  ? `${t.commissionPercent}%${t.flatFee ? ` + ${kes(t.flatFee)}` : ''} on each paid booking${t.minFee != null ? `, at least ${kes(t.minFee)}` : ''}${t.maxFee != null ? `, at most ${kes(t.maxFee)}` : ''}`
  : `${kes(t.accountFeeMonthly)} a month for your account (recorded only; nothing is deducted from bookings)`;
/** What a price nets after the platform fee (same arithmetic as the server; the server's figure is the one that counts). */
export const netAfterFee = (t: FeeView, price: number) => {
  if (t.mode !== 'per_deal') return price;
  let fee = Math.round((price * t.commissionPercent / 100 + t.flatFee) * 100) / 100;
  if (t.minFee != null) fee = Math.max(fee, t.minFee);
  if (t.maxFee != null) fee = Math.min(fee, t.maxFee);
  return Math.round((price - Math.min(fee, price)) * 100) / 100;
};

interface Pkg { id: string; name: string; description?: string | null; price: number; is_active?: boolean; isActive?: boolean; estimated_duration_minutes?: number }

export function ProviderSettingsPanel({ providerId }: { providerId: string }) {
  const uid = useId();
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [packages, setPackages] = useState<Pkg[]>([]);
  const [np, setNp] = useState({ name: '', price: '', description: '' });
  const [hours, setHours] = useState<Hours>(defaultHours());
  const [offersMobile, setOffersMobile] = useState(false);
  const [mobileFee, setMobileFee] = useState('0');
  const [weekend, setWeekend] = useState(true);
  const [sameDay, setSameDay] = useState(true);
  const [fees, setFees] = useState<Awaited<ReturnType<typeof automotiveApi.getProviderFees>> | null>(null);
  const [payout, setPayout] = useState({ mpesa_paybill: '', mpesa_account: '', bank_name: '', bank_account_name: '', bank_account_number: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [mine, pk] = await Promise.all([automotiveApi.getMyProvider(), automotiveApi.listPackages(providerId)]);
      try { setFees(await automotiveApi.getProviderFees(providerId)); } catch { setFees(null); }
      const p: any = mine.provider || {};
      setPackages(Array.isArray(pk) ? pk : []);
      if (p.business_hours && Object.keys(p.business_hours).length) {
        const next = defaultHours();
        for (const d of DAYS) if (p.business_hours[d]) next[d] = { enabled: !!p.business_hours[d].enabled, open: p.business_hours[d].open || '08:00', close: p.business_hours[d].close || '17:00' };
        setHours(next);
      }
      setOffersMobile(!!p.offers_mobile);
      setMobileFee(String(p.mobile_inspection_fee ?? 0));
      setWeekend(p.weekend_available !== false);
      setSameDay(p.same_day_available !== false);
      setPayout({ mpesa_paybill: p.mpesa_paybill || '', mpesa_account: p.mpesa_account || '', bank_name: p.bank_name || '', bank_account_name: p.bank_account_name || '', bank_account_number: p.bank_account_number || '' });
    } catch (e) { setMsg({ kind: 'error', text: reason(e) }); }
    finally { setLoading(false); }
  }, [providerId]);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ kind: 'ok', text: ok }); await load(); }
    catch (e) { setMsg({ kind: 'error', text: reason(e) }); }
    finally { setBusy(false); }
  };

  const addPackage = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(np.price);
    if (!np.name.trim() || !Number.isFinite(price)) { setMsg({ kind: 'error', text: 'Enter a package name and a price.' }); return; }
    void run(async () => { await automotiveApi.createPackage(providerId, { name: np.name.trim(), price, description: np.description.trim() || null }); setNp({ name: '', price: '', description: '' }); }, 'Package added. Customers can book it now.');
  };

  const saveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    const fee = Number(mobileFee);
    void run(() => automotiveApi.updateProviderProfile(providerId, { business_hours: hours, offers_mobile: offersMobile, mobile_inspection_fee: offersMobile ? fee : 0, weekend_available: weekend, same_day_available: sameDay }), 'Opening hours and travel fee saved.');
  };

  const savePayout = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = Object.fromEntries(Object.entries(payout).map(([k, v]) => [k, v.trim() || null]));
    void run(() => automotiveApi.updateProviderProfile(providerId, clean), 'Payout details saved.');
  };

  if (loading) return <p className="py-8 text-center text-sm text-[#64748B]">Loading your business settings…</p>;
  const section = 'rounded-xl border border-[#D7E7E4] bg-white p-5 space-y-4';
  return (
    <div className="space-y-6">
      {msg && <p role={msg.kind === 'error' ? 'alert' : 'status'} className={`rounded-xl border p-3 text-sm ${msg.kind === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>{msg.text}</p>}

      {fees && (
        <section className={section} aria-labelledby={`${uid}-fee`}>
          <h3 id={`${uid}-fee`} className="text-base font-bold text-[#12576D]">Platform fee</h3>
          <p className="text-sm text-[#12576D]" data-testid="provider-fee-terms">{feeText(fees.current)}</p>
          <p className="text-xs text-[#64748B]">The platform sets this; you set your own prices. The fee on a booking is fixed when it is paid, so a later change never touches bookings already paid.</p>
          {fees.upcoming.length > 0 && <p className="text-xs text-[#64748B]">Coming up: {fees.upcoming.map((u) => `${feeText(u)} from ${new Date(u.effectiveFrom).toLocaleDateString()}`).join('; ')}</p>}
        </section>
      )}

      <section className={section} aria-labelledby={`${uid}-pk`}>
        <h3 id={`${uid}-pk`} className="text-base font-bold text-[#12576D]">Inspection packages and prices</h3>
        <p className="text-xs text-[#64748B]">Customers pay the package price plus your travel fee for mobile inspections. Changing a price never changes bookings that were already made.</p>
        {packages.length === 0 ? <p className="text-sm text-[#64748B]">No packages yet. Add one so customers can book you.</p> : (
          <ul className="divide-y divide-[#EAF5F2]">
            {packages.map((p) => {
              const active = p.is_active ?? p.isActive ?? true;
              return (
                <li key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div><p className="font-medium text-[#12576D]">{p.name} {!active && <span className="text-xs text-[#64748B]">(hidden)</span>}</p><p className="text-sm text-[#64748B]">KES {Number(p.price).toLocaleString()}{fees ? ` · you receive about KES ${netAfterFee(fees.current, Number(p.price)).toLocaleString()}` : ''}</p></div>
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} className="min-h-[44px] rounded-lg border border-[#D7E7E4] px-3 text-sm" onClick={() => { const v = window.prompt('New price (KES)', String(p.price)); if (v === null) return; const n = Number(v); if (!Number.isFinite(n)) { setMsg({ kind: 'error', text: 'Enter a valid price.' }); return; } void run(() => automotiveApi.updatePackage(providerId, p.id, { price: n }), 'Price updated.'); }}>Change price</button>
                    <button type="button" disabled={busy} className="min-h-[44px] rounded-lg border border-[#D7E7E4] px-3 text-sm" onClick={() => void run(() => automotiveApi.updatePackage(providerId, p.id, { isActive: !active }), active ? 'Package hidden from customers.' : 'Package is bookable again.')}>{active ? 'Hide' : 'Show'}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <form onSubmit={addPackage} className="grid gap-3 sm:grid-cols-[2fr_1fr] pt-2 border-t border-[#EAF5F2]">
          <div><label htmlFor={`${uid}-pn`} className={label}>Package name</label><input id={`${uid}-pn`} className={field} maxLength={120} value={np.name} onChange={(e) => setNp({ ...np, name: e.target.value })} /></div>
          <div><label htmlFor={`${uid}-pp`} className={label}>Price (KES, minimum 500)</label><input id={`${uid}-pp`} className={field} inputMode="numeric" value={np.price} onChange={(e) => setNp({ ...np, price: e.target.value.replace(/[^\d.]/g, '') })} /></div>
          <div className="sm:col-span-2"><label htmlFor={`${uid}-pd`} className={label}>What is included (optional)</label><input id={`${uid}-pd`} className={field} maxLength={1000} value={np.description} onChange={(e) => setNp({ ...np, description: e.target.value })} /></div>
          <div className="sm:col-span-2"><button type="submit" disabled={busy} className="min-h-[44px] rounded-xl bg-[#176B87] px-5 text-sm font-bold text-white disabled:opacity-60">Add package</button></div>
        </form>
      </section>

      <form onSubmit={saveSchedule} className={section} aria-labelledby={`${uid}-hr`}>
        <h3 id={`${uid}-hr`} className="text-base font-bold text-[#12576D]">Opening hours and travel</h3>
        <p className="text-xs text-[#64748B]">Times are East Africa Time. Customers can only book inside these hours; with none enabled nobody can book you.</p>
        <div className="space-y-2">
          {DAYS.map((d) => (
            <div key={d} className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 w-32 text-sm capitalize text-[#12576D]"><input type="checkbox" checked={hours[d].enabled} onChange={(e) => setHours({ ...hours, [d]: { ...hours[d], enabled: e.target.checked } })} />{d}</label>
              <input aria-label={`${d} opens`} type="time" step={1800} className={`${field} !w-32`} disabled={!hours[d].enabled} value={hours[d].open} onChange={(e) => setHours({ ...hours, [d]: { ...hours[d], open: e.target.value } })} />
              <span className="text-sm text-[#64748B]">to</span>
              <input aria-label={`${d} closes`} type="time" step={1800} className={`${field} !w-32`} disabled={!hours[d].enabled} value={hours[d].close} onChange={(e) => setHours({ ...hours, [d]: { ...hours[d], close: e.target.value } })} />
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 pt-2">
          <label className="flex items-center gap-2 text-sm text-[#12576D]"><input type="checkbox" checked={weekend} onChange={(e) => setWeekend(e.target.checked)} />Take weekend bookings</label>
          <label className="flex items-center gap-2 text-sm text-[#12576D]"><input type="checkbox" checked={sameDay} onChange={(e) => setSameDay(e.target.checked)} />Take same-day bookings</label>
          <label className="flex items-center gap-2 text-sm text-[#12576D]"><input type="checkbox" checked={offersMobile} onChange={(e) => setOffersMobile(e.target.checked)} />We travel to the customer</label>
          {offersMobile && <div><label htmlFor={`${uid}-mf`} className={label}>Travel fee (KES)</label><input id={`${uid}-mf`} className={field} inputMode="numeric" value={mobileFee} onChange={(e) => setMobileFee(e.target.value.replace(/[^\d.]/g, ''))} /></div>}
        </div>
        <button type="submit" disabled={busy} className="min-h-[44px] rounded-xl bg-[#176B87] px-5 text-sm font-bold text-white disabled:opacity-60">Save hours and travel</button>
      </form>

      <form onSubmit={savePayout} className={section} aria-labelledby={`${uid}-po`}>
        <h3 id={`${uid}-po`} className="text-base font-bold text-[#12576D]">Where we pay you</h3>
        <p className="text-xs text-[#64748B]">Settlements are paid here after customers accept their inspections. These details are private to you and KAYARD.KE; they are never shown on your public page.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label htmlFor={`${uid}-pb`} className={label}>M-Pesa paybill or till (4-10 digits)</label><input id={`${uid}-pb`} className={field} inputMode="numeric" value={payout.mpesa_paybill} onChange={(e) => setPayout({ ...payout, mpesa_paybill: e.target.value.replace(/\D/g, '') })} /></div>
          <div><label htmlFor={`${uid}-pa`} className={label}>M-Pesa account name or number</label><input id={`${uid}-pa`} className={field} maxLength={60} value={payout.mpesa_account} onChange={(e) => setPayout({ ...payout, mpesa_account: e.target.value })} /></div>
          <div><label htmlFor={`${uid}-bn`} className={label}>Bank</label><input id={`${uid}-bn`} className={field} maxLength={120} value={payout.bank_name} onChange={(e) => setPayout({ ...payout, bank_name: e.target.value })} /></div>
          <div><label htmlFor={`${uid}-ba`} className={label}>Account name</label><input id={`${uid}-ba`} className={field} maxLength={160} value={payout.bank_account_name} onChange={(e) => setPayout({ ...payout, bank_account_name: e.target.value })} /></div>
          <div className="sm:col-span-2"><label htmlFor={`${uid}-bx`} className={label}>Account number</label><input id={`${uid}-bx`} className={field} maxLength={34} autoComplete="off" value={payout.bank_account_number} onChange={(e) => setPayout({ ...payout, bank_account_number: e.target.value.replace(/[^0-9A-Za-z-]/g, '') })} /></div>
        </div>
        <button type="submit" disabled={busy} className="min-h-[44px] rounded-xl bg-[#176B87] px-5 text-sm font-bold text-white disabled:opacity-60">Save payout details</button>
      </form>
    </div>
  );
}
