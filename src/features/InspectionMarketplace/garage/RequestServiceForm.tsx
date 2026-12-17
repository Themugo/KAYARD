import React, { useRef, useState } from 'react';
import garageApi, { newIdempotencyKey } from './garageApi';
import { Notice, field, btnPrimary, reason } from '../organization/orgUi';

export interface RequestableCategory { code: string; label: string }

/** Customer "Request a service" form for a verified garage. One idempotency key per form instance: a double-tap or retry reuses it,
 *  so the garage never receives duplicates. The server decides eligibility; no price or status is sent from here. */
export const RequestServiceForm: React.FC<{ providerId: string; garageName: string; categories: RequestableCategory[] }> = ({ providerId, garageName, categories }) => {
  const key = useRef(newIdempotencyKey());
  const [f, setF] = useState({ category: categories[0]?.code ?? '', title: '', description: '', symptoms: '', vehicleDescription: '', location: '' });
  const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  if (categories.length === 0) return null;
  const recovery = f.category === 'roadside_recovery';
  const ok = f.title.trim().length >= 3 && f.description.trim().length >= 5 && (!recovery || f.location.trim().length >= 3);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!ok || busy) return;
    setBusy(true); setMsg(null);
    try {
      await garageApi.createRequest({ providerId, category: f.category, title: f.title.trim(), description: f.description.trim(), symptoms: f.symptoms.trim() || undefined, vehicleDescription: f.vehicleDescription.trim() || undefined, location: recovery ? f.location.trim() : undefined }, key.current);
      setDone(true); setMsg({ kind: 'ok', text: `Request sent to ${garageName}. They will accept, ask a question or decline. You will be notified, and no payment is taken.` });
    } catch (err: any) {
      const s = err?.response?.status;
      setMsg({ kind: 'error', text: s === 401 ? 'Sign in to request a service.' : reason(err) });
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="mt-5 pt-4 border-t border-[#D7E7E4] space-y-3" aria-labelledby="req-svc-h">
      <h3 id="req-svc-h" className="font-bold text-[#12576D]">Request a service</h3>
      <p className="text-xs text-[#64748B]">Describe the problem. The garage replies with an estimate you can accept or decline. KAYARD.KE does not collect payment for this.</p>
      <div><label htmlFor="rs-cat" className="text-xs font-bold block">Service</label><select id="rs-cat" className={field} value={f.category} disabled={done} onChange={(e) => setF({ ...f, category: e.target.value })}>{categories.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</select></div>
      <div><label htmlFor="rs-title" className="text-xs font-bold block">Short title</label><input id="rs-title" className={field} maxLength={200} value={f.title} disabled={done} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
      <div><label htmlFor="rs-desc" className="text-xs font-bold block">What do you need?</label><textarea id="rs-desc" className={field} rows={3} maxLength={4000} value={f.description} disabled={done} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
      <div><label htmlFor="rs-sym" className="text-xs font-bold block">Symptoms (optional)</label><input id="rs-sym" className={field} maxLength={2000} value={f.symptoms} disabled={done} onChange={(e) => setF({ ...f, symptoms: e.target.value })} /></div>
      <div><label htmlFor="rs-veh" className="text-xs font-bold block">Vehicle (optional)</label><input id="rs-veh" className={field} maxLength={300} value={f.vehicleDescription} disabled={done} placeholder="e.g. 2015 Toyota Axio, KDA 123A" onChange={(e) => setF({ ...f, vehicleDescription: e.target.value })} /></div>
      {recovery && <div><label htmlFor="rs-loc" className="text-xs font-bold block">Where are you?</label><input id="rs-loc" className={field} maxLength={500} value={f.location} disabled={done} onChange={(e) => setF({ ...f, location: e.target.value })} /><p className="text-xs text-[#64748B] mt-1">Recovery is arranged with the garage; KAYARD.KE does not dispatch or track vehicles.</p></div>}
      <Notice msg={msg} />
      {!done && <button type="submit" disabled={!ok || busy} className={`${btnPrimary} w-full`}>{busy ? 'Sending…' : 'Send request'}</button>}
    </form>
  );
};
export default RequestServiceForm;
