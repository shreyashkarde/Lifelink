import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock3,
  FileBadge2,
  FileCheck2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Truck,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import { getApiBaseUrl } from '../config/apiConfig';
import { HeartbeatLoader } from '../components/ui/HeartbeatLoader';
import {
  uploadDriverDocumentWithProgress,
  validateDocumentFile,
} from '../components/driver/driverDocuments';
import {
  PortalAlert,
  PortalBrandMark,
  PortalField,
  PortalShell,
} from '../components/ui/portal-auth-primitives';

const COUNTRY_CODES = [
  { code: '+91', label: 'IN (+91)' },
  { code: '+1', label: 'US/CA (+1)' },
  { code: '+44', label: 'UK (+44)' },
  { code: '+61', label: 'AU (+61)' },
  { code: '+971', label: 'UAE (+971)' },
  { code: '+65', label: 'SG (+65)' },
];

type OrganizationType = 'INDEPENDENT' | 'HOSPITAL' | 'PRIVATE_OPERATOR';

interface OrgDirectoryItem {
  id: string;
  name: string;
  city?: string | null;
}

export const DriverRegister: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [rawPhone, setRawPhone] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [licenseExpiry, setLicenseExpiry] = useState('');
  const [organizationType, setOrganizationType] = useState<OrganizationType>('INDEPENDENT');
  const [organizationId, setOrganizationId] = useState('');
  const [orgDirectory, setOrgDirectory] = useState<{
    hospitals: OrgDirectoryItem[];
    operators: OrgDirectoryItem[];
  }>({ hospitals: [], operators: [] });

  // KYC & Optional Ambulance Docs
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [identityFile, setIdentityFile] = useState<File | null>(null);
  const [vehicleRegNumber, setVehicleRegNumber] = useState('');
  const [vehicleType, setVehicleType] = useState('BASIC_LIFE_SUPPORT');
  const [registrationDocFile, setRegistrationDocFile] = useState<File | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [uploadStep, setUploadStep] = useState<string>('');
  const [error, setError] = useState('');
  const [docUploadWarning, setDocUploadWarning] = useState('');
  const [registeredDriver, setRegisteredDriver] = useState<any>(null);

  useEffect(() => {
    let active = true;
    fetch(`${getApiBaseUrl()}/onboarding/organizations`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setOrgDirectory({
          hospitals: Array.isArray(data.hospitals) ? data.hospitals : [],
          operators: Array.isArray(data.operators) ? data.operators : [],
        });
      })
      .catch(() => {
        // Non-fatal; driver can still register as independent or enter manual org ID
      });
    return () => {
      active = false;
    };
  }, []);

  const handleFileChange = (
    setter: React.Dispatch<React.SetStateAction<File | null>>,
    file: File | null
  ) => {
    setError('');
    if (!file) {
      setter(null);
      return;
    }
    const validationErr = validateDocumentFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    setter(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim() || name.trim().length < 2) {
      setError('Full legal name is required.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('A valid email address is required.');
      return;
    }

    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 7) {
      setError('Please enter a valid mobile number.');
      return;
    }
    const fullPhone = rawPhone.trim().startsWith('+')
      ? rawPhone.trim()
      : `${countryCode}${digits}`;

    if (!licenseNumber.trim() || licenseNumber.trim().length < 5) {
      setError('Please provide a valid driving license number.');
      return;
    }
    if (!licenseExpiry) {
      setError('Driving license expiry date is required.');
      return;
    }
    if (password.length < 12) {
      setError('Password must be at least 12 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password confirmation does not match.');
      return;
    }

    setLoading(true);
    setDocUploadWarning('');
    setUploadStep('Creating responder account...');
    try {
      const res = await fetch(`${getApiBaseUrl()}/auth/onboard/driver`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          phone: fullPhone,
          password,
          confirmPassword,
          licenseNumber: licenseNumber.trim().toUpperCase(),
          licenseExpiry,
          organizationType,
          organizationId: organizationType !== 'INDEPENDENT' && organizationId.trim()
            ? organizationId.trim()
            : undefined,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Driver onboarding submission failed.');
      }

      const uploadedDocs: Record<string, any> = {};
      if (data.token && (licenseFile || identityFile || registrationDocFile || vehicleRegNumber.trim())) {
        try {
          if (licenseFile) {
            setUploadStep('Uploading driving license...');
            const licRes = await uploadDriverDocumentWithProgress(licenseFile, data.token, () => {});
            uploadedDocs.licenseDoc = licRes.fileUrl;
          }
          if (identityFile) {
            setUploadStep('Uploading identity document...');
            const idRes = await uploadDriverDocumentWithProgress(identityFile, data.token, () => {});
            uploadedDocs.identityDoc = idRes.fileUrl;
          }
          if (registrationDocFile) {
            setUploadStep('Uploading vehicle RC document...');
            const rcRes = await uploadDriverDocumentWithProgress(registrationDocFile, data.token, () => {});
            uploadedDocs.registrationDoc = rcRes.fileUrl;
          }
          if (vehicleRegNumber.trim()) {
            uploadedDocs.vehicleDetails = {
              registrationNumber: vehicleRegNumber.trim().toUpperCase(),
              ambulanceType: vehicleType,
            };
          }

          setUploadStep('Attaching verification dossier...');
          await fetch(`${getApiBaseUrl()}/onboarding/driver/documents`, {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${data.token}`,
            },
            body: JSON.stringify(uploadedDocs),
          });
        } catch (uploadErr: any) {
          setDocUploadWarning(
            uploadErr?.message ||
              'Account was created, but one or more documents could not be attached yet. You can upload them in My Profile.'
          );
        }
      }

      if (data.token && data.user) {
        const mergedUser = {
          ...data.user,
          driverProfile: data.driverProfile || data.user.driverProfile,
        };
        login(data.token, mergedUser);
        setRegisteredDriver({ ...mergedUser, uploadedDocs });
      } else {
        setRegisteredDriver({ name: name.trim(), email: email.trim().toLowerCase(), uploadedDocs });
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to submit driver registration. Please review your details.');
    } finally {
      setUploadStep('');
      setLoading(false);
    }
  };

  const topRight = (
    <Link
      to="/login"
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/85 px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur-md transition-colors hover:bg-white hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/12"
    >
      <span>Driver Sign In</span>
    </Link>
  );

  return (
    <PortalShell
      tone="crimson"
      portalLabel="Ambulance Responder & Driver Onboarding"
      topRight={topRight}
    >
      <div className="mx-auto w-full max-w-2xl">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="rounded-3xl border border-slate-200/90 bg-white/95 p-6 shadow-[0_24px_70px_-20px_rgba(15,23,42,0.12)] backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-[#0D111A]/95 dark:shadow-[0_24px_70px_-15px_rgba(0,0,0,0.65)]"
        >
          {/* Header */}
          <div className="mb-6 flex items-start gap-4">
            <PortalBrandMark tone="crimson" />
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/20 bg-rose-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F20D3A]">
                <Truck className="h-3 w-3" /> Responder Onboarding
              </span>
              <h1 className="mt-1.5 text-2xl font-black tracking-tight text-[#0F172A] dark:text-white">
                Ambulance Driver Registration
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Create your verified responder account to access the Driver Console, accept dispatch briefs, and share live GPS telemetry.
              </p>
            </div>
          </div>

          {registeredDriver ? (
            <div className="space-y-5 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 dark:border-emerald-900/50 dark:bg-emerald-950/30">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Driver Account Created &mdash; Pending Verification
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Welcome, <span className="font-semibold">{registeredDriver.name}</span>. Your responder profile has been registered with{' '}
                    <span className="font-semibold text-amber-600 dark:text-amber-400">PENDING_REVIEW</span> state. Dispatch eligibility activates once your driving license is verified.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                <Clock3 className="h-4 w-4 shrink-0" />
                <span>You can sign in anytime using your registered email or mobile number and password.</span>
              </div>

              {docUploadWarning && <PortalAlert type="error" message={docUploadWarning} />}

              <div className="rounded-xl border border-emerald-200/80 bg-white/80 p-3 text-xs text-slate-700 dark:border-emerald-900/40 dark:bg-slate-900/60 dark:text-slate-200 space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">Submitted Verification Dossier:</p>
                <p>• Driving Licence File: {registeredDriver?.uploadedDocs?.licenseDoc ? 'Uploaded for admin audit' : 'Pending upload in Profile'}</p>
                <p>• Identity Document: {registeredDriver?.uploadedDocs?.identityDoc ? 'Uploaded for admin audit' : 'Pending upload in Profile'}</p>
                {registeredDriver?.uploadedDocs?.vehicleDetails?.registrationNumber && (
                  <p>• Vehicle Proposal: {registeredDriver.uploadedDocs.vehicleDetails.registrationNumber} ({registeredDriver.uploadedDocs.vehicleDetails.ambulanceType})</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => navigate('/driver', { replace: true })}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#F20D3A] to-[#C8062D] px-5 py-2.5 text-xs font-bold text-white shadow-[0_10px_24px_rgba(242,13,58,0.28)] cursor-pointer"
                >
                  <span>Continue to Driver Console</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
                >
                  Go to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {error && <PortalAlert type="error" message={error} />}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <PortalField
                  id="driver-name"
                  label="Full Legal Name"
                  accent="crimson"
                  icon={<UserIcon className="h-4 w-4" />}
                  placeholder="Rajesh Verma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />

                <PortalField
                  id="driver-email"
                  label="Email Address"
                  type="email"
                  accent="crimson"
                  icon={<Mail className="h-4 w-4" />}
                  placeholder="driver@fleet.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              {/* Phone with country code */}
              <div>
                <label
                  htmlFor="driver-phone"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                >
                  Mobile Number
                </label>
                <div className="flex gap-2">
                  <select
                    aria-label="Country Code"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="h-11 rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 text-xs font-semibold text-[#0F172A] outline-none transition focus:border-[#F20D3A] dark:border-white/12 dark:bg-[#0D111A] dark:text-white"
                  >
                    {COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <div className="relative flex-1">
                    <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="driver-phone"
                      type="tel"
                      placeholder="98765 43210"
                      value={rawPhone}
                      onChange={(e) => setRawPhone(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/80 pl-10 pr-3.5 text-sm text-[#0F172A] outline-none transition focus:border-[#F20D3A] focus:bg-white focus:ring-4 focus:ring-[#F20D3A]/12 dark:border-white/12 dark:bg-[#0D111A] dark:text-white dark:focus:bg-[#121724]"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <PortalField
                  id="driver-license"
                  label="Driving License Number"
                  accent="crimson"
                  icon={<FileBadge2 className="h-4 w-4" />}
                  placeholder="MH-31-2022-0041234"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  required
                />

                <PortalField
                  id="driver-license-expiry"
                  label="License Expiry Date"
                  type="date"
                  accent="crimson"
                  icon={<Calendar className="h-4 w-4" />}
                  value={licenseExpiry}
                  onChange={(e) => setLicenseExpiry(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="driver-org-type"
                    className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                  >
                    Fleet Affiliation
                  </label>
                  <select
                    id="driver-org-type"
                    value={organizationType}
                    onChange={(e) => setOrganizationType(e.target.value as OrganizationType)}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-sm font-medium text-[#0F172A] outline-none transition focus:border-[#F20D3A] dark:border-white/12 dark:bg-[#0D111A] dark:text-white"
                  >
                    <option value="INDEPENDENT">Independent Responder</option>
                    <option value="HOSPITAL">Hospital Ambulance Team</option>
                    <option value="PRIVATE_OPERATOR">Private Ambulance Operator</option>
                  </select>
                </div>

                {organizationType !== 'INDEPENDENT' && (
                  <div>
                    <label
                      htmlFor="driver-org-id"
                      className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    >
                      {organizationType === 'HOSPITAL' ? 'Select Verified Hospital' : 'Select Fleet Operator'}
                    </label>
                    <select
                      id="driver-org-id"
                      value={organizationId}
                      onChange={(e) => setOrganizationId(e.target.value)}
                      className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-sm font-medium text-[#0F172A] outline-none transition focus:border-[#F20D3A] dark:border-white/12 dark:bg-[#0D111A] dark:text-white"
                    >
                      <option value="">-- Optional / Assign Later --</option>
                      {(organizationType === 'HOSPITAL'
                        ? orgDirectory.hospitals
                        : orgDirectory.operators
                      ).map((org) => (
                        <option key={org.id} value={org.id}>
                          {org.name}{org.city ? ` (${org.city})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* KYC Documents & Optional Ambulance Registration */}
              <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    <FileCheck2 className="h-4 w-4 text-[#F20D3A]" />
                    Verification Documents & Vehicle Info
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    JPG, PNG, WebP, PDF (Max 5 MB)
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-[#0D111A] cursor-pointer">
                    <span className="font-bold text-slate-800 dark:text-slate-200 block">
                      Driving Licence Scan
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
                      {licenseFile ? licenseFile.name : 'Choose licence copy (recommended)'}
                    </span>
                    <span className="mt-2 inline-flex items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-[#F20D3A]">
                      <Upload className="h-3 w-3" /> {licenseFile ? 'Change File' : 'Upload Licence'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => handleFileChange(setLicenseFile, e.target.files?.[0] || null)}
                    />
                  </label>

                  <label className="block rounded-xl border border-slate-200 bg-white p-3 text-xs dark:border-white/10 dark:bg-[#0D111A] cursor-pointer">
                    <span className="font-bold text-slate-800 dark:text-slate-200 block">
                      Government Identity Document
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 truncate">
                      {identityFile ? identityFile.name : 'Aadhaar, PAN, or Passport'}
                    </span>
                    <span className="mt-2 inline-flex items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-[#F20D3A]">
                      <Upload className="h-3 w-3" /> {identityFile ? 'Change File' : 'Upload ID'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => handleFileChange(setIdentityFile, e.target.files?.[0] || null)}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 pt-1">
                  <input
                    type="text"
                    placeholder="Vehicle Plate (optional e.g. MH31AB1234)"
                    value={vehicleRegNumber}
                    onChange={(e) => setVehicleRegNumber(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-mono uppercase text-[#0F172A] outline-none focus:border-[#F20D3A] dark:border-white/12 dark:bg-[#0D111A] dark:text-white"
                  />
                  <select
                    aria-label="Ambulance Vehicle Category"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value)}
                    className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-[#0F172A] outline-none focus:border-[#F20D3A] dark:border-white/12 dark:bg-[#0D111A] dark:text-white"
                  >
                    <option value="BASIC_LIFE_SUPPORT">Basic Life Support (BLS)</option>
                    <option value="ADVANCED_LIFE_SUPPORT">Advanced Life Support (ALS)</option>
                    <option value="ICU_ON_WHEELS">ICU on Wheels</option>
                    <option value="PATIENT_TRANSPORT">Patient Transport</option>
                  </select>
                  <label className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-[#0D111A] dark:text-slate-200 cursor-pointer truncate">
                    <Upload className="h-3.5 w-3.5 shrink-0 text-[#F20D3A]" />
                    <span className="truncate">{registrationDocFile ? registrationDocFile.name : 'Vehicle RC (optional)'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => handleFileChange(setRegistrationDocFile, e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <PortalField
                  id="driver-password"
                  label="Password"
                  type="password"
                  accent="crimson"
                  icon={<Lock className="h-4 w-4" />}
                  placeholder="Min. 12 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />

                <PortalField
                  id="driver-confirm-password"
                  label="Confirm Password"
                  type="password"
                  accent="crimson"
                  icon={<ShieldCheck className="h-4 w-4" />}
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#F20D3A] to-[#C8062D] px-4 text-sm font-bold text-white shadow-[0_12px_28px_rgba(242,13,58,0.28)] transition-all hover:shadow-[0_16px_34px_rgba(242,13,58,0.4)] disabled:opacity-65 cursor-pointer"
              >
                {loading ? (
                  <>
                    <HeartbeatLoader size="small" />
                    <span>{uploadStep || 'Submitting Onboarding...'}</span>
                  </>
                ) : (
                  <>
                    <span>Register Ambulance Driver Account</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <p className="text-center text-xs text-slate-500 dark:text-slate-400">
                Already registered?{' '}
                <Link to="/login" className="font-bold text-[#F20D3A] hover:underline">
                  Sign in here
                </Link>
              </p>
            </form>
          )}
        </motion.div>
      </div>
    </PortalShell>
  );
};

export default DriverRegister;

