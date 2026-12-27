import { useEffect, useState } from 'react';
import { ManualReceiptForm } from './ManualAuctionDeposit';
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
  const [reload,setReload]=useState(0);
  useEffect(() => {
    let live = true;
    request(`/api/auctions/${encodeURIComponent(auctionId)}/balance-payment-methods`, { dedupe: false })
      .then((r) => { if (live) setState({ ...r,status: 'ready', methods: Array.isArray(r?.methods) ? r.methods : [], notice: r?.dealerNotice || '' }); })
      .catch((err) => { if (live) setState({ status: Number(err?.status ?? err?.response?.status) === 403 ? 'forbidden' : 'error', methods: [], notice: '' }); });
    return () => { live = false; };
  }, [auctionId,reload]);
  useEffect(()=>{if(state.proofStatus!=='pending')return;const t=setInterval(()=>setReload(n=>n+1),5000);return()=>clearInterval(t);},[state.proofStatus]);
  if (state.status === 'forbidden') return null;
  if (state.status !== 'ready') return <section className="card" style={{padding:16,margin:'12px 0'}} aria-label="Pay the dealer directly">{state.status === 'loading' ? <p role="status">Loading verified balance instructions…</p> : <><p role="alert">Balance instructions are unavailable. Do not send payment until verified instructions are displayed.</p><button className="btn btn-outline btn-sm" onClick={()=>setReload(n=>n+1)}>Retry payment instructions</button></>}</section>;
  return (
    <section aria-label="Pay the dealer directly" style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 16, margin: '12px 0', background: 'var(--surface)' }}>
      <strong>Pay the dealer directly</strong>
      <p style={{ margin: '6px 0 10px', fontSize: 14 }}>{state.notice}</p>
      {state.manual && state.proofStatus==='pending'? <p role="status">Receipt {state.receipt} awaiting dealer verification. Do not pay again.</p> : state.manual&&state.proofStatus==='confirm'? <p role="status">The dealer confirmed your balance payment.</p> : state.methods.length === 0
        ? <p style={{ margin: 0, fontSize: 14 }}>The dealer has not added direct payment details yet. Contact them through the auction chat.</p>
        : state.methods.map((m) => (
          <div key={m.type} style={{ borderTop: '1px solid #eef2f5', padding: '8px 0' }}>
            <strong>{LABEL[m.type] || m.type}</strong>
            {(FIELDS[m.type] || []).filter(([k]) => m.details?.[k]).map(([k, label]) => <div key={k} style={{ fontSize: 14 }}>{label}: <b>{m.details[k]}</b></div>)}
            {m.instructions && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{m.instructions}</div>}
          </div>
        ))}
      {state.manual && state.canSubmit && <><p>Exact balance: <strong>KES {Number(state.amount).toLocaleString('en-KE')}</strong></p>{state.proofStatus==='reject'&&<p>Previous receipt was not confirmed. Check your statement before resubmitting.</p>}<ManualReceiptForm amount={state.amount} label="Submit balance receipt" onSubmit={async body=>{await request(`/api/auctions/${encodeURIComponent(auctionId)}/manual-balance`,{method:'POST',body});setReload(n=>n+1);}}/></>}
    </section>
  );
}
