import React, { useState, useEffect } from 'react';
import {
  Users,
  Building,
  UserCheck,
  Truck,
  Activity,
  CheckCircle,
  Clock,
  Database,
  Radio,
  ShieldCheck,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  MapPin,
  RefreshCw,
} from 'lucide-react';

export interface AdminOverviewStats {
  registeredPatients: number;
  verifiedHospitals: number;
  totalHospitals: number;
  registeredDoctors: number;
  registeredDrivers: number;
  registeredAmbulances: number;
  gpsConnectedAmbulances: number;
  activeEmergencies: number;
  completedEmergencies: number;
  pendingVerifications: number;
  pendingBreakdown: {
    hospitals: number;
    operators: number;
    drivers: number;
    ambulances: number;
  };
  dataImportCoverage: {
    totalFacilities: number;
    geocodedCount: number;
    verifiedCount: number;
    duplicateCount: number;
    unverifiedCount: number;
    district: string;
  };
}

interface OverviewSectionProps {
  token?: string;
  stats?: AdminOverviewStats | null;
  loading?: boolean;
  onRefresh?: () => void;
  onNavigateTab?: (tab: any) => void;
}

export const OverviewSection: React.FC<OverviewSectionProps> = ({
  token,
  stats: parentStats,
  loading: parentLoading = false,
  onRefresh: parentOnRefresh,
  onNavigateTab = () => {},
}) => {
  const [internalStats, setInternalStats] = useState<AdminOverviewStats | null>(null);
  const [internalLoading, setInternalLoading] = useState(false);

  const fetchInternalStats = async () => {
    if (!token) return;
    try {
      setInternalLoading(true);
      const res = await fetch('/api/v1/admin/overview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.metrics) {
        setInternalStats(data.metrics);
      }
    } catch (e) {
      console.error('Failed to fetch overview stats', e);
    } finally {
      setInternalLoading(false);
    }
  };

  useEffect(() => {
    if (!parentStats && token) {
      fetchInternalStats();
    }
  }, [token, parentStats]);

  const stats = parentStats || internalStats;
  const loading = parentLoading || internalLoading;
  const onRefresh = parentOnRefresh || fetchInternalStats;
  if (loading && !stats) {
    return (
      <div className="flex flex-col items-center justify-center py-20 space-y-4">
        <RefreshCw className="w-8 h-8 text-rose-500 animate-spin" />
        <p className="text-xs text-slate-400 font-medium">Querying database-backed operational metrics...</p>
      </div>
    );
  }

  const s = stats || {
    registeredPatients: 0,
    verifiedHospitals: 0,
    totalHospitals: 0,
    registeredDoctors: 0,
    registeredDrivers: 0,
    registeredAmbulances: 0,
    gpsConnectedAmbulances: 0,
    activeEmergencies: 0,
    completedEmergencies: 0,
    pendingVerifications: 0,
    pendingBreakdown: { hospitals: 0, operators: 0, drivers: 0, ambulances: 0 },
    dataImportCoverage: {
      totalFacilities: 0,
      geocodedCount: 0,
      verifiedCount: 0,
      duplicateCount: 0,
      unverifiedCount: 0,
      district: 'Nagpur',
    },
  };

  const offlineAmbulances = Math.max(0, s.registeredAmbulances - s.gpsConnectedAmbulances);

  return (
    <div className="space-y-6">
      {/* Platform Governance Header & Integrity Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-rose-950/40 border border-slate-800 rounded-3xl p-6 shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500/20 text-rose-400 border border-rose-500/30 flex items-center gap-1.5">
                <ShieldCheck className="w-3 h-3 text-rose-400" /> Executive Command
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                100% DB-Backed
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white">Central Administration Dashboard</h1>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Live composite operations telemetry aggregated across Nagpur district hospitals, ambulance operators,
              registered medical practitioners, and emergency response units.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onRefresh}
              disabled={loading}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 flex items-center gap-2 transition-all cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh Telemetry
            </button>
          </div>
        </div>
      </div>

      {/* 9 Actual Database-Backed Key Operational Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* 1. Registered Patients */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-colors">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Registered Patients</span>
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-500">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-slate-900 dark:text-white">{s.registeredPatients}</div>
          <p className="text-[11px] text-slate-500 mt-1">Verified patient accounts in LifeLink database</p>
        </div>

        {/* 2. Verified Hospitals */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-colors">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Verified Hospitals</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-500">
              <Building className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-slate-900 dark:text-white">
            {s.verifiedHospitals}
            <span className="text-sm font-semibold text-slate-500 ml-2">/ {s.totalHospitals} total</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">Hospitals verified with clinical establishment licenses</p>
        </div>

        {/* 3. Registered Doctors */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-colors">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Registered Doctors</span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 flex items-center justify-center text-purple-500">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-slate-900 dark:text-white">{s.registeredDoctors}</div>
          <p className="text-[11px] text-slate-500 mt-1">MMC credentialed physicians across hospital networks</p>
        </div>

        {/* 4. Registered Drivers */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-colors">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Registered Drivers</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-500">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-slate-900 dark:text-white">{s.registeredDrivers}</div>
          <p className="text-[11px] text-slate-500 mt-1">Verified commercial ambulance drivers and operators</p>
        </div>

        {/* 5. Registered Ambulance Vehicles vs Currently GPS-Connected */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-colors relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Ambulance Fleet Status</span>
            <div className="w-8 h-8 rounded-xl bg-teal-500/10 flex items-center justify-center text-teal-500">
              <Radio className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900 dark:text-white">{s.registeredAmbulances}</span>
            <span className="text-xs font-bold text-slate-400">Registered</span>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-bold text-emerald-500">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              {s.gpsConnectedAmbulances} GPS Live Connected
            </span>
            <span className="text-slate-400 text-[11px] font-medium">{offlineAmbulances} Offline / Idle</span>
          </div>
        </div>

        {/* 6. Active Emergencies */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-colors">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Active Emergencies</span>
            <div className="w-8 h-8 rounded-xl bg-rose-500/10 flex items-center justify-center text-rose-500">
              <Activity className="w-4 h-4 animate-pulse" />
            </div>
          </div>
          <div className="text-3xl font-black text-rose-500">{s.activeEmergencies}</div>
          <p className="text-[11px] text-slate-500 mt-1">Dispatches currently en-route or in transit</p>
        </div>

        {/* 7. Completed Emergencies */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-colors">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Completed Emergencies</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-500">
              <CheckCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-slate-900 dark:text-white">{s.completedEmergencies}</div>
          <p className="text-[11px] text-slate-500 mt-1">Emergency runs safely handed over to ER facilities</p>
        </div>

        {/* 8. Pending Verifications */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-colors">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Pending Verifications</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-500">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-amber-500">{s.pendingVerifications}</div>
          <div className="mt-2 text-[10px] text-slate-400 flex flex-wrap gap-2">
            <span>Hospitals: <b>{s.pendingBreakdown.hospitals}</b></span>
            <span>•</span>
            <span>Drivers: <b>{s.pendingBreakdown.drivers}</b></span>
            <span>•</span>
            <span>Fleet: <b>{s.pendingBreakdown.ambulances}</b></span>
          </div>
        </div>

        {/* 9. Data Import Coverage */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:border-slate-700 transition-colors">
          <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Data Import Coverage</span>
            <div className="w-8 h-8 rounded-xl bg-cyan-500/10 flex items-center justify-center text-cyan-500">
              <Database className="w-4 h-4" />
            </div>
          </div>
          <div className="text-3xl font-black text-slate-900 dark:text-white">
            {s.dataImportCoverage.totalFacilities}
            <span className="text-xs font-semibold text-slate-500 ml-2">facilities</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {s.dataImportCoverage.geocodedCount} Geocoded | {s.dataImportCoverage.verifiedCount} Gov Confirmed
          </p>
        </div>
      </div>

      {/* Distinction Breakdown Card: Registered vs GPS-Connected */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
              Live Telemetry Connection Breakdown
            </h2>
            <span className="text-xs text-slate-400 font-mono">15m Window</span>
          </div>
          <div className="space-y-4">
            <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-emerald-500 animate-ping" />
                <div>
                  <div className="text-xs font-bold text-white">Currently GPS-Connected Ambulances</div>
                  <div className="text-3xs text-slate-400">Broadcasting active GPS telemetry within last 15 minutes</div>
                </div>
              </div>
              <div className="text-xl font-black text-emerald-400">{s.gpsConnectedAmbulances}</div>
            </div>

            <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-slate-600" />
                <div>
                  <div className="text-xs font-bold text-white">Stationary / Disconnected Vehicles</div>
                  <div className="text-3xs text-slate-400">Registered ambulances not currently transmitting GPS</div>
                </div>
              </div>
              <div className="text-xl font-black text-slate-400">{offlineAmbulances}</div>
            </div>

            <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-3 h-3 rounded-full bg-blue-500" />
                <div>
                  <div className="text-xs font-bold text-white">Total Officially Registered Fleet</div>
                  <div className="text-3xs text-slate-400">All BLS / ALS vehicles in database</div>
                </div>
              </div>
              <div className="text-xl font-black text-white">{s.registeredAmbulances}</div>
            </div>
          </div>
        </div>

        {/* Quick Navigation Shortcuts */}
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-white mb-2">Administrative Quick Actions</h2>
            <p className="text-xs text-slate-400 mb-4">
              Direct access to verification queues, security audit logs, emergency dispatches, and dataset exports.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              onClick={() => onNavigateTab('USERS')}
              className="p-3 bg-slate-950 hover:bg-slate-850 border border-slate-800 hover:border-slate-700 rounded-2xl text-left transition-all cursor-pointer group"
            >
              <Users className="w-4 h-4 text-blue-400 mb-2 group-hover:translate-x-1 transition-transform" />
              <div className="text-xs font-bold text-white">User Accounts</div>
              <div className="text-3xs text-slate-500">Roles & Account Status</div>
            </button>

            <button
              onClick={() => onNavigateTab('HOSPITALS')}
              className="p-3 bg-slate-950 hover:bg-slate-850 border border-slate-800 hover:border-slate-700 rounded-2xl text-left transition-all cursor-pointer group"
            >
              <Building className="w-4 h-4 text-emerald-400 mb-2 group-hover:translate-x-1 transition-transform" />
              <div className="text-xs font-bold text-white">Hospital Partners</div>
              <div className="text-3xs text-slate-500">Review Onboarding & Docs</div>
            </button>

            <button
              onClick={() => onNavigateTab('FLEET_DRIVERS')}
              className="p-3 bg-slate-950 hover:bg-slate-850 border border-slate-800 hover:border-slate-700 rounded-2xl text-left transition-all cursor-pointer group"
            >
              <Truck className="w-4 h-4 text-amber-400 mb-2 group-hover:translate-x-1 transition-transform" />
              <div className="text-xs font-bold text-white">Ambulances & Drivers</div>
              <div className="text-3xs text-slate-500">Fleet & License Verifications</div>
            </button>

            <button
              onClick={() => onNavigateTab('EMERGENCIES')}
              className="p-3 bg-slate-950 hover:bg-slate-850 border border-slate-800 hover:border-slate-700 rounded-2xl text-left transition-all cursor-pointer group"
            >
              <Activity className="w-4 h-4 text-rose-400 mb-2 group-hover:translate-x-1 transition-transform" />
              <div className="text-xs font-bold text-white">Emergencies & Dispatch</div>
              <div className="text-3xs text-slate-500">Live Telemetry & Audits</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
