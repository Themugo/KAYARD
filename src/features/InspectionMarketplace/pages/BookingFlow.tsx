// ============================================================
// KAYARD INSPECTION MARKETPLACE - BOOKING FLOW
// ============================================================

import { useState, useEffect, useRef, useId } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Calendar,
  MapPin,
  Car,
  User,
  CreditCard,
  FileText,
} from 'lucide-react';
import { inspectionApi, automotiveApi } from '../services/api';
import { settleBookingPayment, InspectionPaymentError } from '../services/inspectionPayment';
import type {
  InspectionProvider,
  InspectionPackage,
  TimeSlot,
  InspectionType
} from '../types/inspection';
import './inspectionJourney.css';
import { kenyaDate, monthDates, shiftMonth, isFutureSlot } from '../utils/scheduling';
import { useOptionalAuth } from '../../../context/AuthContext';
import { getSearchFacets } from '../../../services/searchApi';
import type { ListingInspectionContext } from '../utils/listingInspectionContext';
import { ListingInspectionSummary } from '../components/ListingInspectionSummary';
import { normalizeRegistration, vehicleErrors } from '../utils/vehicleSelection';

const KAYARD_COLORS = {
  lightNavy: '#12576D',
  warmBeige: '#EEF7F5',
  white: '#ffffff',
  emerald: '#13B8A6',
  mutedTerracotta: '#5AAFA4',
  softBlue: '#64748b',
};

interface BookingFlowProps {
  provider: InspectionProvider;
  listing?: ListingInspectionContext;
  initialPackageId?: string;
  /** Called only after the server reports the booking paid. `reference` is the server-issued booking reference. */
  onComplete?: (bookingId: string, reference?: string) => void;
  onCancel?: () => void;
}

const STEPS = [
  { id: 'vehicle', title: 'Vehicle Details', icon: Car },
  { id: 'location', title: 'Location', icon: MapPin },
  { id: 'schedule', title: 'Schedule', icon: Calendar },
  { id: 'package', title: 'Provider & package', icon: FileText },
  { id: 'confirm', title: 'Review & submit', icon: User },
  { id: 'payment', title: 'Payment', icon: CreditCard },
];

export default function BookingFlow({ provider: initialProvider, onComplete, onCancel, listing, initialPackageId }: BookingFlowProps) {
  const auth = useOptionalAuth();
  const [provider, setProvider] = useState(initialProvider);
  const [currentStep, setCurrentStep] = useState(0);
  const ownerId = auth?.user?.id || auth?.user?._id;
  const initialOwner = useRef(ownerId);
  const [loading, setLoading] = useState(false);
  const [availableSlots, setAvailableSlots] = useState<TimeSlot[]>([]);
  const [slotError, setSlotError] = useState(false);
  const [slotRetry, setSlotRetry] = useState(0);
  const [slotsFor, setSlotsFor] = useState('');
  const submittingRef = useRef(false);
  const bookingRequestId = useRef<string | null>(null);
  const advancingSchedule = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // The booking created by the first submit. A payment retry must pay THIS booking:
  // creating another one collides with the slot the unpaid booking still holds.
  const createdBooking = useRef<{ id: string; reference?: string } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const [formData, setFormData] = useState({
    // Vehicle
    vehicleMake: listing?.make || '',
    vehicleModel: listing?.model || '',
    vehicleYear: listing?.year || 0,
    vehicleRegistration: '',
    vehicleVin: '',
    vehicleType: 'cars',

    // Package
    selectedPackage: (initialProvider.packages?.find(pkg => pkg.id === initialPackageId) || null) as InspectionPackage | null,
    inspectionType: (initialProvider.packages?.find(pkg => pkg.id === initialPackageId)?.type || '') as InspectionType | '',

    // Schedule
    selectedDate: '',
    selectedTime: '',
    selectedStaff: '',

    // Location
    isMobile: provider.operatingModel.offersMobile,
    county: provider.operatingModel.offersMobile && listing?.county ? listing.county : provider.location.county,
    town: provider.location.town,
    inspectionAddress: provider.operatingModel.offersMobile ? listing?.location || '' : '',
    latitude: undefined as number | undefined,
    longitude: undefined as number | undefined,

    // Seller
    sellerName: listing?.sellerName || '',
    sellerPhone: '',
    sellerIsDealer: listing?.sellerIsDealer || false,

    // Customer
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    notes: '',
  });

  // Ignore obsolete responses when the customer changes dates or leaves the wizard.
  useEffect(() => {
    let active = true;
    setAvailableSlots([]);
    setSlotsFor('');
    setSlotError(false);
    if (!formData.selectedDate || !provider.id) { setLoading(false); return; }
    setLoading(true);
    inspectionApi.getAvailableSlots(provider.id, formData.selectedDate, undefined, formData.selectedPackage?.id)
      .then(result => { if (active) { setAvailableSlots(result.slots); setSlotsFor(formData.selectedDate); } })
      .catch(() => { if (active) setSlotError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [formData.selectedDate, provider.id, formData.selectedPackage?.id, slotRetry]);

  const validSlot = slotsFor === formData.selectedDate && availableSlots.some(slot => slot.time === formData.selectedTime && slot.available && !slot.isPast && isFutureSlot(formData.selectedDate, slot.time));
  const validVehicle = Object.keys(vehicleErrors(formData)).length === 0;
  const validLocation = Boolean(formData.county.trim() && formData.town.trim() && formData.inspectionAddress.trim() && (formData.isMobile
    ? provider.operatingModel.offersMobile && typeof formData.latitude === 'number' && Number.isFinite(formData.latitude) && Math.abs(formData.latitude) <= 90 && typeof formData.longitude === 'number' && Number.isFinite(formData.longitude) && Math.abs(formData.longitude) <= 180
    : provider.operatingModel.hasWorkshop));
  const validCustomer = Boolean(formData.customerName.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.customerEmail.trim()) && /^\+?[0-9 ()-]{9,20}$/.test(formData.customerPhone.trim()) && formData.customerPhone.replace(/\D/g, '').length >= 9 && formData.customerPhone.replace(/\D/g, '').length <= 15);
  const validPackage = Boolean(formData.selectedPackage && formData.selectedPackage.price != null && Number.isFinite(formData.selectedPackage.price) && formData.selectedPackage.price >= 0 && provider.packages?.some(pkg => pkg.id === formData.selectedPackage?.id));

  const handleNext = async () => {
    if (!canProceed() || currentStep >= STEPS.length - 1 || advancingSchedule.current) return;
    if (currentStep === 2) {
      advancingSchedule.current = true;
      setLoading(true);
      setSlotError(false);
      try {
        const result = await inspectionApi.getAvailableSlots(provider.id, formData.selectedDate, undefined, formData.selectedPackage?.id);
        setAvailableSlots(result.slots);
        if (!result.slots.some(slot => slot.time === formData.selectedTime && slot.available && !slot.isPast && isFutureSlot(formData.selectedDate, slot.time))) {
          setFormData(old => ({ ...old, selectedTime: '' }));
          return;
        }
        setCurrentStep(step => step === 2 ? 3 : step);
      } catch { setSlotError(true); setSlotsFor(''); }
      finally { advancingSchedule.current = false; setLoading(false); }
      return;
    }
    if (currentStep === 3) {
      if (!auth?.isAuth || !ownerId) {
        setErrorMessage('Sign in to validate your inspection selection.');
        return;
      }
      advancingSchedule.current = true;
      setLoading(true);
      setErrorMessage(null);
      try {
        await inspectionApi.validateSelection(provider.id, {
          packageId: formData.selectedPackage!.id,
          county: formData.county, town: formData.town, inspectionAddress: formData.inspectionAddress,
          latitude: formData.latitude, longitude: formData.longitude, isMobile: formData.isMobile,
          scheduledDate: formData.selectedDate, scheduledTime: formData.selectedTime,
          staffId: formData.selectedStaff || undefined,
        });
        setCurrentStep(step => step === 3 ? 4 : step);
      } catch {
        setErrorMessage('The provider, location or appointment could not be validated. Check your location, package and schedule, then try again.');
      } finally { advancingSchedule.current = false; setLoading(false); }
      return;
    }
    setCurrentStep(step => step === currentStep ? step + 1 : step);
  };

  const handleBack = () => {
    if (currentStep > 0 && !advancingSchedule.current) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSubmit = async () => {
    // AS-06 release gate: do not create a booking until server-side coverage, overlap and idempotency are certified.
    if (!createdBooking.current) { setErrorMessage(AS06_BLOCKER); return; }
    if (!auth?.isAuth || !ownerId || (initialOwner.current && initialOwner.current !== ownerId) || loading || submittingRef.current || (!createdBooking.current && !(validVehicle && validLocation && validSlot && validPackage && validCustomer))) return;
    submittingRef.current = true;
    setErrorMessage(null);
    setLoading(true);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (!createdBooking.current) {
        bookingRequestId.current ??= crypto.randomUUID();
        const booking = await inspectionApi.createBooking({
          requestId: bookingRequestId.current,
          packageId: formData.selectedPackage!.id,
          customerName: formData.customerName,
          customerEmail: formData.customerEmail,
          customerPhone: formData.customerPhone,
          vehicleMake: formData.vehicleMake.trim(),
          vehicleModel: formData.vehicleModel.trim(),
          vehicleYear: formData.vehicleYear,
          vehicleRegistration: normalizeRegistration(formData.vehicleRegistration),
          vehicleVin: formData.vehicleVin.trim() || undefined,
          vehicleType: formData.vehicleType,
          county: formData.county,
          town: formData.town,
          inspectionAddress: formData.inspectionAddress,
          latitude: formData.latitude,
          longitude: formData.longitude,
          isMobile: formData.isMobile,
          sellerName: formData.sellerName.trim() || undefined,
          sellerPhone: formData.sellerPhone.trim() || undefined,
          sellerIsDealer: formData.sellerIsDealer,
          scheduledDate: formData.selectedDate,
          scheduledTime: formData.selectedTime,
          staffId: formData.selectedStaff || undefined,
          notes: formData.notes,
        });
        const raw = booking as unknown as { id: string; reference?: string; booking_reference?: string };
        createdBooking.current = { id: raw.id, reference: raw.reference || raw.booking_reference };
      }

      const { id, reference } = createdBooking.current;
      await settleBookingPayment(id, formData.customerPhone, { signal: controller.signal });
      onComplete?.(id, reference);
    } catch (error) {
      if (error instanceof InspectionPaymentError && error.kind === 'aborted') return;
      console.error('Booking failed:', error);
      const saved = createdBooking.current?.reference ? ` Reference ${createdBooking.current.reference}.` : '';
      setErrorMessage(
        error instanceof Error
          ? (error instanceof InspectionPaymentError && saved ? `${error.message}${saved} You can retry payment from this screen or from My inspections.` : error.message)
          : 'We could not complete the booking. Please try again.'
      );
    } finally {
      submittingRef.current = false;
      if (abortRef.current === controller) setLoading(false);
    }
  };

  const canProceed = () => {
    if (loading) return false;
    switch (currentStep) {
      case 0: return validVehicle;
      case 1: return validLocation;
      case 2: return validSlot;
      case 3: return validPackage && validSlot && validLocation;
      case 4: return false; // AS-06 integrity gate; review remains editable.
      case 5: return Boolean(createdBooking.current && auth?.isAuth && ownerId && (!initialOwner.current || initialOwner.current === ownerId) && (createdBooking.current || (validVehicle && validLocation && validSlot && validPackage && validCustomer)));
      default: return false;
    }
  };

  // This is a pre-booking estimate only. The server recomputes the canonical
  // package price + mobile fee when the booking is created.
  const totalPrice = formData.selectedPackage
    ? formData.selectedPackage.price + (formData.isMobile ? (provider.operatingModel.mobileFee || 0) : 0)
    : 0;

  return (
    <div className="as-inspection-journey min-h-screen" style={{ backgroundColor: KAYARD_COLORS.warmBeige }}>
      {/* Header */}
      <header
        className="sticky top-0 z-10 py-4 px-6 shadow-md"
        style={{ backgroundColor: KAYARD_COLORS.white }}
      >
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between">
            <button
              onClick={onCancel}
              disabled={submittingRef.current}
              className="flex items-center gap-2"
              style={{ color: KAYARD_COLORS.softBlue }}
            >
              <ArrowLeft size={20} />
              Back
            </button>
            <h1
              className="text-lg font-semibold"
              style={{ color: KAYARD_COLORS.lightNavy }}
            >
              Book Inspection
            </h1>
            <div />
          </div>

          {/* Progress Steps */}
          <div className="as-inspection-progress mt-4">
            {STEPS.map((step, index) => (
              <div key={step.id} className="as-inspection-step" aria-current={index === currentStep ? 'step' : undefined}>
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                    index < currentStep
                      ? 'text-white'
                      : index === currentStep
                        ? 'text-white'
                        : ''
                  }`}
                  style={{
                    backgroundColor:
                      index < currentStep
                        ? KAYARD_COLORS.emerald
                        : index === currentStep
                          ? KAYARD_COLORS.lightNavy
                          : KAYARD_COLORS.warmBeige,
                    color:
                      index < currentStep || index === currentStep
                        ? KAYARD_COLORS.white
                        : KAYARD_COLORS.softBlue,
                  }}
                >
                  {index < currentStep ? <Check size={16} /> : index + 1}
                </div>
                <span>{step.title}</span>
              </div>
            ))}
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="max-w-4xl mx-auto px-4 py-8">
        {listing && <ListingInspectionSummary listing={listing}/>}
        <AnimatePresence mode="wait">
          <motion.div
            key={currentStep}
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.2 }}
          >
            {/* Step Content */}
            {currentStep === 0 && (
              <VehicleStep
                formData={formData}
                onChange={setFormData}
              />
            )}
            {currentStep === 1 && (
              <LocationStep
                provider={provider}
                formData={formData}
                onChange={setFormData}
              />
            )}
            {currentStep === 2 && (
              <ScheduleStep
                providerId={provider.id}
                availableSlots={slotsFor === formData.selectedDate ? availableSlots : []}
                loading={loading}
                slotError={slotError}
                onRetry={() => setSlotRetry(n => n + 1)}
                formData={formData}
                onChange={setFormData}
              />
            )}
            {currentStep === 3 && (
              <PackageStep
                provider={provider}
                formData={formData}
                onChange={setFormData}
                onProviderChange={(next) => {
                  if (next.id === provider.id) { setProvider(next); return; }
                  setProvider(next);
                  setAvailableSlots([]);
                  setSlotsFor('');
                  setFormData(old => ({ ...old, selectedPackage: null, selectedStaff: '' }));
                }}
              />
            )}
            {currentStep === 4 && (
              <ConfirmStep
                provider={provider}
                formData={formData}
                totalPrice={totalPrice}
                onChange={setFormData}
                onEdit={setCurrentStep}
              />
            )}
            {currentStep === 5 && (
              <PaymentStep
                totalPrice={totalPrice}
                loading={loading}
              />
            )}
          </motion.div>
        </AnimatePresence>

        {currentStep === 5 && (!auth?.isAuth || (initialOwner.current && initialOwner.current !== ownerId)) && <p role="alert">Sign in again before submitting your booking. Your entered details remain on this screen while it is open.</p>}
        {errorMessage && (
          <div role="alert" className="mt-6 rounded-xl border px-4 py-3 text-sm" style={{ borderColor: '#FECACA', backgroundColor: '#FEF2F2', color: '#991B1B' }}>
            {errorMessage}
          </div>
        )}

        {/* Footer */}
        <div className="flex justify-between mt-8 pt-6 border-t" style={{ borderColor: KAYARD_COLORS.warmBeige }}>
          <button
            onClick={handleBack}
            // Once the server has created the booking its details are fixed: a payment retry pays that
            // booking, so letting the customer edit earlier steps would show details that are not what is paid for.
            disabled={currentStep === 0 || loading || Boolean(createdBooking.current)}
            className="px-6 py-3 rounded-lg font-medium disabled:opacity-50 flex items-center gap-2"
            style={{
              backgroundColor: KAYARD_COLORS.white,
              color: KAYARD_COLORS.lightNavy
            }}
          >
            <ArrowLeft size={16} />
            Back
          </button>

          {currentStep < STEPS.length - 1 ? (
            <button
              onClick={handleNext}
              disabled={!canProceed()}
              className="px-6 py-3 rounded-lg font-medium disabled:opacity-50 flex items-center gap-2"
              style={{
                backgroundColor: canProceed() ? KAYARD_COLORS.emerald : KAYARD_COLORS.softBlue,
                color: KAYARD_COLORS.white
              }}
            >
              {currentStep === 4 ? 'Submit inspection request' : 'Continue'}
              <ArrowRight size={16} />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={!canProceed()}
              className="px-6 py-3 rounded-lg font-medium disabled:opacity-50 flex items-center gap-2"
              style={{
                backgroundColor: KAYARD_COLORS.emerald,
                color: KAYARD_COLORS.white
              }}
            >
              {loading ? 'Waiting for M-Pesa…' : createdBooking.current ? 'Retry payment' : `Pay KES ${totalPrice.toLocaleString()}`}
            </button>
          )}
        </div>
      </main>
    </div>
  );
}

// Step Components
function VehicleStep({ formData, onChange }: any) {
  const id = useId();
  const [makes, setMakes] = useState<string[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [modelMake, setModelMake] = useState('');
  const [makeError, setMakeError] = useState(false);
  const [modelError, setModelError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const errors = vehicleErrors(formData);
  useEffect(() => {
    let active = true;
    setMakeError(false);
    automotiveApi.getVehicleMakes().then(data => { if (active) setMakes(data); })
      .catch(() => { if (active) setMakeError(true); });
    return () => { active = false; };
  }, [retry]);
  useEffect(() => {
    let active = true;
    setModels([]); setModelMake(''); setModelError(false);
    const make = formData.vehicleMake.trim();
    if (!make) return;
    const timer = setTimeout(() => {
      getSearchFacets({ brand: make }).then(data => {
        if (active) { setModels((data.models || []).map(x => x.value)); setModelMake(make); }
      }).catch(() => { if (active) setModelError(true); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [formData.vehicleMake, retry]);
  const fields = [
    { key: 'vehicleMake', label: 'Make', max: 80, options: makes, placeholder: 'Select or enter make' },
    { key: 'vehicleModel', label: 'Model', max: 120, options: modelMake === formData.vehicleMake.trim() ? models : [], placeholder: 'Select or enter model' },
    { key: 'vehicleYear', label: 'Manufacturing year', max: 4, placeholder: 'YYYY' },
    { key: 'vehicleRegistration', label: 'Registration number', max: 40, placeholder: 'Enter registration' },
  ];
  return <section className="as-vehicle-selection rounded-xl p-6">
    <h2 className="text-xl font-bold">Select vehicle</h2>
    <p className="as-vehicle-hint">Enter the vehicle details for inspection. All four fields are required. Next: Inspection location.</p>
    <div className="as-vehicle-grid">
      <div className="as-vehicle-fields">
        {fields.map(field => <div key={field.key}>
          <label htmlFor={`${id}-${field.key}`}>{field.label} *</label>
          <input id={`${id}-${field.key}`} required maxLength={field.max}
            inputMode={field.key === 'vehicleYear' ? 'numeric' : 'text'}
            value={field.key === 'vehicleYear' ? formData.vehicleYear || '' : formData[field.key]}
            placeholder={field.placeholder} list={field.options ? `${id}-${field.key}-options` : undefined}
            disabled={field.key === 'vehicleModel' && !formData.vehicleMake.trim()}
            aria-invalid={Boolean(touched[field.key] && errors[field.key])}
            aria-describedby={touched[field.key] && errors[field.key] ? `${id}-${field.key}-error` : undefined}
            onBlur={() => setTouched(prev => ({ ...prev, [field.key]: true }))}
            onChange={event => {
              const value = event.target.value;
              onChange({ ...formData, [field.key]: field.key === 'vehicleYear' ? (/^\d{1,4}$/.test(value) ? Number(value) : 0) : value,
                ...(field.key === 'vehicleMake' ? { vehicleModel: '' } : {}) });
            }} />
          {field.options && <datalist id={`${id}-${field.key}-options`}>{field.options.map(value => <option key={value} value={value}/>)}</datalist>}
          {touched[field.key] && errors[field.key] && <p id={`${id}-${field.key}-error`} className="as-vehicle-error">{errors[field.key]}</p>}
        </div>)}
        <p className="as-vehicle-hint">Catalogue suggestions come from marketplace listings. You can enter an unlisted make or model manually.</p>
        {(makeError || modelError) && <div role="status">Vehicle suggestions unavailable. Manual entry is available. <button type="button" onClick={() => setRetry(n => n + 1)}>Retry suggestions</button></div>}
        <FormInput label="VIN (optional)" value={formData.vehicleVin} onChange={v => onChange({ ...formData, vehicleVin: v })} />
      </div>
      <aside className="as-inspection-provider as-vehicle-summary" aria-label="Vehicle summary">
        <Car size={40} aria-hidden="true"/><h3>Vehicle summary</h3>
        <dl>{fields.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{field.key === 'vehicleRegistration' ? normalizeRegistration(formData[field.key]) || 'Not entered' : formData[field.key] || 'Not entered'}</dd></div>)}</dl>
        <p>Review your details before continuing. No matching vehicle photo has been selected.</p>
      </aside>
    </div>
  </section>;
}

function PackageStep({ provider, formData, onChange, onProviderChange }: { provider: InspectionProvider; formData: any; onChange: (value: any) => void; onProviderChange: (provider: InspectionProvider) => void }) {
  const [results, setResults] = useState<InspectionProvider[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);
  const [profile, setProfile] = useState<InspectionProvider | null>(null);
  const alive = useRef(true);
  const operation = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = async (task: () => Promise<void>) => {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError('');
    try { await task(); } catch { if (alive.current) setError('Unable to verify provider information or availability. Please retry.'); }
    finally { operation.current = false; if (alive.current) setBusy(false); }
  };
  const search = () => run(async () => {
    const response = await inspectionApi.searchProviders({ county: formData.county, inspectionType: 'pre_purchase', category: 'pre_purchase_inspection', verifiedOnly: true, mobileOnly: formData.isMobile || undefined, workshopOnly: !formData.isMobile || undefined, limit: 50 });
    if (alive.current) { setResults(response.items); setSearched(true); setProfile(null); }
  });
  const select = (id: string) => run(async () => {
    const candidate = await inspectionApi.getProviderProfile(id);
    if (candidate.verification.status !== 'verified' || candidate.availability?.acceptingAssignments !== true || !candidate.packages?.some(p => p.type === 'pre_purchase') || (formData.isMobile ? !candidate.operatingModel.offersMobile : !candidate.operatingModel.hasWorkshop) || candidate.location.county.toLowerCase() !== formData.county.trim().toLowerCase()) {
      if (alive.current) setError('This provider cannot be verified for the requested service and county.'); return;
    }
    const response = await inspectionApi.getAvailableSlots(id, formData.selectedDate);
    if (!response.slots.some(slot => slot.time === formData.selectedTime && slot.available && !slot.isPast && isFutureSlot(formData.selectedDate, slot.time))) {
      if (alive.current) setError('This provider cannot accommodate the selected time. Choose another provider or return to scheduling.'); return;
    }
    if (alive.current) { onProviderChange(candidate); setProfile(null); }
  });
  return (
    <div className="rounded-xl p-6" style={{ backgroundColor: KAYARD_COLORS.white }}>
      <h2 className="text-xl font-bold mb-6" style={{ color: KAYARD_COLORS.lightNavy }}>
        Choose an independent inspector and package
      </h2>

      <div className="as-inspection-provider mb-4"><strong>{provider.companyName}</strong><p>{provider.location.town}, {provider.location.county}</p><p>{provider.verification.status === 'verified' ? 'Identity and evidence reviewed' : 'Verification not confirmed'}. Independent provider; workmanship is not guaranteed by KAYARD.</p></div>
      <div className="as-inspection-provider mb-4">
        <p>{formData.vehicleMake} {formData.vehicleModel} · {formData.county}, {formData.town}</p>
        <p>{formData.selectedDate} · {formData.selectedTime} EAT (not reserved)</p>
        <button type="button" disabled={busy} onClick={search}>Find other inspectors</button>
        {busy && <p role="status">Checking provider information…</p>}
        {error && <p role="alert">{error}</p>}
        {searched && <><label htmlFor="as05-search">Filter returned inspectors by name or town</label><input id="as05-search" value={query} onChange={e => setQuery(e.target.value)} />
        <p>Showing up to 50 directory results. Appointment compatibility is checked on selection.</p>
        {results.filter(p => `${p.companyName} ${p.location.town}`.toLowerCase().includes(query.toLowerCase())).map(p => <article className="as-inspection-provider mb-2" key={p.id}>
          <strong>{p.companyName}</strong><p>{p.location.town}, {p.location.county}</p>
          <p>{p.stats.totalReviews > 0 && p.stats.averageRating != null ? `${p.stats.averageRating} / 5 (${p.stats.totalReviews} reviews)` : 'No reviews yet'}</p>
          <button type="button" disabled={busy} onClick={() => run(async () => { const value = await inspectionApi.getProviderProfile(p.id); if (alive.current) setProfile(value); })}>View profile</button>{' '}
          <button type="button" disabled={busy} onClick={() => select(p.id)}>Check schedule and select</button>
        </article>)}
        {!results.some(p => `${p.companyName} ${p.location.town}`.toLowerCase().includes(query.toLowerCase())) && <p>No matching inspectors in these results.</p>}</>}
        {profile && <article className="as-inspection-provider"><strong>{profile.companyName}</strong><p>{profile.description}</p><p>{profile.location.town}, {profile.location.county}</p><p>{profile.verification.status === 'verified' ? 'Identity and evidence reviewed' : 'Verification not confirmed'}</p><button type="button" onClick={() => setProfile(null)}>Close profile</button></article>}
      </div>
      <div className="space-y-4">
        {!provider.packages?.length && <p>No inspection packages are available from this provider.</p>}
        {provider.packages?.map((pkg) => (
          <button type="button" aria-pressed={formData.selectedPackage?.id === pkg.id}
            key={pkg.id}
            onClick={() => onChange({ ...formData, selectedPackage: pkg })}
            className={`w-full text-left p-4 rounded-lg border-2 cursor-pointer transition-all ${
              formData.selectedPackage?.id === pkg.id
                ? 'border-[#13B8A6]'
                : 'border-transparent'
            }`}
            style={{ backgroundColor: KAYARD_COLORS.warmBeige }}
          >
            <div className="flex justify-between items-start">
              <div>
                <h3 className="font-semibold" style={{ color: KAYARD_COLORS.lightNavy }}>
                  {pkg.name}
                </h3>
                <p className="text-sm mt-1" style={{ color: KAYARD_COLORS.softBlue }}>
                  {pkg.description}
                </p>
                <div className="flex gap-2 mt-2">
                  <span className="text-xs px-2 py-1 rounded" style={{ backgroundColor: KAYARD_COLORS.white }}>
                    {pkg.inspectionPoints} points
                  </span>
                  <span className="text-xs px-2 py-1 rounded" style={{ backgroundColor: KAYARD_COLORS.white }}>
                    {pkg.duration} min
                  </span>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xl font-bold" style={{ color: KAYARD_COLORS.emerald }}>
                  {pkg.price == null || !Number.isFinite(pkg.price) ? 'Price unavailable' : `${pkg.currency || 'KES'} ${pkg.price.toLocaleString()}`}
                </p>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function ScheduleStep({ providerId, availableSlots, loading, slotError, onRetry, formData, onChange }: any) {
  const today = kenyaDate();
  const [month, setMonth] = useState((formData.selectedDate || today).slice(0, 7));
  const [days, setDays] = useState<Record<string, boolean | null>>({});
  const [calendarRetry, setCalendarRetry] = useState(0);
  const [calendarLoading, setCalendarLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setDays({}); setCalendarLoading(true);
    const dates = monthDates(month).filter(date => date >= today);
    // Bound parallel requests; unknown dates remain disabled on API failure.
    (async () => {
      for (let i = 0; i < dates.length && active; i += 4) {
        const batch = await Promise.all(dates.slice(i, i + 4).map(async date => {
          try {
            const result = await inspectionApi.getAvailableSlots(providerId, date, undefined, formData.selectedPackage?.id);
            return [date, result.slots.some(slot => slot.available && !slot.isPast && isFutureSlot(date, slot.time))] as const;
          } catch { return [date, null] as const; }
        }));
        if (active) setDays(old => ({ ...old, ...Object.fromEntries(batch) }));
      }
      if (active) setCalendarLoading(false);
    })();
    return () => { active = false; };
  }, [month, providerId, today, calendarRetry, formData.selectedPackage?.id]);
  const dates = monthDates(month);
  const offset = (new Date(`${month}-01T12:00:00Z`).getUTCDay() + 6) % 7;
  return <section className="as-schedule rounded-xl p-6">
    <h2 className="text-xl font-bold">Choose date and time</h2>
    <p className="as-vehicle-hint">{formData.vehicleMake} {formData.vehicleModel} · {formData.county}, {formData.town} · East Africa Time (UTC+3)</p>
    <div className="as-schedule-grid">
      <div>
        <div className="as-calendar-heading">
          <button type="button" aria-label="Previous month" disabled={loading || month <= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
          <strong>{new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-KE', {month:'long',year:'numeric',timeZone:'Africa/Nairobi'})}</strong>
          <button type="button" aria-label="Next month" disabled={loading} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
        </div>
        <div className="as-calendar-grid">
          {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => <span key={day}>{day}</span>)}
          {Array.from({length:offset},(_,i)=><span key={`blank-${i}`} />)}
          {dates.map(date => <button type="button" key={date} disabled={loading || date < today || days[date] !== true} aria-label={`${date}: ${date < today ? 'past' : days[date] === true ? 'available' : days[date] === false ? 'unavailable' : 'availability unknown'}`} aria-pressed={formData.selectedDate === date} onClick={() => onChange({...formData,selectedDate:date,selectedTime:''})}>{Number(date.slice(-2))}</button>)}
        </div>
        {calendarLoading && <p role="status">Checking available dates…</p>}
        {!calendarLoading && !Object.values(days).includes(true) && <p>No confirmed available dates this month.</p>}
        {Object.values(days).includes(null) && <p role="alert">Some dates could not be checked.</p>}
        <button type="button" disabled={loading || calendarLoading} onClick={() => setCalendarRetry(n=>n+1)}>Refresh calendar</button>
      </div>
      <div>
        <h3 className="font-bold">Available start times</h3>
        {!formData.selectedPackage && <p className="as-vehicle-hint">Before package selection, times are checked against the longest configured active package.</p>}
        {!formData.selectedDate ? <p>Choose an available date.</p> : loading ? <p role="status">Checking times…</p> : slotError ? <p role="alert">Availability could not be checked. <button type="button" onClick={onRetry}>Retry</button></p> : <div className="as-slot-grid">
          {!availableSlots.some((slot: TimeSlot)=>slot.available && !slot.isPast && isFutureSlot(formData.selectedDate,slot.time)) && <p>No available times. Choose another date.</p>}
          {availableSlots.map((slot: TimeSlot)=><button type="button" key={slot.time} disabled={!slot.available || slot.isPast || !isFutureSlot(formData.selectedDate,slot.time)} aria-pressed={formData.selectedTime===slot.time} onClick={()=>onChange({...formData,selectedTime:slot.time})}>{slot.time}{!slot.available ? ' · Unavailable' : ''}</button>)}
          <button type="button" onClick={onRetry}>Refresh times</button>
        </div>}
      </div>
    </div>
    <div className="as-inspection-provider" role="status">Selected: {formData.selectedDate || 'No date'} · {formData.selectedTime || 'No time'} (EAT). Availability is checked again before continuing; this is not a reservation.</div>
  </section>;
}

function LocationStep({ provider, formData, onChange }: any) {
  const updateCoordinate = (key: 'latitude' | 'longitude', raw: string) => {
    onChange({ ...formData, [key]: raw.trim() ? Number(raw) : undefined });
  };
  return (
    <div className="rounded-xl p-6" style={{ backgroundColor: KAYARD_COLORS.white }}>
      <h2 className="text-xl font-bold mb-6" style={{ color: KAYARD_COLORS.lightNavy }}>
        Inspection Location
      </h2>

      {/* Mobile Toggle */}
      <div className="mb-6">
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={formData.isMobile}
            disabled={!provider.operatingModel.offersMobile || !provider.operatingModel.hasWorkshop}
            onChange={(e) => onChange({ ...formData, isMobile: e.target.checked })}
            className="w-5 h-5 rounded accent-[#13B8A6]"
          />
          <span style={{ color: KAYARD_COLORS.lightNavy }}>
            Mobile inspection (inspector comes to you)
          </span>
        </label>
        {provider.operatingModel.offersMobile && provider.operatingModel.mobileFee > 0 && (
          <p className="text-sm mt-1 ml-8" style={{ color: KAYARD_COLORS.softBlue }}>
            Additional fee: KES {provider.operatingModel.mobileFee.toLocaleString()}
          </p>
        )}
      </div>

      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <FormInput
            label="County"
            value={formData.county}
            onChange={(v) => onChange({ ...formData, county: v })}
          />
          <FormInput
            label="Town"
            value={formData.town}
            onChange={(v) => onChange({ ...formData, town: v })}
          />
        </div>
        <FormInput
          label="Detailed Address *"
          value={formData.inspectionAddress}
          onChange={(v) => onChange({ ...formData, inspectionAddress: v })}
          placeholder="Landmark, street name, etc."
        />

        {formData.isMobile && (
          <section className="space-y-2">
            <h3 className="font-medium">Vehicle location coordinates</h3>
            <p className="text-sm">Enter the coordinates of the vehicle, not your location unless you are with the vehicle. The provider's configured service radius is checked on the server. Coordinates are not displayed publicly.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1 text-sm">Latitude *
                <input className="w-full rounded-lg border p-2" type="number" step="any" min="-90" max="90" value={formData.latitude ?? ''} onChange={event => updateCoordinate('latitude', event.target.value)} />
              </label>
              <label className="space-y-1 text-sm">Longitude *
                <input className="w-full rounded-lg border p-2" type="number" step="any" min="-180" max="180" value={formData.longitude ?? ''} onChange={event => updateCoordinate('longitude', event.target.value)} />
              </label>
            </div>
          </section>
        )}
        {!formData.isMobile && provider.location.address && (
          <button type="button" className="text-sm font-semibold underline" onClick={() => onChange({ ...formData, county: provider.location.county, town: provider.location.town, inspectionAddress: provider.location.address, latitude: undefined, longitude: undefined })}>Use provider's published workshop address</button>
        )}
        {/* Seller Info */}
        <div className="pt-4 border-t" style={{ borderColor: KAYARD_COLORS.warmBeige }}>
          <h3 className="font-medium mb-3" style={{ color: KAYARD_COLORS.lightNavy }}>
            Seller Information (Optional)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormInput
              label="Seller Name"
              value={formData.sellerName}
              onChange={(v) => onChange({ ...formData, sellerName: v })}
            />
            <FormInput
              label="Seller Phone"
              value={formData.sellerPhone}
              onChange={(v) => onChange({ ...formData, sellerPhone: v })}
            />
          </div>
          <label className="flex items-center gap-3 mt-2 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.sellerIsDealer}
              onChange={(e) => onChange({ ...formData, sellerIsDealer: e.target.checked })}
              className="w-4 h-4 rounded accent-[#13B8A6]"
            />
            <span style={{ color: KAYARD_COLORS.softBlue }}>
              Seller is a dealer
            </span>
          </label>
        </div>
      </div>
    </div>
  );
}

const AS06_BLOCKER = "Submission is temporarily unavailable: service coverage, appointment overlap protection and safe retry handling must be verified. Your selections remain editable while this page is open.";

function ConfirmStep({ provider, formData, totalPrice, onChange, onEdit }: any) {
  return (
    <div className="rounded-xl p-6" style={{ backgroundColor: KAYARD_COLORS.white }}>
      <h2 className="text-xl font-bold mb-6" style={{ color: KAYARD_COLORS.lightNavy }}>
        Review and submit inspection request
      </h2>

      <div className="as-review-grid mb-6">
        {[
          { title: 'Vehicle', step: 0, rows: [['Make', formData.vehicleMake], ['Model', formData.vehicleModel], ['Year', String(formData.vehicleYear || '')], ['Registration', formData.vehicleRegistration], ['VIN', formData.vehicleVin]] },
          { title: 'Inspection location', step: 1, rows: [['County', formData.county], ['Town', formData.town], ['Address', formData.inspectionAddress], ['Service', formData.isMobile ? 'Mobile inspection' : 'Workshop inspection']] },
          { title: 'Appointment', step: 2, rows: [['Date', formData.selectedDate], ['Time (Africa/Nairobi)', formData.selectedTime], ['Status', 'Selected — not reserved']] },
          { title: 'Independent inspector', step: 3, rows: [['Provider', provider.companyName], ['Verification', provider.verification.status === 'verified' ? 'Identity and evidence reviewed' : 'Not confirmed'], ['Package', formData.selectedPackage?.name], ['Duration (minutes)', formData.selectedPackage?.duration?.toString()]] },
        ].map(section => <section className="as-review-section" key={section.title}>
          <div className="as-review-heading"><h3>{section.title}</h3><button type="button" onClick={() => onEdit(section.step)}>Edit {section.title.toLowerCase()}</button></div>
          {section.rows.map(([label, value]) => <SummaryItem key={label} label={label} value={value || 'Not provided'} />)}
        </section>)}
      </div>
      <p role="alert" className="as-inspection-provider mb-4">{AS06_BLOCKER}</p>

      {/* Customer Info */}
      <div className="pt-4 border-t" style={{ borderColor: KAYARD_COLORS.warmBeige }}>
        <h3 className="font-medium mb-3" style={{ color: KAYARD_COLORS.lightNavy }}>
          Your Details
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormInput
            label="Full Name *"
            value={formData.customerName}
            onChange={(v) => onChange({ ...formData, customerName: v })}
          />
          <FormInput
            label="Email *"
            type="email"
            value={formData.customerEmail}
            onChange={(v) => onChange({ ...formData, customerEmail: v })}
          />
          <FormInput
            label="Phone *"
            value={formData.customerPhone}
            onChange={(v) => onChange({ ...formData, customerPhone: v })}
          />
        </div>

        <div className="mt-4">
          <label className="block text-sm font-medium mb-2" style={{ color: KAYARD_COLORS.lightNavy }}>
            Additional Notes
          </label>
          <textarea
            value={formData.notes}
            onChange={(e) => onChange({ ...formData, notes: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border outline-none focus:border-[#13B8A6]"
            style={{ borderColor: KAYARD_COLORS.softBlue }}
            rows={3}
          />
        </div>
      </div>

      <p className="as-inspection-provider mt-4 text-sm">The independent provider performs the inspection. KAYARD facilitates the booking; verification is not a guarantee of workmanship.</p>
      {/* Total */}
      <div className="mt-6 pt-4 border-t" style={{ borderColor: KAYARD_COLORS.warmBeige }}>
        <div className="flex justify-between items-center">
          <span className="text-lg font-medium" style={{ color: KAYARD_COLORS.lightNavy }}>
            Total
          </span>
          <span
            className="text-2xl font-bold"
            style={{ color: KAYARD_COLORS.emerald }}
          >
            {formData.selectedPackage?.price != null && Number.isFinite(totalPrice) ? `${formData.selectedPackage.currency || 'KES'} ${totalPrice.toLocaleString()}` : 'Price unavailable'}
          </span>
        </div>
      </div>
    </div>
  );
}

function PaymentStep({ totalPrice, loading }: { totalPrice: number; loading: boolean }) {
  return (
    <div className="rounded-xl p-6" style={{ backgroundColor: KAYARD_COLORS.white }}>
      <h2 className="text-xl font-bold mb-6" style={{ color: KAYARD_COLORS.lightNavy }}>
        Payment
      </h2>

      <div className="text-center py-8">
        <p className="mb-4" style={{ color: KAYARD_COLORS.softBlue }}>
          Total Amount to Pay
        </p>
        <p
          className="text-4xl font-bold mb-8"
          style={{ color: KAYARD_COLORS.emerald }}
        >
          KES {totalPrice.toLocaleString()}
        </p>

        <p style={{ color: KAYARD_COLORS.softBlue }}>
          A secure M-PESA payment prompt will be sent to the customer's phone number.
          <br />
          The booking is not marked paid until the verified provider callback settles it.
        </p>
      </div>

    </div>
  );
}

// Helper Components
function FormInput({
  label,
  value,
  onChange,
  placeholder = '',
  type = 'text'
}: {
  label: string;
  value: any;
  onChange: (v: any) => void;
  placeholder?: string;
  type?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium mb-1" style={{ color: KAYARD_COLORS.lightNavy }}>
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 rounded-lg border outline-none focus:border-[#13B8A6]"
        style={{ borderColor: KAYARD_COLORS.softBlue }}
      />
    </div>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span style={{ color: KAYARD_COLORS.softBlue }}>{label}</span>
      <span className="font-medium" style={{ color: KAYARD_COLORS.lightNavy }}>{value}</span>
    </div>
  );
}
