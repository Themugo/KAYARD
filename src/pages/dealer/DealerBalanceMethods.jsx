/**
 * Dealer balance payment methods: where a buyer pays YOU directly (Paybill, Till, Bank, Cash).
 * This is NOT KAYARD.KE M-Pesa: KAYARD.KE does not collect or verify these payments, and nothing here changes any amount.
 * The owner or a team member with the "change settings" permission can edit; the server enforces it.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { request } from '../../api/httpRequest';
import { useToast } from '../../context/ToastContext';

const META = {
  paybill: { title: 'M-Pesa Paybill', fields: [['businessNumber', 'Business number', true], ['accountReference', 'Account number / reference'], ['accountName', 'Account name']] },
  till: { title: 'M-Pesa Till (Buy Goods)', fields: [['tillNumber', 'Till number', true], ['accountName', 'Name on till']] },
  bank: { title: 'Bank transfer', fields: [['bankName', 'Bank', true], ['accountName', 'Account name', true], ['accountNumber', 'Account number', true], ['branch', 'Branch']] },
  cash: { title: 'Cash on collection', fields: [['collectionPoint', 'Where the buyer pays (address and hours)', true]] },
};
const card = { background: '#fff', border: '1px solid #dbe7ea', borderRadius: 14, padding: 18, marginBottom: 14 };

function MethodCard({ method, onSaved }) {
  const { toast } = useToast();
  const meta = META[method.type];
  const [details, setDetails] = useState(method.details || {});
  const [instructions, setInstructions] = useState(method.instructions || '');
  const [enabled, setEnabled] = useState(Boolean(method.enabled));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await request(`/api/dealer/balance-payment-methods/${method.type}`, { method: 'PUT', body: { enabled, details, instructions } });
      toast(`${meta.title} saved`, 'success'); onSaved();
    } catch (err) { toast(err?.response?.data?.message || err?.message || 'Could not save', 'error'); } finally { setBusy(false); }
  };
  return (
    <section style={card} aria-label={meta.title}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <strong>{meta.title}</strong>
        <label style={{ fontSize: 14 }}><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Show to buyers</label>
      </div>
      {meta.fields.map(([key, label, required]) => (
        <label key={key} style={{ display: 'block', marginTop: 8, fontSize: 14 }}>{label}{required ? ' *' : ''}
          <input style={{ display: 'block', width: '100%', minHeight: 40, padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }} value={details[key] || ''} onChange={(e) => setDetails({ ...details, [key]: e.target.value })} />
        </label>
      ))}
      <label style={{ display: 'block', marginTop: 8, fontSize: 14 }}>Note to the buyer (optional)
        <input style={{ display: 'block', width: '100%', minHeight: 40, padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }} maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
      </label>
      {!method.complete && method.configured && <p style={{ fontSize: 13, color: '#8a5a00' }}>Incomplete: still needs {method.missing.join(', ')}. It will stay hidden from buyers.</p>}
      <button type="button" className="btn btn-primary" style={{ minHeight: 44, marginTop: 10 }} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
    </section>
  );
}

export default function DealerBalanceMethods() {
  const [methods, setMethods] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try { const r = await request('/api/dealer/balance-payment-methods'); setMethods(Array.isArray(r?.methods) ? r.methods : []); }
    catch (err) { setError(err?.response?.data?.message || err?.message || 'Could not load payment methods'); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const preview = (methods || []).filter((m) => m.enabled && m.complete);
  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 16px' }}>
      <Link to="/dealer/auction-money" style={{ fontSize: 13 }}>← Auction money</Link>
      <h1 style={{ margin: '8px 0 4px' }}>Balance payment methods</h1>
      <p style={{ color: '#64748b', marginTop: 0 }}>These are your OWN receiving details. A buyer who owes you a balance (for example the auction winner) sees only the methods you switch on and complete. Paying here is not a KAYARD.KE M-Pesa payment: KAYARD.KE does not collect or verify it, so confirm receipt yourself.</p>
      {error && <div role="alert" style={{ ...card, borderColor: '#f3b4b4' }}>{error} <button type="button" onClick={load}>Retry</button></div>}
      {!methods && !error && <p>Loading…</p>}
      {methods?.map((m) => <MethodCard key={`${m.type}-${m.updatedAt || ''}`} method={m} onSaved={load} />)}
      {methods && <section style={{ ...card, background: '#f6fbfc' }} aria-label="What buyers see"><strong>What buyers see</strong>
        {preview.length === 0 ? <p style={{ marginBottom: 0 }}>Nothing yet. Buyers will be told to contact you.</p> : <ul>{preview.map((m) => <li key={m.type}>{META[m.type].title}</li>)}</ul>}</section>}
    </div>
  );
}
