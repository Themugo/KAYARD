import { useState } from 'react';
import { request } from '../../api/httpRequest';
import { formatKES } from '../../api/api';

/** Shown to a bidder who registered but did not win. Refunds of money held by the dealer are requested here; KAYARD.KE-held money goes through the wallet. */
export default function AuctionRefundCard({ auctionId }) {
  const [state, setState] = useState({ status: 'idle', refund: null, message: '' });
  const ask = async () => {
    setState({ status: 'busy', refund: null, message: '' });
    try {
      const res = await request(`/api/auctions/${encodeURIComponent(auctionId)}/refund-request`, { method: 'POST', body: {} });
      setState({ status: 'done', refund: res.refund || null, message: '' });
    } catch (err) {
      const code = err?.response?.status;
      const message = err?.response?.data?.message || err?.message || 'Could not send the request';
      setState({ status: code === 404 ? 'none' : code === 409 ? 'wallet' : 'error', refund: null, message });
    }
  };
  if (state.status === 'none') return null;
  return (
    <section aria-label="Refund of your bid commitment" style={{ border: '1px solid #dbe7ea', borderRadius: 14, padding: 16, margin: '12px 0', background: '#f6fbfc' }}>
      <strong>You did not win this auction</strong>
      <p style={{ margin: '6px 0 10px', fontSize: 14 }}>Your bid commitment is refundable. If the dealer collected it, ask them to send it back; they are notified and will pay you by M-Pesa or bank and confirm here.</p>
      {state.status === 'done'
        ? <p role="status" style={{ margin: 0, fontWeight: 600 }}>Refund requested{state.refund?.amount ? ` for ${formatKES(state.refund.amount)}` : ''}. You will be notified when the dealer has sent it.</p>
        : <button type="button" onClick={ask} disabled={state.status === 'busy'} style={{ padding: '8px 16px', borderRadius: 8, border: 0, background: '#176b87', color: '#fff', fontWeight: 700 }}>{state.status === 'busy' ? 'Requesting…' : 'Request my refund'}</button>}
      {(state.status === 'wallet' || state.status === 'error') && <p role="alert" style={{ margin: '8px 0 0', fontSize: 13 }}>{state.message}</p>}
    </section>
  );
}
