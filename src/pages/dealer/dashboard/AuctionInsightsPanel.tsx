import React, { useEffect, useState } from 'react';
import { auctionEngagementAPI } from '../../../api/api';

/** Owner insights for one auction: audience totals, funnel and a 14-day trend. Aggregates only; no visitor identities. */
export default function AuctionInsightsPanel({ auctionId }: { auctionId: string }) {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setData(null); setError(null); setLoadedId(null);
    auctionEngagementAPI.insights(auctionId).then((d: any) => { if (!cancelled) { setData(d?.insights ?? null); setLoadedId(auctionId); if (!d?.insights) setError('Insights are unavailable.'); } }).catch((e: any) => { if (!cancelled) { setError(e?.response?.data?.message || 'Insights are not available yet.'); setLoadedId(auctionId); } });
    return () => { cancelled = true; };
  }, [auctionId, retry]);
  if (loadedId !== auctionId) return <p role="status" aria-busy="true">Loading insights…</p>;
  if (error) return <div role="status" className="text-sm text-[#64748B]">{error} <button type="button" className="underline min-h-10" onClick={() => setRetry(n => n + 1)}>Retry</button></div>;
  if (!data) return <p aria-busy="true" className="text-sm text-[#64748B]">Loading insights…</p>;
  const t = data.totals ?? {}; const daily = Array.isArray(data.daily) ? data.daily : []; const funnel = Array.isArray(data.funnel) ? data.funnel : []; const max = Math.max(1, ...daily.map((d: any) => Number(d.visits) || 0));
  const stat = (label: string, v: number) => <div className="min-w-0 rounded-xl border border-[#D7E7E4] bg-white p-3"><div className="text-[11px] uppercase text-[#64748B]">{label}</div><div className="break-words text-xl tabular-nums font-bold text-[#0A3340]">{v == null || !Number.isFinite(Number(v)) || Number(v) < 0 ? '—' : Number(v).toLocaleString('en-KE')}</div></div>;
  return (
    <div data-testid="auction-insights" className="space-y-5 rounded-2xl border border-[#D7E7E4] bg-[#F6FAF9] p-3 sm:p-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {stat('Watching now', t.liveWatchers)}{stat('Peak watchers', t.peakWatchers)}{stat('Views', t.visits)}{stat('Unique visitors', t.uniqueVisitors)}
        {stat('Followers', t.follows)}{stat('Likes', t.likes)}{stat('Comments', t.comments)}
      </div>
      <div>
        <h4 className="mb-2 text-sm font-semibold text-[#0A3340]">From interest to bids</h4>
        {funnel.map((f: any) => (
          <div key={f.key} className="mb-1.5">
            <div className="flex justify-between text-xs"><span>{f.label}</span><span>{Number(f.value).toLocaleString('en-KE')} · {f.pct}%</span></div>
            <div className="h-2 rounded bg-white"><div className="h-2 rounded bg-[#176B87]" style={{ width: `${Math.min(100, f.pct)}%` }} /></div>
          </div>
        ))}
      </div>
      {daily.length > 0 && (
        <div>
          <h4 className="mb-2 text-sm font-semibold text-[#0A3340]">Views, last 14 days</h4>
          <div className="flex h-24 items-end gap-1" role="img" aria-label="Daily views">
            {daily.map((d: any) => <div key={d.day} title={`${d.day}: ${d.visits} views, ${d.unique} unique`} className="flex-1 rounded-t bg-[#176B87]" style={{ height: `${Math.max(4, (d.visits / max) * 100)}%` }} />)}
          </div>
        </div>
      )}
    </div>
  );
}
