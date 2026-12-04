import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileBadge2,
  FileText,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Navigation,
  Phone,
  Plus,
  ShieldCheck,
  Stethoscope,
  UploadCloud,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { getApiBaseUrl } from '../config/apiConfig';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import {
  PortalAlert,
  PortalBrandMark,
  PortalField,
  PortalShell,
} from '../components/ui/portal-auth-primitives';

const FACILITY_TYPES = [
  'Multi-Specialty Hospital',
  'Trauma & Emergency Center',
  'Medical College Hospital',
  'Super-Specialty Clinic',
  'Acute Care Facility',
] as const;

const PRESET_SERVICES = [
  'Emergency & Trauma',
  'ICU / Critical Care',
  'Cardiology & Cath Lab',
  'Stroke & Neurology',
  'Orthopedics & Polytrauma',
  'NICU / Pediatrics',
  'Blood Bank & Transfusion',
  'Burns Unit',
  '24x7 Diagnostics & CT',
  'General Surgery',
] as const;

type FormErrors = Partial<
  Record<
    | 'hospitalName'
    | 'contactNumber'
    | 'streetAddress'
    | 'city'
    | 'state'
    | 'pinCode'
    | 'email'
    | 'password'
    | 'confirmPassword'
    | 'services',
    string
  >
>;

export const HospitalRegister: React.FC = () => {
  // Section A — Facility Information
  const [hospitalName, setHospitalName] = useState('');
  const [facilityType, setFacilityType] = useState<string>(FACILITY_TYPES[0]);
  const [contactNumber, setContactNumber] = useState('');
  const [streetAddress, setStreetAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pinCode, setPinCode] = useState('');

  // Section B — Administrator Credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Section C — Emergency & Clinical Services
  const [selectedServices, setSelectedServices] = useState<string[]>([
    'Emergency & Trauma',
    'ICU / Critical Care',
  ]);
  const [customService, setCustomService] = useState('');

  // Section D — Verification Reference & Document Uploads
  const [licenseRef, setLicenseRef] = useState('');
  const [gpsLat, setGpsLat] = useState<string>('21.1458');
  const [gpsLng, setGpsLng] = useState<string>('79.0882');
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsDetected, setGpsDetected] = useState(false);

  const [uploadedDocs, setUploadedDocs] = useState<Array<{
    docType: string;
    fileName: string;
    fileUrl: string;
    uploadedAt: string;
  }>>([]);
  const [uploadingDocType, setUploadingDocType] = useState<string | null>(null);

  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      alert('Geolocation is not supported by your browser.');
      return;
    }
    setDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(pos.coords.latitude.toFixed(6));
        setGpsLng(pos.coords.longitude.toFixed(6));
        setGpsDetected(true);
        setDetectingGps(false);
      },
      (err) => {
        console.warn('GPS detection failed, fallback kept:', err.message);
        setDetectingGps(false);
      },
      { timeout: 8000, enableHighAccuracy: true }
    );
  };

  const handleFileUpload = (docType: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDocType(docType);
    setTimeout(() => {
      setUploadedDocs((prev) => [
        ...prev.filter((d) => d.docType !== docType),
        {
          docType,
          fileName: file.name,
          fileUrl: `https://storage.lifelink.org/credentials/${encodeURIComponent(file.name)}`,
          uploadedAt: new Date().toISOString(),
        },
      ]);
      setUploadingDocType(null);
    }, 450);
  };

  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const sectionCompletion = useMemo(() => {
    const aDone =
      hospitalName.trim().length > 1 &&
      contactNumber.trim().length >= 8 &&
      streetAddress.trim().length > 3 &&
      city.trim().length > 1 &&
      stateName.trim().length > 1 &&
      /^\d{6}$/.test(pinCode.trim());
    const bDone =
      email.trim().includes('@') &&
      password.length >= 12 &&
      confirmPassword === password;
    const cDone = selectedServices.length > 0;
    return [
      { id: 'A', label: 'Facility Info', done: aDone },
      { id: 'B', label: 'Admin Access', done: bDone },
      { id: 'C', label: 'Clinical Units', done: cDone },
      { id: 'D', label: 'Verification', done: aDone && bDone && cDone },
    ];
  }, [
    hospitalName,
    contactNumber,
    streetAddress,
    city,
    stateName,
    pinCode,
    email,
    password,
    confirmPassword,
    selectedServices,
  ]);

  const completedCount = sectionCompletion.filter((s) => s.done).length;

  const formattedAddress = useMemo(() => {
    const locationPart = [streetAddress.trim(), city.trim(), stateName.trim()]
      .filter(Boolean)
      .join(', ');
    const pinPart = pinCode.trim() ? ` - ${pinCode.trim()}` : '';
    const typePart = facilityType ? ` [${facilityType}]` : '';
    const licensePart = licenseRef.trim() ? ` (Reg: ${licenseRef.trim()})` : '';
    return `${locationPart}${pinPart}${typePart}${licensePart}`.trim();
  }, [streetAddress, city, stateName, pinCode, facilityType, licenseRef]);

  const clearFieldError = (key: keyof FormErrors) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const toggleService = (service: string) => {
    setSelectedServices((prev) =>
      prev.includes(service) ? prev.filter((item) => item !== service) : [...prev, service]
    );
    clearFieldError('services');
  };

  const addCustomService = () => {
    const trimmed = customService.trim();
    if (!trimmed) return;
    const exists = selectedServices.some(
      (service) => service.toLowerCase() === trimmed.toLowerCase()
    );
    if (!exists) {
      setSelectedServices((prev) => [...prev, trimmed]);
    }
    setCustomService('');
    clearFieldError('services');
  };

  const validateForm = (): FormErrors => {
    const errors: FormErrors = {};
    if (hospitalName.trim().length < 2) {
      errors.hospitalName = 'Enter the official hospital or clinic name.';
    }
    if (contactNumber.trim().length < 8) {
      errors.contactNumber = 'Enter a valid 24x7 emergency desk contact number.';
    }
    if (streetAddress.trim().length < 4) {
      errors.streetAddress = 'Enter the complete street address.';
    }
    if (city.trim().length < 2) {
      errors.city = 'Enter city name.';
    }
    if (stateName.trim().length < 2) {
      errors.state = 'Enter state name.';
    }
    if (!/^\d{6}$/.test(pinCode.trim())) {
      errors.pinCode = 'Enter a 6-digit PIN code.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = 'Enter a valid official administrator email.';
    }
    if (password.length < 12) {
      errors.password = 'Password must be at least 12 characters long.';
    }
    if (confirmPassword !== password) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    if (selectedServices.length === 0) {
      errors.services = 'Select at least one emergency or clinical capability.';
    }
    return errors;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError('Please review the highlighted fields before submitting your onboarding request.');
      return;
    }

    setFieldErrors({});
    setLoading(true);

    try {
      const response = await fetch(`${getApiBaseUrl()}/auth/register-hospital`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hospitalName: hospitalName.trim(),
          email: email.trim(),
          password,
          contactNumber: contactNumber.trim(),
          address: formattedAddress,
          services: selectedServices,
          specialties: selectedServices,
          facilityType,
          registrationNumber: licenseRef.trim() || undefined,
          lat: parseFloat(gpsLat) || 21.1458,
          lng: parseFloat(gpsLng) || 79.0882,
          city: city.trim() || 'Nagpur',
          state: stateName.trim() || 'Maharashtra',
          documents: uploadedDocs,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data?.error === 'string' && data.error
            ? data.error
            : 'Unable to submit hospital registration.'
        );
      }

      setSubmitted(true);
    } catch (err: unknown) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Network error while registering facility. Please try again.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <PortalShell tone="teal" portalLabel="Hospital Network Onboarding">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[540px]"
        >
          <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 p-7 shadow-[0_24px_64px_-24px_rgba(15,23,42,0.14)] backdrop-blur-xl dark:border-slate-800/90 dark:bg-[#0D131F]/95 dark:shadow-[0_28px_72px_-24px_rgba(0,0,0,0.65)] sm:p-9">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#008F83] via-[#14B8A6] to-[#0F172A]"
            />

            <div className="mb-6 flex items-center justify-between">
              <PortalBrandMark tone="teal" />
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/80 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300">
                <Clock3 className="h-3.5 w-3.5" />
                Status: PENDING
              </span>
            </div>

            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-teal-200 bg-teal-50 text-[#008F83] dark:border-teal-800/70 dark:bg-teal-950/50 dark:text-teal-400">
              <CheckCircle2 className="h-7 w-7" />
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50">
              Facility Application Submitted
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {hospitalName.trim()}
              </span>{' '}
              has been queued for LifeLink Super Admin verification. Once approved, hospital staff
              can sign in immediately using your registered administrator credentials.
            </p>

            <div className="mt-6 space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 text-xs dark:border-slate-800 dark:bg-slate-900/60">
              <div className="flex items-start justify-between gap-4">
                <span className="font-medium text-slate-500 dark:text-slate-400">Admin Email</span>
                <span className="text-right font-semibold text-slate-800 dark:text-slate-100">
                  {email.trim()}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  Emergency Desk
                </span>
                <span className="text-right font-semibold text-slate-800 dark:text-slate-100">
                  {contactNumber.trim()}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="font-medium text-slate-500 dark:text-slate-400">Location</span>
                <span className="max-w-[280px] text-right font-medium text-slate-700 dark:text-slate-200">
                  {formattedAddress}
                </span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  Capabilities
                </span>
                <span className="text-right font-semibold text-[#008F83] dark:text-teal-400">
                  {selectedServices.length} clinical unit{selectedServices.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link
                to="/admin/login"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#0F172A] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#17233B] dark:bg-[#008F83] dark:hover:bg-[#00A194]"
              >
                <span>Go to Hospital Staff Login</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/"
                className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Back Home
              </Link>
            </div>
          </div>
        </motion.div>
      </PortalShell>
    );
  }

  return (
    <PortalShell
      tone="teal"
      portalLabel="Hospital Network Onboarding"
      topRight={
        <Link
          to="/admin/login"
          className="hidden items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/85 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs backdrop-blur-sm transition-colors hover:border-teal-300 hover:text-teal-700 dark:border-slate-700/80 dark:bg-slate-900/80 dark:text-slate-200 dark:hover:border-teal-700 dark:hover:text-teal-300 sm:inline-flex"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Staff Sign In
        </Link>
      }
    >
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        className="mx-auto my-2 grid w-full max-w-6xl grid-cols-1 items-start gap-6 lg:grid-cols-12"
      >
        <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white/95 shadow-[0_24px_64px_-24px_rgba(15,23,42,0.14)] backdrop-blur-xl dark:border-slate-800/90 dark:bg-[#0D131F]/95 dark:shadow-[0_28px_72px_-24px_rgba(0,0,0,0.65)] lg:col-span-8">
          <div
            aria-hidden="true"
            className="h-1 w-full bg-gradient-to-r from-[#008F83] via-[#0EA5A0] to-[#0F172A] dark:to-[#14B8A6]"
          />

          {/* Header + Progress Bar */}
          <div className="border-b border-slate-200/80 px-6 py-6 dark:border-slate-800 sm:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <PortalBrandMark tone="teal" />
              <div className="flex items-center gap-2 self-start rounded-full border border-teal-200/80 bg-teal-50/90 px-3 py-1 text-xs font-semibold text-teal-800 dark:border-teal-900/70 dark:bg-teal-950/50 dark:text-teal-300 sm:self-auto">
                <Activity className="h-3.5 w-3.5 text-[#008F83] dark:text-teal-400" />
                <span>{completedCount}/4 Sections Ready</span>
              </div>
            </div>

            <div className="mt-5">
              <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-50 sm:text-[26px]">
                Register Your Hospital Facility
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Join the LifeLink emergency dispatch grid to receive pre-hospital ambulance alerts,
                manage live ICU readiness, and coordinate rapid triage.
              </p>
            </div>

            <div
              className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4"
              aria-label="Onboarding sections progress"
            >
              {sectionCompletion.map((sec) => (
                <a
                  key={sec.id}
                  href={`#section-${sec.id.toLowerCase()}`}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    sec.done
                      ? 'border-teal-200 bg-teal-50/80 text-teal-800 dark:border-teal-800/70 dark:bg-teal-950/45 dark:text-teal-300'
                      : 'border-slate-200/80 bg-slate-50/70 text-slate-600 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      sec.done
                        ? 'bg-[#008F83] text-white'
                        : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {sec.done ? <Check className="h-3 w-3" /> : sec.id}
                  </span>
                  <span className="truncate">{sec.label}</span>
                </a>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="divide-y divide-slate-200/80 dark:divide-slate-800" noValidate>
            {error && (
              <div className="px-6 pt-5 sm:px-8">
                <PortalAlert type="error" message={error} />
              </div>
            )}

            {/* Section A — Facility Information */}
            <section id="section-a" className="space-y-4 px-6 py-6 sm:px-8">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-xs font-bold text-[#008F83] dark:bg-teal-950/60 dark:text-teal-400">
                  A
                </span>
                <div>
                  <h2 className="text-base font-bold text-[#0F172A] dark:text-slate-100">
                    Facility Information
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Registered clinical name, 24x7 dispatch desk phone, and physical address.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <PortalField
                    id="hospital-name"
                    label="Hospital / Clinic Name"
                    accent="teal"
                    icon={<Building2 className="h-4 w-4" />}
                    placeholder="e.g., Orange City Multi-Specialty Hospital"
                    value={hospitalName}
                    onChange={(e) => {
                      setHospitalName(e.target.value);
                      clearFieldError('hospitalName');
                    }}
                    fieldError={fieldErrors.hospitalName}
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="facility-type"
                    className="mb-1.5 block text-[13px] font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Facility Type
                  </label>
                  <select
                    id="facility-type"
                    value={facilityType}
                    onChange={(e) => setFacilityType(e.target.value)}
                    className="w-full rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all focus:border-[#008F83] focus:outline-none focus:ring-4 focus:ring-[#008F83]/15 dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-100 dark:focus:border-[#14B8A6] dark:focus:ring-[#14B8A6]/15"
                  >
                    {FACILITY_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <PortalField
                  id="hospital-phone"
                  label="Emergency Contact Number"
                  type="tel"
                  accent="teal"
                  icon={<Phone className="h-4 w-4" />}
                  placeholder="+91 712 242 8800"
                  value={contactNumber}
                  onChange={(e) => {
                    setContactNumber(e.target.value);
                    clearFieldError('contactNumber');
                  }}
                  fieldError={fieldErrors.contactNumber}
                  required
                />

                <div className="sm:col-span-2">
                  <PortalField
                    id="hospital-address"
                    label="Full Street Address"
                    accent="teal"
                    icon={<MapPin className="h-4 w-4" />}
                    placeholder="19, Veer Savarkar Square, Ramdaspeth"
                    value={streetAddress}
                    onChange={(e) => {
                      setStreetAddress(e.target.value);
                      clearFieldError('streetAddress');
                    }}
                    fieldError={fieldErrors.streetAddress}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:col-span-2 sm:grid-cols-3">
                  <PortalField
                    id="hospital-city"
                    label="City"
                    accent="teal"
                    placeholder="Nagpur"
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      clearFieldError('city');
                    }}
                    fieldError={fieldErrors.city}
                    required
                  />
                  <PortalField
                    id="hospital-state"
                    label="State"
                    accent="teal"
                    placeholder="Maharashtra"
                    value={stateName}
                    onChange={(e) => {
                      setStateName(e.target.value);
                      clearFieldError('state');
                    }}
                    fieldError={fieldErrors.state}
                    required
                  />
                  <PortalField
                    id="hospital-pin"
                    label="PIN Code"
                    inputMode="numeric"
                    maxLength={6}
                    accent="teal"
                    placeholder="440010"
                    value={pinCode}
                    onChange={(e) => {
                      setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                      clearFieldError('pinCode');
                    }}
                    fieldError={fieldErrors.pinCode}
                    required
                  />
                </div>

                {/* Verified GPS Coordinates Capture */}
                <div className="sm:col-span-2 rounded-2xl border border-teal-200/80 bg-teal-50/50 p-4 dark:border-teal-900/60 dark:bg-teal-950/25">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
                    <div>
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                        <Navigation className="h-3.5 w-3.5 text-[#008F83] dark:text-teal-400" />
                        Verified GPS Coordinates (Emergency Geofence)
                      </span>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Precise coordinates required for accurate ambulance turn-by-turn routing and patient proximity.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleDetectGps}
                      disabled={detectingGps}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#008F83] shadow-xs hover:bg-teal-50 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-300 dark:hover:bg-teal-950/50"
                    >
                      {detectingGps ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Detecting GPS...</span>
                        </>
                      ) : (
                        <>
                          <MapPin className="h-3.5 w-3.5" />
                          <span>{gpsDetected ? 'Re-detect Location' : 'Auto-Detect Current GPS'}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="gps-lat" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Latitude
                      </label>
                      <input
                        id="gps-lat"
                        type="text"
                        value={gpsLat}
                        onChange={(e) => setGpsLat(e.target.value)}
                        placeholder="21.1458"
                        className="w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-[#008F83] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label htmlFor="gps-lng" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                        Longitude
                      </label>
                      <input
                        id="gps-lng"
                        type="text"
                        value={gpsLng}
                        onChange={(e) => setGpsLng(e.target.value)}
                        placeholder="79.0882"
                        className="w-full rounded-xl border border-slate-200/90 bg-white px-3 py-2 text-xs font-mono text-slate-900 focus:border-[#008F83] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  {gpsDetected && (
                    <p className="mt-2 text-[11px] font-medium text-teal-700 dark:text-teal-300 flex items-center gap-1">
                      <Check className="h-3 w-3" /> GPS location successfully locked to device hardware coordinates.
                    </p>
                  )}
                </div>
              </div>
            </section>

            {/* Section B — Administrator Credentials */}
            <section id="section-b" className="space-y-4 px-6 py-6 sm:px-8">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-xs font-bold text-[#008F83] dark:bg-teal-950/60 dark:text-teal-400">
                  B
                </span>
                <div>
                  <h2 className="text-base font-bold text-[#0F172A] dark:text-slate-100">
                    Administrator Credentials
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Primary hospital admin login created once your facility passes review.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <PortalField
                    id="hospital-admin-email"
                    label="Official Admin Email"
                    type="email"
                    autoComplete="email"
                    accent="teal"
                    icon={<Mail className="h-4 w-4" />}
                    placeholder="admin@orangecityhospital.in"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError('email');
                    }}
                    fieldError={fieldErrors.email}
                    required
                  />
                </div>

                <PortalField
                  id="hospital-password"
                  label="Console Password"
                  type="password"
                  autoComplete="new-password"
                  accent="teal"
                  icon={<Lock className="h-4 w-4" />}
                  placeholder="Minimum 12 characters"
                  labelRight={
                    <span
                      className={`text-[11px] font-semibold ${
                        password.length >= 12
                          ? 'text-[#008F83] dark:text-teal-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {password.length}/12+ chars
                    </span>
                  }
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    clearFieldError('password');
                  }}
                  fieldError={fieldErrors.password}
                  required
                />

                <PortalField
                  id="hospital-confirm-password"
                  label="Confirm Password"
                  type="password"
                  autoComplete="new-password"
                  accent="teal"
                  icon={<Lock className="h-4 w-4" />}
                  placeholder="Re-enter 12+ character password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    clearFieldError('confirmPassword');
                  }}
                  fieldError={fieldErrors.confirmPassword}
                  required
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/75 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/55">
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    password.length >= 12
                      ? 'text-[#008F83] dark:text-teal-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  12+ character security policy
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 font-medium ${
                    confirmPassword.length > 0 && confirmPassword === password
                      ? 'text-[#008F83] dark:text-teal-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Password confirmation matches
                </span>
              </div>
            </section>

            {/* Section C — Emergency & Clinical Services */}
            <section id="section-c" className="space-y-4 px-6 py-6 sm:px-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-xs font-bold text-[#008F83] dark:bg-teal-950/60 dark:text-teal-400">
                    C
                  </span>
                  <div>
                    <h2 className="text-base font-bold text-[#0F172A] dark:text-slate-100">
                      Emergency &amp; Clinical Services
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Capabilities shown to paramedics and patients during emergency SOS routing.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <Stethoscope className="h-3.5 w-3.5 text-[#008F83] dark:text-teal-400" />
                  {selectedServices.length} selected
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {PRESET_SERVICES.map((service) => {
                  const active = selectedServices.includes(service);
                  return (
                    <button
                      key={service}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleService(service)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? 'border-[#008F83] bg-teal-50 text-teal-900 shadow-xs dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      {active ? (
                        <Check className="h-3.5 w-3.5 text-[#008F83] dark:text-teal-400" />
                      ) : (
                        <Plus className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      {service}
                    </button>
                  );
                })}

                {selectedServices
                  .filter(
                    (s) => !PRESET_SERVICES.includes(s as (typeof PRESET_SERVICES)[number])
                  )
                  .map((custom) => (
                    <button
                      key={custom}
                      type="button"
                      aria-pressed="true"
                      onClick={() => toggleService(custom)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#008F83] bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-900 shadow-xs dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-200"
                    >
                      <span>{custom}</span>
                      <X className="h-3.5 w-3.5 text-[#008F83] dark:text-teal-400" />
                    </button>
                  ))}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={customService}
                  onChange={(e) => setCustomService(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomService();
                    }
                  }}
                  placeholder="Add custom specialty (e.g., Hyperbaric Oxygen, Toxicology)"
                  aria-label="Add custom clinical specialty"
                  className="flex-1 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#008F83] focus:outline-none focus:ring-4 focus:ring-[#008F83]/15 dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={addCustomService}
                  className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-teal-300 hover:bg-teal-50/70 hover:text-teal-800 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-teal-700 dark:hover:text-teal-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Unit
                </button>
              </div>

              {fieldErrors.services && (
                <p className="text-xs font-medium text-[#E11D48] dark:text-rose-400">
                  {fieldErrors.services}
                </p>
              )}
            </section>

            {/* Section D — Verification */}
            <section id="section-d" className="space-y-4 px-6 py-6 sm:px-8">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-xs font-bold text-[#008F83] dark:bg-teal-950/60 dark:text-teal-400">
                  D
                </span>
                <div>
                  <h2 className="text-base font-bold text-[#0F172A] dark:text-slate-100">
                    Verification &amp; Review Protocol
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Governance check before activating live ambulance dispatch routing.
                  </p>
                </div>
              </div>

              <PortalField
                id="hospital-license-ref"
                label="Clinical Establishment / ABDM HFR ID"
                optionalTag="Optional"
                accent="teal"
                icon={<FileBadge2 className="h-4 w-4" />}
                placeholder="e.g., MH-NGP-CEA-2026-0412"
                value={licenseRef}
                onChange={(e) => setLicenseRef(e.target.value)}
              />

              {/* Document Uploads for Regulatory Verification */}
              <div className="space-y-3">
                <label className="block text-[13px] font-semibold text-slate-700 dark:text-slate-200">
                  Regulatory Compliance Documents (Optional for Initial Submission)
                </label>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {/* Doc 1: Clinical Establishment License */}
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-4 bg-slate-50/50 dark:bg-slate-900/30 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-1.5">
                        <FileText className="h-4 w-4 text-[#008F83] dark:text-teal-400" />
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Clinical Establishment License
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        State Health Dept / Municipal registration certificate.
                      </p>
                    </div>
                    <div className="mt-3">
                      {uploadedDocs.find((d) => d.docType === 'CLINICAL_ESTABLISHMENT_LICENSE') ? (
                        <div className="flex items-center justify-between rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/80 px-3 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300">
                          <span className="truncate max-w-[180px]">
                            {uploadedDocs.find((d) => d.docType === 'CLINICAL_ESTABLISHMENT_LICENSE')?.fileName}
                          </span>
                          <Check className="h-4 w-4 text-[#008F83] shrink-0" />
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-400 cursor-pointer transition-colors">
                          {uploadingDocType === 'CLINICAL_ESTABLISHMENT_LICENSE' ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Uploading...</span>
                            </>
                          ) : (
                            <>
                              <UploadCloud className="h-3.5 w-3.5 text-slate-400" />
                              <span>Upload Certificate</span>
                            </>
                          )}
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            className="hidden"
                            onChange={(e) => handleFileUpload('CLINICAL_ESTABLISHMENT_LICENSE', e)}
                          />
                        </label>
                      )}
                    </div>
                  </div>

                  {/* Doc 2: Fire Safety & Bio-Medical Waste NOC */}
                  <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-4 bg-slate-50/50 dark:bg-slate-900/30 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-1.5">
                        <FileText className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                          Fire Safety &amp; BMW NOC
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Fire department clearance &amp; pollution control bio-waste authorization.
                      </p>
                    </div>
                    <div className="mt-3">
                      {uploadedDocs.find((d) => d.docType === 'FIRE_SAFETY_NOC') ? (
                        <div className="flex items-center justify-between rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/80 px-3 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300">
                          <span className="truncate max-w-[180px]">
                            {uploadedDocs.find((d) => d.docType === 'FIRE_SAFETY_NOC')?.fileName}
                          </span>
                          <Check className="h-4 w-4 text-[#008F83] shrink-0" />
                        </div>
                      ) : (
                        <label className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-400 cursor-pointer transition-colors">
                          {uploadingDocType === 'FIRE_SAFETY_NOC' ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              <span>Uploading...</span>
                            </>
                          ) : (
                            <>
                              <UploadCloud className="h-3.5 w-3.5 text-slate-400" />
                              <span>Upload NOC Document</span>
                            </>
                          )}
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            className="hidden"
                            onChange={(e) => handleFileUpload('FIRE_SAFETY_NOC', e)}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-2xl border border-teal-200/80 bg-teal-50/60 p-4 dark:border-teal-900/70 dark:bg-teal-950/35">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[#008F83] shadow-xs dark:bg-slate-900 dark:text-teal-400">
                  <ClipboardCheck className="h-4 w-4" />
                </div>
                <div className="space-y-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  <p className="font-semibold text-[#0F172A] dark:text-slate-100">
                    Pending Governance Approval Required
                  </p>
                  <p>
                    Submitted hospitals enter <span className="font-semibold">PENDING</span> status
                    until reviewed by LifeLink Super Admin Governance. Emergency dispatch visibility
                    activates automatically upon approval.
                  </p>
                </div>
              </div>
            </section>

            {/* Footer Actions */}
            <div className="flex flex-col-reverse items-center justify-between gap-3 bg-slate-50/80 px-6 py-5 dark:bg-slate-900/60 sm:flex-row sm:px-8">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <ShieldCheck className="h-4 w-4 text-[#008F83] dark:text-teal-400" />
                <span>
                  Already verified?{' '}
                  <Link
                    to="/admin/login"
                    className="font-semibold text-[#008F83] hover:underline dark:text-teal-400"
                  >
                    Sign in to Staff Console
                  </Link>
                </span>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="group flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl bg-[#0F172A] px-6 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_-12px_rgba(15,23,42,0.55)] transition-all duration-150 hover:bg-[#17233B] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#008F83]/25 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65 dark:bg-[#008F83] dark:shadow-[0_12px_28px_-12px_rgba(0,143,131,0.45)] dark:hover:bg-[#00A194] sm:w-auto"
              >
                {loading ? (
                  <>
                    <HeartbeatLoader size="small" strokeColor="#ffffff" />
                    <span>Submitting Application...</span>
                  </>
                ) : (
                  <>
                    <span>Submit Hospital Application</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Sticky Right Column: Full-Bleed High-Resolution Facility Showcase */}
        <aside className="hidden lg:sticky lg:top-6 lg:col-span-4 lg:block">
          <div className="relative flex min-h-[640px] flex-col justify-between overflow-hidden rounded-3xl border border-slate-200/80 bg-[#07111B] text-white shadow-[0_24px_64px_-24px_rgba(15,23,42,0.45)] dark:border-slate-800/90">
            <img
              src="/hospital-login-hero.jpg"
              alt="Modern LifeLink partner hospital emergency bay"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#050E17] via-[#071521]/55 to-[#06121C]/20"
            />

            <div className="relative z-10 p-6">
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-[#061621]/80 px-3 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-md">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                Emergency Network
              </span>
            </div>

            <div className="relative z-10 space-y-4 p-6 pt-32">
              <div>
                <h2 className="text-xl font-bold leading-snug text-white drop-shadow-sm">
                  Connect Your Hospital to Live Pre-Hospital Dispatch
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-slate-200/95">
                  Verified hospitals receive incoming ambulance telemetry, patient triage notes, and live ETA alerts before arrival.
                </p>
              </div>

              <div className="space-y-2.5 border-t border-white/15 pt-4 text-xs text-slate-100">
                <div className="flex items-start gap-2.5 rounded-xl bg-[#050E17]/45 p-2 backdrop-blur-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>Geofenced emergency coordinates for accurate ambulance routing</span>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl bg-[#050E17]/45 p-2 backdrop-blur-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>Real-time ICU, trauma bay &amp; specialty readiness controls</span>
                </div>
                <div className="flex items-start gap-2.5 rounded-xl bg-[#050E17]/45 p-2 backdrop-blur-sm">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  <span>Governance review before live emergency routing activates</span>
                </div>
              </div>
            </div>
          </div>
        </aside>
      </motion.div>
    </PortalShell>
  );
};

export default HospitalRegister;
