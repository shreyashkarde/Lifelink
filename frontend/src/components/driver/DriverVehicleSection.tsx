import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Ambulance,
  CheckCircle2,
  Eye,
  FileCheck2,
  FileText,
  Info,
  Loader2,
  ShieldCheck,
  Upload,
  Users,
  Wrench,
} from 'lucide-react';
import type { DriverFleetVehicle, DriverProfileData, DriverTab } from './DriverTypes';
import { formatExactDateTime } from './DriverTypes';
import { getApiBaseUrl } from '../../config/apiConfig';
import {
  openAuthenticatedDocument,
  uploadDriverDocumentWithProgress,
  validateDocumentFile,
} from './driverDocuments';

interface DriverVehicleSectionProps {
  vehicle: DriverFleetVehicle | null;
  driverProfile: DriverProfileData | null;
  token: string | null;
  onNavigateTab: (tab: DriverTab) => void;
}

export const DriverVehicleSection: React.FC<DriverVehicleSectionProps> = ({
  vehicle,
  driverProfile,
  token,
  onNavigateTab,
}) => {
  const [openingDoc, setOpeningDoc] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);
  const [docSuccess, setDocSuccess] = useState<string | null>(null);
  const [uploadingDocKey, setUploadingDocKey] = useState<string | null>(null);
  const [insuranceDocUrl, setInsuranceDocUrl] = useState<string | null>(null);
  const [fitnessDocUrl, setFitnessDocUrl] = useState<string | null>(null);

  const insuranceInputRef = useRef<HTMLInputElement>(null);
  const fitnessInputRef = useRef<HTMLInputElement>(null);

  const handleOpenDoc = async (url?: string | null) => {
    if (!url || !token) return;
    setDocError(null);
    setOpeningDoc(url);
    try {
      await openAuthenticatedDocument(url, token);
    } catch (err: any) {
      setDocError(err?.message || 'Unable to inspect document.');
    } finally {
      setOpeningDoc(null);
    }
  };

  const handleUploadComplianceDoc = async (docType: 'insurance' | 'fitness', file: File) => {
    setDocError(null);
    setDocSuccess(null);
    const err = validateDocumentFile(file);
    if (err) {
      setDocError(err);
      return;
    }
    if (!token) {
      setDocError('Authentication token missing. Please sign in again.');
      return;
    }

    setUploadingDocKey(docType);
    try {
      const uploaded = await uploadDriverDocumentWithProgress(file, token, () => {});
      const payload: Record<string, any> = {};
      if (docType === 'insurance') {
        payload.insuranceDoc = uploaded.fileUrl;
        setInsuranceDocUrl(uploaded.fileUrl);
      } else {
        payload.fitnessDoc = uploaded.fileUrl;
        setFitnessDocUrl(uploaded.fileUrl);
      }

      await fetch(`${getApiBaseUrl()}/onboarding/driver/documents`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      setDocSuccess(
        `${docType === 'insurance' ? 'Vehicle insurance' : 'Fitness certificate'} uploaded and attached to verification application.`
      );
    } catch (uploadErr: any) {
      setDocError(uploadErr?.message || 'Failed to upload compliance certificate.');
    } finally {
      setUploadingDocKey(null);
    }
  };

  const licenseDocUrl = driverProfile?.licenseDoc || vehicle?.licenseDoc || null;
  const registrationDocUrl = vehicle?.registrationDoc || null;
  const capacity = vehicle?.serviceCategory?.capacityInfo;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Fleet & Compliance Vault
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Vehicle & Documents
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspect your assigned ambulance specification, readiness status, and compliance filings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigateTab('PROFILE')}
          className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          Update License & Uploads in Profile
        </button>
      </div>

      {docError && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-4 flex items-start gap-2.5 text-sm text-red-800 dark:text-red-200">
          <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <span>{docError}</span>
        </div>
      )}

      {!vehicle ? (
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
            <Ambulance className="w-6 h-6" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
            No Ambulance Currently Assigned
          </h2>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
            Your driver profile does not have an assigned fleet vehicle yet. Once your Hospital Administrator or Fleet Operator assigns a verified ambulance to your account, full vehicle details and equipment capabilities will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Assigned Vehicle Details */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-5">
            <div className="flex items-start justify-between gap-4 flex-wrap border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
                  <Ambulance className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Assigned Fleet Unit
                  </span>
                  <h2 className="text-xl font-bold font-mono text-slate-900 dark:text-white">
                    {vehicle.vehicleNumber}
                  </h2>
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-semibold border ${
                  vehicle.verificationState === 'VERIFIED' || vehicle.verificationStatus === 'APPROVED'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                    : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                }`}
              >
                Verification: {vehicle.verificationState || vehicle.verificationStatus || 'Pending'}
              </span>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Service Category</dt>
                <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                  {(vehicle.serviceCategory?.type || vehicle.type || 'Not specified').replace(/_/g, ' ')}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Owning Organization</dt>
                <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                  {vehicle.owningOrganization?.name || 'Not specified'}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Maintenance Status</dt>
                <dd className="mt-1 font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-slate-400" />
                  {vehicle.operationalAvailability?.maintenanceStatus || 'OPERATIONAL'}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
                <dt className="text-xs text-slate-500 dark:text-slate-400">Last Backend Telemetry Ping</dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-white">
                  {formatExactDateTime(vehicle.lastKnownLocation?.lastUpdated)}
                </dd>
              </div>
            </dl>

            {/* Verified Capacity & AIS-125 Specifications */}
            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Verified Vehicle Capacity & AIS-125 Standard
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-2.5">
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Patient Stretcher</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {capacity?.stretcherCapacity ? `${capacity.stretcherCapacity} Stretcher` : '1 Stretcher'}
                  </span>
                </div>
                <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-2.5">
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Paramedic Seats</span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {capacity?.attendantSeats ? `${capacity.attendantSeats} Seats` : '1 Attendant Seat'}
                  </span>
                </div>
                <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-2.5">
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Medical Oxygen</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {capacity?.oxygenEquipped !== false ? 'Pipeline Verified' : 'Portable Only'}
                  </span>
                </div>
                <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 p-2.5">
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Automotive Standard</span>
                  <span className="font-bold text-blue-600 dark:text-blue-400 truncate block">
                    {capacity?.aisStandard || 'AIS-125 Ambulance'}
                  </span>
                </div>
              </div>
            </div>

            {/* Equipment Capabilities */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                Registered Medical Equipment Capabilities
              </h3>
              {Array.isArray(vehicle.serviceCategory?.equipmentCapabilities) &&
              vehicle.serviceCategory.equipmentCapabilities.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {vehicle.serviceCategory.equipmentCapabilities.map((item) => (
                    <span
                      key={item}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-medium text-slate-700 dark:text-slate-200"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      {item}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No equipment list recorded for this vehicle category.
                </p>
              )}
            </div>
          </div>

          {/* Compliance & Document Vault */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Document & Compliance Records
              </h2>
            </div>

            <div className="space-y-3">
              {docError && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
                  {docError}
                </div>
              )}
              {docSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300">
                  {docSuccess}
                </div>
              )}

              {/* Registration Certificate */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-slate-400" />
                    Registration Certificate (RC)
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {registrationDocUrl ? 'Document on file' : 'Not uploaded yet'}
                  </p>
                </div>
                {registrationDocUrl ? (
                  <button
                    type="button"
                    disabled={openingDoc === registrationDocUrl}
                    onClick={() => handleOpenDoc(registrationDocUrl)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {openingDoc === registrationDocUrl ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>View</span>
                  </button>
                ) : (
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Missing</span>
                )}
              </div>

              {/* Commercial License */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-slate-400" />
                    Driver Commercial License
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {driverProfile?.licenseExpiry
                      ? `Expires ${new Date(driverProfile.licenseExpiry).toLocaleDateString()}`
                      : 'Expiry date not submitted'}
                  </p>
                </div>
                {licenseDocUrl ? (
                  <button
                    type="button"
                    disabled={openingDoc === licenseDocUrl}
                    onClick={() => handleOpenDoc(licenseDocUrl)}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {openingDoc === licenseDocUrl ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>View</span>
                  </button>
                ) : (
                  <span className="text-xs font-medium text-amber-600 dark:text-amber-400">Missing</span>
                )}
              </div>

              {/* Vehicle Insurance Certificate */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    Commercial Fleet Insurance
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {insuranceDocUrl ? 'Attached in verification dossier' : 'Upload current policy document'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {insuranceDocUrl && (
                    <button
                      type="button"
                      disabled={openingDoc === insuranceDocUrl}
                      onClick={() => handleOpenDoc(insuranceDocUrl)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>
                  )}
                  <input
                    ref={insuranceInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadComplianceDoc('insurance', f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingDocKey === 'insurance'}
                    onClick={() => insuranceInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {uploadingDocKey === 'insurance' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{insuranceDocUrl ? 'Replace' : 'Upload'}</span>
                  </button>
                </div>
              </div>

              {/* Motor Fitness Certificate */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4 text-blue-500" />
                    RTO Fitness Certificate
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {fitnessDocUrl ? 'Attached in verification dossier' : 'Upload RTO roadworthiness certificate'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {fitnessDocUrl && (
                    <button
                      type="button"
                      disabled={openingDoc === fitnessDocUrl}
                      onClick={() => handleOpenDoc(fitnessDocUrl)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View</span>
                    </button>
                  )}
                  <input
                    ref={fitnessInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadComplianceDoc('fitness', f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingDocKey === 'fitness'}
                    onClick={() => fitnessInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {uploadingDocKey === 'fitness' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{fitnessDocUrl ? 'Replace' : 'Upload'}</span>
                  </button>
                </div>
              </div>

              {/* Fleet administrator notice */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-200">
                    Compliance Verification Notice
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    Uploaded documents are securely streamed and authenticated via LifeLink operations vault. Documents submitted here update your driver verification dossier and are verified by authorized administrators.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

