import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { adminAPI } from '../../api/api';
import { useToast } from '../../context/ToastContext';
import { Shield, Check, X, Save, Search, Crown, Lock } from 'lucide-react';

const ROLE_COLORS = {
  superadmin: 'var(--brand)', admin: '#176B87', hr: '#176b87', accounts: '#15803d',
  moderator: '#1d6b62', escrow_officer: '#0f766e', marketing: '#0f766e',
  ad_manager: '#0f766e', technical_support: '#475569', // all >= 4.5:1 on their tinted chips (WCAG 1.4.3)
};

export default function AdminStaffPermissions() {
  const { user: me } = useAuth();
  const { toast } = useToast();
  const [staff, setStaff] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);     // staff member being edited
  const [draftPerms, setDraftPerms] = useState(new Set()); // desired effective perms
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [maintenanceBlocked, setMaintenanceBlocked] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setLoadError('');
    setMaintenanceBlocked(false);
    try {
      const [s, c] = await Promise.all([adminAPI.getStaff(), adminAPI.getPermCatalog()]);
      if (request !== requestId.current) return;
      // Never turn an unexpected API envelope into a misleading empty directory/catalog.
      if (!Array.isArray(s?.staff) || !Array.isArray(c?.catalog)) {
        throw new Error('The server returned an unexpected staff or permission-catalog response. No changes are available until the response is corrected.');
      }
      setStaff(s.staff);
      setCatalog(c.catalog);
    } catch (_e) {
      if (request !== requestId.current) return;
      const code = _e?.response?.data?.code;
      const isMaintenance = code === 'SYSTEM_MAINTENANCE' || _e?.response?.data?.maintenance === true;
      const message = _e?.response?.data?.message || _e?.message || 'Failed to load staff & permissions';
      setMaintenanceBlocked(isMaintenance);
      setLoadError(message);
      setStaff([]);
      setCatalog([]);
      toast(message, 'error');
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [toast]);

  useEffect(() => { if (me?.isOwner === true) load(); else setLoading(false); return () => { requestId.current += 1; }; }, [load, me?.isOwner]);

  const groups = useMemo(() => {
    const g = {};
    for (const p of catalog) { (g[p.group] ||= []).push(p); }
    return g;
  }, [catalog]);

  function openEditor(member) {
    setEditing(member);
    setDraftPerms(new Set(member.effectivePermissions || []));
  }

  const isEligible = (p, member) => !Array.isArray(p.eligibleRoles) || p.eligibleRoles.includes(member?.role);

  function toggle(permKey) {
    const entry = catalog.find(c => c.key === permKey);
    if (entry && !isEligible(entry, editing)) return;
    setDraftPerms(prev => {
      const next = new Set(prev);
      next.has(permKey) ? next.delete(permKey) : next.add(permKey);
      return next;
    });
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    try {
      const rolePerms = new Set(editing.rolePermissions || []);
      const desired = draftPerms;
      // granted = desired perms NOT already in the role defaults
      const grantedPermissions = [...desired].filter(p => !rolePerms.has(p));
      // revoked = role defaults the System Owner turned OFF
      const revokedPermissions = [...rolePerms].filter(p => !desired.has(p));

      const removed = [...(editing.effectivePermissions || [])].filter(p => !desired.has(p));
      const added = [...desired].filter(p => !(editing.effectivePermissions || []).includes(p));
      const reason = window.prompt(`Reason for changing permissions for ${editing.email} (recorded in the audit trail):`);
      if (!reason?.trim()) { toast('A reason is required; no permissions were changed.', 'info'); return; }
      if (!window.confirm(`Confirm permission change for ${editing.email}?\n\nGrant: ${added.length}\nRevoke: ${removed.length}\n\nThis changes backend authorization on subsequent requests.`)) return;
      const res = await adminAPI.setStaffPerms(editing._id, { grantedPermissions, revokedPermissions, reason: reason.trim().slice(0, 500) });
      if (!Array.isArray(res?.permissions?.effectivePermissions)) {
        // The write may have committed even if the response is malformed; reload canonical state instead of guessing.
        await load();
        throw new Error('The server response did not include effective permissions. The directory was reloaded; verify the saved state before retrying.');
      }
      toast(`Permissions updated for ${editing.name}`, 'success');

      setStaff(prev => prev.map(s => s._id === editing._id
        ? { ...s, grantedPermissions, revokedPermissions, effectivePermissions: res.permissions.effectivePermissions }
        : s));
      setEditing(null);
    } catch (e) {
      toast(e?.response?.data?.message || 'Failed to save permissions', 'error');
    } finally {
      setSaving(false);
    }
  }

  const filtered = staff.filter(s =>
    !query || s.name?.toLowerCase().includes(query.toLowerCase()) || s.email?.toLowerCase().includes(query.toLowerCase()));

  if (me?.isOwner !== true) {
    return (
      <div style={{ textAlign: 'center', padding: '4rem 1rem' }}>
        <Lock size={48} style={{ color: 'var(--brand)', marginBottom: 16 }} />
        <h2 style={{ color: '#0a3340' }}>System Owner governance</h2>
        <p style={{ color: '#64748b' }}>Only a verified active System Owner can assign staff duties and permissions. Your current account does not have this authority.</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '0 4px' }}>
      <div style={{ marginBottom: 24 }}>
        <div style={{ fontSize: 9, color: 'var(--brand)', fontWeight: 800, letterSpacing: '0.18em', textTransform: 'uppercase', marginBottom: 6 }}>System Owner</div>
        <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 'clamp(1.5rem,2.5vw,2rem)', color: '#0a3340', margin: '0 0 6px' }}>Staff Duties & Permissions</h2>
        <p style={{ color: 'var(--text-muted)', fontSize: 14, margin: 0 }}>Assign exactly which duties each admin can access. Changes take effect on their next request.</p>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: '8px 12px', marginBottom: 16, maxWidth: 320 }}>
        <Search size={15} style={{ color: 'var(--text-muted)' }} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search staff…"
          style={{ border: 'none', background: 'none', outline: 'none', color: '#0a3340', fontSize: 13, width: '100%' }} />
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>Loading staff…</div>
      ) : loadError ? (
        <div role="alert" style={{ padding: 16, border: '1px solid #fecaca', borderRadius: 12, background: '#fff1f2', color: '#9f1239' }}>
          <p style={{ margin: '0 0 10px' }}>{loadError}. Staff and permissions are not being shown as an empty successful result, and permission changes remain unavailable until the server responds successfully.</p>
          {maintenanceBlocked && <p style={{ margin: '0 0 12px' }}>Maintenance policy blocks staff-permission operations while this maintenance scope is active. This page cannot override that policy. Use the authorized recovery workflow to inspect and resolve maintenance first.</p>}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" onClick={load} disabled={loading} style={{ padding: '7px 12px', border: '1px solid currentColor', borderRadius: 8, background: 'transparent', color: 'inherit', fontWeight: 700, cursor: loading ? 'wait' : 'pointer' }}>{loading ? 'Retrying…' : 'Retry loading'}</button>
            {maintenanceBlocked && <a href="/admin/platform-recovery" style={{ display: 'inline-flex', alignItems: 'center', padding: '7px 12px', border: '1px solid currentColor', borderRadius: 8, color: 'inherit', fontWeight: 700, textDecoration: 'none' }}>Open Platform Recovery</a>}
          </div>
        </div>
      ) : catalog.length === 0 ? (
        <div role="alert" style={{ padding: 16, border: '1px solid #fde68a', borderRadius: 12, background: '#fffbeb', color: '#176B87' }}>The permission catalog is empty. Editing is disabled because no assignable permissions were verified. Retry loading or check the backend role catalog.</div>
      ) : filtered.length === 0 ? (
        <div style={{ padding: '2rem 1rem', textAlign: 'center', border: '1px solid var(--border)', borderRadius: 12, color: 'var(--text-muted)' }}>{staff.length === 0 ? 'No staff accounts were returned by the server.' : 'No staff records match this search.'}</div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {filtered.map(member => {
            const isSuper = member.role === 'superadmin';
            const color = ROLE_COLORS[member.role] || 'var(--brand)';
            return (
              <div key={member._id} style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 14, padding: '16px 18px', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ width: 42, height: 42, borderRadius: 11, background: `${color}1f`, color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>
                  {isSuper ? <Crown size={18} /> : (member.name || '?').split(' ').map(x => x[0]).join('').slice(0, 2).toUpperCase()}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, color: '#0a3340', fontSize: 14 }}>{member.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{member.email}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color, background: `${color}1f`, border: `1px solid ${color}40`, padding: '3px 10px', borderRadius: 999, textTransform: 'capitalize' }}>{member.role.replace('_', ' ')}</span>
                  {isSuper ? (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Full access</span>
                  ) : (
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{(member.effectivePermissions || []).length} duties</span>
                  )}
                  {!isSuper && (
                    <button onClick={() => openEditor(member)} disabled={!catalog.length || loading} className="btn-outline"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 9, border: '1px solid var(--border-soft)', background: 'transparent', color: 'var(--text)', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>
                      <Shield size={13} /> Manage duties
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Editor Modal ── */}
      {editing && (
        <div onClick={() => !saving && setEditing(null)} role="presentation" style={{ position: 'fixed', inset: 0, background: 'rgba(10, 51, 64, 0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div onClick={e => e.stopPropagation()} role="presentation" style={{ background: 'var(--card)', border: '1px solid var(--border-soft)', borderRadius: 18, width: '100%', maxWidth: 620, maxHeight: '85vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '18px 22px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 20, color: '#0a3340' }}>Duties — {editing.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'capitalize' }}>Base role: {editing.role.replace('_', ' ')}</div>
              </div>
              <button onClick={() => !saving && setEditing(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={20} /></button>
            </div>

            <div style={{ padding: '8px 22px', overflowY: 'auto', flex: 1 }}>
              {Object.entries(groups).map(([group, perms]) => (
                <div key={group} style={{ marginBottom: 20, marginTop: 12 }}>
                  <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-dim)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>{group}</div>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {perms.map(p => {
                      const on = draftPerms.has(p.key);
                      const fromRole = (editing.rolePermissions || []).includes(p.key);
                      const eligible = isEligible(p, editing);
                      return (
                        <div key={p.key} onClick={() => toggle(p.key)} aria-disabled={!eligible}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(p.key); } }}
                          role="switch" aria-checked={on} tabIndex={eligible ? 0 : -1} aria-label={p.label}
                          style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', borderRadius: 11, border: `1px solid ${on ? 'rgba(23, 107, 135, .3)' : 'var(--border)'}`, background: on ? 'var(--brand-glow)' : 'var(--surface)', cursor: eligible ? 'pointer' : 'not-allowed', opacity: eligible ? 1 : 0.6, transition: 'all .15s' }}>
                          <div style={{ width: 36, height: 20, borderRadius: 999, background: on ? 'var(--brand)' : 'var(--border-soft)', position: 'relative', flexShrink: 0, transition: 'background .15s' }}>
                            <div style={{ position: 'absolute', top: 2, left: on ? 18 : 2, width: 16, height: 16, borderRadius: '50%', background: on ? '#0a3340' : '#fff', transition: 'left .15s' }} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, color: '#0a3340' }}>{p.label}
                              {fromRole && <span style={{ fontSize: 9, fontWeight: 700, color: 'var(--text-dim)', marginLeft: 8, textTransform: 'uppercase', letterSpacing: '.05em' }}>role default</span>}
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{p.desc}{!eligible && ` Not available to the ${editing.role} role (eligible: ${p.eligibleRoles.join(', ')}).`}</div>
                          </div>
                          {on
                            ? <Check size={16} style={{ color: 'var(--brand)', flexShrink: 0 }} />
                            : <X size={16} style={{ color: 'var(--text-dim)', flexShrink: 0 }} />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ padding: '16px 22px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{draftPerms.size} duties enabled</div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={() => setEditing(null)} disabled={saving}
                  style={{ padding: '9px 18px', borderRadius: 10, border: '1px solid var(--border-soft)', background: 'transparent', color: 'var(--text)', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
                <button onClick={save} disabled={saving || !catalog.length}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '9px 20px', borderRadius: 10, border: 'none', background: 'linear-gradient(145deg,var(--brand),var(--brand-dark))', color: '#0a3340', fontWeight: 700, fontSize: 13, cursor: saving ? 'wait' : 'pointer', boxShadow: '0 4px 15px var(--brand-glow)' }}>
                  <Save size={14} /> {saving ? 'Saving…' : 'Save duties'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
