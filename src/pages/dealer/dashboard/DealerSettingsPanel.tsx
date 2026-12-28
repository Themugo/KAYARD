import { classifyLoadFailure, type LoadFailure } from '../../../utils/loadFailure';
import React, { useEffect, useRef, useState } from 'react';
import { Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import * as dealerApi from '../../../services/dealerPlatformApi';
import { communicationsAPI, dealerAPI } from '../../../api/api';
import { api as httpApi } from '../../../api/httpClient';
import { Bell, Building2, Landmark, Users, CreditCard } from 'lucide-react';
import FormCancelButton from './FormCancelButton';

/**
 * Phase 14.4 dealer settings: organisation profile (existing
 * GET/PUT /dealer-platform/profile/:dealerId, self-only on the server) and a
 * (Verification status lives once, in the sidebar Account status.) Only fields
 * the contract exposes are shown: businessName, location, bio, phone. The GET
 * response returns phone ONLY to the signed-in owner (Phase 14.5), so it is prefilled here;
 * it is sent only when changed. A changed number resets phone verification on the server.
 */

interface ProfileForm { businessName: string; location: string; bio: string; phone: string }
const EMPTY: ProfileForm = { businessName: '', location: '', bio: '', phone: '' };

const STAGE_LABELS: Record<string, string> = {
  email_unverified: 'Email not verified',
  application_not_submitted: 'Application not submitted',
  pending_approval: 'Business verification in review',
  approved: 'Approved',
  rejected: 'Not approved',
  suspended: 'Suspended',
  unknown: 'Status unavailable',
};

const inputCls = 'w-full px-3 py-2 border border-[#B9D3CF] rounded-lg text-sm text-[#0A3340] bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#0A3340]';

function ProfileSection({ userId, onCancel }: { userId: string; onCancel?: () => void }) {
  const [form, setForm] = useState<ProfileForm>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<LoadFailure | null>(null);
  const [retry, setRetry] = useState(0);
  const [errors, setErrors] = useState<Partial<Record<keyof ProfileForm, string>>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedPhone, setSavedPhone] = useState('');
  const [phoneNotice, setPhoneNotice] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const savingRef = useRef(false);

  const [media, setMedia] = useState<{ logoUrl: string | null; bannerUrl: string | null; publiclyVisible: boolean }>({ logoUrl: null, bannerUrl: null, publiclyVisible: false });
  const [mediaBusy, setMediaBusy] = useState<null | 'logoUrl' | 'bannerUrl'>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const uploadMedia = async (kind: 'logoUrl' | 'bannerUrl', file: File | undefined) => {
    if (!file || mediaBusy) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setMediaError('Choose a JPG, PNG or WebP image.'); return; }
    if (file.size > 5 * 1024 * 1024) { setMediaError('That image is larger than 5 MB. Choose a smaller one.'); return; }
    setMediaBusy(kind); setMediaError(null);
    try {
      const fd = new FormData(); fd.append('file', file); fd.append('folder', 'dealers');
      const up: any = await httpApi.post('/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      const url = up?.data?.url;
      if (!url) throw new Error('upload');
      const res: any = await dealerApi.updateDealerProfile(userId, { [kind]: url });
      if (res?.success === false) throw new Error(res.message || 'save');
      setMedia((m) => ({ ...m, [kind]: res?.data?.[kind] ?? url }));
    } catch (err: any) {
      setMediaError(err?.response?.data?.message || 'The image could not be uploaded. Your current image is unchanged. Please try again.');
    } finally { setMediaBusy(null); }
  };
  const clearMedia = async (kind: 'logoUrl' | 'bannerUrl') => {
    if (mediaBusy) return; setMediaBusy(kind); setMediaError(null);
    try { const res: any = await dealerApi.updateDealerProfile(userId, { [kind]: '' }); if (res?.success === false) throw new Error(res.message || 'remove'); setMedia((m) => ({ ...m, [kind]: null })); }
    catch { setMediaError('The image could not be removed. Please try again.'); }
    finally { setMediaBusy(null); }
  };


  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    dealerApi.getDealerProfile(userId)
      .then((body: any) => {
        if (cancelled) return;
        const d = body?.data;
        if (body?.success === false || !d || typeof d !== 'object') { setLoadError(classifyLoadFailure({ status: 500 }, 'dealership profile')); return; }
        setForm({ businessName: d.businessName || '', location: d.location || '', bio: d.bio || '', phone: d.phone || '' });
        setSavedPhone(d.phone || '');
        setMedia({ logoUrl: d.logoUrl || null, bannerUrl: d.bannerUrl || null, publiclyVisible: Boolean(d.publiclyVisible) });
        setDirty(false);
      })
      .catch((err) => { if (!cancelled) setLoadError(classifyLoadFailure(err, 'dealership profile')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, retry]);

  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const set = (k: keyof ProfileForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((p) => ({ ...p, [k]: e.target.value }));
    setDirty(true);
    setSaved(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    const found: Partial<Record<keyof ProfileForm, string>> = {};
    if (!form.businessName.trim()) found.businessName = 'Business name is required.';
    if (form.bio.length > 2000) found.bio = 'Bio must be 2000 characters or fewer.';
    const phoneChanged = form.phone.trim() !== savedPhone;
    if (phoneChanged && !/^(\+?254|0)[17]\d{8}$/.test(form.phone.replace(/\s+/g, ''))) found.phone = 'Enter a valid Kenyan mobile number, e.g. 0712 345 678.';
    setErrors(found);
    if (Object.keys(found).length) { document.getElementById(`settings-${Object.keys(found)[0]}`)?.focus(); return; }
    if (phoneChanged && !currentPassword) { setSaveError('Enter your current password to change your phone number.'); document.getElementById('settings-current-password')?.focus(); return; }
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    setSaved(false);
    try {
      const body: Record<string, string> = { businessName: form.businessName.trim(), location: form.location.trim(), bio: form.bio.trim() };
      if (phoneChanged) { body.phone = form.phone.trim(); body.currentPassword = currentPassword; }
      const res: any = await dealerApi.updateDealerProfile(userId, body);
      if (res?.success === false) { setSaveError(res.message || 'Could not save your changes.'); return; }
      const d = res?.data;
      if (d) { setForm({ businessName: d.businessName || '', location: d.location || '', bio: d.bio || '', phone: d.phone || '' }); setSavedPhone(d.phone || ''); }
      setPhoneNotice(phoneChanged);
      setCurrentPassword('');
      setDirty(false);
      setSaved(true);
    } catch (err: any) {
      const status = err?.response?.status;
      const msg = err?.response?.data?.message;
      const serverFields = err?.response?.data?.errors;
      if (status === 400 && serverFields && typeof serverFields === 'object') setErrors(serverFields);
      setSaveError(status === 429 ? 'Too many attempts. Please wait a few minutes and try again.' : status === 403 ? (msg || 'You can only update your own dealership profile.') : status === 401 ? 'Your session has expired. Please sign in again.' : (msg || 'Could not save your changes. Please try again.'));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const aria = (k: keyof ProfileForm) => ({ 'aria-invalid': errors[k] ? true : undefined, 'aria-describedby': errors[k] ? `settings-${k}-error` : undefined });
  const fieldErr = (k: keyof ProfileForm) => errors[k] ? <p id={`settings-${k}-error`} role="alert" className="text-xs text-[#B42318] mt-1">{errors[k]}</p> : null;

  return (
    <div className="space-y-6">
      {!loading && !loadError && <section aria-labelledby="storefront-heading" className="p-4 sm:p-6 rounded-2xl bg-white border border-[#D7E7E4]">
        <h3 id="storefront-heading" className="text-lg font-bold text-[#0A3340] mb-1">Public storefront</h3>
        <p className="text-xs text-[#475569] mb-3">{media.publiclyVisible ? 'Your storefront is live. Buyers see your logo, banner, description, location and published vehicles.' : 'Your storefront goes live once KAYARD.KE approves your dealership. You can prepare it now and preview it here.'}</p>
        {mediaError && <p role="alert" className="mb-3 text-sm text-[#B42318]">{mediaError}</p>}
        <div className="mb-5 overflow-hidden rounded-xl border border-[#D7E7E4]">
          <div className="h-36 sm:h-48 bg-gradient-to-br from-[#0A3340] to-[#176B87]">
            {media.bannerUrl ? <img src={media.bannerUrl} alt="" className="h-full w-full object-cover" /> : <div className="grid h-full place-items-center text-sm text-white">Your showroom cover</div>}
          </div>
          <div className="relative px-5 pb-5">
            <div className="-mt-9 grid h-20 w-20 place-items-center overflow-hidden rounded-xl border-4 border-white bg-[#E8F3F1] text-2xl font-bold text-[#0A3340] shadow-sm">
              {media.logoUrl ? <img src={media.logoUrl} alt="" className="h-full w-full object-contain" /> : form.businessName.trim().charAt(0).toUpperCase() || 'D'}
            </div>
            <p className="mt-3 text-xl font-bold text-[#0A3340] break-words">{form.businessName || 'Your dealership'}</p>
            <p className="text-sm text-[#475569]">{form.location || 'Location not added'}</p>
            <p className="mt-2 text-sm text-[#475569] break-words">{form.bio || 'Add a description to introduce your dealership.'}</p>
            <p className="mt-3 text-xs text-[#64748B]">Local preview — save profile changes to update your public identity.</p>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {([['logoUrl', 'Business logo'], ['bannerUrl', 'Cover banner']] as const).map(([kind, label]) => (
            <div key={kind} className="rounded-xl border border-[#D7E7E4] p-3">
              <p className="text-sm font-medium text-[#0A3340] mb-1">{label}</p>
              <div className="mb-2 grid h-16 place-items-center overflow-hidden rounded-lg border border-[#B9D3CF] bg-[#F6FAF9]">
                {media[kind] ? <img src={media[kind] as string} alt={`${label} preview`} className="h-full w-full object-contain" /> : <span className="text-xs text-[#64748b]">No image yet</span>}
              </div>
              <div className="flex flex-wrap gap-2">
                <label className={`inline-flex min-h-11 focus-within:ring-2 focus-within:ring-[#176B87] cursor-pointer items-center rounded-lg border border-[#176B87] px-3 text-sm font-semibold text-[#0A3340] ${mediaBusy ? 'opacity-60 cursor-not-allowed' : ''}`}>
                  {mediaBusy === kind ? 'Uploading…' : media[kind] ? 'Change' : 'Upload'}
                  <input aria-label={label} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={Boolean(mediaBusy)} onChange={(e) => { void uploadMedia(kind, e.target.files?.[0]); e.target.value = ''; }} />
                </label>
                {media[kind] && <button type="button" disabled={Boolean(mediaBusy)} onClick={() => void clearMedia(kind)} className="min-h-10 rounded-lg border border-[#B9D3CF] px-3 text-sm text-[#475569]">Remove</button>}
              </div>
            </div>
          ))}
        </div>
        {media.publiclyVisible && <a href={`/showroom/${encodeURIComponent(userId)}`} target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-[#176B87] px-4 text-sm font-semibold text-white">Preview public page</a>}
        <p className="mt-2 text-xs text-[#475569]">Business name, location and description are edited below. Verification is decided by KAYARD.KE staff.</p>
      </section>}

      <section aria-labelledby="profile-heading">
        <h3 id="profile-heading" className="text-xl font-bold text-[#0A3340] mb-4">Dealership profile</h3>
        {loading ? (
          <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-[#176B87] animate-spin" aria-label="Loading profile" /></div>
        ) : loadError ? (
          <div className="py-8 text-center"><p className="text-sm text-[#475569] mb-3" role="alert" data-load-state={loadError.kind}>{loadError.message}</p>{loadError.retryable && <button type="button" onClick={() => setRetry((n) => n + 1)} className="text-xs font-bold text-[#176B87]">Try Again</button>}</div>
        ) : (
          <form onSubmit={submit} noValidate aria-label="Dealership profile" className="space-y-4 max-w-3xl rounded-2xl border border-[#D7E7E4] bg-white p-4 sm:p-6">
            {saveError && <div role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-[#FEF3F2] border border-[#FDA29B] text-sm text-[#7A271A]"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /><span>{saveError}</span></div>}
            {saved && <p role="status" className="flex items-center gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900"><CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Profile saved.{phoneNotice ? ' Your new phone number needs to be verified again.' : ''}</p>}
            <p className="text-xs text-[#475569]">Fields marked <span aria-hidden="true" className="text-[#B42318]">*</span><span className="sr-only">with an asterisk</span> are required. Verification status above is read-only.</p>
            {dirty && !saved && <p className="text-xs text-[#475569]" data-testid="unsaved-indicator">You have unsaved changes.</p>}
            <div>
              <label htmlFor="settings-businessName" className="block text-sm font-medium text-[#0A3340] mb-1">Business name <span aria-hidden="true" className="text-[#B42318]">*</span></label>
              <input id="settings-businessName" className={inputCls} value={form.businessName} onChange={set('businessName')} disabled={saving} {...aria('businessName')} />
              {fieldErr('businessName')}
            </div>
            <div>
              <label htmlFor="settings-location" className="block text-sm font-medium text-[#0A3340] mb-1">Location</label>
              <input id="settings-location" className={inputCls} value={form.location} onChange={set('location')} disabled={saving} />
            </div>
            <div>
              <label htmlFor="settings-phone" className="block text-sm font-medium text-[#0A3340] mb-1">Contact phone</label>
              <input id="settings-phone" type="tel" className={inputCls} value={form.phone} onChange={set('phone')} disabled={saving} {...aria('phone')} />
              <p className="text-xs text-[#475569] mt-1">This is your account phone number. Changing it requires verifying the new number again.</p>
              {fieldErr('phone')}
            </div>
            {form.phone.trim() !== savedPhone && (
              <div>
                <label htmlFor="settings-current-password" className="block text-sm font-medium text-[#0A3340] mb-1">Current password</label>
                <input id="settings-current-password" type="password" autoComplete="current-password" className={inputCls} value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} disabled={saving} />
                <p className="text-xs text-[#475569] mt-1">Required to confirm a change to your phone number.</p>
              </div>
            )}
            <div>
              <label htmlFor="settings-bio" className="block text-sm font-medium text-[#0A3340] mb-1">About your dealership</label>
              <textarea id="settings-bio" rows={4} className={inputCls} value={form.bio} onChange={set('bio')} disabled={saving} {...aria('bio')} />
              {fieldErr('bio')}
            </div>
            <button type="submit" disabled={saving} aria-busy={saving} className="px-4 py-2 rounded-xl bg-[#176B87] text-white font-medium hover:bg-[#12576D] disabled:opacity-60 flex items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340]">
              {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              {saving ? 'Saving…' : 'Save changes'}
            </button>
            {onCancel && <FormCancelButton onClick={() => { if (dirty && !window.confirm('Discard your unsaved changes?')) return; onCancel(); }} disabled={saving} />}
          </form>
        )}
      </section>
    </div>
  );
}


// ---------------------------------------------------------------------------------------------------------------------------------
// Settings centre: one place for everything that configures the dealership. Each tab uses an existing, real contract.
// ---------------------------------------------------------------------------------------------------------------------------------
type Tab = 'profile' | 'notifications' | 'plan';
// Team and Banking are primary sidebar destinations with their own pages. They are NOT repeated here as tabs; an old deep link
// (?section=settings&tab=team|banking) is forwarded to the real section below so bookmarks keep working.
const FORWARDED_TABS = new Set(['team', 'banking']);
const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'profile', label: 'Profile', icon: Building2 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'plan', label: 'Plan & limits', icon: CreditCard },
];
const readTab = (): Tab => {
  try { const v = new URLSearchParams(window.location.search).get('tab'); return TABS.some((t) => t.id === v) ? (v as Tab) : 'profile'; } catch { return 'profile'; }
};
const writeTab = (tab: Tab) => {
  try {
    const url = new URL(window.location.href);
    if (tab === 'profile') url.searchParams.delete('tab'); else url.searchParams.set('tab', tab);
    if (url.search !== window.location.search) window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch { /* history unavailable */ }
};

interface Prefs { emailTransactional?: boolean; smsTransactional?: boolean; whatsappTransactional?: boolean; emailMarketing?: boolean; smsMarketing?: boolean; whatsappMarketing?: boolean; quietHoursStart?: string | null; quietHoursEnd?: string | null; timezone?: string }
const hhmm = (v?: string | null) => (v ? String(v).slice(0, 5) : '');

function NotificationsSection({ onCancel }: { onCancel?: () => void } = {}) {
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [draft, setDraft] = useState<Prefs>({});
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setState('loading');
    communicationsAPI.preferences()
      .then((r: any) => { if (!live) return; const d = r?.data || r; if (r?.success === false || !d || typeof d !== 'object' || Array.isArray(d)) { setState('error'); return; } setPrefs(d); setDraft({}); setState('ready'); })
      .catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [retry]);

  const val = <K extends keyof Prefs>(k: K): Prefs[K] => (k in draft ? draft[k] : prefs?.[k]);
  const toggle = (k: keyof Prefs) => (e: React.ChangeEvent<HTMLInputElement>) => { setDraft((d) => ({ ...d, [k]: e.target.checked })); setSaved(false); };
  const dirty = Object.keys(draft).length > 0;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !dirty) return;
    const qs = val('quietHoursStart'); const qe = val('quietHoursEnd');
    if ((qs && !qe) || (!qs && qe)) { setSaveError('Set both a start and an end time for quiet hours, or clear both.'); return; }
    setSaving(true); setSaveError(null); setSaved(false);
    try {
      const r: any = await communicationsAPI.updatePreferences(draft);
      const d = r?.data || r;
      if (r?.success === false) throw new Error(r.message);
      setPrefs((p) => ({ ...(p || {}), ...(d && typeof d === 'object' ? d : draft) }));
      setDraft({}); setSaved(true);
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Could not save your notification settings. Please try again.');
    } finally { setSaving(false); }
  };

  if (state === 'loading') return <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-[#176B87] animate-spin" aria-label="Loading notification settings" /></div>;
  if (state === 'error') return <div className="py-8 text-center"><p role="alert" className="text-sm text-[#475569] mb-3">Could not load your notification settings.</p><button type="button" onClick={() => setRetry((n) => n + 1)} className="text-xs font-bold text-[#176B87]">Try Again</button></div>;

  const row = (label: string, hint: string, tKey: keyof Prefs, mKey: keyof Prefs) => (
    <tr className="border-t border-[#D7E7E4]">
      <th scope="row" className="py-3 pr-4 text-left align-top"><span className="block text-sm font-medium text-[#0A3340]">{label}</span><span className="block text-xs text-[#475569]">{hint}</span></th>
      <td className="py-3 px-3 text-center"><input type="checkbox" aria-label={`${label}: account and deal updates`} checked={val(tKey) !== false} onChange={toggle(tKey)} disabled={saving} /></td>
      <td className="py-3 px-3 text-center"><input type="checkbox" aria-label={`${label}: offers and marketing`} checked={val(mKey) !== false} onChange={toggle(mKey)} disabled={saving} /></td>
    </tr>
  );

  return (
    <form onSubmit={save} noValidate aria-label="Notification settings" className="space-y-5 max-w-2xl">
      <p className="text-sm text-[#475569]">Choose how KAYARD.KE reaches you. Security codes and essential account notices are always sent.</p>
      {saveError && <div role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-[#FEF3F2] border border-[#FDA29B] text-sm text-[#7A271A]"><AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />{saveError}</div>}
      {saved && <p role="status" className="flex items-center gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900"><CheckCircle2 className="w-4 h-4" aria-hidden="true" />Notification settings saved.</p>}
      <table className="w-full">
        <thead><tr><th className="text-left text-xs uppercase tracking-wide text-[#64748B] pb-2">Channel</th><th className="text-xs uppercase tracking-wide text-[#64748B] pb-2">Account &amp; deals</th><th className="text-xs uppercase tracking-wide text-[#64748B] pb-2">Offers &amp; marketing</th></tr></thead>
        <tbody>
          {row('Email', 'Sent to your account email address', 'emailTransactional', 'emailMarketing')}
          {row('SMS', 'Sent to your account phone number', 'smsTransactional', 'smsMarketing')}
          {row('WhatsApp', 'Sent to your account phone number', 'whatsappTransactional', 'whatsappMarketing')}
        </tbody>
      </table>
      <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <legend className="text-sm font-medium text-[#0A3340] mb-1">Quiet hours (non-urgent messages wait until they end)</legend>
        <div>
          <label htmlFor="quiet-start" className="block text-xs font-medium text-[#0A3340] mb-1">From</label>
          <input id="quiet-start" type="time" className={inputCls} value={hhmm(val('quietHoursStart'))} onChange={(e) => { setDraft((d) => ({ ...d, quietHoursStart: e.target.value || null })); setSaved(false); }} disabled={saving} />
        </div>
        <div>
          <label htmlFor="quiet-end" className="block text-xs font-medium text-[#0A3340] mb-1">Until</label>
          <input id="quiet-end" type="time" className={inputCls} value={hhmm(val('quietHoursEnd'))} onChange={(e) => { setDraft((d) => ({ ...d, quietHoursEnd: e.target.value || null })); setSaved(false); }} disabled={saving} />
        </div>
        <div>
          <label htmlFor="quiet-tz" className="block text-xs font-medium text-[#0A3340] mb-1">Time zone</label>
          <select id="quiet-tz" className={inputCls} value={String(val('timezone') || 'Africa/Nairobi')} onChange={(e) => { setDraft((d) => ({ ...d, timezone: e.target.value })); setSaved(false); }} disabled={saving}>
            {Array.from(new Set(['Africa/Nairobi', 'Africa/Kampala', 'Africa/Dar_es_Salaam', 'UTC', String(val('timezone') || 'Africa/Nairobi')])).map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </div>
      </fieldset>
      <button type="submit" disabled={saving || !dirty} className="px-4 py-2 rounded-xl bg-[#176B87] text-white font-medium hover:bg-[#12576D] disabled:opacity-60 flex items-center gap-2">
        {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}{saving ? 'Saving…' : 'Save notification settings'}
      </button>
      {onCancel && <FormCancelButton onClick={() => { if (dirty && !window.confirm('Discard your unsaved changes?')) return; onCancel(); }} disabled={saving} />}
    </form>
  );
}

// Paid commercial mode only. The canonical server entitlement controls whether this component is mounted.
// Merely viewing packages never starts payment, and a successful request is not proof of an activated plan.
function PaidPlanSelector({ currentPlan, onRefresh }: { currentPlan?: string; onRefresh: () => void }) {
  const [plans, setPlans] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const attempt = useRef<string | null>(null);
  useEffect(() => {
    let live = true;
    dealerAPI.getSubscriptionPlans().then((r: any) => {
      if (live) { setPlans(Array.isArray(r?.plans) ? r.plans : []); setLoading(false); }
    }).catch(() => { if (live) { setError('Packages could not be loaded. Refresh plan details to try again.'); setLoading(false); } });
    return () => { live = false; };
  }, []);
  const plan = plans.find(p => p.id === selected);
  const choose = (value: string) => { setSelected(value); attempt.current = null; setSubmitted(false); setError(''); };
  const submit = async () => {
    if (busy || submitted || !plan || plan.contactSales || !/^2547\d{8}$/.test(phone.trim())) return;
    setBusy(true); setError('');
    try {
      attempt.current ||= crypto.randomUUID();
      await dealerAPI.upgradeSubscription({ planId: selected, phone: phone.trim() }, attempt.current);
      setSubmitted(true);
    } catch (e: any) { setError(e?.response?.data?.message || 'Checkout could not be confirmed. Retry the same request or refresh plan details.'); }
    finally { setBusy(false); }
  };
  return <div className="space-y-3 p-4 rounded-xl border border-[#D7E7E4]">
    <h3 className="font-bold text-[#0A3340]">Choose or upgrade your package</h3>
    {loading ? <p role="status">Loading configured packages…</p> : (
      <>
        {plans.length === 0 && !error && <p role="status">No packages are currently available.</p>}
        {plans.map(p => <label key={p.id} className="block border border-[#D7E7E4] rounded-lg p-3">
          <input type="radio" name="dealer-package" value={p.id} checked={selected === p.id} onChange={() => choose(p.id)} disabled={busy || submitted || p.id === currentPlan || p.contactSales} />{' '}
          <strong>{p.name}</strong> — {p.contactSales ? 'Contact sales' : `KES ${Number(p.price).toLocaleString('en-KE')} / ${p.durationDays} days`}
          <p className="text-sm">{Number(p.listingMax) === 0 ? 'Unlimited listings' : `${p.listingMax} listings`}{p.id === currentPlan ? ' · Current plan' : ''}</p>
          {Array.isArray(p.features) && p.features.length > 0 && <ul className="text-sm list-disc ml-6">{p.features.map((feature: string) => <li key={feature}>{feature}</li>)}</ul>}
        </label>)}
        {plan && !submitted && <div>
          <label htmlFor="package-phone" className="block text-sm font-medium">M-Pesa phone number (2547XXXXXXXX)</label>
          <input id="package-phone" type="tel" className={inputCls} value={phone} disabled={busy} onChange={e => { setPhone(e.target.value); attempt.current = null; }} />
          <button type="button" className="mt-2 px-4 py-2 rounded-xl bg-[#176B87] text-white disabled:opacity-60" disabled={busy || !/^2547\d{8}$/.test(phone.trim())} onClick={submit}>{busy ? 'Submitting…' : `Pay KES ${Number(plan.price).toLocaleString('en-KE')}`}</button>
        </div>}
        {submitted && <p role="status">Payment request submitted. Your package will activate only after payment is verified.</p>}
      </>
    )}
    {error && <p role="alert">{error}</p>}
    <button type="button" className="text-sm font-bold text-[#176B87]" disabled={busy} onClick={onRefresh}>Refresh plan details</button>
  </div>;
}

function PlanSection() {
  const [ent, setEnt] = useState<any>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setState('loading');
    dealerAPI.getSubscription()
      .then((r: any) => { if (!live) return; setEnt(r?.success !== false ? r?.entitlement || null : null); setState(r?.success !== false && r?.entitlement ? 'ready' : 'error'); })
      .catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [retry]);
  if (state === 'loading') return <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 text-[#176B87] animate-spin" aria-label="Loading plan" /></div>;
  if (state === 'error') return <div className="py-8 text-center"><p role="alert" className="text-sm text-[#475569] mb-3">Could not load your plan details.</p><button type="button" onClick={() => setRetry((n) => n + 1)} className="text-xs font-bold text-[#176B87]">Try Again</button></div>;
  const has = ent.status === 'active' || ent.status === 'cancelled';
  const used = Number(ent.listingsUsed || 0); const max = Number(ent.listingMax || 0);
  const pct = ent.unlimitedListings || !max ? 0 : Math.min(100, Math.round((used / max) * 100));
  const date = (iso?: string) => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'; };
  return (
    <div className="space-y-4 max-w-xl">
      {has ? (
        <>
          <div className="p-4 rounded-xl bg-[#F3FAF9] border border-[#D7E7E4]">
            <p className="text-xs uppercase tracking-wide text-[#64748B]">Current plan</p>
            <p className="text-xl font-bold text-[#0A3340]">{ent.planName || 'Active plan'}</p>
            <p className="text-sm text-[#475569]">{ent.status === 'cancelled' ? 'Will not renew; active until' : 'Active until'} {date(ent.expiresAt)}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-[#0A3340] mb-1">Listings used: {used}{ent.unlimitedListings ? ' (unlimited)' : ` of ${max}`}</p>
            {!ent.unlimitedListings && max > 0 && <div className="h-2 rounded-full bg-[#EEF7F5] overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={used} aria-label="Listings used"><div className="h-full bg-[#176B87]" style={{ width: `${pct}%` }} /></div>}
            {ent.locked && <p role="alert" className="mt-2 text-sm text-[#7A271A]">New listings are currently locked on your account. Contact KAYARD.KE support.</p>}
          </div>
        </>
      ) : ent.subscriptionRequired === false ? (
        <div className="p-4 rounded-xl bg-[#ECFDF3] border border-[#ABEFC6]">
          <p className="font-semibold text-[#067647]">Listing is free</p>
          <p className="text-sm text-[#067647]">You can publish vehicles without a plan. KAYARD.KE may offer optional plans later.</p>
        </div>
      ) : (
        <div role="alert" className="p-4 rounded-xl bg-[#FEF3F2] border border-[#FDA29B]">
          <p className="font-semibold text-[#7A271A]">No active listing plan</p>
          <p className="text-sm text-[#7A271A]">You cannot publish vehicles until a plan is active. {ent.checkoutEnabled === true ? "Choose a package below." : "Contact KAYARD.KE support to have a plan activated."}</p>
        </div>
      )}
      {ent.subscriptionRequired === true && ent.checkoutEnabled === true
        ? <PaidPlanSelector currentPlan={ent.planId} onRefresh={() => setRetry(n => n + 1)} />
        : <p className="text-xs text-[#475569]">Plans are managed by KAYARD.KE. This page is read-only.</p>}
    </div>
  );
}

export default function DealerSettingsPanel({ userId, onOpenSection }: { userId: string; onOpenSection?: (section: string) => void }) {
  const [tab, setTabState] = useState<Tab>(readTab);
  const setTab = (t: Tab) => { setTabState(t); writeTab(t); };
  useEffect(() => {
    try {
      const legacy = new URLSearchParams(window.location.search).get('tab');
      if (legacy && FORWARDED_TABS.has(legacy) && onOpenSection) onOpenSection(legacy);
    } catch { /* no URL access: stay on Profile */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const onPop = () => setTabState(readTab());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const link = (target: string, title: string, body: string, cta: string) => (
    <div className="p-4 rounded-xl bg-[#F3FAF9] border border-[#D7E7E4] max-w-xl">
      <h3 className="text-base font-bold text-[#0A3340] mb-1">{title}</h3>
      <p className="text-sm text-[#475569] mb-3">{body}</p>
      <button type="button" onClick={() => onOpenSection?.(target)} disabled={!onOpenSection} className="px-4 py-2 rounded-xl bg-[#176B87] text-white text-sm font-medium hover:bg-[#12576D] disabled:opacity-60">{cta}</button>
    </div>
  );

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Settings sections" className="flex flex-wrap gap-2 border-b border-[#D7E7E4] pb-3">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} type="button" role="tab" id={`settings-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="settings-tabpanel" onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A3340] ${tab === t.id ? 'bg-[#176B87] text-white' : 'text-[#176B87] border border-[#B9D3CF] hover:bg-[#F3FAF9]'}`}>
              <Icon className="w-4 h-4" aria-hidden="true" />{t.label}
            </button>
          );
        })}
      </div>
      <div id="settings-tabpanel" role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
        {tab === 'profile' && <ProfileSection userId={userId} onCancel={onOpenSection ? () => onOpenSection('overview') : undefined} />}
        {tab === 'notifications' && <NotificationsSection onCancel={onOpenSection ? () => onOpenSection('overview') : undefined} />}
        {tab === 'plan' && <PlanSection />}
      </div>
    </div>
  );
}
