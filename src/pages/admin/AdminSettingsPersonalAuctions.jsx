import { useState, useEffect, useCallback } from 'react';
import { adminAPI } from '../../api/api';
import { Button } from '../../components/ui';

// Switch auctions on or off for ONE personal account (owner decision 2026-12-18). Needs the personal_auction_grant permission (the server decides).
// Turning it on does not skip the per-vehicle safety checks; turning it off stops new setups/starts but lets a live auction finish.
const userId = (u) => u.id || u._id;
export default function AdminSettingsPersonalAuctions() {
  const [grants, setGrants] = useState([]);
  const [status, setStatus] = useState('loading');
  const [q, setQ] = useState('');
  const [found, setFound] = useState([]);
  const [target, setTarget] = useState(null);
  const [current, setCurrent] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    setStatus('loading');
    try { const r = await adminAPI.personalAuctionGrants(); setGrants(r.data || []); setStatus('ready'); }
    catch (e) { setStatus(e?.response?.status === 403 ? 'forbidden' : 'error'); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const search = async () => {
    setNotice(null);
    if (q.trim().length < 3) { setNotice({ kind: 'error', text: 'Type at least 3 characters of the name or e-mail.' }); return; }
    try { const r = await adminAPI.users({ search: q.trim(), role: 'user', limit: 8 }); setFound((r.users || r.data || r.items || []).filter((u) => (u.role || 'user') === 'user')); }
    catch { setNotice({ kind: 'error', text: 'Search failed. Try again.' }); }
  };
  const choose = async (u) => {
    setTarget(u); setFound([]); setNotice(null); setReason('');
    try { const r = await adminAPI.getPersonalAuction(userId(u)); setCurrent(r.data || null); } catch { setCurrent(null); setNotice({ kind: 'error', text: 'Could not read this account\u2019s current state.' }); }
  };
  const apply = async (enabled) => {
    setBusy(true); setNotice(null);
    try {
      const r = await adminAPI.setPersonalAuction(userId(target), { enabled, reason: reason.trim() });
      setNotice({ kind: 'ok', text: r.message || 'Saved.' }); setReason('');
      setCurrent((c) => ({ ...(c || {}), status: r.data?.after || (enabled ? 'granted' : 'revoked') }));
      load();
    } catch (e) { setNotice({ kind: 'error', text: e?.response?.data?.message || 'Could not save. Nothing was changed.' }); }
    finally { setBusy(false); }
  };
  const reasonOk = reason.trim().length >= 5;
  const granted = current?.status === 'granted';

  return (
    <div className="card" style={{ padding: 24 }} data-testid="personal-auctions-admin">
      <h3 style={{ fontSize: '1rem', marginBottom: 8 }}>Personal-account auctions</h3>
      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>A personal account can run auctions only while you switch them on for that account. Each vehicle still passes the inspection and custody checks. Dealers are not affected.</p>
      {status === 'forbidden' && <p role="alert" style={{ fontSize: 13 }}>You do not have permission to manage personal-account auctions. Ask the platform owner to assign it to you.</p>}
      {status === 'error' && <p role="alert" style={{ fontSize: 13 }}>Could not load. <button type="button" className="btn btn-ghost" onClick={load}>Retry</button></p>}
      {status === 'ready' && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
            <input aria-label="Find personal account" className="input" style={{ flex: '1 1 220px' }} placeholder="Name or e-mail" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()} />
            <Button variant="gold" onClick={search}>Find account</Button>
          </div>
          {found.length > 0 && <ul aria-label="Matching accounts" style={{ listStyle: 'none', padding: 0, margin: '0 0 12px' }}>{found.map((u) => <li key={userId(u)}><button type="button" className="btn btn-ghost" style={{ width: '100%', textAlign: 'left' }} onClick={() => choose(u)}>{u.name || 'Unnamed'} · {u.email}</button></li>)}</ul>}
          {target && (
            <div data-testid="grant-target" style={{ border: '1px solid var(--border, #d7e7e4)', borderRadius: 12, padding: 14, marginBottom: 12 }}>
              <p style={{ margin: 0, fontSize: 14 }}><strong>{target.name || 'Unnamed'}</strong> · {target.email}</p>
              <p style={{ margin: '4px 0 10px', fontSize: 13 }}>Auctions: <strong>{granted ? 'ON' : current?.status === 'revoked' ? 'OFF (revoked)' : 'OFF (never enabled)'}</strong></p>
              <input aria-label="Reason for auction access change" className="input" placeholder="Reason (recorded in the audit log)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                {!granted && <Button variant="gold" disabled={!reasonOk || busy} onClick={() => apply(true)}>Switch auctions on</Button>}
                {granted && <Button variant="outline" disabled={!reasonOk || busy} onClick={() => apply(false)}>Switch auctions off</Button>}
              </div>
            </div>
          )}
          {notice && <p role={notice.kind === 'error' ? 'alert' : 'status'} style={{ fontSize: 13 }}>{notice.text}</p>}
          <h4 style={{ fontSize: '.9rem', margin: '16px 0 6px' }}>Accounts with a decision on record</h4>
          {grants.length === 0 ? <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>None yet.</p> : (
            <ul data-testid="grant-list" style={{ listStyle: 'none', padding: 0, margin: 0, fontSize: 13 }}>
              {grants.map((g) => <li key={g.user_id || g.userId} style={{ padding: '6px 0', borderTop: '1px solid var(--border, #e6efed)' }}>{g.user_id || g.userId} · <strong>{g.status}</strong>{g.reason ? ` · ${g.reason}` : ''}</li>)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
