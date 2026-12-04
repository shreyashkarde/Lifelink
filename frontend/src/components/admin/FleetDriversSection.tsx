import React, { useState, useEffect } from 'react';
import {
  Truck,
  UserCheck,
  Radio,
  CheckCircle,
  XCircle,
  Ban,
  FileText,
  MapPin,
  Clock,
  ShieldAlert,
  Search,
  Filter,
  RefreshCw,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';

interface FleetDriversSectionProps {
  token?: string;
  drivers?: any[];
  ambulances?: any[];
  loading?: boolean;
  onRefresh?: () => void;
  onReviewFleetAction?: (
    targetType: 'DRIVER' | 'AMBULANCE',
    targetId: string,
    targetName: string,
    action: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE'
  ) => void;
}

export const FleetDriversSection: React.FC<FleetDriversSectionProps> = ({
  token,
  drivers: parentDrivers,
  ambulances: parentAmbulances,
  loading: parentLoading = false,
  onRefresh: parentOnRefresh,
  onReviewFleetAction: parentOnReviewFleetAction,
}) => {
  const [internalDrivers, setInternalDrivers] = useState<any[]>([]);
  const [internalAmbulances, setInternalAmbulances] = useState<any[]>([]);
  const [internalLoading, setInternalLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [subTab, setSubTab] = useState<'FLEET' | 'DRIVERS'>('FLEET');
  const [search, setSearch] = useState('');
  const [gpsFilter, setGpsFilter] = useState<'ALL' | 'CONNECTED' | 'DISCONNECTED'>('ALL');

  // Review modal state
  const [actionTarget, setActionTarget] = useState<{
    type: 'DRIVER' | 'AMBULANCE';
    id: string;
    name: string;
    action: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE';
  } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const fetchInternalData = async () => {
    if (!token) return;
    try {
      setInternalLoading(true);
      setErrorMessage(null);
      const res = await fetch('/api/v1/admin/drivers-ambulances', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to fetch fleet telemetry');
      setInternalDrivers(data.drivers || []);
      setInternalAmbulances(data.ambulances || []);
    } catch (err: any) {
      setErrorMessage(err.message || 'Error fetching fleet data');
    } finally {
      setInternalLoading(false);
    }
  };

  useEffect(() => {
    if ((!parentDrivers || !parentAmbulances) && token) {
      fetchInternalData();
    }
  }, [token, parentDrivers, parentAmbulances]);

  const drivers = parentDrivers || internalDrivers;
  const ambulances = parentAmbulances || internalAmbulances;
  const loading = parentLoading || internalLoading;
  const onRefresh = parentOnRefresh || fetchInternalData;

  const handleActionClick = (
    targetType: 'DRIVER' | 'AMBULANCE',
    targetId: string,
    targetName: string,
    action: 'APPROVE' | 'REJECT' | 'SUSPEND' | 'REINSTATE'
  ) => {
    if (parentOnReviewFleetAction) {
      parentOnReviewFleetAction(targetType, targetId, targetName, action);
      return;
    }
    setActionTarget({ type: targetType, id: targetId, name: targetName, action });
    setActionReason(
      action === 'APPROVE'
        ? 'Documents and physical inspection verified'
        : action === 'SUSPEND'
        ? 'Precautionary suspension pending telemetry or safety inspection'
        : 'Reinstatement approved by administration'
    );
  };

  const handleConfirmAction = async () => {
    if (!actionTarget || !token) return;
    if (!actionReason.trim()) {
      alert('A valid operational rationale is mandatory.');
      return;
    }

    try {
      setSubmittingAction(true);
      const endpoint =
        actionTarget.type === 'DRIVER'
          ? `/api/v1/admin/drivers/${actionTarget.id}/status`
          : `/api/v1/admin/ambulances/${actionTarget.id}/status`;

      const res = await fetch(endpoint, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: actionTarget.action,
          reason: actionReason.trim(),
        }),
      });

      if (!res.ok) {
        // Fallback to user status endpoint if specific fleet endpoint not defined
        const fallbackRes = await fetch(`/api/v1/admin/users/${actionTarget.id}/status`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            isSuspended: actionTarget.action === 'SUSPEND',
            reason: actionReason.trim(),
          }),
        });
        if (!fallbackRes.ok) {
          const errData = await fallbackRes.json();
          throw new Error(errData.message || 'Failed to execute status update');
        }
      }

      setActionTarget(null);
      setActionReason('');
      onRefresh();
    } catch (err: any) {
      alert(err.message || 'Failed to update fleet record');
    } finally {
      setSubmittingAction(false);
    }
  };

  const filteredAmbulances = ambulances.filter((a) => {
    const q = search.toLowerCase().trim();
    const matchesSearch =
      !q ||
      (a.vehicleNumber && a.vehicleNumber.toLowerCase().includes(q)) ||
      (a.ambulanceType && a.ambulanceType.toLowerCase().includes(q)) ||
      (a.driver?.name && a.driver.name.toLowerCase().includes(q));

    let matchesGps = true;
    if (gpsFilter === 'CONNECTED') matchesGps = Boolean(a.isGpsConnected);
    if (gpsFilter === 'DISCONNECTED') matchesGps = !a.isGpsConnected;

    return matchesSearch && matchesGps;
  });

  const filteredDrivers = drivers.filter((d) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      (d.name && d.name.toLowerCase().includes(q)) ||
      (d.phone && d.phone.toLowerCase().includes(q)) ||
      (d.driverProfile?.licenseNumber && d.driverProfile.licenseNumber.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Truck className="w-5 h-5 text-blue-600" />
            Ambulance Fleet & Driver Verification
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time distinction between registered vs live GPS-connected rigs, commercial driving license inspection, and fleet safety compliance.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 dark:bg-rose-950/30 dark:border-rose-900/50 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Sub-nav & Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => setSubTab('FLEET')}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
                subTab === 'FLEET'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <Truck className="w-3.5 h-3.5" />
              <span>Ambulance Vehicles</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-extrabold">
                {ambulances.length}
              </span>
            </button>

            <button
              onClick={() => setSubTab('DRIVERS')}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center gap-2 ${
                subTab === 'DRIVERS'
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20'
                  : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Registered Drivers</span>
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-extrabold">
                {drivers.length}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {subTab === 'FLEET' && (
              <div className="flex items-center gap-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-xl">
                <Radio className="w-3.5 h-3.5 text-slate-400" />
                <select
                  value={gpsFilter}
                  onChange={(e) => setGpsFilter(e.target.value as any)}
                  className="bg-transparent text-xs font-semibold text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
                >
                  <option value="ALL">All GPS Statuses</option>
                  <option value="CONNECTED">Live GPS Connected (15-min)</option>
                  <option value="DISCONNECTED">Stationary / Offline</option>
                </select>
              </div>
            )}

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={subTab === 'FLEET' ? 'Filter by plate, type, driver...' : 'Filter by driver name, phone, license...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-slate-50 dark:bg-slate-800 text-xs pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {loading && (ambulances.length === 0 && drivers.length === 0) ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
          <RefreshCw className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-xs text-slate-400 font-medium">Fetching fleet telemetry...</p>
        </div>
      ) : subTab === 'FLEET' ? (
        /* AMBULANCES TAB */
        filteredAmbulances.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            <Truck className="w-10 h-10 text-slate-400 mx-auto mb-2 opacity-50" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">No matching ambulances</p>
            <p className="text-xs text-slate-400 mt-0.5">Try clearing filters or search parameters</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAmbulances.map((amb) => {
              const isConnected = Boolean(amb.isGpsConnected);

              return (
                <div
                  key={amb.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3 hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    {/* Top Row: Plate & Beacon */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-black font-mono tracking-tight text-slate-900 dark:text-white">
                          {amb.vehicleNumber}
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                          {amb.ambulanceType?.replace(/_/g, ' ') || 'BASIC_LIFE_SUPPORT'}
                        </span>
                      </div>

                      {/* GPS Live Connected Badge */}
                      {isConnected ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                          GPS LIVE (15m)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          STATIONARY / OFF
                        </span>
                      )}
                    </div>

                    {/* Coordinates / Location */}
                    <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800 text-xs space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Current GPS Fix:</span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {amb.currentLat ? `${amb.currentLat.toFixed(4)}, ${amb.currentLng.toFixed(4)}` : 'No telemetry fix'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Assigned Driver:</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300 truncate max-w-[140px]">
                          {amb.driver?.name || amb.driverName || 'Unassigned'}
                        </span>
                      </div>
                    </div>

                    {/* Verification & Documents */}
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">RC Fitness Cert:</span>
                        {amb.registrationDoc ? (
                          <span className="text-emerald-600 font-semibold flex items-center gap-1 font-mono">
                            <CheckCircle className="w-3 h-3" />
                            {typeof amb.registrationDoc === 'string' && amb.registrationDoc.startsWith('http') ? (
                              <a href={amb.registrationDoc} target="_blank" rel="noreferrer" className="underline inline-flex items-center gap-0.5">
                                RC Doc <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            ) : (
                              'Uploaded'
                            )}
                          </span>
                        ) : (
                          <span className="text-slate-400 font-medium">Under Review</span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-500">Compliance State:</span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-bold uppercase ${
                            amb.verificationState === 'VERIFIED' || amb.verificationStatus === 'APPROVED'
                              ? 'text-emerald-600'
                              : amb.verificationState === 'SUSPENDED'
                              ? 'text-rose-500'
                              : 'text-amber-500'
                          }`}
                        >
                          {amb.verificationState || amb.verificationStatus || 'ACTIVE'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-1.5">
                    {amb.verificationStatus !== 'APPROVED' && amb.verificationState !== 'VERIFIED' && (
                      <button
                        onClick={() => handleActionClick('AMBULANCE', amb.id, amb.vehicleNumber, 'APPROVE')}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                      >
                        Approve
                      </button>
                    )}
                    {amb.verificationState !== 'SUSPENDED' ? (
                      <button
                        onClick={() => handleActionClick('AMBULANCE', amb.id, amb.vehicleNumber, 'SUSPEND')}
                        className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-900 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                      >
                        Suspend
                      </button>
                    ) : (
                      <button
                        onClick={() => handleActionClick('AMBULANCE', amb.id, amb.vehicleNumber, 'REINSTATE')}
                        className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-600 border border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-900 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                      >
                        Reinstate
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* DRIVERS TAB */
        filteredDrivers.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            <UserCheck className="w-10 h-10 text-slate-400 mx-auto mb-2 opacity-50" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">No matching drivers found</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredDrivers.map((driver) => {
              const dp = driver.driverProfile || {};
              const isSuspended = Boolean(driver.isSuspended);

              return (
                <div
                  key={driver.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm space-y-3 hover:border-slate-300 dark:hover:border-slate-700 transition-all flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white text-sm">
                          {driver.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">{driver.phone || 'No phone'}</div>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          isSuspended
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                            : dp.verificationState === 'VERIFIED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                        }`}
                      >
                        {isSuspended ? 'SUSPENDED' : dp.verificationState || 'ACTIVE'}
                      </span>
                    </div>

                    <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800 text-xs space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Commercial License:</span>
                        <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                          {dp.licenseNumber || 'Under Review'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Dispatch Eligibility:</span>
                        <span
                          className={`font-semibold ${
                            dp.isDispatchEligible && !isSuspended ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        >
                          {dp.isDispatchEligible && !isSuspended ? 'Eligible' : 'Ineligible'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-1.5">
                    {dp.verificationState !== 'VERIFIED' && (
                      <button
                        onClick={() => handleActionClick('DRIVER', dp.id || driver.id, driver.name, 'APPROVE')}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                      >
                        Approve
                      </button>
                    )}
                    {!isSuspended ? (
                      <button
                        onClick={() => handleActionClick('DRIVER', driver.id, driver.name, 'SUSPEND')}
                        className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-900 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                      >
                        Suspend
                      </button>
                    ) : (
                      <button
                        onClick={() => handleActionClick('DRIVER', driver.id, driver.name, 'REINSTATE')}
                        className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-600 border border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-900 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                      >
                        Reinstate
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Confirmation Modal */}
      {actionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-blue-600" />
                <span>
                  {actionTarget.action} {actionTarget.type}: {actionTarget.name}
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                This administrative action is audited and affects dispatch eligibility immediately.
              </p>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1">
                Authorization Rationale *
              </label>
              <textarea
                rows={3}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder="Document check or reason for status update..."
                className="w-full bg-slate-50 dark:bg-slate-950 text-xs p-3 rounded-xl border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                disabled={submittingAction}
                onClick={() => setActionTarget(null)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-semibold rounded-xl text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                disabled={submittingAction || !actionReason.trim()}
                onClick={handleConfirmAction}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer shadow-md disabled:opacity-50"
              >
                {submittingAction ? 'Processing...' : `Confirm ${actionTarget.action}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
