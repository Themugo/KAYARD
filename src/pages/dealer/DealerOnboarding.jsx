import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { dealerAPI } from '../../api/api';
import { Check, ChevronRight, ChevronLeft, Building2, FileText, CheckCircle } from 'lucide-react';

// Business -> Review. A Documents step appears ONLY if the owner has switched paperwork on (Admin > Settings > Onboarding); by default no
// paperwork is asked for. Banking is not collected here at all: dealers add it later under Banking in the Dealer Hub.
const STEP_DEFS = {
  business: { key: 'business', label: 'Business', icon: Building2 },
  documents: { key: 'documents', label: 'Documents', icon: FileText },
  review: { key: 'review', label: 'Review', icon: CheckCircle },
};

export default function DealerOnboarding() {
  const { user, setUser } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState({});
  const [form, setForm] = useState({
    businessName: '',
    location: '',
    bio: '',
    idType: 'national_id',
    idNumber: '',
    kraPin: '',
    businessRegNumber: '',
    address: '',
  });
  // The paperwork the OWNER currently asks for, from the server (never hard-coded here). null = loading.
  const [checklist, setChecklist] = useState(null);
  const [checklistError, setChecklistError] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false); // owner-controlled withdrawal of a submitted application
  const [withdrawReason, setWithdrawReason] = useState('');
  const [needsStart, setNeedsStart] = useState(false); // a buyer who has not started a dealer application yet
  const [savedApplication, setSavedApplication] = useState({ loaded: false, dealer: null, current: null });

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    // Completion is durable server state, not the one-time ?complete=1 URL flag.
    // Load the dealer record and the owner's application history independently:
    // older deployments may not expose both fields on the same response.
    Promise.allSettled([dealerAPI.getOnboarding(), typeof dealerAPI.applicationHistory === 'function' ? dealerAPI.applicationHistory() : Promise.resolve({ current: null })])
      .then(([dealerResult, historyResult]) => {
        if (cancelled) return;
        const dealer = dealerResult.status === 'fulfilled' ? dealerResult.value?.dealer : null;
        const current = historyResult.status === 'fulfilled' ? historyResult.value?.current : null;
        setSavedApplication({ loaded: true, dealer, current });
        if (dealerResult.status === 'fulfilled') {
          setForm({
            businessName: dealer?.businessName || user.businessName || '',
            location: dealer?.location || user.location || '',
            bio: dealer?.bio || user.bio || '',
            idType: 'national_id',
            idNumber: '',
            kraPin: '',
            businessRegNumber: '',
            address: '',
          });
        } else {
          const err = dealerResult.reason;
          if (err?.response?.data?.code === 'DEALER_APPLICATION_NOT_STARTED' || err?.code === 'DEALER_APPLICATION_NOT_STARTED') setNeedsStart(true);
          setForm((currentForm) => ({ ...currentForm, businessName: user.businessName || '', location: user.location || '', bio: user.bio || '' }));
        }
      });
    return () => { cancelled = true; };
  }, [user]);

  useEffect(() => {
    if (!user || needsStart) return undefined;
    let cancelled = false;
    dealerAPI.paperworkRequirements()
      .then((r) => { if (!cancelled) { setChecklist(r.checklist || []); setChecklistError(false); } })
      .catch(() => { if (!cancelled) setChecklistError(true); });
    return () => { cancelled = true; };
  }, [user, needsStart]);

  const startApplication = async () => {
    setSaving(true);
    try {
      await dealerAPI.startApplication();
      setNeedsStart(false);
      setStep(0);
    } catch (error) {
      toast(error?.response?.data?.message || error?.message || 'Could not start the dealer application.', 'error');
    } finally { setSaving(false); }
  };

  const update = (key, val) => { setForm(p => ({ ...p, [key]: val })); setErrors(p => { const n = { ...p }; delete n[key]; return n; }); };

  const KRA_RE = /^[A-Z]\d{9}[A-Z]$/;
  const asked = (key) => (checklist || []).find((c) => c.key === key);
  const isReq = (key) => asked(key)?.required === true;
  // Required items must be filled and valid; optional items may be left empty, but if started they must be valid.
  const documentErrors = () => {
    const errs = {};
    if (asked('governmentId')) {
      if (!form.idNumber.trim()) { if (isReq('governmentId')) errs.idNumber = 'ID/Passport number required'; }
      else if (form.idNumber.trim().length < 3) errs.idNumber = 'ID number is too short';
    }
    if (asked('kraPin')) {
      if (!form.kraPin.trim()) { if (isReq('kraPin')) errs.kraPin = 'KRA PIN required'; }
      else if (!KRA_RE.test(form.kraPin.trim().toUpperCase())) errs.kraPin = 'Enter valid KRA PIN (e.g. A123456789Z)';
    }
    if (asked('businessRegistration') && !form.businessRegNumber.trim() && isReq('businessRegistration')) errs.businessRegNumber = 'Business registration number required';
    if (asked('physicalAddress') && !form.address.trim() && isReq('physicalAddress')) errs.address = 'Physical address required';
    return errs;
  };

  // Hidden only when the owner's list is CONFIRMED empty; while loading or if it failed to load (null) the step stays so the dealer is never waved through on a guess.
  const needsDocuments = checklist === null || checklist.length > 0;
  const steps = [STEP_DEFS.business, ...(needsDocuments ? [STEP_DEFS.documents] : []), STEP_DEFS.review];
  const lastStep = steps.length - 1;
  const stepKey = steps[Math.min(step, lastStep)].key;

  const validate = () => {
    const errs = {};
    if (stepKey === 'business') {
      if (!form.businessName.trim()) errs.businessName = 'Business name required';
      if (!form.location.trim()) errs.location = 'Location required';
    }
    if (stepKey === 'documents') Object.assign(errs, documentErrors());
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const canNext = () => {
    if (stepKey === 'business') return form.businessName.trim() && form.location.trim();
    if (stepKey === 'documents') return checklist !== null && Object.keys(documentErrors()).length === 0;
    return true;
  };

  const handleNext = () => { if (validate()) setStep(s => Math.min(s + 1, lastStep)); };

  // Only what the owner asks for AND the dealer filled in; empty optional items are simply not sent.
  const buildDocuments = () => {
    const docs = {};
    if (asked('governmentId') && form.idNumber.trim()) docs.governmentId = { type: form.idType, documentNumber: form.idNumber.trim() };
    if (asked('kraPin') && form.kraPin.trim()) docs.kraPin = { pinNumber: form.kraPin.toUpperCase().trim() };
    if (asked('businessRegistration') && form.businessRegNumber.trim()) docs.businessRegistration = { registrationNumber: form.businessRegNumber.trim(), businessName: form.businessName.trim() };
    if (asked('physicalAddress') && form.address.trim()) docs.physicalAddress = { address: form.address.trim() };
    return docs;
  };

  const handleWithdraw = async () => {
    setSaving(true);
    try {
      await dealerAPI.withdrawApplication(withdrawReason.trim() || undefined);
      toast('Your application was withdrawn. Your details are kept; submit again when you are ready.', 'success');
      setWithdrawOpen(false); setWithdrawReason('');
      navigate('/dealer/onboarding', { replace: true });
    } catch (error) {
      toast(error?.response?.data?.message || error?.message || 'We could not withdraw the application. Nothing was changed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      const { dealer } = await dealerAPI.completeOnboarding({
        businessName: form.businessName.trim(),
        location: form.location.trim(),
        bio: form.bio.trim(),
        documents: buildDocuments(),
      });

      toast('Submitted. Your dealer account is now under review.', 'success');
      navigate('/dealer/onboarding?complete=1', { replace: true });
    } catch (error) {
      toast(error?.response?.data?.message || error?.message || 'Failed to complete onboarding. Please try again.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!user) return <div className="page loading-center"><div className="spinner" /></div>;

  const applicationStatus = String(savedApplication.current?.state || savedApplication.current?.status || '').toLowerCase();
  const verificationStatus = String(savedApplication.dealer?.verificationStatus || '').toLowerCase();
  const hasServerApprovalProjection = typeof user.dealerApprovalStatus === 'string';
  const approvalStateProof = hasServerApprovalProjection
    ? ['approved', 'rejected', 'suspended', 'restricted'].includes(user.dealerApprovalStatus)
    : user.role === 'dealer' && ['approved', 'rejected', 'suspended'].includes(String(user.status || '').toLowerCase()); // a Personal Account's own status is never dealer approval
  const durableSubmission = savedApplication.dealer?.onboardingComplete === true
    || !!savedApplication.current?.submittedAt
    || ['pending_review', 'approved', 'rejected'].includes(applicationStatus)
    || ['pending', 'approved', 'rejected', 'suspended'].includes(verificationStatus)
    || approvalStateProof;
  // The URL flag is never proof of submission or approval. Only server-persisted application/verification state can complete this screen.
  const completed = durableSubmission;

  if (completed) {
    // The URL flag is only a post-submit convenience. Saved dealer/application
    // state remains authoritative after logout, refresh, or a fresh login.
    const approved = hasServerApprovalProjection
      ? user.dealerApprovalStatus === 'approved'
      : (user.role === 'dealer' && user.status === 'approved') || applicationStatus === 'approved' || verificationStatus === 'approved' || savedApplication.dealer?.approved === true;
    const rejected = hasServerApprovalProjection
      ? user.dealerApprovalStatus === 'rejected'
      : (user.role === 'dealer' && user.status === 'rejected') || applicationStatus === 'rejected' || verificationStatus === 'rejected';
    const suspended = hasServerApprovalProjection
      ? ['suspended', 'restricted'].includes(user.dealerApprovalStatus)
      : (user.role === 'dealer' && user.status === 'suspended') || savedApplication.dealer?.isSuspended === true;
    const blocked = rejected || suspended;
    if (blocked) {
      return (
        <div className="page">
          <div className="container" style={{ paddingTop: 60, paddingBottom: 60, maxWidth: 600, textAlign: 'center' }} role="status">
            <h2>{suspended ? 'Your dealer account is suspended' : 'Your dealer application was not approved'}</h2>
            <p style={{ color: 'rgba(10, 51, 64, 0.72)', marginBottom: 24 }}>
              {suspended
                ? 'You cannot list vehicles until KAYARD.KE reinstates the account. Contact support if you need help.'
                : 'Review the details you submitted and contact support if you would like the decision reviewed.'}
            </p>
            <button onClick={() => navigate('/')} className="btn btn-gold">Back to KAYARD.KE</button>
          </div>
        </div>
      );
    }
    return (
      <div className="page">
        <div className="container" style={{ paddingTop: 60, paddingBottom: 60, maxWidth: 600, textAlign: 'center' }} role="status">
          <h2>{approved ? 'Your dealer account is approved' : 'Business verification submitted'}</h2>
          <p style={{ color: 'rgba(10, 51, 64, 0.72)', marginBottom: 24 }}>
            {approved
              ? 'You can now list vehicles and manage your inventory.'
              : 'Thanks. Your business application is awaiting administrator review. You can prepare and manage private vehicle drafts that only you can see; publishing, auctions, payouts and other approval-sensitive dealer features unlock only after KAYARD.KE approves your business. Approval does not publish drafts automatically. We will email you when the review is complete.'}
          </p>
          <button onClick={() => navigate('/dealer')} className="btn btn-gold">
            Go to dealer dashboard
          </button>
          {!approved && (
            <div style={{ marginTop: 28 }}>
              {!withdrawOpen ? (
                <button type="button" onClick={() => setWithdrawOpen(true)} className="btn btn-outline" data-testid="withdraw-open">Withdraw this application</button>
              ) : (
                <div role="group" aria-label="Withdraw application" style={{ textAlign: 'left' }}>
                  <p style={{ fontSize: 14, color: 'rgba(10, 51, 64, 0.8)' }}>Withdrawing takes your application out of review. Your details are kept and you can submit again whenever you are ready.</p>
                  <label htmlFor="withdraw-reason" style={{ fontSize: 13 }}>Reason (optional)</label>
                  <textarea id="withdraw-reason" value={withdrawReason} onChange={(e) => setWithdrawReason(e.target.value)} maxLength={300} rows={3} style={{ width: '100%' }} />
                  <div style={{ display: 'flex', gap: 12, marginTop: 12 }}>
                    <button type="button" onClick={handleWithdraw} disabled={saving} className="btn btn-gold" data-testid="withdraw-confirm">{saving ? 'Withdrawing…' : 'Confirm withdrawal'}</button>
                    <button type="button" onClick={() => setWithdrawOpen(false)} disabled={saving} className="btn btn-outline">Keep my application</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!savedApplication.loaded && !completed) {
    return <div className="page loading-center" role="status" aria-label="Checking dealer application status"><div className="spinner" /></div>;
  }

  if (needsStart) {
    return (
      <div className="page">
        <div className="container" style={{ paddingTop: 60, paddingBottom: 60, maxWidth: 600, textAlign: 'center' }}>
          <div className="section-eyebrow">Become a dealer</div>
          <h2>Sell on KAYARD.KE with your existing account</h2>
          <p style={{ color: 'rgba(10, 51, 64, 0.72)', marginBottom: 24 }}>
            You keep this account, your bids, saved cars and history. Applying does not change how you buy. Dealer features switch on only after KAYARD.KE approves your application.
          </p>
          <button onClick={startApplication} disabled={saving} className="btn btn-gold">{saving ? 'Starting…' : 'Start dealer application'}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="container" style={{ paddingTop: 40, paddingBottom: 60, maxWidth: 680 }}>

        <div style={{ marginBottom: 32, textAlign: 'center' }}>
          <div className="section-eyebrow">Seller Onboarding</div>
          <h2>Set Up Your Shop</h2>
          <p style={{ color: 'rgba(10, 51, 64, 0.72)', fontSize: 13, marginTop: 4 }}>
            Tell us about your dealership. You can add your banking details later from your Dealer Hub.
          </p>
        </div>

        {/* Steps indicator */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', rowGap: 8, gap: 0, marginBottom: 40 }}>
          {steps.map((s, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center' }}>
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '8px 16px', borderRadius: 9999,
                background: i <= step ? 'rgba(23, 107, 135, 0.12)' : 'rgba(10, 51, 64, 0.03)',
                border: `1px solid ${i <= step ? 'rgba(23, 107, 135, 0.2)' : 'rgba(10, 51, 64, 0.06)'}`,
                transition: 'all 0.3s',
              }}>
                <s.icon size={13} style={{ color: i <= step ? 'var(--brand)' : 'rgba(10, 51, 64, 0.72)' }} />
                <span style={{
                  fontSize: 11, fontWeight: 700, color: i <= step ? 'var(--brand)' : 'rgba(10, 51, 64, 0.72)',
                }}>{s.label}</span>
                {i < step && <Check size={11} style={{ color: 'var(--brand)' }} />}
              </div>
              {i < steps.length - 1 && (
                <div style={{
                  width: 32, height: 1,
                  background: i < step ? 'var(--brand)' : 'rgba(10, 51, 64, 0.08)',
                }} />
              )}
            </div>
          ))}
        </div>

        <div style={{
          background: '#FFFFFF', border: '1px solid rgba(10, 51, 64, 0.06)',
          borderRadius: 16, padding: 36,
        }}>
          {stepKey === 'business' && (
            <div>
              <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 24 }}>Business Profile</h3>
              <div className="input-group" style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: 11, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, marginBottom: 6, letterSpacing: '0.05em' }}>Business Name *</label>
                <input className="input" placeholder="Your dealership or trading name"
                  value={form.businessName} onChange={e => update('businessName', e.target.value)}
                  style={{ borderColor: errors.businessName ? 'var(--red)' : undefined }} />
                {errors.businessName && <span style={{ fontSize: 10, color: 'var(--red)', marginTop: 4 }}>{errors.businessName}</span>}
              </div>
              <div className="input-group" style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: 11, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, marginBottom: 6, letterSpacing: '0.05em' }}>Location *</label>
                <input className="input" placeholder="City (e.g. Nairobi, Mombasa)"
                  value={form.location} onChange={e => update('location', e.target.value)}
                  style={{ borderColor: errors.location ? 'var(--red)' : undefined }} />
                {errors.location && <span style={{ fontSize: 10, color: 'var(--red)', marginTop: 4 }}>{errors.location}</span>}
              </div>
              <div className="input-group">
                <label style={{ display: 'block', fontSize: 11, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, marginBottom: 6, letterSpacing: '0.05em' }}>Bio</label>
                <textarea className="input" rows={3} placeholder="Tell buyers about your dealership..."
                  value={form.bio} onChange={e => update('bio', e.target.value)}
                  style={{ resize: 'vertical', minHeight: 80 }} />
              </div>
            </div>
          )}

          {stepKey === 'documents' && (
            <div>
              <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 12 }}>Verification Documents</h3>
              {checklist === null && !checklistError && <div className="loading-center"><div className="spinner" /></div>}
              {checklistError && (
                <p role="alert" style={{ fontSize: 13, color: 'var(--red)' }}>We could not load the list of documents we need. Reload the page to try again; nothing has been submitted.</p>
              )}
              {checklist !== null && checklist.length === 0 && (
                <p role="status" style={{ fontSize: 13, color: 'rgba(10, 51, 64, 0.72)' }}>No documents are needed for your application. Continue to review and submit.</p>
              )}
              {checklist !== null && checklist.length > 0 && (
                <>
                  <ul aria-label="Documents checklist" style={{ listStyle: 'none', padding: 0, margin: '0 0 20px', display: 'grid', gap: 6 }}>
                    {checklist.map((c) => (
                      <li key={c.key} style={{ fontSize: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                        <strong>{c.label}</strong>
                        <span style={{ padding: '1px 8px', borderRadius: 9999, fontSize: 10, fontWeight: 700, background: c.required ? 'rgba(185, 28, 28, 0.08)' : 'rgba(10, 51, 64, 0.06)', color: c.required ? '#991B1B' : 'rgba(10, 51, 64, 0.72)' }}>{c.required ? 'Required' : 'Optional'}</span>
                      </li>
                    ))}
                  </ul>
                  <p style={{ fontSize: 12, color: 'rgba(10, 51, 64, 0.72)', marginBottom: 24 }}>These details are checked by our team. Optional items can be left blank and will not delay approval.</p>
                </>
              )}
              {asked('governmentId') && (
                <>
                  <div className="input-group" style={{ marginBottom: 16 }}>
                    <label style={{ display: 'block', fontSize: 11, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, marginBottom: 6, letterSpacing: '0.05em' }}>ID Type{isReq('governmentId') ? ' *' : ' (optional)'}</label>
                    <select className="input" value={form.idType} onChange={e => update('idType', e.target.value)}>
                      <option value="national_id">National ID</option>
                      <option value="passport">Passport</option>
                      <option value="drivers_license">Driver's License</option>
                    </select>
                  </div>
                  <div className="input-group" style={{ marginBottom: 16 }}>
                    <label style={{ display: 'block', fontSize: 11, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, marginBottom: 6, letterSpacing: '0.05em' }}>ID Number{isReq('governmentId') ? ' *' : ' (optional)'}</label>
                    <input className="input" placeholder="National ID or Passport number" value={form.idNumber} onChange={e => update('idNumber', e.target.value)} style={{ borderColor: errors.idNumber ? 'var(--red)' : undefined }} />
                    {errors.idNumber && <span style={{ fontSize: 10, color: 'var(--red)', marginTop: 4 }}>{errors.idNumber}</span>}
                  </div>
                </>
              )}
              {asked('kraPin') && (
                <div className="input-group" style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', fontSize: 11, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, marginBottom: 6, letterSpacing: '0.05em' }}>KRA PIN{isReq('kraPin') ? ' *' : ' (optional)'}</label>
                  <input className="input" placeholder="e.g. A123456789Z" value={form.kraPin} onChange={e => update('kraPin', e.target.value.toUpperCase())} style={{ borderColor: errors.kraPin ? 'var(--red)' : undefined }} />
                  {errors.kraPin && <span style={{ fontSize: 10, color: 'var(--red)', marginTop: 4 }}>{errors.kraPin}</span>}
                </div>
              )}
              {asked('businessRegistration') && (
                <div className="input-group" style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', fontSize: 11, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, marginBottom: 6, letterSpacing: '0.05em' }}>Business Registration Number{isReq('businessRegistration') ? ' *' : ' (optional)'}</label>
                  <input className="input" placeholder="e.g. BN/2024/12345" value={form.businessRegNumber} onChange={e => update('businessRegNumber', e.target.value)} style={{ borderColor: errors.businessRegNumber ? 'var(--red)' : undefined }} />
                  {errors.businessRegNumber && <span style={{ fontSize: 10, color: 'var(--red)', marginTop: 4 }}>{errors.businessRegNumber}</span>}
                </div>
              )}
              {asked('physicalAddress') && (
                <div className="input-group" style={{ marginBottom: 16 }}>
                  <label style={{ display: 'block', fontSize: 11, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, marginBottom: 6, letterSpacing: '0.05em' }}>Physical Address{isReq('physicalAddress') ? ' *' : ' (optional)'}</label>
                  <input className="input" placeholder="Where your dealership operates from" value={form.address} onChange={e => update('address', e.target.value)} style={{ borderColor: errors.address ? 'var(--red)' : undefined }} />
                  {errors.address && <span style={{ fontSize: 10, color: 'var(--red)', marginTop: 4 }}>{errors.address}</span>}
                </div>
              )}
              {asked('phoneVerification') && (
                <p style={{ fontSize: 12, color: 'rgba(10, 51, 64, 0.72)' }}>
                  Phone verification ({asked('phoneVerification').required ? 'required' : 'optional'}): after you submit, confirm your phone number with a one-time code.
                </p>
              )}
            </div>
          )}

          {stepKey === 'review' && (
            <div>
              <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 24 }}>Review & Complete</h3>
              <div style={{ background: 'rgba(10, 51, 64, 0.03)', borderRadius: 12, padding: 20, marginBottom: 24 }}>
                <div style={{ fontSize: 12, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 16 }}>Business Profile</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 20 }}>
                  <div><div style={{ fontSize: 10, color: 'rgba(10, 51, 64, 0.72)', marginBottom: 2 }}>Business Name</div><div style={{ fontSize: 13, fontWeight: 600 }}>{form.businessName}</div></div>
                  <div><div style={{ fontSize: 10, color: 'rgba(10, 51, 64, 0.72)', marginBottom: 2 }}>Location</div><div style={{ fontSize: 13, fontWeight: 600 }}>{form.location}</div></div>
                  {form.bio && <div style={{ gridColumn: '1 / -1' }}><div style={{ fontSize: 10, color: 'rgba(10, 51, 64, 0.72)', marginBottom: 2 }}>Bio</div><div style={{ fontSize: 13, fontWeight: 600 }}>{form.bio}</div></div>}
                </div>
                {(checklist || []).length > 0 && (
                  <div style={{ borderTop: '1px solid rgba(10, 51, 64, 0.06)', paddingTop: 16, marginBottom: 16 }}>
                    <div style={{ fontSize: 12, color: 'rgba(10, 51, 64, 0.72)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 16 }}>Verification Documents</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      {asked('governmentId') && form.idNumber && <div><div style={{ fontSize: 10, color: 'rgba(10, 51, 64, 0.72)', marginBottom: 2 }}>{form.idType.replace(/_/g, ' ')}</div><div style={{ fontSize: 13, fontWeight: 600 }}>{form.idNumber}</div></div>}
                      {asked('kraPin') && form.kraPin && <div><div style={{ fontSize: 10, color: 'rgba(10, 51, 64, 0.72)', marginBottom: 2 }}>KRA PIN</div><div style={{ fontSize: 13, fontWeight: 600 }}>{form.kraPin.toUpperCase()}</div></div>}
                      {asked('businessRegistration') && form.businessRegNumber && <div><div style={{ fontSize: 10, color: 'rgba(10, 51, 64, 0.72)', marginBottom: 2 }}>Business Reg.</div><div style={{ fontSize: 13, fontWeight: 600 }}>{form.businessRegNumber}</div></div>}
                      {asked('physicalAddress') && form.address && <div><div style={{ fontSize: 10, color: 'rgba(10, 51, 64, 0.72)', marginBottom: 2 }}>Address</div><div style={{ fontSize: 13, fontWeight: 600 }}>{form.address}</div></div>}
                    </div>
                    {Object.keys(buildDocuments()).length === 0 && <div style={{ fontSize: 12, color: 'rgba(10, 51, 64, 0.72)' }}>No optional documents provided.</div>}
                  </div>
                )}
              </div>
              <div style={{ background: 'rgba(23, 107, 135, 0.06)', border: '1px solid rgba(23, 107, 135, 0.12)', borderRadius: 8, padding: 14, marginBottom: 20 }}>
                <div style={{ fontSize: 12, color: 'var(--brand-light)' }}>
                  <strong>Listing fees are currently waived.</strong> You can list and sell without any upfront payment. Escrow transactions are fully protected.
                </div>
              </div>
            </div>
          )}

          {/* Navigation */}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 32, paddingTop: 24, borderTop: '1px solid rgba(10, 51, 64, 0.05)' }}>
            <button onClick={() => setStep(s => Math.max(0, s - 1))} disabled={step === 0} style={{
              padding: '10px 20px', borderRadius: 10,
              background: 'rgba(10, 51, 64, 0.04)', border: '1px solid rgba(10, 51, 64, 0.08)',
              color: step === 0 ? 'rgba(10, 51, 64, 0.15)' : 'rgba(10, 51, 64, 0.6)',
              cursor: step === 0 ? 'not-allowed' : 'pointer',
              fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6,
            }}>
              <ChevronLeft size={14} /> Back
            </button>
            {step < lastStep ? (
              <button onClick={handleNext} disabled={!canNext()} style={{
                padding: '10px 24px', borderRadius: 10,
                background: canNext() ? 'var(--brand)' : 'rgba(10, 51, 64, 0.08)',
                border: 'none', color: canNext() ? '#ffffff' : 'rgba(10, 51, 64, 0.2)',
                cursor: canNext() ? 'pointer' : 'not-allowed',
                fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6,
              }}>
                Next <ChevronRight size={14} />
              </button>
            ) : (
              <button onClick={handleSubmit} disabled={saving} style={{
                padding: '10px 28px', borderRadius: 10,
                background: 'var(--brand)', border: 'none', color: '#ffffff',
                cursor: saving ? 'not-allowed' : 'pointer',
                fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6,
                opacity: saving ? 0.6 : 1,
              }}>
                {saving ? 'Saving...' : 'Complete Setup'}
                {!saving && <CheckCircle size={14} />}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
