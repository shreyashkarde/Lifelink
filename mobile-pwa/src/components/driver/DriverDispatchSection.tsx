import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  HeartPulse,
  Hospital as HospitalIcon,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Phone,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import LeafletMap from '../LeafletMap';
import SlideToAccept from '../SlideToAccept';
import type {
  ActiveDispatch,
  DriverTab,
  GpsPermissionState,
  GpsStatus,
  OnboardingStatus,
  PendingOffer,
} from './DriverTypes';
import { formatExactDateTime, haversineKm } from './DriverTypes';

interface DriverDispatchSectionProps {
  driverLoc: [number, number] | null;
  gpsStatus: GpsStatus;
  gpsPermission: GpsPermissionState;
  gpsAccuracy: number | null;
  gpsLastUpdated: number | null;
  gpsError: string | null;
  gpsUploadError?: string | null;
  locatingGps: boolean;
  onRequestLocate: () => void;
  isOnDuty: boolean;
  onboardingStatus: OnboardingStatus | null;
  socketConnected: boolean;
  isOnline?: boolean;
  isServerReachable?: boolean;
  onRetryConnection?: () => Promise<void> | void;
  activeDispatch: ActiveDispatch | null;
  pendingOffers: PendingOffer[];
  socketOfferRequest: PendingOffer | null;
  bayAssignment: { hospitalName: string; bayName: string } | null;
  actionLoading: boolean;
  actionError: string | null;
  onClearActionError: () => void;
  onAcceptOffer: (offer: PendingOffer) => Promise<void>;
  onDeclineOffer: (offer: PendingOffer) => Promise<void>;
  onAdvanceTripStatus: (nextStatus: string) => Promise<void>;
  onNavigateTab: (tab: DriverTab) => void;
}

export const DriverDispatchSection: React.FC<DriverDispatchSectionProps> = ({
  driverLoc,
  gpsStatus,
  gpsPermission,
  gpsAccuracy,
  gpsLastUpdated,
  gpsError,
  gpsUploadError = null,
  locatingGps,
  onRequestLocate,
  isOnDuty,
  onboardingStatus,
  socketConnected,
  isOnline = true,
  isServerReachable = true,
  onRetryConnection,
  activeDispatch,
  pendingOffers,
  socketOfferRequest,
  bayAssignment,
  actionLoading,
  actionError,
  onClearActionError,
  onAcceptOffer,
  onDeclineOffer,
  onAdvanceTripStatus,
  onNavigateTab,
}) => {
  const [routeMetrics, setRouteMetrics] = useState<{ distanceKm: string; durationMins: number | null } | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeOffer = pendingOffers[0] ?? socketOfferRequest ?? null;

  // Tick every second only when an active offer has a real expiresAt timestamp
  useEffect(() => {
    if (!activeOffer?.expiresAt) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeOffer?.expiresAt]);

  const offerRemainingSeconds = useMemo(() => {
    if (!activeOffer?.expiresAt) return null;
    const expiryMs = new Date(activeOffer.expiresAt).getTime();
    if (Number.isNaN(expiryMs)) return null;
    return Math.max(0, Math.ceil((expiryMs - nowMs) / 1000));
  }, [activeOffer?.expiresAt, nowMs]);

  const patientLoc: [number, number] | null = useMemo(() => {
    if (activeDispatch) {
      return [activeDispatch.pickupLat, activeDispatch.pickupLng];
    }
    if (
      activeOffer?.request &&
      typeof activeOffer.request.pickupLat === 'number' &&
      typeof activeOffer.request.pickupLng === 'number'
    ) {
      return [activeOffer.request.pickupLat, activeOffer.request.pickupLng];
    }
    return null;
  }, [activeDispatch, activeOffer]);

  const hospitalLoc: [number, number] | null = useMemo(() => {
    const hosp = activeDispatch?.hospital || activeOffer?.request?.hospital;
    if (hosp && typeof hosp.lat === 'number' && typeof hosp.lng === 'number') {
      return [hosp.lat, hosp.lng];
    }
    return null;
  }, [activeDispatch, activeOffer]);

  // Clear stale route metrics if no patient pickup target exists
  useEffect(() => {
    if (!patientLoc) {
      setRouteMetrics(null);
    }
  }, [patientLoc]);

  const externalNavigationUrl = useMemo(() => {
    if (!activeDispatch) return null;
    const dest =
      activeDispatch.status === 'IN_TRANSIT' ||
      activeDispatch.status === 'PATIENT_PICKED_UP' ||
      activeDispatch.status === 'AT_DESTINATION'
        ? hospitalLoc || patientLoc
        : patientLoc;
    if (!dest) return null;
    return `https://www.google.com/maps/dir/?api=1&destination=${dest[0]},${dest[1]}&travelmode=driving`;
  }, [activeDispatch, hospitalLoc, patientLoc]);

  const gpsBadge =
    gpsStatus === 'ACTIVE'
      ? {
          label: 'GPS Active',
          dot: 'bg-emerald-500',
          style: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
        }
      : gpsStatus === 'DENIED'
      ? {
          label: 'GPS Denied',
          dot: 'bg-red-500',
          style: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/70 dark:text-red-300 dark:border-red-800',
        }
      : gpsStatus === 'IDLE'
      ? {
          label: 'GPS Standby',
          dot: 'bg-amber-500',
          style: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
        }
      : {
          label: 'GPS Unavailable',
          dot: 'bg-slate-400',
          style: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        };

  const offerDistanceLabel = useMemo(() => {
    if (!activeOffer) return null;
    if (typeof activeOffer.distanceKm === 'number') {
      return `${activeOffer.distanceKm.toFixed(1)} km`;
    }
    if (driverLoc && patientLoc) {
      return `${haversineKm(driverLoc[0], driverLoc[1], patientLoc[0], patientLoc[1]).toFixed(1)} km`;
    }
    return null;
  }, [activeOffer, driverLoc, patientLoc]);

  const missingSteps = onboardingStatus?.missingSteps ?? [];
  const isEligible = Boolean(onboardingStatus?.isDispatchEligible);

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Live Operations Map (7 cols desktop) */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-3">
          {/* Map Telemetry Toolbar */}
          <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${gpsBadge.style}`}>
                <span className={`w-2 h-2 rounded-full ${gpsBadge.dot}`} />
                {gpsBadge.label}
              </span>

              {driverLoc ? (
                <div className="text-xs text-slate-600 dark:text-slate-300 font-mono flex items-center gap-2 flex-wrap">
                  <span>
                    {driverLoc[0].toFixed(5)}, {driverLoc[1].toFixed(5)}
                  </span>
                  {gpsAccuracy !== null && (
                    <span className="text-slate-400 dark:text-slate-500">· ±{Math.round(gpsAccuracy)}m</span>
                  )}
                  {gpsLastUpdated && (
                    <span className="font-sans text-slate-500 dark:text-slate-400">
                      · Updated {formatExactDateTime(gpsLastUpdated)}
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {gpsPermission === 'denied'
                    ? 'Location permission blocked in browser settings.'
                    : 'No verified GPS fix acquired yet.'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRequestLocate}
                disabled={locatingGps}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                {locatingGps ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                )}
                <span>Locate Me</span>
              </button>

              {externalNavigationUrl && (
                <a
                  href={externalNavigationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Maps Route</span>
                </a>
              )}
            </div>
          </div>

          {(gpsError || gpsPermission === 'denied') && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                <div>
                  <p className="font-semibold">{gpsError || 'Location permission denied. Live ambulance telemetry requires browser GPS access.'}</p>
                  {gpsPermission === 'denied' && (
                    <p className="text-[11px] opacity-90 mt-0.5">
                      Open browser site settings -&gt; Location -&gt; Allow, then tap Retry GPS. Coordinates are never fabricated while denied.
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onRequestLocate}
                disabled={locatingGps}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-60"
              >
                {locatingGps ? 'Locating...' : 'Retry GPS'}
              </button>
            </div>
          )}

          {gpsUploadError && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                {gpsUploadError}
              </span>
              {onRetryConnection && (
                <button
                  type="button"
                  onClick={() => onRetryConnection()}
                  className="font-bold underline cursor-pointer shrink-0"
                >
                  Retry Sync
                </button>
              )}
            </div>
          )}

          {(!socketConnected || !isOnline || !isServerReachable) && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-800 dark:text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <span>
                  {!isOnline
                    ? 'Device offline — dispatches cannot be accepted until connectivity resumes. For life-threatening assistance dial 112.'
                    : 'Live dispatch channel disconnected — attempting recovery and periodic sync.'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onRetryConnection && (
                  <button
                    type="button"
                    onClick={() => onRetryConnection()}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Retry Sync
                  </button>
                )}
                <a
                  href="tel:112"
                  className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-700 font-bold text-[11px]"
                >
                  112
                </a>
              </div>
            </div>
          )}

          {/* Leaflet Map Container */}
          <div className="relative h-[400px] sm:h-[480px] lg:h-[calc(100vh-240px)] min-h-[380px] rounded-2xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
            <LeafletMap
              center={driverLoc || patientLoc || undefined}
              patientLoc={patientLoc}
              driverLoc={driverLoc}
              hospitalLoc={hospitalLoc}
              status={activeDispatch?.status}
              zoom={driverLoc || patientLoc ? 14 : 5}
              onRouteCalculated={patientLoc ? setRouteMetrics : undefined}
            />

            {/* Real Calculated Route Pill (Only when active dispatch route resolved) */}
            {routeMetrics && activeDispatch && (
              <div className="absolute bottom-4 left-4 z-[400] rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-2 shadow-md flex items-center gap-3 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[10px] uppercase font-semibold">
                    {activeDispatch.status === 'IN_TRANSIT' || activeDispatch.status === 'PATIENT_PICKED_UP'
                      ? 'Route to Destination Hospital'
                      : 'Route to Patient Pickup'}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {routeMetrics.distanceKm} km
                    {routeMetrics.durationMins !== null ? ` · ~${routeMetrics.durationMins} min` : ''}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Dispatch Workflow Console (5 cols desktop) */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-4">
          {actionError && (
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3.5 text-xs sm:text-sm text-red-800 dark:text-red-200 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                <span>{actionError}</span>
              </div>
              <button
                type="button"
                onClick={onClearActionError}
                className="text-red-600 dark:text-red-300 font-semibold text-xs hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Priority 1: Incoming SOS Offer / Alert */}
          {activeOffer && !activeDispatch ? (
            <div className="rounded-2xl border-2 border-red-500 dark:border-red-600 bg-white dark:bg-slate-900 p-5 shadow-lg space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                      Emergency Dispatch Offer
                      {(activeOffer.isDemo || activeOffer.request?.isDemo) && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-[10px] font-bold">
                          DEMO TEST UNIT
                        </span>
                      )}
                    </span>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                      Request #{activeOffer.requestId.slice(0, 8).toUpperCase()}
                    </h2>
                  </div>
                </div>
                {offerRemainingSeconds !== null && (
                  <span className="px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs font-mono font-semibold text-red-700 dark:text-red-300">
                    {offerRemainingSeconds}s
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3.5 space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Priority / Category</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300">
                    {activeOffer.request?.emergencyType || activeOffer.request?.type || 'Emergency SOS'}
                  </span>
                </div>
                {offerDistanceLabel && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Estimated Distance</span>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{offerDistanceLabel}</span>
                  </div>
                )}
                {activeOffer.request?.createdAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Dispatched At</span>
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      {formatExactDateTime(activeOffer.request.createdAt)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800">
                  <span className="text-xs text-slate-500 dark:text-slate-400 block mb-0.5">Pickup Location</span>
                  <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white">
                    {activeOffer.request?.pickupAddress ||
                      (typeof activeOffer.request?.pickupLat === 'number' && typeof activeOffer.request?.pickupLng === 'number'
                        ? `${activeOffer.request.pickupLat.toFixed(5)}, ${activeOffer.request.pickupLng.toFixed(5)}`
                        : 'Coordinates attached on map')}
                  </p>
                </div>
                {activeOffer.request?.hospital?.name && (
                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800">
                    <span className="text-xs text-slate-500 dark:text-slate-400 block mb-0.5">Receiving Hospital</span>
                    <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-white">
                      {activeOffer.request.hospital.name}
                    </p>
                  </div>
                )}
              </div>

              {/* Accessible Slide & Button Controls */}
              <div className="space-y-3">
                {!actionLoading ? (
                  <SlideToAccept
                    label="Slide to Accept Emergency Dispatch"
                    theme="accept"
                    onTrigger={() => onAcceptOffer(activeOffer)}
                  />
                ) : (
                  <div className="min-h-[52px] rounded-xl bg-emerald-600 text-white flex items-center justify-center gap-2 text-sm font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Confirming Dispatch Assignment...</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => onAcceptOffer(activeOffer)}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Accept</span>
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => onDeclineOffer(activeOffer)}
                    className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Decline</span>
                  </button>
                </div>
              </div>
            </div>
          ) : activeDispatch ? (
            /* Priority 2: Active Dispatch Workflow Panel */
            <div className="space-y-4">
              {/* Bay Assignment Banner (real socket event only) */}
              {bayAssignment && (
                <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 p-4 flex items-start gap-3">
                  <Building2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      ER Trauma Bay Allocated
                    </p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                      {bayAssignment.bayName} · {bayAssignment.hospitalName}
                    </p>
                  </div>
                </div>
              )}

              {/* Dispatch Summary Card */}
              <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                        <Activity className="w-3.5 h-3.5" />
                        {activeDispatch.status.replace(/_/g, ' ')}
                      </span>
                      {activeDispatch.isDemo && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                          DEMO / TEST DISPATCH
                        </span>
                      )}
                    </div>
                    <h2 className="mt-2 text-lg font-semibold text-slate-900 dark:text-white">
                      Dispatch #{activeDispatch.requestId.slice(0, 8).toUpperCase()}
                    </h2>
                    {activeDispatch.createdAt && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Requested {formatExactDateTime(activeDispatch.createdAt)}
                      </p>
                    )}
                  </div>
                  {activeDispatch.emergencyType && (
                    <span className="px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 text-xs font-semibold">
                      {activeDispatch.emergencyType.replace(/_/g, ' ')}
                    </span>
                  )}
                </div>

                {/* Pickup & Destination */}
                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-sm">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                        Patient Pickup Location
                      </span>
                      <p className="text-sm font-medium text-slate-900 dark:text-white break-words">
                        {activeDispatch.pickupAddress ||
                          `${activeDispatch.pickupLat.toFixed(5)}, ${activeDispatch.pickupLng.toFixed(5)}`}
                      </p>
                    </div>
                  </div>

                  {activeDispatch.hospital && (
                    <div className="flex items-start gap-2.5">
                      <HospitalIcon className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
                          Destination Hospital
                        </span>
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                          {activeDispatch.hospital.name}
                        </p>
                        {activeDispatch.destinationAddress && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                            {activeDispatch.destinationAddress}
                          </p>
                        )}
                        {typeof activeDispatch.hospital.icuBedsFree === 'number' && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Live capacity: {activeDispatch.hospital.icuBedsFree} ICU ·{' '}
                            {activeDispatch.hospital.generalBedsFree ?? '—'} General beds
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Patient Clinical Info (Authorized & Minimized) */}
                {activeDispatch.patient && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <HeartPulse className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                        Patient Clinical Brief (Emergency Sharing)
                      </span>
                      {activeDispatch.patient.bloodGroup && (
                        <span className="px-2 py-0.5 rounded bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 text-xs font-bold">
                          Blood: {activeDispatch.patient.bloodGroup}
                        </span>
                      )}
                    </div>

                    {activeDispatch.patient.name && (
                      <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        Patient: {activeDispatch.patient.name}
                      </p>
                    )}

                    {Array.isArray(activeDispatch.patient.allergies) &&
                      activeDispatch.patient.allergies.length > 0 && (
                        <p className="text-xs text-amber-800 dark:text-amber-300">
                          <span className="font-semibold">Allergies:</span>{' '}
                          {activeDispatch.patient.allergies.join(', ')}
                        </p>
                      )}

                    {activeDispatch.patient.medicalNotes && (
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-semibold">Notes:</span> {activeDispatch.patient.medicalNotes}
                      </p>
                    )}

                    {activeDispatch.patient.phone && (
                      <a
                        href={`tel:${activeDispatch.patient.phone}`}
                        className="mt-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 inline-flex items-center gap-1.5"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call Patient ({activeDispatch.patient.phone})
                      </a>
                    )}
                  </div>
                )}

                {/* Phase Progression Controls (44px+ touch targets) */}
                <div className="pt-2 space-y-2.5">
                  {(activeDispatch.status === 'ACCEPTED' || activeDispatch.status === 'DISPATCHED') && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => onAdvanceTripStatus('AMBULANCE_ARRIVING')}
                      className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
                      <span>Mark En Route / Arriving at Pickup</span>
                    </button>
                  )}

                  {activeDispatch.status === 'AMBULANCE_ARRIVING' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() =>
                        onAdvanceTripStatus(activeDispatch.source === 'TRIP' ? 'PATIENT_PICKED_UP' : 'IN_TRANSIT')
                      }
                      className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Compass className="w-4 h-4" />}
                      <span>Patient Boarded — Start Hospital Transit</span>
                    </button>
                  )}

                  {(activeDispatch.status === 'PATIENT_PICKED_UP' || activeDispatch.status === 'IN_TRANSIT') && (
                    <>
                      {activeDispatch.source === 'TRIP' && (
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => onAdvanceTripStatus('AT_DESTINATION')}
                          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                        >
                          {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <HospitalIcon className="w-4 h-4" />}
                          <span>Arrived at Destination ER</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => onAdvanceTripStatus('COMPLETED')}
                        className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                      >
                        {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                        <span>Complete Handover & Return Available</span>
                      </button>
                    </>
                  )}

                  {activeDispatch.status === 'AT_DESTINATION' && (
                    <button
                      type="button"
                      disabled={actionLoading}
                      onClick={() => onAdvanceTripStatus('COMPLETED')}
                      className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      <span>Complete Handover & Close Dispatch</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* Priority 3: Clean Honest Empty State */
            <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
              <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Navigation className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {!isEligible
                    ? 'Dispatch Console Locked'
                    : isOnDuty
                    ? 'Standing By for SOS Offers'
                    : 'Currently Off Duty'}
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {!isEligible
                    ? 'Your driver profile or assigned ambulance still requires verification before emergency dispatches can be assigned.'
                    : isOnDuty
                    ? 'Your unit is registered as On Duty. New emergency requests routed to your vehicle will automatically surface here with pickup details and audio alert.'
                    : 'No active emergencies assigned. Switch your Duty Status in the header to On Duty when your vehicle is staffed and ready to accept calls.'}
                </p>
              </div>

              {!isEligible && missingSteps.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1.5">
                  <p className="font-semibold">Missing Dispatch Requirements:</p>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {missingSteps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('PROFILE')}
                    className="mt-1 inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Open My Profile</span>
                  </button>
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center justify-between">
                  <span>Dispatch Socket Channel</span>
                  <span className={`font-semibold ${socketConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    {socketConnected ? 'Active Listener' : 'Standby / Reconnecting'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Real-Time GPS Telemetry</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">{gpsBadge.label}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
