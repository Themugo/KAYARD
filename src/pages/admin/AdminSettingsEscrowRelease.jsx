import { useState, useEffect, useCallback } from 'react';
import { adminAPI } from '../../api/api';
import { Button } from '../../components/ui';

// Escrow release policy. The server is the authority (same resolver as the scheduled release and buyer/seller views).
// Applies to NEW escrows only: each escrow keeps the terms recorded when it was created.
const pick = (res) => (res && res.data && typeof res.data === 'object' ? res.data : res) || {};

export default function AdminSettingsEscrowRelease() {
  const [status, setStatus] = useState('loading');
  const [saved, setSaved] = useState(null);
  const [days, setDays] = useState(1);
  const [onConfirm, setOnConfirm] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const apply = (p) => { setSaved(p); setDays(p.releaseDays ?? 1); setOnConfirm(p.releaseOnBuyerConfirmation === true); };
  const load = useCallback(async () => {
    setStatus('loading');
    try { apply(pick(await adminAPI.getEscrowReleasePolicy())); setStatus('ready'); } catch { setStatus('error'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const daysOk = Number.isInteger(Number(days)) && Number(days) >= 1 && Number(days) <= 90;
  const changed = saved && (Number(days) !== saved.releaseDays || onConfirm !== (saved.releaseOnBuyerConfirmation === true));
  const canSave = status === 'ready' && daysOk && changed && reason.trim().length >= 5 && !saving;

  const save = async () => {
    setSaving(true); setNotice(null);
    try {
      const res = await adminAPI.updateEscrowReleasePolicy({ releaseDays: Number(days), releaseOnBuyerConfirmation: onConfirm, reason: reason.trim() });
      apply(pick(res)); setReason('');
      setNotice({ kind: 'ok', text: res?.message || 'Saved.' });
    } catch (e) {
      setNotice({ kind: 'error', text: e?.response?.data?.message || 'Could not save. Nothing was changed.' });
    } finally { setSaving(false); }
  };

  return (
    <div className="card" style={{ padding: 24 }} data-testid="escrow-release-policy">
      <h3 style={{ fontSize: '1rem', marginBottom: 12 }}>Escrow release</h3>
      {status === 'loading' && <p style={{ fontSize: 13 }}>Loading...</p>}
      {status === 'error' && (<p role="alert" style={{ fontSize: 13 }}>Could not load the escrow release policy. <button type="button" className="btn btn-ghost" onClick={load}>Retry</button></p>)}
      {status === 'ready' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13 }}>
            <input type="checkbox" aria-label="Release when the buyer confirms receipt" checked={onConfirm} onChange={(e) => setOnConfirm(e.target.checked)} style={{ marginTop: 3 }} />
            <span><strong>Release automatically when the buyer confirms receipt</strong><br />
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>When on, the seller is paid as soon as the buyer confirms they received the vehicle and are satisfied. Off by default.</span></span>
          </label>
          <div className="input-group">
            <label className="input-label" htmlFor="escrow-release-days">Release after (days) if the buyer does not confirm</label>
            <input id="escrow-release-days" aria-label="Escrow release after days" className="input" type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value === '' ? '' : Number(e.target.value))} />
            {!daysOk && <div role="alert" style={{ fontSize: 11, color: 'var(--danger, #c0392b)', marginTop: 4 }}>Enter a whole number from 1 to 90.</div>}
          </div>
          <div className="input-group">
            <label className="input-label" htmlFor="escrow-release-reason">Reason for the change (recorded in the audit log)</label>
            <input id="escrow-release-reason" aria-label="Reason for escrow release change" className="input" type="text" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
          {saved?.requiresOwnerConfirmation && <p data-testid="escrow-release-confirm-note" style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>This value has not been saved by the owner yet. Save it once to confirm it.</p>}
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>Applies to new escrows only. Escrows already created keep the terms they were created with.</p>
          {notice && <p role={notice.kind === 'error' ? 'alert' : 'status'} style={{ fontSize: 13, margin: 0 }}>{notice.text}</p>}
          <Button variant="gold" onClick={save} disabled={!canSave} style={{ width: '100%' }}>{saving ? 'Saving...' : 'Save escrow release'}</Button>
        </div>
      )}
    </div>
  );
}
