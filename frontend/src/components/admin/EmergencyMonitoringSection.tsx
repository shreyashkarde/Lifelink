import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Clock,
  MapPin,
  RefreshCw,
  Phone,
  Building2,
  Truck,
  Compass,
  Radio,
  History,
  AlertCircle,
  FileText,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ShieldAlert
} from 'lucide-react';

interface EmergencyMonitoringSectionProps {
  token: string;
}

export const EmergencyMonitoringSection: React.FC<EmergencyMonitoringSectionProps> = ({ token }) => {
  const [activeTab, setActiveTab] = useState<'ACTIVE' | 'HISTORY' | 'INVESTIGATE'>('ACTIVE');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Active emergencies
  const [activeEmergencies, setActiveEmergencies] = useState<any[]>([]);

  // History state
  const [historyRecords, setHistoryRecords] = useState<any[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);

  // Investigation state
  const [escalatedList, setEscalatedList] = useState<any[]>([]);
  const [failedAttempts, setFailedAttempts] = useState<any[]>([]);
  const [selectedIncident, setSelectedIncident] = useState<any | null>(null);

  // Fetch active
  const fetchActive = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/v1/admin/emergencies/active', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch active emergencies');
      setActiveEmergencies(data.activeEmergencies || []);
    } catch (err: any) {
      setError(err.message || 'Network error fetching live dispatches');
    } finally {
      setLoading(false);
    }
  };

  // Fetch history
  const fetchHistory = async (page = 1) => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch(`/api/v1/admin/emergencies/history?page=${page}&limit=12`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch emergency history');
      setHistoryRecords(data.history || []);
      setHistoryTotal(data.total || 0);
      setHistoryPage(data.page || page);
      setHistoryTotalPages(data.totalPages || 1);
    } catch (err: any) {
      setError(err.message || 'Network error fetching emergency archives');
    } finally {
      setLoading(false);
    }
  };

  // Fetch investigations
  const fetchInvestigate = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch('/api/v1/admin/emergencies/investigate', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch incident investigation data');
      setEscalatedList(data.escalated || []);
      setFailedAttempts(data.failedAttempts || []);
    } catch (err: any) {
      setError(err.message || 'Network error fetching investigations');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'ACTIVE') {
      fetchActive();
      const interval = setInterval(fetchActive, 10000);
      return () => clearInterval(interval);
    } else if (activeTab === 'HISTORY') {
      fetchHistory(historyPage);
    } else if (activeTab === 'INVESTIGATE') {
      fetchInvestigate();
    }
  }, [activeTab, historyPage]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'IN_TRANSIT':
      case 'ARRIVING':
      case 'AMBULANCE_ARRIVING':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-ping" />
            {status.replace(/_/g, ' ')}
          </span>
        );
      case 'ACCEPTED':
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
            ASSIGNED / ACCEPTED
          </span>
        );
      case 'REQUESTED':
      case 'SEARCHING':
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
            DISPATCH SEARCHING
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300">
            COMPLETED & CLOSED
          </span>
        );
      case 'NO_ELIGIBLE_AMBULANCE':
      case 'FAILED':
      case 'ESCALATED_112':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
            <ShieldAlert className="w-3 h-3 text-rose-600" />
            {status === 'NO_ELIGIBLE_AMBULANCE' ? 'ESCALATED TO 112' : status}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Control Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 text-xs font-bold tracking-wider uppercase rounded-md bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                Operations Command
              </span>
              <span className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <Radio className="w-3.5 h-3.5 text-emerald-500 animate-pulse" />
                Live Telemetry Stream
              </span>
            </div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
              Emergency Dispatch & Incident Monitoring
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Real-time emergency triage, active fleet assignment, historical archive, and failed dispatch investigations.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (activeTab === 'ACTIVE') fetchActive();
                else if (activeTab === 'HISTORY') fetchHistory(historyPage);
                else fetchInvestigate();
              }}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 mt-6 pt-2">
          <button
            onClick={() => setActiveTab('ACTIVE')}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-all ${
              activeTab === 'ACTIVE'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Radio className="w-4 h-4 text-rose-500 animate-pulse" />
            Live Active Emergencies
            <span className="px-2 py-0.5 rounded-full text-xs bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300 font-bold">
              {activeEmergencies.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('HISTORY')}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-all ${
              activeTab === 'HISTORY'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <History className="w-4 h-4" />
            Completed Archive
            <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {historyTotal}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('INVESTIGATE')}
            className={`pb-3 text-sm font-semibold flex items-center gap-2 border-b-2 transition-all ${
              activeTab === 'INVESTIGATE'
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <ShieldAlert className="w-4 h-4 text-amber-500" />
            Dispatch Investigations & Failures
            {(escalatedList.length > 0 || failedAttempts.length > 0) && (
              <span className="px-2 py-0.5 rounded-full text-xs bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 font-bold">
                {escalatedList.length + failedAttempts.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 dark:bg-rose-950/30 dark:border-rose-900/50 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 1: LIVE ACTIVE EMERGENCIES */}
      {activeTab === 'ACTIVE' && (
        <div className="space-y-4">
          {loading && activeEmergencies.length === 0 ? (
            <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
              <RefreshCw className="w-8 h-8 text-blue-500 animate-spin mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Polling live telemetry...</p>
            </div>
          ) : activeEmergencies.length === 0 ? (
            <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
              <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">All Channels Clear</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
                No active SOS or in-transit dispatches currently open in the Nagpur district operations boundary.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {activeEmergencies.map((em) => {
                const elapsedMin = Math.round((Date.now() - new Date(em.createdAt).getTime()) / 60000);
                return (
                  <div
                    key={em.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden"
                  >
                    <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-500 via-amber-500 to-blue-500" />
                    
                    <div className="flex items-start justify-between gap-3 mb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">
                            ID: {em.id.slice(0, 8)}...
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded font-semibold bg-rose-50 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300">
                            {em.category || 'GENERAL EMERGENCY'}
                          </span>
                        </div>
                        <h4 className="text-base font-bold text-slate-900 dark:text-white mt-1">
                          {em.patient?.name || 'Anonymous Patient'}
                        </h4>
                      </div>
                      <div>{getStatusBadge(em.status)}</div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs mb-4">
                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <div className="text-slate-400 flex items-center gap-1 mb-1 font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          Elapsed Time
                        </div>
                        <div className="font-bold text-slate-800 dark:text-slate-200 text-sm">
                          {elapsedMin} min ago
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Initiated: {new Date(em.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>

                      <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <div className="text-slate-400 flex items-center gap-1 mb-1 font-medium">
                          <Compass className="w-3.5 h-3.5" />
                          Coordinates
                        </div>
                        <div className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {em.pickupLat?.toFixed(4)}, {em.pickupLng?.toFixed(4)}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {em.pickupAddress || 'Nagpur Coordinates'}
                        </div>
                      </div>
                    </div>

                    {/* Assigned Rig & Driver */}
                    <div className="p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/30 space-y-2 mb-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                          <span className="font-semibold text-xs text-slate-900 dark:text-white">
                            {em.ambulance ? em.ambulance.vehicleNumber : 'Ambulance Searching...'}
                          </span>
                          {em.ambulance && (
                            <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-200">
                              {em.ambulance.ambulanceType}
                            </span>
                          )}
                        </div>
                        {em.ambulance?.currentLat && (
                          <span className="flex items-center gap-1 text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                            GPS {em.ambulance.currentLat.toFixed(3)}, {em.ambulance.currentLng.toFixed(3)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-1 border-t border-blue-100/50 dark:border-blue-900/20">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">Driver:</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {em.driver?.name || 'Unassigned'}
                          </span>
                        </div>
                        {em.driver?.phone && (
                          <a
                            href={`tel:${em.driver.phone}`}
                            className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 font-mono"
                          >
                            <Phone className="w-3 h-3" />
                            {em.driver.phone}
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Destination Hospital */}
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
                      <div className="flex items-center gap-1.5 truncate">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        <span>Dest:</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                          {em.hospital?.name || 'Assigned automatically upon pickup'}
                        </span>
                      </div>
                      {em.patient?.phone && (
                        <div className="flex items-center gap-1 font-mono text-slate-600 dark:text-slate-300">
                          <Phone className="w-3 h-3" />
                          {em.patient.phone}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: COMPLETED ARCHIVE */}
      {activeTab === 'HISTORY' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Emergency Records Archive</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total {historyTotal} verified completed dispatches logged in the system.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 text-xs font-semibold uppercase tracking-wider border-y border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-3 px-4">Emergency ID & Timestamp</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Assigned Rig & Driver</th>
                  <th className="py-3 px-4">Destination Hospital</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-sans">
                {historyRecords.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500 text-sm">
                      No completed emergency records found.
                    </td>
                  </tr>
                ) : (
                  historyRecords.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {item.id.slice(0, 8)}...
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {new Date(item.createdAt).toLocaleDateString()} {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {item.patient?.name || 'Anonymous'}
                        </div>
                        <div className="text-xs text-slate-400 font-mono">{item.patient?.phone || 'No phone'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {item.category || 'GENERAL'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800 dark:text-slate-200 text-xs">
                          {item.ambulance?.vehicleNumber || 'Unassigned'}
                        </div>
                        <div className="text-xs text-slate-400">Driver: {item.driver?.name || 'N/A'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                        {item.hospital?.name || 'Direct Transfer'}
                      </td>
                      <td className="py-3 px-4">{getStatusBadge(item.status)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500">
            <div>
              Page {historyPage} of {historyTotalPages} ({historyTotal} records)
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled={historyPage <= 1}
                onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Previous
              </button>
              <button
                disabled={historyPage >= historyTotalPages}
                onClick={() => setHistoryPage((p) => Math.min(historyTotalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-50 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: DISPATCH INVESTIGATIONS */}
      {activeTab === 'INVESTIGATE' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Escalated / Failed Emergencies */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-rose-600" />
                  <h3 className="font-bold text-slate-900 dark:text-white">Escalated to 112 / Unassigned</h3>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                  {escalatedList.length}
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-4">
                Requests where no active ambulance accepted within timeout limits, requiring state 112 emergency backup.
              </p>

              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {escalatedList.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-400">
                    No escalated or unfulfilled dispatches on record.
                  </div>
                ) : (
                  escalatedList.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setSelectedIncident(item)}
                      className={`p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                        selectedIncident?.id === item.id
                          ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono mb-1">
                        <span className="font-bold text-slate-700 dark:text-slate-300">
                          {item.id.slice(0, 10)}...
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                          {item.status}
                        </span>
                      </div>
                      <div className="font-medium text-slate-900 dark:text-white">
                        {item.patient?.name || 'Anonymous Patient'} ({item.patient?.phone || 'No phone'})
                      </div>
                      <div className="text-slate-500 text-[11px] truncate mt-0.5">
                        Pickup: {item.pickupAddress || `${item.pickupLat?.toFixed(3)}, ${item.pickupLng?.toFixed(3)}`}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between">
                        <span>Offers made: {item.dispatchAttempts?.length || 0}</span>
                        <span>{new Date(item.createdAt).toLocaleString()}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Expired / Rejected Offers */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-amber-500" />
                  <h3 className="font-bold text-slate-900 dark:text-white">Expired & Rejected Offers</h3>
                </div>
                <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                  {failedAttempts.length}
                </span>
              </div>
              <p className="text-xs text-slate-500 mb-4">
                Drivers who rejected dispatch or let offer timer expire during priority emergency matching.
              </p>

              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {failedAttempts.length === 0 ? (
                  <div className="text-center py-8 text-xs text-slate-400">
                    No rejected or expired dispatch attempts recorded.
                  </div>
                ) : (
                  failedAttempts.map((att) => (
                    <div
                      key={att.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-slate-900 dark:text-white">
                          Driver: {att.driver?.name || 'Unassigned'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            att.status === 'EXPIRED'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                          }`}
                        >
                          {att.status}
                        </span>
                      </div>
                      <div className="text-slate-600 dark:text-slate-300 text-[11px]">
                        Ambulance: {att.ambulance?.vehicleNumber || 'Rig ID ' + att.ambulanceId}
                      </div>
                      <div className="text-slate-500 text-[10px] truncate mt-0.5">
                        Target: {att.request?.pickupAddress || 'Emergency pickup'}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">
                        Offered: {new Date(att.createdAt).toLocaleTimeString()}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Incident Timeline Detail Modal/Panel */}
          {selectedIncident && (
            <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600" />
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">
                    Incident Audit Breakdown — {selectedIncident.id}
                  </h4>
                </div>
                <button
                  onClick={() => setSelectedIncident(null)}
                  className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
                >
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs mb-4">
                <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400 text-[11px]">Triage Classification</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                    {selectedIncident.category || 'CRITICAL_TRAUMA'}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">Status: {selectedIncident.status}</div>
                </div>

                <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400 text-[11px]">Patient Location</div>
                  <div className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                    {selectedIncident.pickupLat?.toFixed(4)}, {selectedIncident.pickupLng?.toFixed(4)}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-1">
                    {selectedIncident.pickupAddress}
                  </div>
                </div>

                <div className="p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-400 text-[11px]">Dispatch Outcome</div>
                  <div className="font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                    Escalation Protocol Triggered
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">
                    State 112 Gateway: Handed off
                  </div>
                </div>
              </div>

              {/* Attempt Chain */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Dispatch Matching Attempts ({selectedIncident.dispatchAttempts?.length || 0}):
                </div>
                {(!selectedIncident.dispatchAttempts || selectedIncident.dispatchAttempts.length === 0) ? (
                  <div className="text-xs text-slate-500 italic p-3 bg-white dark:bg-slate-900 rounded-xl">
                    No active drivers within radius responded before escalation window elapsed.
                  </div>
                ) : (
                  selectedIncident.dispatchAttempts.map((d: any, idx: number) => (
                    <div
                      key={d.id || idx}
                      className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 font-bold flex items-center justify-center text-[10px]">
                          #{idx + 1}
                        </span>
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {d.driver?.name || 'Driver ' + d.driverId}
                          </span>
                          <span className="text-slate-400 ml-2">
                            ({d.ambulance?.vehicleNumber || 'Vehicle ' + d.ambulanceId})
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-400 font-mono">
                          {new Date(d.createdAt).toLocaleTimeString()}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {d.status}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

