import { useState, useEffect, useCallback, useRef } from 'react';
import { adminVerificationAPI } from '../../api/api';
import { useAuth } from '../../context/AuthContext';
import AdminLoadNotice from '../../components/admin/AdminLoadNotice';
import { ShieldCheck, Search, CheckCircle, XCircle, Eye, FileText, X, AlertTriangle } from 'lucide-react';

const STATUS_COLORS = {
  pending: { bg: 'rgba(19, 184, 166, 0.1)', color: '#176b87', label: 'Pending' },
  approved: { bg: 'rgba(34,197,94,0.1)', color: 'var(--admin-status-success)', label: 'Approved' },
  rejected: { bg: 'rgba(239,68,68,0.1)', color: 'var(--admin-status-danger)', label: 'Rejected' },
  suspended: { bg: 'rgba(107,114,128,0.1)', color: 'var(--admin-status-neutral)', label: 'Suspended' },
};

function Modal({ title, children, onClose }) {
  // Dialog semantics + focus management: focus moves into the dialog, Tab/Shift+Tab stay inside, Escape closes, focus returns to the opener.
  const panel = useRef(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const titleId = useRef(`dv-modal-${Math.random().toString(36).slice(2, 8)}`).current;
  useEffect(() => {
    const opener = document.activeElement;
    const focusables = () => [...(panel.current?.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])') || [])];
    const first = focusables().find((el) => el.getAttribute('aria-label') !== 'Close') || focusables()[0];
    first?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current?.(); return; }
      if (e.key !== 'Tab') return;
      const f = focusables(); if (!f.length) return;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus(); };
  }, []);
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 9999,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'rgba(10, 51, 64, 0.8)', backdropFilter: 'blur(8px)',
    }} onClick={onClose} role="presentation">
      <div ref={panel} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby={titleId} style={{
        background: 'var(--admin-surface)', border: '1px solid var(--admin-border)',
        borderRadius: 16, padding: 28, width: 520, maxWidth: '90vw',
        position: 'relative', maxHeight: '80vh', overflow: 'auto',
      }}>
        <button type="button" onClick={onClose} style={{
          position: 'absolute', top: 12, right: 12,
          background: 'none', border: 'none', color: 'var(--admin-muted-content)',
          cursor: 'pointer', fontSize: 18, minWidth: 44, minHeight: 44,
        }} aria-label="Close"><X size={18} aria-hidden="true" /></button>
        <h3 id={titleId} style={{ marginTop: 0, marginBottom: 18 }}>{title}</h3>
        {children}
      </div>
    </div>
  );
}

const REASON_CATEGORIES = [
  ['policy_violation', 'Policy violation'], ['fraud_or_misrepresentation', 'Fraud or misrepresentation'], ['compliance_or_documents', 'Compliance or documents'],
  ['customer_harm', 'Customer harm'], ['security', 'Security'], ['other', 'Other'],
];
const REINSTATE_CATEGORIES = [['issue_resolved', 'Issue resolved'], ['documents_verified', 'Documents verified'], ['suspension_in_error', 'Suspension was in error'], ['appeal_upheld', 'Appeal upheld'], ['other', 'Other']];
const REQUEST_TONE = { pending: 'Awaiting Super Admin decision', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled' };
const tone = (r) => (r.status === 'approved' ? (r.requestType === 'reinstatement' ? 'Approved — dealer reinstated' : 'Approved — suspension in effect') : r.status === 'rejected' ? (r.requestType === 'reinstatement' ? 'Rejected — dealer stays suspended' : 'Rejected — dealer stays active') : REQUEST_TONE[r.status] || r.status);
const shortId = (id) => String(id || '').slice(0, 8);

/** Admin staff see their own requests; the Super Admin sees every request and decides. A request is never a suspension until approved. */
function SuspensionRequests({ isSuper, refreshKey, onDecided }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [reasons, setReasons] = useState({});
  const [note, setNote] = useState('');
  const load = useCallback(async () => {
    try {
      const res = await adminVerificationAPI.suspensionRequests(isSuper ? { status: 'pending' } : {});
      setRows(Array.isArray(res?.data) ? res.data : []); setError('');
    } catch (err) {
      setRows(null);
      setError(err?.response?.status === 503 ? 'Suspension requests are not provisioned in this environment. No request can be recorded and nothing is suspended.' : (err?.response?.data?.message || 'Suspension requests could not be loaded.'));
    }
  }, [isSuper]);
  useEffect(() => { load(); }, [load, refreshKey]);
  const decide = async (r, decision) => {
    const reason = (reasons[r.id] || '').trim();
    if (decision === 'reject' && reason.length < 3) { setNote('Enter a reason to reject the request.'); return; }
    if (decision === 'approve' && !window.confirm(r.requestType === 'reinstatement' ? 'Approve this request? The dealer will be reinstated immediately and can trade again.' : 'Approve this request? The dealer will be suspended immediately. Listings, staff and records are kept.')) return;
    setBusy(r.id); setNote('');
    try { await adminVerificationAPI.decideSuspension(r.id, { decision, reason: reason || undefined }); setNote(decision === 'approve' ? (r.requestType === 'reinstatement' ? 'Request approved; the dealer is reinstated.' : 'Request approved; the dealer is suspended.') : (r.requestType === 'reinstatement' ? 'Request rejected; the dealer stays suspended.' : 'Request rejected; the dealer stays active.')); await load(); onDecided?.(); }
    catch (err) { setNote(err?.response?.data?.message || 'The decision could not be saved.'); await load(); }
    finally { setBusy(''); }
  };
  const cancel = async (r) => {
    setBusy(r.id); setNote('');
    try { await adminVerificationAPI.cancelSuspension(r.id); setNote('Request cancelled.'); await load(); } catch (err) { setNote(err?.response?.data?.message || 'The request could not be cancelled.'); } finally { setBusy(''); }
  };
  return (
    <section aria-labelledby="suspension-requests-title" style={{ marginBottom: 24, border: '1px solid var(--admin-border)', borderRadius: 12, padding: 16 }}>
      <h2 id="suspension-requests-title" style={{ fontSize: 15, margin: '0 0 6px' }}>{isSuper ? 'Dealer suspension and reinstatement requests awaiting your decision' : 'Your dealer suspension and reinstatement requests'}</h2>
      <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--admin-muted-content)' }}>A request changes nothing. Only a Super Admin approval makes a suspension or a reinstatement effective.</p>
      {error && <p role="alert" style={{ color: 'var(--admin-status-danger)', fontSize: 12 }}>{error}</p>}
      {note && <p role="status" style={{ fontSize: 12 }}>{note}</p>}
      {rows === null && !error && <p role="status" style={{ fontSize: 12 }}>Loading requests…</p>}
      {rows && rows.length === 0 && <p style={{ fontSize: 12, margin: 0 }}>{isSuper ? 'No pending requests.' : 'You have not submitted any requests.'}</p>}
      {rows && rows.map((r) => (
        <article key={r.id} aria-label={`${r.requestType === 'reinstatement' ? 'Reinstatement' : 'Suspension'} request ${shortId(r.id)}`} style={{ borderTop: '1px solid var(--admin-border)', padding: '10px 0', fontSize: 12 }}>
          <div><strong>{([...REASON_CATEGORIES, ...REINSTATE_CATEGORIES].find(([k]) => k === r.reasonCategory) || [null, r.reasonCategory])[1]}</strong> · {r.requestType === 'reinstatement' ? 'Reinstatement' : 'Suspension'} · dealer verification {shortId(r.verificationId)} · {tone(r)}</div>
          <div style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{r.reason}</div>
          {r.evidenceReference && <div style={{ color: 'var(--admin-muted-content)' }}>Reference: {r.evidenceReference}</div>}
          <div style={{ color: 'var(--admin-muted-content)' }}>Submitted {new Date(r.createdAt).toLocaleString('en-KE')}{r.decisionReason ? ` · Decision: ${r.decisionReason}` : ''}</div>
          {r.status === 'pending' && isSuper && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
              <label style={{ display: 'flex', flexDirection: 'column', fontSize: 11 }}>Decision reason (required to reject)
                <input value={reasons[r.id] || ''} maxLength={500} onChange={(e) => setReasons((o) => ({ ...o, [r.id]: e.target.value }))} style={{ minWidth: 220, padding: 6 }} />
              </label>
              <button type="button" disabled={busy === r.id} onClick={() => decide(r, 'approve')} className="btn btn-sm">{r.requestType === 'reinstatement' ? 'Approve reinstatement' : 'Approve suspension'}</button>
              <button type="button" disabled={busy === r.id} onClick={() => decide(r, 'reject')} className="btn btn-sm btn-outline">Reject request</button>
            </div>
          )}
          {r.status === 'pending' && !isSuper && <button type="button" disabled={busy === r.id} onClick={() => cancel(r)} className="btn btn-sm btn-outline" style={{ marginTop: 6 }}>Cancel request</button>}
        </article>
      ))}
    </section>
  );
}

export default function AdminDealerVerifications() {
  const { user: sessionUser } = useAuth();
  const isSuper = sessionUser?.role === 'superadmin';
  const [requestsKey, setRequestsKey] = useState(0);
  const [requestCategory, setRequestCategory] = useState('policy_violation');
  const [requestEvidence, setRequestEvidence] = useState('');
  const [requestAck, setRequestAck] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [lastSuccessAt, setLastSuccessAt] = useState(null);
  const loadedKeyRef = useRef(null);
  const [actionError, setActionError] = useState('');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [actionModal, setActionModal] = useState(null);
  const [actionNotes, setActionNotes] = useState('');
  const [processing, setProcessing] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 0 });
  const [summary, setSummary] = useState(null); // null = not confirmed by the server; never an initial block of zeros
  const requestSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    setLoadError(null);
    const queryKey = JSON.stringify([pagination.page, filter]);
    try {
      const params = { page: pagination.page, limit: pagination.limit, ...(filter ? { status: filter } : {}) };
      const data = await adminVerificationAPI.list(params);
      if (!Array.isArray(data?.verifications)) throw new Error('Unexpected dealer verification response');
      if (sequence !== requestSequence.current) return;
      setItems(data.verifications);
      if (data.pagination) setPagination(current => ({ ...current, ...data.pagination }));
      setSummary(data.summary && typeof data.summary === 'object' ? (current => ({ ...(current || {}), ...data.summary })) : null);
      setLastSuccessAt(new Date());
      loadedKeyRef.current = queryKey;
    } catch (err) {
      if (sequence === requestSequence.current) {
        setLoadError(err || new Error('Dealer verification records could not be loaded.'));
        // Rows of another status/page are never kept under this query.
        if (loadedKeyRef.current !== queryKey) { setItems([]); setSummary(null); setLastSuccessAt(null); }
      }
    } finally { if (sequence === requestSequence.current) setLoading(false); }
  }, [filter, pagination.page, pagination.limit]);

  useEffect(() => { load(); }, [load]);

  const filtered = items.filter(v =>
    !search ||
    v.user?.name?.toLowerCase().includes(search.toLowerCase()) ||
    v.user?.email?.toLowerCase().includes(search.toLowerCase()) ||
    v.dealer?.businessName?.toLowerCase().includes(search.toLowerCase())
  );

  const openAction = (id, action) => {
    setActionModal({ id, action });
    setActionNotes('');
    setActionError('');
    setRequestCategory(action === 'reinstate_request' ? 'issue_resolved' : 'policy_violation'); setRequestEvidence(''); setRequestAck(false);
  };

  const handleAction = async () => {
    if (!actionModal) return;
    if (['reject', 'suspend', 'suspend_request', 'reinstate_request'].includes(actionModal.action) && !actionNotes.trim()) {
      setActionError(actionModal.action === 'reject' ? 'A specific rejection reason is required.' : 'A specific suspension reason is required.');
      return;
    }
    if (['suspend', 'suspend_request', 'reinstate_request'].includes(actionModal.action) && actionNotes.trim().length < 10) {
      setActionError('Describe the reason in detail (at least 10 characters).');
      return;
    }
    if (['suspend_request', 'reinstate_request'].includes(actionModal.action) && !requestAck) {
      setActionError(actionModal.action === 'reinstate_request' ? 'Confirm that you understand this submits a request and does not reinstate the dealer.' : 'Confirm that you understand this submits a request and does not suspend the dealer.');
      return;
    }
    if (actionModal.action === 'approve' && actionNotes.trim().length < 5) {
      setActionError('Record a reason for the approval (at least 5 characters).');
      return;
    }
    setActionError('');
    setProcessing(true);
    try {
      const { id, action } = actionModal;
      if (action === 'approve') {
        await adminVerificationAPI.approve(id, { adminNotes: actionNotes });
      } else if (action === 'reject') {
        await adminVerificationAPI.reject(id, { rejectionReason: actionNotes.trim() });
      } else if (action === 'suspend') {
        await adminVerificationAPI.suspend(id, { suspensionReason: actionNotes.trim() });
      } else if (action === 'suspend_request') {
        await adminVerificationAPI.requestSuspension(id, { reasonCategory: requestCategory, reason: actionNotes.trim(), ...(requestEvidence.trim() ? { evidenceReference: requestEvidence.trim() } : {}) });
        setRequestsKey((k) => k + 1);
      } else if (action === 'reinstate_request') {
        await adminVerificationAPI.requestReinstatement(id, { reasonCategory: requestCategory, reason: actionNotes.trim(), ...(requestEvidence.trim() ? { evidenceReference: requestEvidence.trim() } : {}) });
        setRequestsKey((k) => k + 1);
      } else if (action === 'reinstate') {
        await adminVerificationAPI.reinstate(id);
      }
      setActionModal(null);
      setSelected(null);
      setActionError('');
      load();
    } catch (err) {
      setActionError(err?.response?.data?.message || 'The decision could not be saved. No approval change is confirmed; retry after checking the record.');
    } finally { setProcessing(false); }
  };

  const countByStatus = (status) => (summary && Number.isFinite(Number(summary[status])) ? Number(summary[status]) : '—');

  return (
    <div style={{ padding: '32px 32px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 28, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 900, fontFamily: 'var(--font-display)', margin: 0 }}>
            <ShieldCheck size={20} style={{ display: 'inline', marginRight: 8, verticalAlign: -3, color: 'var(--brand)' }} />
            Dealer Verifications
          </h1>
          <p style={{ color: 'var(--admin-muted-content)', fontSize: 13, margin: '4px 0 0' }}>
            Review and manage dealer verification applications
          </p>
        </div>
        <button type="button" className="btn btn-sm btn-outline" onClick={load} disabled={loading} aria-label="Refresh dealer verifications">{loading ? 'Refreshing…' : '↻ Refresh'}</button>
      </div>

      <SuspensionRequests isSuper={isSuper} refreshKey={requestsKey} onDecided={load} />
      <AdminLoadNotice error={loadError} subject="Dealer verification records" hasData={items.length > 0} lastSuccessAt={lastSuccessAt} onRetry={load} retrying={loading} />

      {/* Stats */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        {[
          { label: 'Pending', count: countByStatus('pending'), color: '#176b87' },
                    { label: 'Approved', count: countByStatus('approved'), color: 'var(--admin-status-success)' },
          { label: 'Rejected', count: countByStatus('rejected'), color: 'var(--admin-status-danger)' },
          { label: 'Total', count: summary && Number.isFinite(Number(summary.total ?? pagination.total)) && lastSuccessAt ? Number(summary.total ?? pagination.total) : '—', color: 'var(--admin-ink)' },
        ].map(stat => (
          <div key={stat.label} style={{
            background: 'var(--card)', border: '1px solid var(--border)',
            borderRadius: 10, padding: '12px 20px', minWidth: 100,
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: `${stat.color}`, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 4 }}>{stat.label}</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--admin-ink)', fontFamily: 'var(--font-display)' }}>{stat.count}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200, position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--admin-muted-content)' }} />
          <input
            placeholder="Search dealer name, email, or business..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              width: '100%', padding: '9px 12px 9px 36px',
              background: 'var(--card)', border: '1px solid var(--border)',
              borderRadius: 8, color: 'var(--admin-ink)', fontSize: 13, outline: 'none',
            }}
          />
        </div>
        <select aria-label="Filter dealer verifications by status" value={filter} onChange={e => { setFilter(e.target.value); setPagination(p => ({ ...p, page: 1 })); }} style={{
          padding: '9px 14px', background: 'var(--card)', border: '1px solid var(--border)',
          borderRadius: 8, color: 'var(--admin-ink)', fontSize: 13, outline: 'none',
        }}>
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="suspended">Suspended</option>
        </select>
        <button type="button" onClick={load} disabled={loading} style={{ padding: '9px 14px', background: 'var(--admin-surface-muted)', border: '1px solid var(--admin-border)', borderRadius: 8, color: 'var(--admin-ink)', cursor: loading ? 'wait' : 'pointer' }}>Refresh</button>
      </div>

      {/* Table */}
      <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }} tabIndex={0} role="region" aria-label="Dealer verification table (scrollable)">
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', background: 'var(--admin-surface-muted)' }}>
                {['Dealer', 'Business', 'Contact', 'Status', 'Submitted', 'Actions'].map(h => (
                  <th key={h} style={{ padding: '12px 16px', textAlign: 'left', color: 'var(--admin-muted-content)', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 40 }}><div className="spinner" /></td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 40, color: 'var(--admin-muted-content)' }}>{loadError ? 'Records unavailable until the request succeeds.' : 'No verification requests match this filter.'}</td></tr>
              ) : filtered.map(v => {
                const sc = STATUS_COLORS[v.verificationStatus] || STATUS_COLORS.pending;
                return (
                  <tr key={v.id || v._id} style={{ borderBottom: '1px solid var(--admin-border)' }}>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{ fontWeight: 600, color: 'var(--admin-ink)' }}>{v.user?.name || 'N/A'}</span>
                    </td>
                    <td style={{ padding: '12px 16px', color: 'var(--admin-body)' }}>{v.dealer?.businessName || '—'}</td>
                    <td style={{ padding: '12px 16px', color: 'var(--admin-body)' }}>
                      <div>{v.user?.email}</div>
                      <div style={{ fontSize: 11, color: 'var(--admin-muted-content)' }}>{v.user?.phone || ''}</div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        display: 'inline-block', padding: '3px 10px', borderRadius: 9999,
                        fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em',
                        background: sc.bg, color: sc.color,
                      }}>{sc.label}</span>
                    </td>
                    <td style={{ padding: '12px 16px', color: 'var(--admin-muted-content)', fontSize: 12, whiteSpace: 'nowrap' }}>
                      {v.submittedAt ? new Date(v.submittedAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button onClick={() => setSelected(v)} style={{
                          padding: '6px 10px', background: 'var(--admin-surface-muted)', border: '1px solid var(--admin-border)',
                          borderRadius: 6, color: 'var(--admin-ink)', fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4,
                        }}><Eye size={12} /> View</button>
                        {v.verificationStatus === 'pending' && (
                          <button onClick={() => openAction(v.id || v._id, 'approve')} style={{
                            padding: '6px 10px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)',
                            borderRadius: 6, color: 'var(--admin-status-success)', fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4,
                          }}><CheckCircle size={12} /> Approve</button>
                        )}
                        {v.verificationStatus === 'pending' && (
                          <button onClick={() => openAction(v.id || v._id, 'reject')} style={{
                            padding: '6px 10px', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)',
                            borderRadius: 6, color: 'var(--admin-status-danger)', fontSize: 11, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4,
                          }}><XCircle size={12} /> Reject</button>
                        )}
                        {v.verificationStatus === 'approved' && (
                          <button onClick={() => openAction(v.id || v._id, isSuper ? 'suspend' : 'suspend_request')} style={{ padding: '6px 10px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6, color: 'var(--admin-status-danger)', fontSize: 11, cursor: 'pointer' }}>{isSuper ? 'Suspend' : 'Request suspension'}</button>
                        )}
                        {v.verificationStatus === 'suspended' && !isSuper && (
                          <button onClick={() => openAction(v.id || v._id, 'reinstate_request')} style={{ padding: '6px 10px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 6, color: 'var(--admin-status-success)', fontSize: 11, cursor: 'pointer', minHeight: 32 }}>Request reinstatement</button>
                        )}
                        {v.verificationStatus === 'suspended' && isSuper && (
                          <button onClick={() => openAction(v.id || v._id, 'reinstate')} style={{ padding: '6px 10px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.2)', borderRadius: 6, color: 'var(--admin-status-success)', fontSize: 11, cursor: 'pointer' }}>Reinstate</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 2px', color: 'var(--admin-muted-content)', fontSize: 12 }}>
        <span>{lastSuccessAt ? `Showing ${items.length ? ((pagination.page - 1) * pagination.limit + 1) : 0}–${Math.min(pagination.page * pagination.limit, pagination.total)} of ${pagination.total} verification records` : 'Record count unavailable until the list loads successfully'}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" disabled={loading || pagination.page <= 1} onClick={() => setPagination(p => ({ ...p, page: p.page - 1 }))} style={{ padding: '7px 12px', border: '1px solid var(--admin-border)', borderRadius: 7, background: 'var(--card)', color: 'var(--admin-ink)', cursor: pagination.page <= 1 ? 'not-allowed' : 'pointer' }}>Previous</button>
          <span style={{ alignSelf: 'center' }}>Page {pagination.page} of {Math.max(1, pagination.pages)}</span>
          <button type="button" disabled={loading || pagination.page >= pagination.pages} onClick={() => setPagination(p => ({ ...p, page: p.page + 1 }))} style={{ padding: '7px 12px', border: '1px solid var(--admin-border)', borderRadius: 7, background: 'var(--card)', color: 'var(--admin-ink)', cursor: pagination.page >= pagination.pages ? 'not-allowed' : 'pointer' }}>Next</button>
        </div>
      </div>

      {/* Detail Modal */}
      {selected && (
        <Modal title="Verification Details" onClose={() => setSelected(null)}>
          <div style={{ display: 'grid', gap: 16 }}>
            <div>
              <label style={{ fontSize: 10, color: 'var(--admin-muted-content)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Dealer</label>
              <p style={{ margin: '4px 0', color: 'var(--admin-ink)' }}>{selected.user?.name}</p>
            </div>
            <div>
              <label style={{ fontSize: 10, color: 'var(--admin-muted-content)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Business</label>
              <p style={{ margin: '4px 0', color: 'var(--admin-ink)' }}>{selected.dealer?.businessName || '—'}</p>
            </div>
            <div>
              <label style={{ fontSize: 10, color: 'var(--admin-muted-content)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Contact</label>
              <p style={{ margin: '4px 0', color: 'var(--admin-ink)' }}>{selected.user?.email} {selected.user?.phone ? `· ${selected.user.phone}` : ''}</p>
            </div>
            <div>
              <label style={{ fontSize: 10, color: 'var(--admin-muted-content)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</label>
              <p style={{ margin: '4px 0' }}>
                <span style={{
                  display: 'inline-block', padding: '3px 10px', borderRadius: 9999,
                  fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
                  background: STATUS_COLORS[selected.verificationStatus]?.bg || 'var(--admin-surface-muted)',
                  color: STATUS_COLORS[selected.verificationStatus]?.color || '#64748b',
                }}>{STATUS_COLORS[selected.verificationStatus]?.label || selected.verificationStatus}</span>
              </p>
            </div>
            {selected.documents && Object.keys(selected.documents).length > 0 && (
              <div>
                <label style={{ fontSize: 10, color: 'var(--admin-muted-content)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8, display: 'block' }}>
                  <FileText size={12} style={{ display: 'inline', marginRight: 4, verticalAlign: -1 }} /> Documents ({Object.keys(selected.documents).length})
                </label>
                {Object.entries(selected.documents).map(([key, doc], i) => (
                  <div key={key} style={{ background: 'var(--admin-surface-muted)', borderRadius: 8, padding: '8px 12px', marginBottom: 6, fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: 'var(--admin-ink)' }}>{key.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())}</span>
                    {doc?.url && <a href={doc.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--brand)', padding: '4px 10px', borderRadius: 6, background: 'rgba(23, 107, 135, 0.1)', textDecoration: 'none', fontSize: 11, fontWeight: 600 }}><Eye size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: -1 }} /> View</a>}
                    {doc?.verified === true && <span style={{ color: 'var(--admin-status-success)', fontWeight: 700 }}>Verified</span>}
                  </div>
                ))}
              </div>
            )}
            {selected.adminNotes && (
              <div>
                <label style={{ fontSize: 10, color: 'var(--admin-muted-content)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Admin Notes</label>
                <p style={{ margin: '4px 0', color: 'var(--admin-body)', fontSize: 12 }}>{selected.adminNotes}</p>
              </div>
            )}
            {selected.rejectionReason && (
              <div style={{ background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.15)', borderRadius: 8, padding: 12 }}>
                <label style={{ fontSize: 10, color: 'var(--admin-status-danger)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  <AlertTriangle size={12} style={{ display: 'inline', marginRight: 4, verticalAlign: -1 }} /> Rejection Reason
                </label>
                <p style={{ margin: '4px 0', color: 'var(--admin-body)', fontSize: 12 }}>{selected.rejectionReason}</p>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Action Confirmation Modal */}
      {actionModal && (
        <Modal title={actionModal.action === 'suspend_request' ? 'Request dealer suspension' : actionModal.action === 'reinstate_request' ? 'Request dealer reinstatement' : `${({ approve: 'Approve', reject: 'Reject', suspend: 'Suspend', reinstate: 'Reinstate' })[actionModal.action]} Dealer Verification`} onClose={() => setActionModal(null)}>
          <p style={{ color: 'var(--admin-body)', fontSize: 13, marginBottom: 16 }}>
            {actionModal.action === 'approve' ? 'This approves the dealer verification and marks the dealer as verified. Listings remain subject to their own review workflow.' : actionModal.action === 'reject' ? 'This rejects the dealer application and notifies the dealer. A specific reason is required.' : actionModal.action === 'reinstate_request' ? 'This submits a request to the Super Admin. The dealer stays SUSPENDED unless a Super Admin approves it. Suspension history, listings and staff are kept either way.' : actionModal.action === 'suspend_request' ? 'This submits a request to the Super Admin. The dealer is NOT suspended unless a Super Admin approves it. Dealer records, listings and staff are kept either way.' : actionModal.action === 'suspend' ? 'This suspends the approved dealer. Enter a clear reason for the audit trail.' : 'This reinstates the suspended dealer and restores approved verification status.'}
          </p>
          {['suspend_request', 'reinstate_request'].includes(actionModal.action) && (
            <>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 10 }}>Reason category
                <select value={requestCategory} onChange={(e) => setRequestCategory(e.target.value)} style={{ display: 'block', width: '100%', padding: 8, marginTop: 4 }}>
                  {(actionModal.action === 'reinstate_request' ? REINSTATE_CATEGORIES : REASON_CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
              </label>
              <label style={{ display: 'block', fontSize: 12, marginBottom: 10 }}>Supporting evidence or internal reference (optional)
                <input value={requestEvidence} maxLength={500} onChange={(e) => setRequestEvidence(e.target.value)} style={{ display: 'block', width: '100%', padding: 8, marginTop: 4 }} />
              </label>
            </>
          )}
          <textarea
            aria-label={actionModal.action === 'suspend_request' ? 'Detailed reason for the suspension request' : actionModal.action === 'reinstate_request' ? 'Detailed reason for the reinstatement request' : 'Decision notes'}
            placeholder={['suspend_request', 'reinstate_request'].includes(actionModal.action) ? 'Detailed reason for the request (required, at least 10 characters)...' : actionModal.action === 'approve' ? 'Optional admin notes...' : actionModal.action === 'reject' ? 'Reason for rejection (required)...' : actionModal.action === 'suspend' ? 'Reason for suspension (required)...' : 'Optional admin notes...'}
            value={actionNotes}
            onChange={e => setActionNotes(e.target.value)}
            rows={3}
            style={{
              width: '100%', padding: 10, marginBottom: 16,
              background: 'var(--admin-surface-muted)', border: '1px solid var(--border)',
              borderRadius: 8, color: 'var(--admin-ink)', fontSize: 13, outline: 'none', resize: 'vertical',
            }}
          />
          {['suspend_request', 'reinstate_request'].includes(actionModal.action) && (
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, marginBottom: 12 }}>
              <input type="checkbox" checked={requestAck} onChange={(e) => setRequestAck(e.target.checked)} />
              <span>{actionModal.action === 'reinstate_request' ? 'I confirm this submits a reinstatement request for Super Admin approval. It does not reinstate the dealer.' : 'I confirm this submits a suspension request for Super Admin approval. It does not suspend the dealer.'}</span>
            </label>
          )}
          {actionError && <p role="alert" style={{ color: 'var(--admin-status-danger)', background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.3)', borderRadius: 8, padding: 10, fontSize: 12, marginBottom: 12 }}>{actionError}</p>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button onClick={() => setActionModal(null)} style={{
              padding: '9px 18px', background: 'var(--admin-surface-muted)', border: '1px solid var(--border)',
              borderRadius: 8, color: 'var(--admin-ink)', fontSize: 12, fontWeight: 600, cursor: 'pointer',
            }}>Cancel</button>
            <button onClick={handleAction} disabled={processing} style={{
              padding: '9px 18px', borderRadius: 8, border: 'none',
              background: ['approve', 'reinstate'].includes(actionModal.action) ? 'var(--admin-status-success)' : 'var(--admin-status-danger)',
              color: 'var(--admin-surface)', fontSize: 12, fontWeight: 700, cursor: processing ? 'not-allowed' : 'pointer',
              opacity: processing ? 0.6 : 1,
            }}>
              {processing ? 'Processing...' : ({ approve: 'Approve Verification', reject: 'Reject Application', suspend: 'Suspend Dealer', suspend_request: 'Submit request', reinstate_request: 'Submit request', reinstate: 'Reinstate Dealer' })[actionModal.action]}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
