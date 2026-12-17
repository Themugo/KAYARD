import React, { useState } from 'react';
import garageApi, { JOB_STATUS_LABEL, type Job, type JobDetail } from './garageApi';
import { Loading, ErrorBox, Empty, Notice, Pill, field, btnPrimary, btnGhost, btnDanger, useLoader, useAction, money } from '../organization/orgUi';

/** The signed-in customer's own service requests: estimates to decide, questions to answer, progress and completion. */
export const MyServiceRequests: React.FC = () => {
  const list = useLoader(() => garageApi.myRequests(), []);
  const [open, setOpen] = useState<string | null>(null);
  if (list.loading && !list.data) return <Loading label="Loading your service requests…" />;
  if (list.error) return <ErrorBox error={list.error} what="your service requests" onRetry={list.reload} />;
  const items = list.data?.items ?? [];
  return (
    <section aria-labelledby="my-svc-h" className="space-y-3">
      <h3 id="my-svc-h" className="font-bold text-[#0A3340]">My service requests</h3>
      {items.length === 0 ? <Empty title="No service requests yet" hint="Open a verified garage and choose “Request a service”." /> : (
        <ul className="space-y-3">{items.map((j: Job) => (
          <li key={j.id} className="rounded-xl border border-[#D7E7E4] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><p className="font-bold text-[#0A3340] break-words">{j.title}</p><p className="text-xs text-[#64748B]">{j.category.replace(/_/g, ' ')} · {new Date(j.createdAt).toLocaleDateString()}</p></div>
              <Pill tone={j.status === 'completed' ? 'ok' : ['declined', 'cancelled'].includes(j.status) ? 'bad' : ['quoted', 'clarification_requested'].includes(j.status) ? 'warn' : 'neutral'}>{JOB_STATUS_LABEL[j.status] || j.status}</Pill></div>
            <button type="button" className={`${btnGhost} mt-2`} aria-expanded={open === j.id} onClick={() => setOpen(open === j.id ? null : j.id)}>{open === j.id ? 'Close' : 'View'}</button>
            {open === j.id && <RequestDetail id={j.id} onChanged={list.reload} />}
          </li>))}</ul>)}
    </section>
  );
};

const RequestDetail: React.FC<{ id: string; onChanged: () => void | Promise<void> }> = ({ id, onChanged }) => {
  const d = useLoader(() => garageApi.myRequest(id), [id]);
  const { busy, msg, run } = useAction(async () => { await d.reload(); await onChanged(); });
  const [note, setNote] = useState('');
  if (d.loading && !d.data) return <Loading />;
  if (d.error || !d.data) return <ErrorBox error={d.error} what="this request" onRetry={d.reload} />;
  const j: JobDetail = d.data; const sent = j.estimates.find((e) => e.status === 'sent');
  return (
    <div className="mt-3 space-y-3 border-t border-[#E3EEEC] pt-3 text-sm">
      <Notice msg={msg} />
      <p className="whitespace-pre-wrap break-words">{j.description}</p>
      {j.garageName && <p className="text-[#64748B]">Garage: {j.garageName}</p>}
      {j.decisionNote && <p role="status" className="rounded-lg bg-[#F3FAF9] border border-[#BDE5DE] p-2">Garage says: {j.decisionNote}</p>}
      {j.status === 'clarification_requested' && (<div className="space-y-2"><label htmlFor={`cr-${id}`} className="text-xs font-bold block">Your answer</label><textarea id={`cr-${id}`} className={field} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        <button type="button" className={btnPrimary} disabled={busy || !note.trim()} onClick={() => run(() => garageApi.customerAct(id, 'clarify_reply', { note }), 'Answer sent.').then((g) => g && setNote(''))}>Send answer</button></div>)}
      {sent && j.status === 'quoted' && (
        <div className="rounded-lg border border-[#BDE5DE] p-3 space-y-2"><h4 className="font-bold">Estimate (version {sent.version})</h4>
          <ul>{sent.items.map((i, n) => <li key={n} className="flex justify-between gap-3"><span className="min-w-0 break-words">{i.description} ({i.quantity} × {money(i.unitPrice)})</span><span>{money(i.lineTotal)}</span></li>)}</ul>
          <p className="flex justify-between"><span>Subtotal</span><span>{money(sent.subtotal)}</span></p>{sent.taxAmount > 0 && <p className="flex justify-between"><span>Tax ({sent.taxBps / 100}%)</span><span>{money(sent.taxAmount)}</span></p>}
          <p className="flex justify-between font-black text-base"><span>Total</span><span>{money(sent.total, sent.currency)}</span></p>
          {sent.validUntil && <p className="text-xs text-[#64748B]">Valid until {new Date(sent.validUntil).toLocaleDateString()}</p>}{sent.notes && <p className="text-[#64748B]">{sent.notes}</p>}
          <p className="text-xs text-[#64748B]">Accepting agrees the work and price with the garage. KAYARD.KE does not take payment for this job.</p>
          <div className="flex flex-wrap gap-2"><button type="button" className={btnPrimary} disabled={busy} onClick={() => run(() => garageApi.customerAct(id, 'estimate_accept', { estimateId: sent.id }), 'Estimate accepted.')}>Accept estimate</button>
            <button type="button" className={btnDanger} disabled={busy} onClick={() => run(() => garageApi.customerAct(id, 'estimate_reject', { estimateId: sent.id }), 'Estimate declined.')}>Decline estimate</button></div></div>)}
      {j.jobCard && <p className="rounded-lg bg-[#F5F8F8] border border-[#D7E7E4] p-2">Work status: <strong>{j.jobCard.status.replace(/_/g, ' ')}</strong>{j.jobCard.completionNote ? ` — ${j.jobCard.completionNote}` : ''}</p>}
      {['requested', 'clarification_requested', 'garage_accepted', 'quoted'].includes(j.status) && <button type="button" className={btnDanger} disabled={busy} onClick={() => run(() => garageApi.customerAct(id, 'cancel'), 'Request cancelled.')}>Cancel request</button>}
      <details><summary className="cursor-pointer font-semibold text-[#12576D] min-h-[44px] flex items-center">Updates ({j.timeline.length})</summary>
        <ol className="mt-2 space-y-1 border-l-2 border-[#D7E7E4] pl-3">{j.timeline.map((e) => <li key={e.id}><span className="text-xs text-[#64748B]">{new Date(e.at).toLocaleString()}</span> — {e.type.replace(/_/g, ' ')}{e.message ? `: ${e.message}` : e.note ? `: ${e.note}` : ''}</li>)}</ol></details>
    </div>);
};
export default MyServiceRequests;
