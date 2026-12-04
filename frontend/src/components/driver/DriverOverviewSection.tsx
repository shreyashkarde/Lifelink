import React from 'react';
import {
  AlertTriangle,
  Ambulance,
  ArrowRight,
  CheckCircle2,
  Clock,
  Compass,
  FileWarning,
  Navigation,
  Power,
  Radio,
  ShieldCheck,
  ShieldX,
  UserCheck,
  Wifi,
  History,
  DollarSign,
  MapPin,
  Building,
} from 'lucide-react';
import type {
  ActiveDispatch,
  DriverFleetVehicle,
  DriverProfileData,
  DriverTab,
  DriverTripHistoryItem,
  GpsStatus,
  OnboardingStatus,
  PendingOffer,
} from './DriverTypes';
import { formatExactDateTime, getVerificationBadgeMeta } from './DriverTypes';

interface DriverOverviewSectionProps {
  driverName: string;
  driverProfile: DriverProfileData | null;
  onboardingStatus: OnboardingStatus | null;
  vehicle: DriverFleetVehicle | null;
  isOnDuty: boolean;
  dutyUpdating: boolean;
  onToggleDuty: (target: boolean) => Promise<void>;
  activeDispatch: ActiveDispatch | null;
  pendingOffers: PendingOffer[];
  gpsStatus: GpsStatus;
  gpsAccuracy: number | null;
  gpsLastUpdated: number | null;
  socketConnected: boolean;
  isServerReachable: boolean;
  lastSyncFormatted: string;
  tripHistory?: DriverTripHistoryItem[];
  tripHistoryLoading?: boolean;
  onNavigateTab: (tab: DriverTab) => void;
}

export const DriverOverviewSection: React.FC<DriverOverviewSectionProps> = ({
  driverName,
  driverProfile,
  onboardingStatus,
  vehicle,
  isOnDuty,
  dutyUpdating,
  onToggleDuty,
  activeDispatch,
  pendingOffers,
  gpsStatus,
  gpsAccuracy,
  gpsLastUpdated,
  socketConnected,
  isServerReachable,
  lastSyncFormatted,
  tripHistory = [],
  tripHistoryLoading = false,
  onNavigateTab,
}) => {
  const verificationState = onboardingStatus?.verificationState || driverProfile?.verificationState;
  const badge = getVerificationBadgeMeta(verificationState);
  const isEligible = Boolean(onboardingStatus?.isDispatchEligible);
  const checklist = onboardingStatus?.checklist;
  const missingSteps = onboardingStatus?.missingSteps ?? [];

  const assignedOrgName =
    driverProfile?.hospital?.name ||
    driverProfile?.operator?.name ||
    vehicle?.owningOrganization?.name ||
    null;

  const checklistRows = checklist
    ? [
        { label: 'Driver account active', ok: checklist.accountActive },
        { label: 'License number & expiry submitted', ok: checklist.licenseSubmitted },
        { label: 'Driver credentials verified', ok: checklist.driverVerified },
        { label: 'Hospital / fleet organization approved', ok: checklist.organizationApproved },
        { label: 'Verified ambulance assigned', ok: checklist.vehicleAssigned },
      ]
    : [];

  const pendingOffer = pendingOffers[0] ?? null;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Top Title & Quick Status Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            Operations Overview
          </p>
          <h1 className="mt-1 text-2xl sm:text-[26px] font-semibold tracking-tight text-slate-900 dark:text-white">
            Welcome, {driverName}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Monitor dispatch eligibility, assigned ambulance status, GPS telemetry, and active emergency trips.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigateTab('DISPATCH')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <Navigation className="w-4 h-4" />
            <span>Open Dispatch Console</span>
          </button>
        </div>
      </div>

      {/* Key Operational Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Dispatch Eligibility */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Dispatch Eligibility</span>
            {isEligible ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldX className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            )}
          </div>
          <div className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
            {isEligible ? 'Cleared for Dispatch' : 'Verification Incomplete'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {isEligible
              ? 'All driver, organization, and fleet checks passed.'
              : `${missingSteps.length || 1} requirement${missingSteps.length === 1 ? '' : 's'} remaining.`}
          </p>
        </div>

        {/* Duty Status */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Shift Status</span>
            <Power className={`w-4 h-4 ${isOnDuty ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`} />
          </div>
          <div className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
            {isOnDuty ? 'On Duty — Available' : 'Off Duty — Standby'}
          </div>
          <button
            type="button"
            disabled={dutyUpdating}
            onClick={() => onToggleDuty(!isOnDuty)}
            className="mt-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer disabled:opacity-50"
          >
            {dutyUpdating ? 'Updating status...' : isOnDuty ? 'Switch to Off Duty' : 'Request On Duty'}
          </button>
        </div>

        {/* GPS Status */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">GPS Telemetry</span>
            <Compass
              className={`w-4 h-4 ${
                gpsStatus === 'ACTIVE'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : gpsStatus === 'DENIED'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            />
          </div>
          <div className="mt-2 text-base font-semibold text-slate-900 dark:text-white">
            {gpsStatus === 'ACTIVE'
              ? 'GPS Signal Locked'
              : gpsStatus === 'DENIED'
              ? 'Permission Denied'
              : gpsStatus === 'IDLE'
              ? 'Acquiring GPS Signal'
              : 'GPS Unavailable'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {gpsStatus === 'ACTIVE' && gpsAccuracy !== null
              ? `Accuracy ±${Math.round(gpsAccuracy)} m · ${formatExactDateTime(gpsLastUpdated)}`
              : 'Browser geolocation required for live tracking.'}
          </p>
        </div>

        {/* Assigned Rig */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Assigned Vehicle</span>
            <Ambulance className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="mt-2 text-base font-semibold text-slate-900 dark:text-white font-mono">
            {vehicle?.vehicleNumber || 'Unassigned'}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {vehicle
              ? `${(vehicle.serviceCategory?.type || vehicle.type || 'Ambulance').replace(/_/g, ' ')}`
              : 'Fleet administrator assignment pending'}
          </p>
        </div>

        {/* Completed Trips Counter (Real, never fabricated) */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Completed Trips</span>
            <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
            {tripHistory.filter((t) => t.status === 'COMPLETED').length}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Genuine verified emergency runs
          </p>
        </div>

        {/* Earnings & Settlement Status (Honest notice, no fake amounts) */}
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Driver Payouts</span>
            <DollarSign className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-300">
            Not Configured
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
            Commercial payout engine inactive. Zero fabricated revenue.
          </p>
        </div>
      </div>

      {/* Main Two-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7/12) */}
        <div className="lg:col-span-7 space-y-6">
          {/* Active Dispatch or Incoming Offer Summary */}
          {activeDispatch || pendingOffer ? (
            <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 p-5 shadow-sm">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                    <Radio className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800/70">
                      {activeDispatch ? `Active Dispatch · ${activeDispatch.status.replace(/_/g, ' ')}` : 'Incoming SOS Dispatch Offer'}
                    </span>
                    <h2 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
                      {activeDispatch
                        ? `Request #${activeDispatch.requestId.slice(0, 8).toUpperCase()}`
                        : `Offer for Request #${pendingOffer?.requestId.slice(0, 8).toUpperCase()}`}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('DISPATCH')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Go to Dispatch</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                  <Navigation className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    No Active Emergency Assignment
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {!isEligible
                      ? 'Your account must complete all verification and vehicle assignment requirements before live SOS dispatches can be routed to you.'
                      : isOnDuty
                      ? 'You are On Duty and connected to the live dispatch broker. Genuine emergency offers will appear immediately in Active Dispatches.'
                      : 'You are currently Off Duty. Toggle your Duty Status to On Duty in the top bar whenever your crew and ambulance are ready for dispatch.'}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onNavigateTab('DISPATCH')}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>View Dispatch Map</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    {!isEligible && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('PROFILE')}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Complete Driver Profile</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Eligibility & Compliance Checklist */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Verification & Dispatch Checklist
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Synchronized from LifeLink verification and fleet records.
                </p>
              </div>
              <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {badge.label}
              </span>
            </div>

            {checklistRows.length > 0 ? (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {checklistRows.map((row) => (
                  <li key={row.label} className="py-3 flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-700 dark:text-slate-200">{row.label}</span>
                    {row.ok ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400">
                        <Clock className="w-4 h-4" />
                        Pending
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Checklist status unavailable until backend sync completes.
              </p>
            )}

            {missingSteps.length > 0 && (
              <div className="mt-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900 dark:text-amber-200 space-y-1">
                    <p className="font-semibold">Pending Requirements to Unlock Dispatch:</p>
                    <ul className="list-disc pl-4 space-y-0.5">
                      {missingSteps.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {driverProfile?.rejectionReason && (
              <div className="mt-4 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3.5 flex items-start gap-2.5">
                <FileWarning className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <div className="text-xs text-red-800 dark:text-red-200">
                  <span className="font-semibold">Administrator Note:</span> {driverProfile.rejectionReason}
                </div>
              </div>
            )}
          </div>

          {/* Genuine Completed Emergency Runs & Audit Log */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Completed Trips & Response Log
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Real dispatch records completed by your driver account. Zero fabricated trips.
                  </p>
                </div>
              </div>
              <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                {tripHistory.length} Total
              </span>
            </div>

            {tripHistoryLoading ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Loading verified trip history...
              </div>
            ) : tripHistory.length === 0 ? (
              <div className="py-8 text-center rounded-xl bg-slate-50/70 dark:bg-slate-950/40 border border-slate-200/60 dark:border-slate-800 p-6">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  No completed emergency trips on record
                </p>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  When you accept emergency offers and complete patient transfer to the hospital, real trip logs will be documented here with timestamps.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {tripHistory.slice(0, 5).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2 hover:border-slate-300 dark:hover:border-slate-700 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            item.status === 'COMPLETED'
                              ? 'bg-emerald-500'
                              : item.status === 'CANCELLED'
                              ? 'bg-rose-500'
                              : 'bg-blue-500'
                          }`}
                        />
                        Emergency #{item.id.slice(0, 8).toUpperCase()}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        {formatExactDateTime(item.completedAt || item.createdAt)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                        <span className="truncate">{item.pickupAddress || 'Coordinates on file'}</span>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <Building className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
                        <span className="truncate">{item.hospital?.name || 'Assigned Hospital'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (5/12) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Assigned Organization & Vehicle Summary */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Unit & Organization Summary
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('VEHICLE')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Manage Vehicle
              </button>
            </div>

            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4 py-2 border-b border-slate-100 dark:border-slate-800">
                <dt className="text-slate-500 dark:text-slate-400">Affiliated Organization</dt>
                <dd className="font-medium text-slate-900 dark:text-white text-right">
                  {assignedOrgName || 'Unassigned'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-slate-100 dark:border-slate-800">
                <dt className="text-slate-500 dark:text-slate-400">Membership Status</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {onboardingStatus?.membershipStatus || driverProfile?.membershipStatus || 'Not recorded'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2 border-b border-slate-100 dark:border-slate-800">
                <dt className="text-slate-500 dark:text-slate-400">License Number</dt>
                <dd className="font-mono font-medium text-slate-900 dark:text-white">
                  {driverProfile?.licenseNumber || 'Not submitted'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-slate-500 dark:text-slate-400">License Expiry</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {driverProfile?.licenseExpiry
                    ? new Date(driverProfile.licenseExpiry).toLocaleDateString()
                    : 'Not submitted'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Link & Telemetry Status */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Connection & Telemetry
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('MORE_INFO')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Run Diagnostics
              </button>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-2">
                  <Wifi className="w-4 h-4" /> Real-time Dispatch Socket
                </span>
                <span
                  className={`font-semibold ${
                    socketConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {socketConnected ? 'Connected' : 'Disconnected'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">API Server Reachability</span>
                <span
                  className={`font-semibold ${
                    isServerReachable ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {isServerReachable ? 'Reachable' : 'Unreachable'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-500 dark:text-slate-400">Last Confirmed Sync</span>
                <span className="font-medium text-slate-900 dark:text-white">{lastSyncFormatted}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

