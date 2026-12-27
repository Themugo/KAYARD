import { useCallback, useEffect, useRef, useState } from 'react';
import { request } from '../../api/httpRequest';
import { formatKES } from '../../api/api';

export function ManualReceiptForm({ amount, onSubmit, label='Submit receipt' }) {
  const [receipt,setReceipt]=useState(''), [phone,setPhone]=useState(''), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const lock = useRef(false);
  async function submit(e) {
    e.preventDefault(); if (lock.current) return; lock.current = true; setBusy(true); setError('');
    try { await onSubmit({receipt:receipt.trim().toUpperCase(),phone:phone.trim(),amount}); setReceipt(''); setPhone(''); }
    catch(err){setError(err?.response?.data?.message||err?.message||'Could not submit receipt');}
    finally{lock.current=false;setBusy(false);}
  }
  return <form onSubmit={submit} style={{display:'grid',gap:8,marginTop:12}}>
    <label>Transaction receipt code<input style={{display:'block',width:'100%',padding:10}} value={receipt} onChange={e=>setReceipt(e.target.value)} required pattern="[A-Za-z0-9]{6,32}" placeholder="M-Pesa transaction code" autoComplete="off"/></label>
    <label>Phone used to pay<input style={{display:'block',width:'100%',padding:10}} value={phone} onChange={e=>setPhone(e.target.value)} required pattern={"\\+?[0-9]{9,15}"} inputMode="tel" placeholder="07… or 254…"/></label>
    <button type="submit" className="btn btn-gold btn-full" disabled={busy}>{busy?'Submitting…':label}</button>
    {error&&<p role="alert">{error}</p>}
  </form>;
}

export default function ManualAuctionDeposit({auctionId,type='commitment',onChange}) {
  const [data,setData]=useState(null),[error,setError]=useState(''),[refund,setRefund]=useState('');
  const path=`/api/auctions/${encodeURIComponent(auctionId)}/manual-deposit`;
  const load=useCallback(async()=>{
    try{const r=await request(`${path}?type=${encodeURIComponent(type)}`, {dedupe:false});setData(r);setError('');}
    catch(e){setError(e?.response?.data?.message||e?.message||'Could not load verified payment instructions');}
  },[path,type]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{if(data?.status!=='pending')return;const timer=setInterval(load,4000);return()=>clearInterval(timer);},[load,data?.status]);
  useEffect(()=>{if(data?.status==='held'||data?.status==='refund_pending')onChange?.();},[data?.status,onChange]);
  return <section aria-label="Manual dealer deposit" style={{padding:12,border:'1px solid var(--border)',borderRadius:10,margin:'12px 0'}}>
    {error?<p role="alert">{error} <button type="button" onClick={load}>Retry</button></p>:!data?<p>Loading verified payment instructions…</p>:<>
      <strong>{type==='commitment'?'Commitment':'High-value security deposit'}: {formatKES(data.amount)}</strong>
      {data.status==='pending'?<p role="status">Receipt {data.receipt} submitted. Awaiting dealer statement verification. Do not pay again.</p>:['held','applied'].includes(data.status)?<p role="status">Dealer confirmed your payment.</p>:data.status==='refunded'?<p role="status">Dealer recorded your refund.</p>:data.status==='refund_pending'?<><p>Deposit received but cannot be used. Request a refund from the dealer.</p><button type="button" disabled={!!refund} onClick={async()=>{try{await request(`/api/auctions/${encodeURIComponent(auctionId)}/refund-request`,{method:'POST',body:{type}});setRefund('Refund requested');}catch(e){setError(e?.message||'Could not request refund');}}}>Request refund</button>{refund&&<p role="status">{refund}</p>}</>:data.canSubmit&&data.destination?<div>
        <p>Pay the verified dealership directly using these details. KAYARD.KE does not collect this money.</p>
        <div><strong>{data.destination.accountLabel}</strong></div>
        {data.destination.kind==='paybill'?<><div>Paybill: <b>{data.destination.shortcode}</b></div><div>Account number: <b>{data.destination.paymentReference}</b></div></>:<><div>Till: <b>{data.destination.tillNumber}</b></div><div>Vehicle reference: <b>{data.destination.paymentReference}</b></div></>}
        <p>After paying exactly {formatKES(data.amount)}, enter your receipt. A submission is not proof of verified payment or admission.</p>
        <ManualReceiptForm amount={data.amount} onSubmit={async body=>{await request(path,{method:'POST',body:{...body,type}});await load();onChange?.();}}/>
      </div>:data.canSubmitProof?<><p role="status">New payments are closed. If you already paid, submit the existing receipt for reconciliation; it will not unlock late bidding.</p><ManualReceiptForm amount={data.amount} onSubmit={async body=>{await request(path,{method:'POST',body:{...body,type}});await load();onChange?.();}}/></>:<p role="status">No new payment instructions available. If you already paid, contact the dealer before paying again.</p>}
    </>}
  </section>;
}
