import { useRef, useState } from 'react';
import { request } from '../../api/httpRequest';
import { formatKES } from '../../api/api';

/** Shown to a bidder who registered but did not win. Refunds of money held by the dealer are requested here; KAYARD.KE-held money goes through the wallet. */
export default function AuctionRefundCard({ auctionId }) {
  const [state, setState] = useState({ status: 'idle', refund: null, message: '' });
  const busy = useRef(false);
  const ask = async () => {
    if (busy.current) return;
    busy.current = true;
    setState({ status: 'busy', refund: null, message: '' });
    try {
      const res = await request(`/api/auctions/${encodeURIComponent(auctionId)}/refund-request`, { method: 'POST', body: {} });
      setState({ status: 'done', refund: res.refund || null, message: '' });
    } catch (err) {
      const code = err?.status ?? err?.response?.status;
      const message = err?.responseData?.message || err?.response?.data?.message || err?.message || 'Could not send the request';
      setState({ status: code === 404 ? 'none' : 'error', refund: null, message });
    } finally { busy.current = false; }
  };
  if (state.status === 'none') return <p role="status">No refundable dealer commitment was found for this auction.</p>;
  return (
    <section aria-label="Refund of your bid commitment" style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 16, margin: '12px 0', background: 'var(--surface)' }}>
      <strong>Bidder commitment refund</strong>
      <p style={{ margin: '6px 0 10px', fontSize: 14 }}>If your recorded commitment is eligible for a refund, request it here. The server checks custody and the published refund policy. A request does not confirm payment.</p>
      {state.status === 'done'
        ? <p role="status" style={{ margin: 0, fontWeight: 600 }}>Refund requested{state.refund?.amount ? ` for ${formatKES(state.refund.amount)}` : ''}. You will be notified when the dealer has sent it.</p>
        : <button type="button" onClick={ask} disabled={state.status === 'busy'} style={{ padding: '8px 16px', borderRadius: 8, border: 0, background: '#176b87', color: '#fff', fontWeight: 700 }}>{state.status === 'busy' ? 'Requesting…' : 'Request my refund'}</button>}
      {(state.status === 'wallet' || state.status === 'error') && <p role="alert" style={{ margin: '8px 0 0', fontSize: 13 }}>{state.message}</p>}
    </section>
  );
}
