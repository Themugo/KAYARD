import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../../api/api';
import { DEFAULTS, plausible, type ContentKind } from '../../content/usePublicContent';
import { ICON_OPTIONS, TARGET_OPTIONS, LEGAL_TARGET_OPTIONS, SOCIAL_PLATFORMS, CONTENT_LABEL } from '../../content/publicContentOptions';
import { AboutView, HowItWorksView } from '../InfoPages';
import { PublicFooterView } from '../../components/layout/PublicFooter';
import PartnersFields, { PartnersPreview } from './PartnersFields';
import { AUTO_SERVICE_ASSETS, type AutoServicesContent, type AboutContent, type HowItWorksContent, type FooterContent, type PartnersContent } from '../../content/publicContentDefaults';

import { AutoServicesHomeView } from '../../features/InspectionsView/AutoServicesHome';

type Json = any;
type Status = { hasDraft: boolean; draftRevision: number; isPublished: boolean; publishedRevision: number | null; publishedAt: string | null; hasUnpublishedChanges: boolean; draft: Json; published: Json };
type FieldError = { path: string; message: string };

const enumFor = (key: string, path: string): string[] | null => {
  if (key === 'image' || key === 'heroImage') return [...AUTO_SERVICE_ASSETS];
  if (key === 'heroPosition') return ['center','right'];
  if (key === 'icon') return ICON_OPTIONS;
  if (key === 'target' || key === 'linkTarget') return path.startsWith('legal.') ? LEGAL_TARGET_OPTIONS : TARGET_OPTIONS;
  if (key === 'platform') return SOCIAL_PLATFORMS;
  if (key === 'theme') return ['default', 'midnight'];
  if (key === 'yearMode') return ['current', 'fixed'];
  return null;
};
const LONG = new Set(['body', 'intro', 'before', 'description']);
const label = (k: string) => k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());

function Field({ k, value, path, onChange, errors }: { k: string; value: Json; path: string; onChange: (v: Json) => void; errors: FieldError[] }) {
  const id = `f-${path}`;
  const errs = errors.filter((e) => e.path === path);
  const err = errs.length ? <p role="alert" className="m-0 mt-0.5 text-xs text-rose-700" data-testid={`err-${path}`}>{errs.map((e) => e.message).join(' ')}</p> : null;
  if (typeof value === 'boolean') {
    return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />{label(k)}{err}</label>;
  }
  if (typeof value === 'number') {
    return <div><label htmlFor={id} className="block text-xs font-semibold text-slate-700">{label(k)}</label><input id={id} type="number" value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-32 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />{err}</div>;
  }
  if (typeof value === 'string') {
    const opts = enumFor(k, path);
    return (
      <div>
        <label htmlFor={id} className="block text-xs font-semibold text-slate-700">{label(k)}</label>
        {opts ? (
          <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm">{opts.map((o) => <option key={o} value={o}>{o}</option>)}</select>
        ) : LONG.has(k) ? (
          <textarea id={id} rows={3} value={value} onChange={(e) => onChange(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        ) : (
          <input id={id} type="text" value={value} onChange={(e) => onChange(e.target.value)} className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm" />
        )}
        {err}
      </div>
    );
  }
  if (Array.isArray(value)) {
    const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= value.length) return; const n = [...value]; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
    return (
      <fieldset className="rounded-xl border border-slate-200 p-3">
        <legend className="px-1 text-xs font-bold text-slate-700">{label(k)} ({value.length})</legend>
        {value.map((item, i) => (
          <div key={i} className="mb-3 rounded-lg bg-slate-50 p-2" data-testid={`item-${path}.${i}`}>
            <div className="mb-1 flex gap-1 text-xs">
              <button type="button" onClick={() => move(i, -1)} aria-label={`Move ${label(k)} ${i + 1} up`} className="rounded border px-2 py-0.5">↑</button>
              <button type="button" onClick={() => move(i, 1)} aria-label={`Move ${label(k)} ${i + 1} down`} className="rounded border px-2 py-0.5">↓</button>
              <button type="button" onClick={() => onChange(value.filter((_, x) => x !== i))} aria-label={`Remove ${label(k)} ${i + 1}`} className="rounded border px-2 py-0.5 text-rose-700">Remove</button>
            </div>
            <Field k={`${k} ${i + 1}`} value={item} path={`${path}.${i}`} errors={errors} onChange={(v) => onChange(value.map((x, xi) => (xi === i ? v : x)))} />
          </div>
        ))}
        {value.length > 0 && typeof value[0] === 'object' && (
          <button type="button" onClick={() => onChange([...value, JSON.parse(JSON.stringify(value[value.length - 1]))])} className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold">Add (copies the last item)</button>
        )}
        {err}
      </fieldset>
    );
  }
  if (value && typeof value === 'object') {
    return (
      <div className="space-y-2">
        {path && <p className="m-0 text-xs font-bold uppercase tracking-wide text-slate-500">{label(k)}</p>}
        {Object.keys(value).map((c) => (
          <Field key={c} k={c} value={value[c]} path={path ? `${path}.${c}` : c} errors={errors} onChange={(v) => onChange({ ...value, [c]: v })} />
        ))}
      </div>
    );
  }
  return null;
}

class PreviewBoundary extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidUpdate(p: any) { if (p.children !== this.props.children && this.state.bad) this.setState({ bad: false }); }
  render() { return this.state.bad ? <p role="status" className="p-3 text-sm text-slate-600">Preview unavailable for the current values.</p> : this.props.children; }
}

export default function PublicContentEditor({ kind, onClose }: { kind: ContentKind; onClose: () => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [work, setWork] = useState<Json>(null);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [msg, setMsg] = useState('');
  const [uploading,setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState('');

  const body = (res: any) => { const b = res?.data; return b && 'data' in b ? b.data : b; };
  const load = useCallback(async () => {
    try {
      const s: Status = body(await api.get(`/public-content/admin/${kind}`));
      setStatus(s); setWork(s.draft ?? s.published ?? DEFAULTS[kind]); setDirty(false); setErrors([]); setLoadError('');
    } catch { setLoadError('Could not load this content. Check your permissions and try again.'); }
  }, [kind]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!dirty) return undefined;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true); setMsg(''); setErrors([]);
    try { const s: Status = body(await fn()); setStatus(s); if (s.draft) setWork(s.draft); setDirty(false); setMsg(ok); }
    catch (e: any) {
      const d = e?.response?.data;
      setErrors(Array.isArray(d?.errors) ? d.errors : []);
      setMsg(d?.message || 'Something went wrong. Nothing was changed.');
    } finally { setBusy(false); }
  };
  const save = () => run(() => api.put(`/public-content/admin/${kind}/draft`, { content: work, expectedRevision: status!.draftRevision }), 'Draft saved. The public site is unchanged until you publish.');
  const publish = () => {
    if (dirty) { setMsg('Save the draft first, then publish.'); return; }
    if (!window.confirm(`Publish the ${CONTENT_LABEL[kind]}? Visitors will see the saved draft.`)) return;
    void run(() => api.post(`/public-content/admin/${kind}/publish`, {expectedRevision:status!.draftRevision}), 'Published. Visitors now see this version.');
  };
  const unpublish = () => {
    if (!window.confirm(`Unpublish the ${CONTENT_LABEL[kind]}? Visitors will see the built-in default text.`)) return;
    void run(() => api.post(`/public-content/admin/${kind}/unpublish`), 'Unpublished. Visitors now see the built-in default.');
  };
  const resetToDefault = () => { setWork(DEFAULTS[kind]); setDirty(true); };

  const preview = useMemo(() => {
    if (!work || !plausible(kind, work)) return <p role="status" className="p-3 text-sm text-slate-600">Preview unavailable for the current values.</p>;
    if (kind === 'about') return <AboutView content={work as AboutContent} embedded />;
    if (kind === 'how_it_works') return <HowItWorksView content={work as HowItWorksContent} embedded />;
    if (kind === 'partners') return <PartnersPreview content={work as PartnersContent} />;
    if (kind === 'auto_services') return <AutoServicesHomeView content={work as AutoServicesContent} preview />;
    return <PublicFooterView content={work as FooterContent} />;
  }, [kind, work]);

  if (loadError) return <div className="p-4" data-testid="pce-load-error"><p role="alert" className="text-sm text-rose-700">{loadError}</p><button type="button" onClick={onClose} className="mt-2 text-sm underline">Back</button></div>;
  if (!status || !work) return <div className="p-4 text-sm text-slate-600" role="status">Loading…</div>;

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6" data-testid="public-content-editor">
      <button type="button" onClick={() => { if (!uploading && (!dirty || window.confirm('Discard unsaved changes?'))) onClose(); }} className="mb-3 text-sm font-semibold text-[#12576D] underline">← Public Platform Management</button>
      <h1 className="m-0 text-2xl font-extrabold text-[#0A3340]">{CONTENT_LABEL[kind]}</h1>
      <p className="mt-1 text-sm text-slate-600" data-testid="pce-status">
        {status.isPublished ? `Published (revision ${status.publishedRevision}).` : 'Not published: visitors see the built-in default text.'}
        {' '}{status.hasUnpublishedChanges ? 'There are saved changes that are not published.' : ''}{dirty ? ' You have unsaved edits.' : ''}
      </p>
      {msg && <p role="status" className="mt-2 rounded-lg bg-slate-100 px-3 py-2 text-sm" data-testid="pce-message">{msg}</p>}
      {kind === 'footer' && <p className="mt-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">Contact details are empty until the owner confirms the public email, telephone and address. A contact line shows only when its value is filled in and its “show” box is ticked.</p>}
      <div className={`mt-4 grid gap-6 ${kind === 'auto_services' ? '' : 'lg:grid-cols-2'}`}>
        <section aria-label="Edit" className="space-y-3">
          {kind === 'partners' ? <><PartnersFields content={work} onChange={v=>{setWork(v);setDirty(true);}} onUploading={setUploading}/>{errors.map((e,i)=><p key={i} role="alert" className="text-xs text-rose-700">{e.path}: {e.message}</p>)}</> : <Field k="" value={work} path="" errors={errors} onChange={(v) => { setWork(v); setDirty(true); }} />}
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" disabled={uploading || busy || !dirty} onClick={save} className="rounded-xl bg-[#0D7187] px-4 py-2 text-sm font-bold text-white disabled:opacity-50" data-testid="pce-save">Save draft</button>
            <button type="button" disabled={uploading || busy || !status.hasDraft || dirty || !status.hasUnpublishedChanges} onClick={publish} className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50" data-testid="pce-publish">Publish</button>
            <button type="button" disabled={uploading || busy || !status.isPublished} onClick={unpublish} className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold disabled:opacity-50" data-testid="pce-unpublish">Unpublish</button>
            <button type="button" disabled={uploading || busy} onClick={resetToDefault} className="rounded-xl border border-slate-300 px-4 py-2 text-sm">Load built-in default</button>
          </div>
        </section>
        <section aria-label="Preview of the saved edits (not live)" className="min-w-0">
          <p className="m-0 mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Preview (not live)</p>
          <div className="overflow-hidden rounded-xl border border-slate-200" data-testid="pce-preview"><PreviewBoundary>{preview}</PreviewBoundary></div>
        </section>
      </div>
    </div>
  );
}
