import { useEffect, useState } from 'react';
import { request } from '../../api/httpRequest';

const LABEL = { paybill: 'M-Pesa Paybill', till: 'M-Pesa Till (Buy Goods)', bank: 'Bank transfer', cash: 'Cash on collection' };
const FIELDS = {
  paybill: [['businessNumber', 'Business number'], ['accountReference', 'Account number'], ['accountName', 'Account name']],
  till: [['tillNumber', 'Till number'], ['accountName', 'Name']],
  bank: [['bankName', 'Bank'], ['accountName', 'Account name'], ['accountNumber', 'Account number'], ['branch', 'Branch']],
  cash: [['collectionPoint', 'Where to pay']],
};

/** Shown ONLY to the winning bidder while the balance is due: the organising dealer's own enabled payment methods. Not a KAYARD.KE M-Pesa payment. */
export default function AuctionBalanceMethodsCard({ auctionId }) {
  const [state, setState] = useState({ status: 'loading', methods: [], notice: '' });
  useEffect(() => {
    let live = true;
    request(`/api/auctions/${encodeURIComponent(auctionId)}/balance-payment-methods`)
      .then((r) => { if (live) setState({ status: 'ready', methods: Array.isArray(r?.methods) ? r.methods : [], notice: r?.dealerNotice || '' }); })
      .catch(() => { if (live) setState({ status: 'none', methods: [], notice: '' }); });
    return () => { live = false; };
  }, [auctionId]);
  if (state.status !== 'ready') return null;
  return (
    <section aria-label="Pay the dealer directly" style={{ border: '1px solid #dbe7ea', borderRadius: 14, padding: 16, margin: '12px 0', background: '#fff' }}>
      <strong>Pay the dealer directly</strong>
      <p style={{ margin: '6px 0 10px', fontSize: 14 }}>{state.notice}</p>
      {state.methods.length === 0
        ? <p style={{ margin: 0, fontSize: 14 }}>The dealer has not added direct payment details yet. Contact them through the auction chat.</p>
        : state.methods.map((m) => (
          <div key={m.type} style={{ borderTop: '1px solid #eef2f5', padding: '8px 0' }}>
            <strong>{LABEL[m.type] || m.type}</strong>
            {(FIELDS[m.type] || []).filter(([k]) => m.details?.[k]).map(([k, label]) => <div key={k} style={{ fontSize: 14 }}>{label}: <b>{m.details[k]}</b></div>)}
            {m.instructions && <div style={{ fontSize: 13, color: '#64748b' }}>{m.instructions}</div>}
          </div>
        ))}
    </section>
  );
}
