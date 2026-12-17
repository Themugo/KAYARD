/**
 * Dealer auction money desk: refunds owed to bidders who lost, and the KAYARD.KE success-fee statement.
 * Refund money for dealer-collected commitments sits with the dealer, so the dealer sends it (M-Pesa, bank, cash)
 * and records the reference here; the bidder is notified. Amounts come from the server, never from this page.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { request } from '../../api/httpRequest';
import { formatKES } from '../../api/api';
import { useToast } from '../../context/ToastContext';

const card = { background: '#fff', border: '1px solid #dbe7ea', borderRadius: 14, padding: 18, marginBottom: 14 };
const pill = (bg, fg) => ({ background: bg, color: fg, borderRadius: 999, padding: '2px 10px', fontSize: 12, fontWeight: 700 });
const STATUS = {
  owed: ['Not requested yet', pill('#eef2f5', '#475569')],
  requested: ['Bidder asked for refund', pill('#fff4d6', '#8a5a00')],
  refunded: ['Refunded', pill('#dcf5e7', '#146c43')],
  accrued: ['Owed to KAYARD.KE', pill('#fff4d6', '#8a5a00')],
  paid: ['Paid', pill('#dcf5e7', '#146c43')],
  waived: ['Waived', pill('#eef2f5', '#475569')],
  void: ['Cancelled', pill('#eef2f5', '#475569')],
};
const Status = ({ s }) => { const [label, style] = STATUS[s] || [s, pill('#eef2f5', '#475569')]; return <span style={style}>{label}</span>; };

function RefundRow({ row, onDone }) {
  const { toast } = useToast();
  const [method, setMethod] = useState('mpesa');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await request(`/api/dealer/auction-refunds/${encodeURIComponent(row.holdId)}/mark-refunded`, { method: 'POST', body: { method, reference: reference.trim() } });
      toast('Refund recorded. The bidder has been notified.', 'success');
      onDone();
    } catch (err) {
      toast(err?.response?.data?.message || err?.message || 'Could not record the refund', 'error');
    } finally { setBusy(false); }
  };
  return (
    <div style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <strong>{row.vehicle || 'Auction vehicle'}</strong>
          <div style={{ fontSize: 13, color: '#64748b' }}>Bidder {row.bidder} · {formatKES(row.amount)}</div>
        </div>
        <Status s={row.status} />
      </div>
      {row.status === 'requested' && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 13, marginBottom: 8 }}>Send <strong>{formatKES(row.amount)}</strong> to <strong>{row.payBackTo || 'the bidder'}</strong>, then record it:</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select aria-label="Refund method" value={method} onChange={(e) => setMethod(e.target.value)} style={{ padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }}>
              <option value="mpesa">M-Pesa</option><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="other">Other</option>
            </select>
            <input aria-label="Payment reference" placeholder="Reference e.g. M-Pesa code" value={reference} onChange={(e) => setReference(e.target.value)} style={{ flex: 1, minWidth: 180, padding: 8, borderRadius: 8, border: '1px solid #cbd5e1' }} />
            <button type="button" disabled={busy || reference.trim().length < 4} onClick={submit} style={{ padding: '8px 16px', borderRadius: 8, border: 0, background: '#176b87', color: '#fff', fontWeight: 700 }}>{busy ? 'Saving…' : 'Mark as refunded'}</button>
          </div>
        </div>
      )}
      {row.status === 'owed' && <div style={{ marginTop: 8, fontSize: 13, color: '#64748b' }}>The bidder has not asked for the refund yet. Their number is shown once they do.</div>}
    </div>
  );
}

export default function DealerAuctionMoney() {
  const [refunds, setRefunds] = useState(null);
  const [fees, setFees] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const [r, f] = await Promise.all([request('/api/dealer/auction-refunds'), request('/api/dealer/auction-fees')]);
      setRefunds({ refunds: Array.isArray(r?.refunds) ? r.refunds : [], totals: r?.totals || {} }); setFees({ fees: Array.isArray(f?.fees) ? f.fees : [], totals: f?.totals || {} });
    } catch (err) { setError(err?.response?.data?.message || err?.message || 'Could not load your auction money desk'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 16px' }}>
      <Link to="/dealer/auction-setup" style={{ fontSize: 13 }}>← Auction setup</Link>
      <h1 style={{ margin: '8px 0 4px' }}>Auction money</h1>
      <p style={{ margin: '0 0 8px' }}><Link to="/dealer/payment-methods">Balance payment methods (Paybill, Till, Bank, Cash)</Link></p>
      <p style={{ color: '#64748b', marginTop: 0 }}>Commitment fees are paid straight to your verified paybill or till. When an auction closes, bidders who did not win ask you for their refund here, and KAYARD.KE charges a success fee only on sales that complete.</p>
      {error && <div role="alert" style={{ ...card, borderColor: '#f3b4b4' }}>{error} <button type="button" onClick={load}>Retry</button></div>}

      <h2>Refunds to send {refunds && <small style={{ color: '#64748b' }}>· owed {formatKES(refunds.totals?.owed || 0)} · requested {formatKES(refunds.totals?.requested || 0)}</small>}</h2>
      {!refunds && !error && <p>Loading…</p>}
      {refunds && refunds.refunds.length === 0 && <div style={card}>No refunds to send. Bidders who lose an auction you ran will appear here.</div>}
      {refunds?.refunds.map((row) => <RefundRow key={row.holdId} row={row} onDone={load} />)}

      <h2>KAYARD.KE success fees {fees && <small style={{ color: '#64748b' }}>· owed {formatKES(fees.totals?.owed || 0)}</small>}</h2>
      {fees && fees.fees.length === 0 && <div style={card}>No fees yet. A fee is added only when one of your auctions ends in a sale.</div>}
      {fees?.fees.map((f) => (
        <div key={f.id} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div><strong>{f.carTitle || 'Auction sale'}</strong><div style={{ fontSize: 13, color: '#64748b' }}>Sold at {formatKES(f.winningAmount)} · {f.ratePercent}% platform fee</div></div>
            <div style={{ textAlign: 'right' }}><strong>{formatKES(f.feeAmount)}</strong><div><Status s={f.status} /></div></div>
          </div>
        </div>
      ))}
    </div>
  );
}
