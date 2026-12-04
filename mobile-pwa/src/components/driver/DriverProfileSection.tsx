import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Ambulance,
  BadgeCheck,
  Building2,
  Calendar,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  Lock,
  Mail,
  Phone,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import type { DriverFleetVehicle, DriverProfileData, OnboardingStatus } from './DriverTypes';
import { getVerificationBadgeMeta } from './DriverTypes';
import {
  openAuthenticatedDocument,
  uploadDriverDocumentWithProgress,
  validateDocumentFile,
} from './driverDocuments';

interface DriverProfileSectionProps {
  userId: string;
  initialName: string;
  initialPhone: string;
  email: string;
  driverProfile: DriverProfileData | null;
  onboardingStatus: OnboardingStatus | null;
  vehicle: DriverFleetVehicle | null;
  token: string | null;
  onSaveProfile: (payload: {
    name: string;
    phone: string;
    licenseNumber: string;
    licenseExpiry?: string;
    licenseDoc?: string | null;
    registrationDoc?: string | null;
    identityDoc?: string | null;
  }) => Promise<void>;
}

interface UploadCardProps {
  title: string;
  subtitle: string;
  value: string | null;
  uploading: boolean;
  progress: number;
  onFileSelected: (file: File) => void;
  onRemove: () => void;
  onView: (url: string) => void;
  viewing: boolean;
}

const DocumentUploadCard: React.FC<UploadCardProps> = ({
  title,
  subtitle,
  value,
  uploading,
  progress,
  onFileSelected,
  onRemove,
  onView,
  viewing,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onFileSelected(file);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={handleDrop}
      className={`rounded-xl border-2 border-dashed p-4 transition-colors ${
        dragActive
          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
          : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFileSelected(file);
          e.target.value = '';
        }}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center shrink-0 text-blue-600 dark:text-blue-400">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            {value && (
              <p className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Document attached ({value.split('/').pop()})
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {value && (
            <button
              type="button"
              disabled={viewing || uploading}
              onClick={() => onView(value)}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {viewing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
              <span>View</span>
            </button>
          )}
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{value ? 'Replace' : 'Upload File'}</span>
          </button>
          {value && !uploading && (
            <button
              type="button"
              onClick={onRemove}
              title="Clear uploaded file before saving"
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {uploading && (
        <div className="mt-3 space-y-1">
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Uploading document... {progress}%
          </p>
        </div>
      )}
    </div>
  );
};

export const DriverProfileSection: React.FC<DriverProfileSectionProps> = ({
  userId,
  initialName,
  initialPhone,
  email,
  driverProfile,
  onboardingStatus,
  vehicle,
  token,
  onSaveProfile,
}) => {
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone);
  const [licenseNumber, setLicenseNumber] = useState(
    driverProfile?.licenseNumber || vehicle?.licenseNumber || ''
  );
  const [licenseExpiry, setLicenseExpiry] = useState(() => {
    if (!driverProfile?.licenseExpiry) return '';
    const d = new Date(driverProfile.licenseExpiry);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().split('T')[0];
  });
  const [licenseDoc, setLicenseDoc] = useState<string | null>(
    driverProfile?.licenseDoc || vehicle?.licenseDoc || null
  );
  const [registrationDoc, setRegistrationDoc] = useState<string | null>(
    vehicle?.registrationDoc || null
  );
  const [identityDoc, setIdentityDoc] = useState<string | null>(null);

  const [uploadingField, setUploadingField] = useState<'license' | 'registration' | 'identity' | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [viewingUrl, setViewingUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setName(initialName);
    setPhone(initialPhone);
  }, [initialName, initialPhone]);

  useEffect(() => {
    if (driverProfile?.licenseNumber || vehicle?.licenseNumber) {
      setLicenseNumber(driverProfile?.licenseNumber || vehicle?.licenseNumber || '');
    }
    if (driverProfile?.licenseExpiry) {
      const d = new Date(driverProfile.licenseExpiry);
      if (!Number.isNaN(d.getTime())) {
        setLicenseExpiry(d.toISOString().split('T')[0]);
      }
    }
    if (driverProfile?.licenseDoc || vehicle?.licenseDoc) {
      setLicenseDoc(driverProfile?.licenseDoc || vehicle?.licenseDoc || null);
    }
    if (vehicle?.registrationDoc) {
      setRegistrationDoc(vehicle.registrationDoc);
    }
  }, [driverProfile, vehicle]);

  const badge = getVerificationBadgeMeta(
    onboardingStatus?.verificationState || driverProfile?.verificationState
  );

  const initials = (name || 'DR')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const handleUpload = async (field: 'license' | 'registration' | 'identity', file: File) => {
    setError(null);
    setSuccessMsg(null);
    const validationErr = validateDocumentFile(file);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    if (!token) {
      setError('Authentication session missing. Please sign in again.');
      return;
    }

    setUploadingField(field);
    setUploadProgress(0);
    try {
      const uploaded = await uploadDriverDocumentWithProgress(file, token, setUploadProgress);
      if (field === 'license') {
        setLicenseDoc(uploaded.fileUrl);
      } else if (field === 'registration') {
        setRegistrationDoc(uploaded.fileUrl);
      } else {
        setIdentityDoc(uploaded.fileUrl);
      }
      setSuccessMsg(
        `${field === 'license' ? 'Driving license' : field === 'registration' ? 'Vehicle registration' : 'Identity document'} uploaded. Click Save Profile Changes to persist.`
      );
    } catch (err: any) {
      setError(err?.message || 'Document upload failed.');
    } finally {
      setUploadingField(null);
      setUploadProgress(0);
    }
  };

  const handleViewDoc = async (url: string) => {
    setError(null);
    if (!token) {
      setError('Authentication session required to inspect uploaded documents.');
      return;
    }
    setViewingUrl(url);
    try {
      await openAuthenticatedDocument(url, token);
    } catch (err: any) {
      setError(err?.message || 'Failed to open document.');
    } finally {
      setViewingUrl(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!name.trim() || name.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!licenseNumber.trim()) {
      setError('Commercial driving license number is required.');
      return;
    }
    if (licenseExpiry) {
      const exp = new Date(licenseExpiry);
      if (Number.isNaN(exp.getTime()) || exp.getTime() <= Date.now()) {
        setError('Driving license expiry date must be in the future.');
        return;
      }
    }

    setSaving(true);
    try {
      await onSaveProfile({
        name: name.trim(),
        phone: phone.trim(),
        licenseNumber: licenseNumber.trim().toUpperCase(),
        licenseExpiry: licenseExpiry || undefined,
        licenseDoc,
        registrationDoc,
        identityDoc,
      });
      setSuccessMsg('Driver profile and credentials updated successfully.');
    } catch (err: any) {
      setError(err?.message || 'Failed to save driver profile.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-600 transition-colors';

  const readOnlyClass =
    'w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-600 dark:text-slate-400 cursor-not-allowed';

  const affiliatedOrg =
    driverProfile?.hospital?.name ||
    driverProfile?.operator?.name ||
    vehicle?.owningOrganization?.name ||
    'Not assigned yet';

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          Driver Identity & Credentials
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          My Driver Profile
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage personal contact details, commercial license records, and compliance documents.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-4 flex items-start gap-2.5 text-sm text-red-800 dark:text-red-200">
          <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-4 flex items-start gap-2.5 text-sm text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Main Form (8/12) */}
        <form onSubmit={handleSubmit} className="lg:col-span-8 space-y-6">
          {/* Personal Information */}
          <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <User className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Personal Information
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Legal Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClass}
                  placeholder="Enter full name"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Phone Number <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={`${inputClass} pl-10`}
                    placeholder="+91 98XXXXXXXX"
                    required
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  <span>Registered Account Email</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    <Lock className="w-3 h-3" /> Read-only
                  </span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    readOnly
                    disabled
                    className={`${readOnlyClass} pl-10`}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Driving Credentials */}
          <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <BadgeCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Driving Credentials & Documents
                </h2>
              </div>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                JPG, PNG, WebP, PDF · Max 5 MB
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Commercial License Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                  className={`${inputClass} font-mono uppercase`}
                  placeholder="MH-31-20200012345"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  License Expiry Date
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={licenseExpiry}
                    onChange={(e) => setLicenseExpiry(e.target.value)}
                    className={`${inputClass} pl-10`}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <DocumentUploadCard
                title="Commercial Driving License Document"
                subtitle="Drag & drop or browse your valid commercial transport license"
                value={licenseDoc}
                uploading={uploadingField === 'license'}
                progress={uploadProgress}
                onFileSelected={(file) => handleUpload('license', file)}
                onRemove={() => setLicenseDoc(null)}
                onView={handleViewDoc}
                viewing={viewingUrl === licenseDoc && licenseDoc !== null}
              />

              <DocumentUploadCard
                title="Government Identity Document"
                subtitle="Aadhaar Card, PAN Card, or Passport for identity KYC audit"
                value={identityDoc}
                uploading={uploadingField === 'identity'}
                progress={uploadProgress}
                onFileSelected={(file) => handleUpload('identity', file)}
                onRemove={() => setIdentityDoc(null)}
                onView={handleViewDoc}
                viewing={viewingUrl === identityDoc && identityDoc !== null}
              />

              <DocumentUploadCard
                title="Vehicle Registration Certificate (RC)"
                subtitle="Optional unless assigned ambulance requires registration re-submission"
                value={registrationDoc}
                uploading={uploadingField === 'registration'}
                progress={uploadProgress}
                onFileSelected={(file) => handleUpload('registration', file)}
                onRemove={() => setRegistrationDoc(null)}
                onView={handleViewDoc}
                viewing={viewingUrl === registrationDoc && registrationDoc !== null}
              />
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Note: Modifying your license number, expiry date, or uploaded documents places credentials back into review by operations administration.
            </p>
          </section>

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={saving || uploadingField !== null}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>{saving ? 'Saving Profile...' : 'Save Profile Changes'}</span>
            </button>
          </div>
        </form>

        {/* Right Identity & Assignment Panel (4/12) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Identity Badge */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-blue-600 text-white font-semibold text-lg flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                  {name || 'Driver'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                  ID: {userId.slice(0, 12)}
                </p>
                <span className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                  {badge.label}
                </span>
              </div>
            </div>
            <p className="mt-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {badge.description}
            </p>
          </div>

          {/* Employment & Assignment (Read-Only) */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                Employment & Assignment
              </h3>
              <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> Admin Managed
              </span>
            </div>

            <dl className="space-y-2.5 text-xs sm:text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Hospital / Operator</dt>
                <dd className="font-medium text-slate-900 dark:text-white text-right">{affiliatedOrg}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Organization Type</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {driverProfile?.organizationType || 'Not specified'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Membership Status</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {onboardingStatus?.membershipStatus || driverProfile?.membershipStatus || 'Pending'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Assigned Vehicle Summary */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
              <Ambulance className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              Assigned Vehicle Snapshot
            </h3>
            {vehicle ? (
              <dl className="space-y-2 text-xs sm:text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Plate Number</dt>
                  <dd className="font-mono font-semibold text-slate-900 dark:text-white">{vehicle.vehicleNumber}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Category</dt>
                  <dd className="font-medium text-slate-900 dark:text-white">
                    {(vehicle.serviceCategory?.type || vehicle.type || 'Standard').replace(/_/g, ' ')}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Vehicle Verification</dt>
                  <dd className="font-medium text-slate-900 dark:text-white">
                    {vehicle.verificationState || vehicle.verificationStatus || 'Pending'}
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <span>No ambulance is currently assigned to your driver account.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

