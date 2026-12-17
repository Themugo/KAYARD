import React, { useState } from 'react';
import professionalApi, { PROF_LABEL, PROF_STATUS_LABEL, type Profession, type Profile } from './professionalApi';
import { Loading, ErrorBox, Notice, Pill, field, btnPrimary, btnGhost, btnDanger, useLoader, useAction } from '../organization/orgUi';

const EDITABLE = ['draft', 'more_information_required', 'rejected'];
const tone = (s: string) => (s === 'approved' ? 'ok' : ['rejected', 'suspended', 'revoked', 'expired'].includes(s) ? 'bad' : ['submitted', 'under_review', 'more_information_required'].includes(s) ? 'warn' : 'neutral') as 'ok' | 'warn' | 'bad' | 'neutral';

/** The signed-in person's professional identity (vehicle inspector / mechanic). It is NOT a business and NOT a membership:
 *  verification proves who you are and what you hold; a business must still confirm you before you can work for it. */
export const ProfessionalPortal: React.FC = () => {
  const mine = useLoader(() => professionalApi.mine(), []);
  const [adding, setAdding] = useState<Profession | null>(null);
  if (mine.loading && !mine.data) return <Loading label="Loading your professional profile…" />;
  if (mine.error) return <ErrorBox error={mine.error} what="your professional profile" onRetry={mine.reload} />;
  const profiles = mine.data?.profiles ?? [];
  const missing = (['inspector', 'mechanic'] as Profession[]).filter((p) => !profiles.some((x) => x.profession === p));
  return (
    <section aria-labelledby="prof-h" className="space-y-4">
      <div><h3 id="prof-h" className="font-bold text-[#0A3340]">My professional profile</h3>
        <p className="text-sm text-[#64748B]">Your qualifications as a vehicle inspector or mechanic, checked by KAYARD.KE. Being verified does not by itself let you work for a business: the business must also confirm you as part of its team.</p></div>
      {profiles.map((p) => <ProfileCard key={p.id} profile={p} onChanged={mine.reload} />)}
      {adding && <ProfileCard key={`new-${adding}`} profile={{ id: '', profession: adding, status: 'draft', specialisations: [], qualifications: [] }} onChanged={async () => { setAdding(null); await mine.reload(); }} />}
      {!adding && missing.length > 0 && <div className="flex flex-wrap gap-2">{missing.map((p) => <button key={p} type="button" className={btnGhost} onClick={() => setAdding(p)}>Create {PROF_LABEL[p].toLowerCase()} profile</button>)}</div>}
    </section>
  );
};

const ProfileCard: React.FC<{ profile: Profile; onChanged: () => void | Promise<void> }> = ({ profile, onChanged }) => {
  const editable = !profile.id || EDITABLE.includes(profile.status);
  const [f, setF] = useState({ headline: profile.headline ?? '', bio: profile.bio ?? '', years: profile.yearsExperience == null ? '' : String(profile.yearsExperience), spec: profile.specialisations.join(', ') });
  const [q, setQ] = useState({ title: '', issuer: '', certificateNumber: '', expiresOn: '' });
  const { busy, msg, run } = useAction(onChanged);
  const p = profile.profession; const hasProfile = !!profile.id;
  const save = () => run(() => professionalApi.save(p, { headline: f.headline.trim() || undefined, bio: f.bio.trim() || undefined, yearsExperience: f.years === '' ? undefined : Math.max(0, Math.min(70, Math.round(Number(f.years)))), specialisations: f.spec.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20) }), 'Profile saved.');
  return (
    <div className="rounded-xl border border-[#D7E7E4] bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2 justify-between"><h4 className="font-bold text-[#0A3340]">{PROF_LABEL[p]}</h4><Pill tone={tone(profile.status)}>{PROF_STATUS_LABEL[profile.status]}</Pill></div>
      {profile.status === 'approved' && profile.expiresAt && <p className="text-xs text-[#64748B]">Verification runs until {new Date(profile.expiresAt).toLocaleDateString()}. Renew your qualification before then.</p>}
      {profile.decisionReason && ['more_information_required', 'rejected', 'suspended', 'revoked'].includes(profile.status) && <p role="status" className="text-sm rounded-lg bg-slate-50 border border-slate-300 p-2">KAYARD.KE says: {profile.decisionReason}</p>}
      <Notice msg={msg} />
      <div><label htmlFor={`h-${p}`} className="text-xs font-bold block">Headline</label><input id={`h-${p}`} className={field} maxLength={160} value={f.headline} disabled={!editable} onChange={(e) => setF({ ...f, headline: e.target.value })} /></div>
      <div><label htmlFor={`b-${p}`} className="text-xs font-bold block">About you</label><textarea id={`b-${p}`} rows={3} className={field} maxLength={4000} value={f.bio} disabled={!editable} onChange={(e) => setF({ ...f, bio: e.target.value })} /></div>
      <div className="grid sm:grid-cols-2 gap-2"><div><label htmlFor={`y-${p}`} className="text-xs font-bold block">Years of experience</label><input id={`y-${p}`} inputMode="numeric" className={field} value={f.years} disabled={!editable} onChange={(e) => setF({ ...f, years: e.target.value.replace(/[^0-9]/g, '') })} /></div>
        <div><label htmlFor={`s-${p}`} className="text-xs font-bold block">Specialisations (comma separated)</label><input id={`s-${p}`} className={field} value={f.spec} disabled={!editable} onChange={(e) => setF({ ...f, spec: e.target.value })} /></div></div>
      {editable && <button type="button" className={btnPrimary} disabled={busy || f.headline.trim().length < 3} onClick={save}>Save profile</button>}
      {hasProfile && (<>
        <h5 className="font-semibold text-sm pt-2">Qualifications</h5>
        {profile.qualifications.length === 0 ? <p className="text-sm text-[#64748B]">Add at least one qualification (for example a trade certificate) to submit for review.</p> : (
          <ul className="space-y-2">{profile.qualifications.map((c) => (
            <li key={c.id} className="rounded-lg border border-[#E3EEEC] p-2 text-sm flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="font-semibold break-words">{c.title} <span className="font-normal text-[#64748B]">— {c.issuer}</span></p>
              <p className="text-xs text-[#64748B]">{c.status === 'verified' ? 'Verified by KAYARD.KE' : c.status === 'declared' ? 'Declared by you — not yet verified' : c.status === 'rejected' ? `Not accepted${c.reviewNote ? `: ${c.reviewNote}` : ''}` : 'Expired'}{c.expiresOn ? ` · expires ${c.expiresOn}` : ''}</p></div>
              {editable && c.status === 'declared' && <button type="button" className={btnDanger} disabled={busy} onClick={() => run(() => professionalApi.removeQualification(p, c.id), 'Removed.')}>Remove</button>}</li>))}</ul>)}
        {editable && (<div className="grid sm:grid-cols-2 gap-2">
          <div><label htmlFor={`qt-${p}`} className="text-xs font-bold block">Qualification</label><input id={`qt-${p}`} className={field} maxLength={200} value={q.title} onChange={(e) => setQ({ ...q, title: e.target.value })} /></div>
          <div><label htmlFor={`qi-${p}`} className="text-xs font-bold block">Issued by</label><input id={`qi-${p}`} className={field} maxLength={200} value={q.issuer} onChange={(e) => setQ({ ...q, issuer: e.target.value })} /></div>
          <div><label htmlFor={`qn-${p}`} className="text-xs font-bold block">Certificate number (optional)</label><input id={`qn-${p}`} className={field} maxLength={100} value={q.certificateNumber} onChange={(e) => setQ({ ...q, certificateNumber: e.target.value })} /></div>
          <div><label htmlFor={`qe-${p}`} className="text-xs font-bold block">Expires on (optional)</label><input id={`qe-${p}`} type="date" className={field} value={q.expiresOn} onChange={(e) => setQ({ ...q, expiresOn: e.target.value })} /></div>
          <div className="sm:col-span-2"><button type="button" className={btnGhost} disabled={busy || q.title.trim().length < 2 || q.issuer.trim().length < 2} onClick={() => run(() => professionalApi.addQualification(p, { title: q.title.trim(), issuer: q.issuer.trim(), certificateNumber: q.certificateNumber.trim() || undefined, expiresOn: q.expiresOn || undefined }), 'Qualification added.').then((g) => g && setQ({ title: '', issuer: '', certificateNumber: '', expiresOn: '' }))}>Add qualification</button></div></div>)}
        {editable && <button type="button" className={btnPrimary} disabled={busy || !profile.headline || profile.qualifications.length === 0} onClick={() => run(() => professionalApi.submit(p), 'Submitted for review.')}>Submit for verification</button>}
        {!editable && <p className="text-xs text-[#64748B]">This profile is locked while it is {profile.status === 'approved' ? 'verified' : profile.status.replace(/_/g, ' ')}. Contact KAYARD.KE support to change a verified profile.</p>}</>)}
    </div>);
};
export default ProfessionalPortal;
