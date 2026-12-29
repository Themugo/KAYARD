import React, { useCallback, useEffect, useState } from 'react';
import { walletAPI, auctionEngagementAPI, auctionAdminAPI } from '../../api/api';

const msg = (e: any, f: string) => e?.response?.data?.message || e?.message || f;

/** Staff: verify dealers' own paybill/till accounts and moderate reported auction comments. */
export default function AdminAuctionAudiencePanel() {
  const [policyState, setPolicyState] = useState<any>(null);
  const [policyError, setPolicyError] = useState<string | null>(null);
  const [confirmEnable, setConfirmEnable] = useState(false);
  const [feeDraft, setFeeDraft] = useState<any>(null);
  const [feeReason, setFeeReason] = useState('');
  const [feeError, setFeeError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<any[] | null>(null);
  const [reported, setReported] = useState<any[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    walletAPI.adminAccounts('pending').then((d: any) => setAccounts(d.accounts || [])).catch((e: any) => { setAccounts([]); setNote(msg(e, 'Could not load dealer accounts.')); });
    auctionAdminAPI.getPlatformPolicy().then((d: any) => { setPolicyState(d); setPolicyError(null); }).catch((e: any) => setPolicyError(msg(e, 'Could not read auction policy.')));
    auctionEngagementAPI.reported().then((d: any) => setReported(d.comments || [])).catch((e: any) => { setReported([]); setNote(msg(e, 'Could not load reported comments.')); });
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!policyState?.policy) return;
    const p = policyState.policy;
    setFeeDraft({
      successFeeMode:p.successFeeMode || 'above_reserve',
      successFeeActive:p.successFeeActive === true,
      successFeePercent:p.successFeePercent || 0,
      successFeeFixedKes:p.successFeeFixedKes || 0,
      successFeeMinKes:p.successFeeMinKes || 0,
      successFeeMaxKes:p.successFeeMaxKes || 0,
      successFeeEffectiveAt:p.successFeeEffectiveAt ? new Intl.DateTimeFormat('en-CA', {year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Africa/Nairobi'}).format(new Date(p.successFeeEffectiveAt)) : '',
      successFeePolicyVersion:p.successFeePolicyVersion || 0,
    });
    setFeeReason('');
  },[policyState]);
  const saveFee = async () => {
    if (busy || !feeDraft || feeReason.trim().length < 5) return;
    setBusy('fee'); setFeeError(null);
    try {
      const latest = await auctionAdminAPI.getPlatformPolicy();
      if (Number(latest.policy?.successFeePolicyVersion || 0) !== feeDraft.successFeePolicyVersion) throw new Error('Fee policy was changed. Reload and review the current version.');
      if (feeDraft.successFeeActive && !feeDraft.successFeeEffectiveAt) throw new Error('Choose the effective date before enabling the fee.');
      await auctionAdminAPI.updatePlatformPolicy({
        ...latest.policy, ...feeDraft, successFeeEffectiveAt: feeDraft.successFeeEffectiveAt ? new Date(feeDraft.successFeeEffectiveAt+'T00:00:00+03:00').toISOString() : null,
        feeChangeReason:feeReason.trim(),
      });
      setPolicyState(await auctionAdminAPI.getPlatformPolicy());
      setNote('Dealer fee policy saved. It applies only to eligible new outcomes on or after its effective date.');
    } catch (e) { setFeeError(msg(e, 'Could not save the fee policy.')); }
    finally { setBusy(null); }
  };

  const review = async (id: string, decision: 'verified' | 'disabled') => {
    if (busy) return; setBusy(id); setNote(null);
    try { await walletAPI.reviewAccount(id, decision); setAccounts((cur) => (cur || []).filter((a) => a.id !== id)); setNote(decision === 'verified' ? 'Account verified. Direct collection still requires a published auction and enabled matching payment route.' : 'Account disabled.'); }
    catch (e) { setNote(msg(e, 'Could not update the account.')); } finally { setBusy(null); }
  };
  const enable = async () => {
    if (busy || !confirmEnable || policyState?.commitmentOnlyCertified !== true || !policyState?.policy) return;
    setBusy('policy'); setPolicyError(null);
    try {
      // Preserve the entire canonical policy, including fee and refund settings.
      const latest = await auctionAdminAPI.getPlatformPolicy();
      if (latest?.commitmentOnlyCertified !== true) throw new Error('Runtime certification is no longer enabled.');
      await auctionAdminAPI.updatePlatformPolicy({ ...latest.policy, allowCommitmentOnlyDealerAuctions: true });
      setPolicyState(await auctionAdminAPI.getPlatformPolicy()); setConfirmEnable(false);
    } catch (e) { setPolicyError(msg(e, 'Could not enable dealer live auctions.')); }
    finally { setBusy(null); }
  };
  const hide = async (c: any) => {
    if (busy) return; setBusy(c.id); setNote(null);
    try { await auctionEngagementAPI.removeComment(c.auctionId, c.id); setReported((cur) => (cur || []).filter((x) => x.id !== c.id)); }
    catch (e) { setNote(msg(e, 'Could not hide the comment.')); } finally { setBusy(null); }
  };
  const btn = 'min-h-11 rounded-lg border px-3 text-sm font-semibold disabled:opacity-50';
  return (
    <section aria-label="Auction audience and custody" data-testid="admin-audience-panel" style={{ marginTop: 32 }} className="space-y-6">
      <div className="rounded-xl border p-4">
        <h2 className="text-lg font-semibold">Dealer live auction activation</h2>
        {policyError ? <p role="alert" className="text-sm">{policyError}</p> : !policyState ? <p aria-busy="true">Checking auction policy…</p> : <>
          <p className="text-sm">{policyState.commitmentOnlyCertified !== true ? 'Not certified for activation. The deployment certification gate remains closed.' : policyState.policy?.allowCommitmentOnlyDealerAuctions === true ? 'Enabled: approved dealers can configure commitment-only auctions.' : 'Certified runtime; awaiting authorised administrator activation.'}</p>
          {policyState.commitmentOnlyCertified === true && policyState.policy?.allowCommitmentOnlyDealerAuctions !== true && <div className="mt-3 space-y-2">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmEnable} onChange={e => setConfirmEnable(e.target.checked)} /> I confirm release checks and dealer account verification procedures are complete.</label>
            <button type="button" className={btn} disabled={!confirmEnable || busy !== null} onClick={enable}>Enable commitment-only auctions</button>
          </div>}
        </>}
      </div>
      <div className="rounded-xl border p-4 space-y-3" aria-label="Dealer auction fee policy">
        <h2 className="text-lg font-semibold">Dealer auction fee</h2>
        <p className="text-sm">Separate dealer liability on completed dealer-direct sales. Never deducted from bidder deposits or the winning balance.</p>
        {feeDraft ? <form className="space-y-3" onSubmit={e=>{e.preventDefault(); void saveFee();}}>
          <p className="text-xs">Current policy version: {feeDraft.successFeePolicyVersion} · Effective dates are Kenya time.</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={feeDraft.successFeeActive} onChange={e=>setFeeDraft({...feeDraft,successFeeActive:e.target.checked})}/> Enable dealer fee</label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">Fee mode<select className={btn} value={feeDraft.successFeeMode} onChange={e=>setFeeDraft({...feeDraft,successFeeMode:e.target.value})}><option value="above_reserve">Percentage above reserve</option><option value="fixed">Fixed fee (KES)</option></select></label>
            {feeDraft.successFeeMode==='above_reserve' ? <label className="grid gap-1 text-sm">Percentage rate<input className={btn} type="number" min="0" max="20" step="0.01" value={feeDraft.successFeePercent} onChange={e=>setFeeDraft({...feeDraft,successFeePercent:e.target.value})}/></label> : <label className="grid gap-1 text-sm">Fixed fee (KES)<input className={btn} type="number" min="0" step="1" value={feeDraft.successFeeFixedKes} onChange={e=>setFeeDraft({...feeDraft,successFeeFixedKes:e.target.value})}/></label>}
            {([['successFeeMinKes','Minimum fee (KES)'],['successFeeMaxKes','Maximum fee (0 = uncapped)']] as const).map(([field,label])=><label key={field} className="grid gap-1 text-sm">{label}<input className={btn} type="number" min="0" step="1" value={feeDraft[field]} onChange={e=>setFeeDraft({...feeDraft,[field]:e.target.value})}/></label>)}
            <label className="grid gap-1 text-sm">Effective date<input className={btn} type="date" value={feeDraft.successFeeEffectiveAt} onChange={e=>setFeeDraft({...feeDraft,successFeeEffectiveAt:e.target.value})}/></label>
          </div>
          <p className="text-xs">{feeDraft.successFeeMode==='above_reserve' ? 'Only positive proceeds above a published reserve are charged. No reserve means this mode cannot be used.' : 'The fixed fee applies only to a completed, eligible sale.'}</p>
          <label className="grid gap-1 text-sm">Reason for policy change<textarea className="rounded-lg border p-2" rows={2} value={feeReason} minLength={5} maxLength={500} onChange={e=>setFeeReason(e.target.value)} required/></label>
          {feeError && <p role="alert" className="text-sm">{feeError}</p>}
          <button type="submit" className={btn} disabled={busy!==null || feeReason.trim().length<5}>Save dealer fee policy</button>
        </form> : <p className="text-sm">{policyError || 'Loading fee policy…'}</p>}
      </div>
      <div>
        <h2 className="text-lg font-semibold">Dealer collection accounts awaiting verification</h2>
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Check the owner against the dealer&rsquo;s verified business before approving. Manual collection is unavailable until the receiving account is verified. Do not send payment to an unverified account.</p>
        {accounts === null ? <p aria-busy="true">Loading…</p> : accounts.length === 0 ? <p className="text-sm">Nothing waiting.</p> : (
          <ul className="space-y-2">{accounts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <div className="text-sm"><strong>{a.ownerName || 'Dealer'}</strong> · {a.ownerEmail || a.userId}<br />{a.kind === 'till' ? `Till ${a.tillNumber} (shortcode ${a.shortcode})` : `Paybill ${a.shortcode}`}{a.accountLabel ? ` · ${a.accountLabel}` : ''} · {a.collectionMode === 'manual' ? 'Manual receipt review' : 'Automated Daraja'}</div>
              <div className="flex gap-2">
                <button className={btn} disabled={busy === a.id} onClick={() => review(a.id, 'verified')}>Verify</button>
                <button className={btn} disabled={busy === a.id} onClick={() => review(a.id, 'disabled')}>Reject</button>
              </div>
            </li>))}
          </ul>
        )}
      </div>
      <div>
        <h2 className="text-lg font-semibold">Reported auction comments</h2>
        {reported === null ? <p aria-busy="true">Loading…</p> : reported.length === 0 ? <p className="text-sm">No reported comments.</p> : (
          <ul className="space-y-2">{reported.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <div className="min-w-0 text-sm"><strong>{c.author}</strong> · {c.reports} report{c.reports === 1 ? '' : 's'}{c.reasons?.length ? ` (${c.reasons.join('; ')})` : ''}<p style={{ overflowWrap: 'anywhere', margin: '4px 0 0' }}>{c.body}</p></div>
              <button className={btn} disabled={busy === c.id} onClick={() => hide(c)}>Hide</button>
            </li>))}
          </ul>
        )}
      </div>
      {note && <p role="status" className="text-sm">{note}</p>}
    </section>
  );
}
