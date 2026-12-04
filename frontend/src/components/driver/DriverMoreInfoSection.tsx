import React, { useState } from 'react';
import {
  Activity,
  Building2,
  ChevronDown,
  Compass,
  HelpCircle,
  Loader2,
  Phone,
  Shield,
  Wrench,
} from 'lucide-react';
import { getApiBaseUrl } from '../../config/apiConfig';
import type {
  DriverFleetVehicle,
  DriverProfileData,
  GpsPermissionState,
  GpsStatus,
} from './DriverTypes';
import { formatExactDateTime } from './DriverTypes';

interface DriverMoreInfoSectionProps {
  gpsStatus: GpsStatus;
  gpsPermission: GpsPermissionState;
  driverLoc: [number, number] | null;
  gpsAccuracy: number | null;
  gpsLastUpdated: number | null;
  socketConnected: boolean;
  isOnline: boolean;
  isServerReachable: boolean;
  lastSyncFormatted: string;
  driverProfile: DriverProfileData | null;
  vehicle: DriverFleetVehicle | null;
}

interface DiagnosticReport {
  checkedAt: string;
  apiReachable: boolean;
  apiRttMs: number | null;
  socketConnected: boolean;
  gpsFixStatus: string;
  gpsDetails: string;
}

const FAQS = [
  {
    q: 'Why is the On Duty toggle blocked or rejected?',
    a: 'LifeLink dispatch eligibility requires your driver profile to be verified, your hospital or fleet organization membership to be approved, your commercial license to be unexpired, and an active verified ambulance assigned to you.',
  },
  {
    q: 'How are incoming SOS dispatch offers prioritized?',
    a: 'Dispatch offers are routed by emergency proximity, vehicle service category capability (BLS/ALS/Oxygen), and live On Duty availability. Each offer carries a server-enforced expiration timer.',
  },
  {
    q: 'What happens if GPS permission is denied or drops out mid-shift?',
    a: 'LifeLink does not fabricate or estimate coordinates. Allow browser location permission in site settings and press Locate Me on the Dispatch console to restore real GPS telemetry.',
  },
  {
    q: 'Why can I not edit my affiliated hospital or assigned plate number?',
    a: 'Organization affiliation and fleet unit assignment are access-controlled and managed by your Hospital Administrator or Fleet Operator for audit compliance.',
  },
];

export const DriverMoreInfoSection: React.FC<DriverMoreInfoSectionProps> = ({
  gpsStatus,
  gpsPermission,
  driverLoc,
  gpsAccuracy,
  gpsLastUpdated,
  socketConnected,
  isOnline,
  isServerReachable,
  lastSyncFormatted,
  driverProfile,
  vehicle,
}) => {
  const [runningDiag, setRunningDiag] = useState(false);
  const [diagReport, setDiagReport] = useState<DiagnosticReport | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const runRealDiagnostics = async () => {
    setRunningDiag(true);

    // 1. Real /api/v1/health RTT probe
    let apiReachable = false;
    let apiRttMs: number | null = null;
    try {
      const t0 = performance.now();
      const res = await fetch(`${getApiBaseUrl()}/v1/health`, {
        method: 'GET',
        cache: 'no-store',
      });
      apiRttMs = Math.round(performance.now() - t0);
      apiReachable = res.ok;
    } catch {
      apiReachable = false;
    }

    // 2. Real navigator.geolocation probe
    const gpsProbe = await new Promise<{ status: string; details: string }>((resolve) => {
      if (!navigator.geolocation) {
        resolve({ status: 'Unavailable', details: 'Browser Geolocation API is unsupported.' });
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            status: 'Active Fix',
            details: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (±${Math.round(pos.coords.accuracy)} m)`,
          });
        },
        (err) => {
          resolve({
            status: err.code === 1 ? 'Permission Denied' : 'Fix Failed',
            details: err.message || 'Unable to acquire device GPS coordinate.',
          });
        },
        { enableHighAccuracy: true, timeout: 7000, maximumAge: 0 }
      );
    });

    setDiagReport({
      checkedAt: new Date().toLocaleTimeString(),
      apiReachable,
      apiRttMs,
      socketConnected,
      gpsFixStatus: gpsProbe.status,
      gpsDetails: gpsProbe.details,
    });
    setRunningDiag(false);
  };

  const orgName =
    driverProfile?.hospital?.name ||
    driverProfile?.operator?.name ||
    vehicle?.owningOrganization?.name ||
    null;

  const orgPhone =
    driverProfile?.hospital?.phone ||
    driverProfile?.operator?.contactNumber ||
    driverProfile?.operator?.phone ||
    vehicle?.owningOrganization?.phone ||
    null;

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          Operations Reference & Diagnostics
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          More Information & Diagnostics
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Live GPS and backend link diagnostics, standard driving protocols, and fleet support channels.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: GPS & Connectivity Diagnostics (7/12) */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  GPS & Connectivity Status
                </h2>
              </div>

              <button
                type="button"
                disabled={runningDiag}
                onClick={runRealDiagnostics}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {runningDiag ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Compass className="w-3.5 h-3.5" />}
                <span>{runningDiag ? 'Testing Live Links...' : 'Run Live Diagnostic'}</span>
              </button>
            </div>

            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">GPS Sensor State</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">
                  {gpsStatus} (Permission: {gpsPermission})
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Current Coordinates</dt>
                <dd className="font-mono text-xs sm:text-sm font-medium text-slate-900 dark:text-white">
                  {driverLoc
                    ? `${driverLoc[0].toFixed(5)}, ${driverLoc[1].toFixed(5)}${gpsAccuracy !== null ? ` (±${Math.round(gpsAccuracy)}m)` : ''}`
                    : 'Not acquired'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Last GPS Ping</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {formatExactDateTime(gpsLastUpdated)}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">WebSocket Dispatch Link</dt>
                <dd className={`font-semibold ${socketConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                  {socketConnected ? 'Connected' : 'Disconnected'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Network & API Server</dt>
                <dd className="font-medium text-slate-900 dark:text-white">
                  {isOnline ? (isServerReachable ? 'Online · API Reachable' : 'Online · API Unreachable') : 'Browser Offline'}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Last Confirmed Sync</dt>
                <dd className="font-medium text-slate-900 dark:text-white">{lastSyncFormatted}</dd>
              </div>
            </dl>

            {diagReport && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Live Probe Result ({diagReport.checkedAt})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                    <span className="text-slate-500 dark:text-slate-400 block">Health Endpoint</span>
                    <span className={`font-semibold ${diagReport.apiReachable ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                      {diagReport.apiReachable
                        ? `OK (${diagReport.apiRttMs} ms)`
                        : 'Unreachable'}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                    <span className="text-slate-500 dark:text-slate-400 block">Dispatch Socket</span>
                    <span className={`font-semibold ${diagReport.socketConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {diagReport.socketConnected ? 'Connected' : 'Disconnected'}
                    </span>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5">
                    <span className="text-slate-500 dark:text-slate-400 block">GPS Probe</span>
                    <span className="font-semibold text-slate-900 dark:text-white block">
                      {diagReport.gpsFixStatus}
                    </span>
                  </div>
                </div>
                <p className="text-slate-500 dark:text-slate-400">{diagReport.gpsDetails}</p>
              </div>
            )}
          </section>

          {/* Protocols */}
          <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Standard Operating Protocols
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
                <p className="font-semibold text-slate-900 dark:text-white">1. Dispatch Response SLA</p>
                <p className="mt-1 text-slate-600 dark:text-slate-400 text-xs leading-relaxed">
                  Review incoming pickup coordinates and accept or decline promptly before the offer timer expires so routing can cascade cleanly.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
                <p className="font-semibold text-slate-900 dark:text-white">2. Safe-to-Operate Focus</p>
                <p className="mt-1 text-slate-600 dark:text-slate-400 text-xs leading-relaxed">
                  Use mounted hands-free navigation. Update phase milestones only when parked or assisted by your attending EMT.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
                <p className="font-semibold text-slate-900 dark:text-white">3. ER Handover Compliance</p>
                <p className="mt-1 text-slate-600 dark:text-slate-400 text-xs leading-relaxed">
                  Proceed to the assigned ER trauma bay shown on your Dispatch console before marking handover completed.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5">
                <p className="font-semibold text-slate-900 dark:text-white">4. Patient Privacy (DPDP)</p>
                <p className="mt-1 text-slate-600 dark:text-slate-400 text-xs leading-relaxed">
                  Patient clinical notes and phone numbers are authorized solely for active emergency care and must remain confidential.
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Right: Support & FAQs (5/12) */}
        <div className="lg:col-span-5 space-y-6">
          {/* Operations Support Card */}
          <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Fleet & Dispatch Support
              </h2>
            </div>

            <div className="space-y-3 text-sm">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">Assigned Operations Desk</p>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {orgName || 'No affiliated organization assigned yet'}
                </p>
                {orgPhone ? (
                  <a
                    href={`tel:${orgPhone}`}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call Fleet Coordinator ({orgPhone})</span>
                  </a>
                ) : (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Contact number will appear once your affiliated organization publishes a dispatch desk line.
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
                <Wrench className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Vehicle Breakdown or Technical Issue
                  </p>
                  <p className="mt-0.5 leading-relaxed">
                    Immediately switch your Duty Status to <strong>Off Duty</strong> in the header so new SOS calls are not routed to an incapacitated vehicle, then notify your Hospital or Operator administrator.
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* Compact FAQ Accordion */}
          <section className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <HelpCircle className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Driver Operations FAQs
              </h2>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-2.5">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full flex items-center justify-between gap-2 text-left text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 py-1 cursor-pointer"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

